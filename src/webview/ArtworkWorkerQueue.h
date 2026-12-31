#pragma once
// ArtworkWorkerQueue — safe async artwork extraction off the UI thread.
//
// Bounded queue + single-flight + cancel-aware abort.
// Two lanes, one request in flight on each: a cover whose media file is slow to
// open (a share, a mapped network drive, a cloud placeholder) moves to the slow
// lane, so it holds up only other slow covers. Same split as api::MediaReadQueue.
// Extraction runs on fb2k::inCpuWorkerThread (NOT raw std::thread).
// foobar2000 album-art SDK asserts when called from non-fb2k worker threads
// (crash failure_00000252: uBugCheck inside GetArtworkBinaryForMetadbHandle).
// Completions post via fb2k::inMainThread back to the owner thread.
// Include only after pch.h (depends on foobar2000 SDK types).

#include <algorithm>
#include <condition_variable>
#include <deque>
#include <functional>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

#include "api/ArtworkApi.h"
#include "utils/ImageUtils.h"
#include "utils/SlowMediaPath.h"

namespace artwork_worker {

// Result produced by the worker; owner thread builds the WebView2 response.
struct ArtworkResult {
    int statusCode = 500;
    std::vector<uint8_t> bytes;  // non-empty only on 200
    std::string mime;
    std::string etag;
    bool is304 = false;
    bool isNegative = false;  // 404 from extractor → write L1N
    std::string negCacheKey;
    std::string cacheKey;  // for L1 write-back on 200
    std::string fingerprint;  // source fingerprint captured with the request; stored on L1 write-back
};

using CompletionFn = std::function<void(ArtworkResult)>;
struct WorkItem;
enum class Access { Allowed, Denied, Unavailable };
using AuthorizeFn = Access (*)(const WorkItem&, abort_callback&);
// Runs on the worker before extraction and may answer the request itself.
using PrepareFn = std::function<std::optional<ArtworkResult>(WorkItem&, abort_callback&)>;

struct WorkItem {
    std::string pathUtf8;
    std::string nativePath;  // container file without |subsong:N; empty when not a local file
    std::string artworkType;
    int maxSize = 0;
    std::string flightKey;  // identical requests share one extraction; empty → no single-flight
    std::string ifNoneMatchEtag;

    // Filled by `prepare` from the cover's source files.
    std::string cacheKey;  // empty if maxSize==0
    std::string negCacheKey;
    std::string fingerprint;  // empty when no source file was resolved
    std::string etag;

    uint64_t navGen = 0;
    uint64_t hostGen = 0;

    std::shared_ptr<abort_callback_impl> abort;
    AuthorizeFn authorize = nullptr;
    PrepareFn prepare;
    CompletionFn complete;
};

class ArtworkWorkerQueue {
public:
    // A cover wall submits every visible tile at once; a rejected request
    // gets 503 and the page shows no cover, since <img> does not retry.
    static constexpr size_t kMaxQueueDepth = 512;

    ArtworkWorkerQueue() = default;

    ~ArtworkWorkerQueue() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            running_ = false;
        }
        // Complete every outstanding deferral, then wait for in-flight CPU work.
        DrainAll();
        {
            std::unique_lock<std::mutex> lock(mutex_);
            cv_.wait(lock, [this]() {
                return std::ranges::none_of(lanes_, [](const Lane& lane) { return lane.busy; });
            });
        }
    }

    // Returns false if queue is full (caller should respond 503).
    // Call from owner thread only.
    bool Submit(WorkItem item) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!running_) {
            return false;
        }

        // single-flight: same flightKey already in-flight / queued → add follower
        if (!item.flightKey.empty()) {
            auto fit = singleFlight_.find(item.flightKey);
            if (fit != singleFlight_.end()) {
                fit->second.push_back(std::move(item.complete));
                return true;  // follower does not count against depth
            }
        }

        if (lanes_[kNormal].queue.size() + lanes_[kSlow].queue.size() >= kMaxQueueDepth) {
            return false;
        }

        if (!item.flightKey.empty()) {
            singleFlight_[item.flightKey] = {};  // register leader
        }
        lanes_[kNormal].queue.push_back(std::move(item));
        PumpLocked(kNormal);
        return true;
    }

    // Cancel queued items that are stale (generation changed).
    // Aborts the item so Execute() returns 503; completion still runs via Dispatch.
    void CancelStale(uint64_t currentNavGen, uint64_t currentHostGen) {
        std::lock_guard<std::mutex> lock(mutex_);
        for (Lane& lane : lanes_) {
            for (auto& item : lane.queue) {
                if (item.navGen != currentNavGen || item.hostGen != currentHostGen) {
                    if (item.abort) {
                        item.abort->abort();
                    }
                }
            }
            if (lane.inFlightAbort) {
                if (lane.inFlightNavGen != currentNavGen || lane.inFlightHostGen != currentHostGen) {
                    lane.inFlightAbort->abort();
                }
            }
        }
    }

    // Drain all outstanding work (on host close).
    // Every queued completion is invoked with 503 so deferrals never hang.
    void DrainAll() {
        std::vector<CompletionFn> toComplete;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            for (Lane& lane : lanes_) {
                for (auto& item : lane.queue) {
                    if (item.abort) {
                        item.abort->abort();
                    }
                    if (item.complete) {
                        toComplete.push_back(std::move(item.complete));
                    }
                    // Leader was registered in singleFlight_; drop it so Dispatch
                    // for an already-popped in-flight leader does not re-complete
                    // followers twice after we complete them here.
                    if (!item.flightKey.empty()) {
                        singleFlight_.erase(item.flightKey);
                    }
                }
                lane.queue.clear();
                if (lane.inFlightAbort) {
                    lane.inFlightAbort->abort();
                }
            }

            for (auto& entry : singleFlight_) {
                for (auto& fn : entry.second) {
                    if (fn) {
                        toComplete.push_back(std::move(fn));
                    }
                }
            }
            singleFlight_.clear();
        }

        ArtworkResult cancelled;
        cancelled.statusCode = 503;
        for (auto& fn : toComplete) {
            PostCompletion(std::move(fn), cancelled);
        }
    }

private:
    struct Lane {
        std::deque<WorkItem> queue;
        bool busy = false;
        std::shared_ptr<abort_callback_impl> inFlightAbort;
        uint64_t inFlightNavGen = 0;
        uint64_t inFlightHostGen = 0;
    };

    static constexpr size_t kNormal = 0;
    static constexpr size_t kSlow = 1;

    // Must hold mutex_.
    void PumpLocked(size_t laneIndex) {
        Lane& lane = lanes_[laneIndex];
        if (!running_ || lane.busy || lane.queue.empty()) {
            return;
        }

        WorkItem item = std::move(lane.queue.front());
        lane.queue.pop_front();
        lane.busy = true;
        lane.inFlightAbort = item.abort;
        lane.inFlightNavGen = item.navGen;
        lane.inFlightHostGen = item.hostGen;

        // Run extraction on foobar2000 CPU worker — raw std::thread causes uBugCheck.
        fb2k::inCpuWorkerThread([this, laneIndex, item = std::move(item)]() mutable {
            // The probe may touch a dead volume, which is why it runs here and not
            // in Submit on the main thread. Once the queue stops, the slow lane no
            // longer starts work, so the item runs here and still completes its deferral.
            if (laneIndex == kNormal &&
                slow_media_path::IsSlow(item.nativePath.empty() ? item.pathUtf8 : item.nativePath)) {
                std::lock_guard<std::mutex> lock(mutex_);
                if (running_) {
                    lanes_[kSlow].queue.push_back(std::move(item));
                    FinishLocked(kNormal);
                    PumpLocked(kSlow);
                    PumpLocked(kNormal);
                    return;
                }
            }

            ArtworkResult result = Execute(item);
            Dispatch(item, std::move(result));

            {
                std::lock_guard<std::mutex> lock(mutex_);
                FinishLocked(laneIndex);
                PumpLocked(laneIndex);
            }
        });
    }

    // Must hold mutex_.
    void FinishLocked(size_t laneIndex) {
        Lane& lane = lanes_[laneIndex];
        lane.inFlightAbort = nullptr;
        lane.inFlightNavGen = 0;
        lane.inFlightHostGen = 0;
        lane.busy = false;
        cv_.notify_all();
    }

    // Cloud Files placeholders (OneDrive Files On-Demand and the like) that are
    // not on disk carry RECALL_ON_DATA_ACCESS; reading one downloads the file.
    static bool IsOnlineOnlyFile(const std::string& nativePath) {
        if (nativePath.empty()) {
            return false;
        }
        const DWORD attrs = GetFileAttributesW(
            pfc::stringcvt::string_wide_from_utf8(nativePath.c_str()).get_ptr());
        return attrs != INVALID_FILE_ATTRIBUTES &&
               (attrs & FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS) != 0;
    }

    ArtworkResult Execute(WorkItem& item) {
        ArtworkResult result;

        // The same aborter interrupts both the main-thread permission query
        // and the SDK reads when CancelStale or DrainAll cancels this item.
        abort_callback& abort = item.abort
            ? static_cast<abort_callback&>(*item.abort)
            : static_cast<abort_callback&>(fb2k::noAbort);
        if (!item.authorize || abort.is_aborting()) {
            result.statusCode = 503;
            return result;
        }

        Access access = Access::Unavailable;
        try {
            access = item.authorize(item, abort);
        } catch (...) {
            LOG("[ArtworkWorker] authorization failed");
        }
        if (abort.is_aborting() || access == Access::Unavailable) {
            result.statusCode = 503;
            return result;
        }
        if (access == Access::Denied) {
            result.statusCode = 403;
            return result;
        }

        try {
            // Looking for a picture is not worth downloading the whole media file.
            if (IsOnlineOnlyFile(item.nativePath)) {
                result.statusCode = 404;
                return result;
            }

            if (item.prepare) {
                if (auto answered = item.prepare(item, abort)) {
                    return std::move(*answered);
                }
            }
            result.etag = item.etag;
            result.negCacheKey = item.negCacheKey;
            result.cacheKey = item.cacheKey;
            result.fingerprint = item.fingerprint;

            artwork_internal::BinaryArtwork artwork;
            const bool found = artwork_internal::GetArtworkBinaryForPath(
                item.pathUtf8, item.artworkType, artwork, abort);

            if (item.abort && item.abort->is_aborting()) {
                result.statusCode = 503;
                return result;
            }

            if (!found || artwork.bytes.empty()) {
                result.statusCode = 404;
                result.isNegative = true;
                return result;
            }

            if (item.maxSize > 0) {
                int outW = 0, outH = 0;
                const char* outMime = nullptr;
                auto resized = ResizeImageWIC(
                    artwork.bytes.data(),
                    artwork.bytes.size(),
                    item.maxSize,
                    outW,
                    outH,
                    outMime);

                if (!resized.empty()) {
                    result.bytes = std::move(resized);
                    result.mime = outMime ? outMime : "image/jpeg";
                } else {
                    result.bytes = std::move(artwork.bytes);
                    result.mime = artwork.mimeType;
                }
            } else {
                result.bytes = std::move(artwork.bytes);
                result.mime = artwork.mimeType;
            }
            result.statusCode = 200;
        } catch (const exception_aborted&) {
            result.statusCode = 503;
        } catch (const std::exception& ex) {
            LOG("[ArtworkWorker] exception: ", ex.what());
            result.statusCode = 500;
        } catch (...) {
            LOG("[ArtworkWorker] unknown exception");
            result.statusCode = 500;
        }

        return result;
    }

    void Dispatch(const WorkItem& leader, ArtworkResult result) {
        std::vector<CompletionFn> followers;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (!leader.flightKey.empty()) {
                auto fit = singleFlight_.find(leader.flightKey);
                if (fit != singleFlight_.end()) {
                    followers = std::move(fit->second);
                    singleFlight_.erase(fit);
                }
            }
        }

        PostCompletion(leader.complete, result);
        for (auto& fn : followers) {
            PostCompletion(std::move(fn), result);
        }
    }

    static void PostCompletion(CompletionFn fn, ArtworkResult r) {
        if (!fn) {
            return;
        }
        try {
            fb2k::inMainThread([fn = std::move(fn), r = std::move(r)]() mutable {
                if (fn) {
                    fn(std::move(r));
                }
            });
        } catch (...) {
            // Host teardown may reject main-thread posts; still complete deferral.
            fn(std::move(r));
        }
    }

    mutable std::mutex mutex_;
    std::condition_variable cv_;
    Lane lanes_[2];
    bool running_ = true;

    std::unordered_map<std::string, std::vector<CompletionFn>> singleFlight_;
};

}  // namespace artwork_worker
