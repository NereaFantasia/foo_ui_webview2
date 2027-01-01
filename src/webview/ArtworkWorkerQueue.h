#pragma once
// ArtworkWorkerQueue — safe async artwork extraction off the UI thread.
//
// Bounded queue + single-flight + cancel-aware abort.
// Two lanes, one request in flight on each: a cover whose media file is slow to
// open (a share, a mapped network drive, a cloud placeholder) or that has an
// artworkUrl moves to the slow lane, so it holds up only other slow covers. Same
// split as api::MediaReadQueue.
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
#include <utility>
#include <vector>
#include <wil/resource.h>

#include "webview/ArtworkPending.h"
#include "api/ArtworkApi.h"
#include "media/BrowseArtwork.h"
#include "utils/ImageUtils.h"
#include "utils/SlowMediaPath.h"
#include "webview/ScaledArtworkCache.h"

namespace artwork_worker {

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
    std::string etag;  // empty without a fingerprint; the picture itself decides then

    uint64_t navGen = 0;
    uint64_t hostGen = 0;

    std::shared_ptr<abort_callback_impl> abort;
    AuthorizeFn authorize = nullptr;
    PrepareFn prepare;
    uint64_t requestId = 0;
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

    // 在窗口线程登记，队列和慢通道里都不携带完成闭包
    bool Submit(WorkItem item, CompletionFn complete) {
        std::lock_guard lock(mutex_);
        if (!running_) return false;
        if (pending_->Join(item.flightKey, item.navGen, item.hostGen, complete)) return true;
        if (lanes_[kNormal].queue.size() + lanes_[kSlow].queue.size() >= kMaxQueueDepth) return false;

        pending_->Add(item.requestId, std::move(item.flightKey), item.navGen, item.hostGen, std::move(complete));
        try {
            PushLocked(kNormal, std::move(item));
            return true;
        } catch (...) {
            pending_->Rollback();
            return false;
        }
    }

    void CancelStale(uint64_t currentNavGen, uint64_t currentHostGen) {
        {
            std::lock_guard lock(mutex_);
            for (Lane& lane : lanes_) {
                std::erase_if(lane.queue, [&](const WorkItem& item) {
                    if (item.navGen == currentNavGen && item.hostGen == currentHostGen) return false;
                    if (item.abort) item.abort->abort();
                    return true;
                });
                if (lane.inFlightAbort &&
                    (lane.inFlightNavGen != currentNavGen || lane.inFlightHostGen != currentHostGen)) {
                    lane.inFlightAbort->abort();
                }
            }
        }
        const auto pending = pending_;
        pending->CancelStale(currentNavGen, currentHostGen);
    }

    void DrainAll() {
        {
            std::lock_guard lock(mutex_);
            for (Lane& lane : lanes_) {
                for (auto& item : lane.queue) {
                    if (item.abort) item.abort->abort();
                }
                lane.queue.clear();
                if (lane.inFlightAbort) lane.inFlightAbort->abort();
            }
        }
        const auto pending = pending_;
        pending->DrainAll();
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

    // 在同一临界区入队并派工，确保失败时没有后续请求依赖这次派工
    void PushLocked(size_t index, WorkItem&& item) {
        auto& lane = lanes_[index];
        lane.queue.push_back(std::move(item));
        if (lane.busy) return;
        try {
            fb2k::inCpuWorkerThread([this, index] { Drain(index); });
            lane.busy = true;
        } catch (...) {
            lane.queue.pop_back();
            throw;
        }
    }

    void Drain(size_t index) noexcept {
        auto& lane = lanes_[index];
        std::unique_lock lock(mutex_);
        const auto finish = wil::scope_exit([&] { FinishLocked(index); });
        while (running_ && !lane.queue.empty()) {
            WorkItem item = std::move(lane.queue.front());
            lane.queue.pop_front();
            lane.inFlightAbort = item.abort;
            lane.inFlightNavGen = item.navGen;
            lane.inFlightHostGen = item.hostGen;
            lock.unlock();
            const auto id = item.requestId;
            try {
                if (index == kNormal &&
                    (slow_media_path::IsSlow(item.nativePath.empty() ? item.pathUtf8 : item.nativePath) ||
                     !media::browse_artwork::UrlFor(item.pathUtf8).empty())) {
                    std::lock_guard guard(mutex_);
                    if (running_ && (!item.abort || !item.abort->is_aborting())) {
                        PushLocked(kSlow, std::move(item));
                    }
                } else {
                    Dispatch(id, std::make_shared<const ArtworkResult>(Execute(item)));
                }
            } catch (...) {
                Dispatch(id, {});
            }
            lock.lock();
        }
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
                    result.bytes = std::make_shared<const std::vector<uint8_t>>(std::move(resized));
                    result.mime = outMime ? outMime : "image/jpeg";
                } else {
                    result.bytes = std::make_shared<const std::vector<uint8_t>>(std::move(artwork.bytes));
                    result.mime = artwork.mimeType;
                }
            } else {
                result.bytes = std::make_shared<const std::vector<uint8_t>>(std::move(artwork.bytes));
                result.mime = artwork.mimeType;
            }
            result.statusCode = 200;
            if (result.etag.empty()) {
                result.etag = artwork_cache::ContentEtag(*result.bytes);
                result.is304 = result.etag == item.ifNoneMatchEtag;
            }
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

    void Dispatch(uint64_t id, std::shared_ptr<const ArtworkResult> result) noexcept {
        std::weak_ptr<ArtworkPending> owner = pending_;
        try {
            fb2k::inMainThread([owner, id, result = std::move(result)] {
                if (auto pending = owner.lock()) {
                    if (result) pending->Complete(id, *result);
                    else pending->Complete(id, ArtworkResult{});
                }
            });
        } catch (...) {
            // 投递失败时只重投请求号。宿主已停止接收回调时由导航或关闭路径统一收尾
            try {
                fb2k::inMainThread([owner, id] {
                    if (auto pending = owner.lock()) pending->Complete(id, ArtworkResult{});
                });
            } catch (...) {}
        }
    }

    mutable std::mutex mutex_;
    std::condition_variable cv_;
    Lane lanes_[2];
    bool running_ = true;

    const std::shared_ptr<ArtworkPending> pending_ = std::make_shared<ArtworkPending>();
};

}  // namespace artwork_worker
