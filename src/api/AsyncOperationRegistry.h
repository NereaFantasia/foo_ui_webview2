// File operations and metadata probes share cancellation tokens with their workers.
// A probe can discard an interrupted result. File operations count each side effect
// that has already occurred, even when cancellation arrives during the operation.
#pragma once

#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace fb2k_api {

// For read-only batches that omit interrupted items. Only the worker owns the
// counts. Cancellation competes with the final result, before any progress
// callback can observe that result.
class BatchProgress {
public:
    explicit BatchProgress(size_t total) noexcept
        : state_(total == 0 ? State::Closed : State::Running), total_(total) {}

    // Called before releasing the registry lock. The SDK token may take longer
    // to receive the signal, but the worker can already see the request.
    bool RequestCancel() noexcept {
        auto expected = State::Running;
        return state_.compare_exchange_strong(expected, State::CancelRequested) ||
               expected == State::CancelRequested;
    }

    bool Commit(bool success) noexcept {
        if (Done() + 1 == total_) {
            auto expected = State::Running;
            if (!state_.compare_exchange_strong(expected, State::Closed)) return false;
        } else if (state_.load() != State::Running) {
            return false;
        }
        if (success) ++successCount_;
        else ++failureCount_;
        return true;
    }

    // Called once before flushing the last partial batch, including on an
    // exceptional exit. A short count alone can also mean a worker failure.
    bool Finish(bool interrupted = false) noexcept {
        const auto previous = state_.exchange(State::Closed);
        return Done() < total_ && (interrupted || previous == State::CancelRequested);
    }

    size_t SuccessCount() const noexcept { return successCount_; }
    size_t FailureCount() const noexcept { return failureCount_; }
    size_t Done() const noexcept { return successCount_ + failureCount_; }

private:
    enum class State { Running, CancelRequested, Closed };
    std::atomic<State> state_;
    const size_t total_;
    size_t successCount_ = 0;
    size_t failureCount_ = 0;
};

// Registry of in-flight async operations, keyed by the operationId handed back
// to the page, holding the abort token the worker polls.
//
// Standard library only: no foobar2000 SDK, Win32 or core_api dependency. The
// token type is a template parameter rather than `abort_callback_impl` so the
// class is constructible in unit tests, where a stub exposing `abort()` stands
// in for the SDK type. Production instantiates it with the SDK type directly.
//
// Ownership: the token is shared, never owned solely by the registry. The SDK's
// `abort_callback_impl` is externally triggerable but non-copyable (its copy
// constructor and copy assignment are deleted), so registry and worker must
// hold the same object; `shared_ptr` also means Cancel() cannot race the
// worker into a freed token.
//
// Lifetime: Register on dispatch, Remove when the worker finishes. An entry
// left behind would keep its token alive forever, so the worker must Remove on
// every exit path including the cancelled and thrown ones.
//
// Each entry also records which window dispatched it, so CancelAllForWindow()
// can stop the work a closing popup started. That id is a plain string rather
// than an HWND because that is what both ends already hold: callers resolve it
// through CallerContext, and the teardown path has PopupWindow::GetWindowId().
//
// Cancel() reports whether the operation still accepts cancellation. An
// unknown id yields false, which is also what a completed-and-removed operation
// yields - the two are deliberately indistinguishable to the caller, since a
// page that cancels a probe cannot tell whether it lost the race by a
// microsecond or by a minute.
template <typename AbortToken>
class AsyncOperationRegistry {
public:
    using TokenPtr = std::shared_ptr<AbortToken>;

    AsyncOperationRegistry() = default;

    AsyncOperationRegistry(const AsyncOperationRegistry&) = delete;
    AsyncOperationRegistry& operator=(const AsyncOperationRegistry&) = delete;

    // Records token under id. Returns false and stores nothing when id is
    // already present or token is null; a false here means the caller's id
    // generator collided and the operation must not be dispatched.
    //
    // windowId attributes the entry to the window that dispatched it, so that a
    // closing popup can stop the work it started. Empty means "not
    // attributable": CancelAllForWindow("") matches nothing, which leaves such
    // an entry reachable only through Cancel(id) and CancelAll().
    //
    // Both callers pass CallerContext::FromParams(params).windowId - the file
    // operation registry and the probe registry resolve it the same way. Two
    // properties of that resolution are easy to misread:
    //
    //   - Its last-resort fallback (the final branch of CallerContext::FromParams)
    //     does not yield an empty id, it yields the FIRST registered instance's
    //     windowId. That branch is also unreachable for a bridge message, whose
    //     _callerHwnd is by construction the calling instance's own registered
    //     hwnd, so the direct _callerHwnd match answers first. The fallback is
    //     left as it is on purpose: an operation's events are routed through the
    //     same resolution,
    //     so "the window that receives the events is the one whose close cancels
    //     the work" holds whichever branch answered.
    //   - Empty ids do not come out of that resolution either. They arise where
    //     there is no routing context to resolve at all (a direct C++ caller that
    //     passes no _callerHwnd; never a page message, since the one entry point
    //     for those, WebViewPanel::HandleWebMessage, always hands BridgeCore the
    //     calling panel's own hwnd), or on the registration side, where
    //     WebViewPanel::CompleteWebViewInit selects WebViewContext's
    //     windowId-less RegisterInstance overload if windowId_ was never set.
    //     All four current hosts set it before that point (main window, popups,
    //     DUI and CUI panels), so no live path produces an empty id today - the
    //     rule above guards the next host, it is not describing current
    //     behaviour.
    bool Register(const std::string& id, TokenPtr token,
                  const std::string& windowId = std::string(),
                  std::shared_ptr<BatchProgress> progress = {}) {
        if (id.empty() || !token) {
            return false;
        }
        std::lock_guard lock(mutex_);
        return operations_.emplace(id, Entry{std::move(token), windowId, std::move(progress)}).second;
    }

    // A worker can close cancellation before removing its entry.
    //
    // The token is signalled after the lock is released: abort() belongs to the
    // caller-supplied type, so calling it under our mutex would put foreign
    // code inside our critical section. Holding a reference across the release
    // is what keeps the token alive while the worker may be tearing down.
    bool Cancel(const std::string& id) {
        TokenPtr token;
        {
            std::lock_guard lock(mutex_);
            auto it = operations_.find(id);
            if (it == operations_.end() || !it->second.RequestCancel()) {
                return false;
            }
            token = it->second.token;
        }
        token->abort();
        return true;
    }

    // Request cancellation during component shutdown and return the number of
    // operations signalled. A probe can interrupt an active disk read.
    //
    // Entries are deliberately NOT erased here. Removal is the worker's job per
    // the Lifetime note above, and it still runs on every exit path; erasing
    // from under it would make Size()/Contains() report an idle registry while
    // workers are demonstrably still running, and would race a concurrent
    // Register for the same id into an operation nobody can cancel afterwards.
    // Nothing leaks either way - the tokens are shared, and the workers drop
    // their own copies as they finish.
    //
    // Tokens are collected under the lock and signalled after releasing it, for
    // the same reason as Cancel(): abort() is caller-supplied code and must not
    // run inside our critical section. The copies keep every token alive across
    // the release even if its worker finishes and Removes in between.
    size_t CancelAll() {
        std::vector<TokenPtr> tokens;
        {
            std::lock_guard lock(mutex_);
            tokens.reserve(operations_.size());
            for (const auto& entry : operations_) {
                if (entry.second.RequestCancel()) tokens.push_back(entry.second.token);
            }
        }
        for (const auto& token : tokens) {
            token->abort();
        }
        return tokens.size();
    }

    // Signals every cancellable operation registered under windowId,
    // and returns how many were signalled. Exists for window teardown: a popup
    // closed mid-operation leaves a worker that keeps touching the disk and
    // reporting to a window that is already gone.
    //
    // An empty windowId matches nothing, including the entries registered
    // without one. Matching those would let the first popup that closes cancel
    // every unattributed operation in the process.
    //
    // Entries are not erased and tokens are signalled outside the lock, for the
    // same reasons as CancelAll() above.
    size_t CancelAllForWindow(const std::string& windowId) {
        if (windowId.empty()) {
            return 0;
        }
        std::vector<TokenPtr> tokens;
        {
            std::lock_guard lock(mutex_);
            tokens.reserve(operations_.size());
            for (const auto& entry : operations_) {
                if (entry.second.windowId == windowId && entry.second.RequestCancel()) {
                    tokens.push_back(entry.second.token);
                }
            }
        }
        for (const auto& token : tokens) {
            token->abort();
        }
        return tokens.size();
    }

    // Drops the entry for id. Returns whether anything was removed, so a
    // double-Remove is observable in tests but harmless in production.
    bool Remove(const std::string& id) {
        std::lock_guard lock(mutex_);
        return operations_.erase(id) > 0;
    }

    bool Contains(const std::string& id) const {
        std::lock_guard lock(mutex_);
        return operations_.find(id) != operations_.end();
    }

    size_t Size() const {
        std::lock_guard lock(mutex_);
        return operations_.size();
    }

private:
    // One live operation: the token its worker polls, plus the window that
    // dispatched it (empty when the caller could not be attributed to one).
    struct Entry {
        TokenPtr token;
        std::string windowId;
        std::shared_ptr<BatchProgress> progress;

        bool RequestCancel() const noexcept {
            return !progress || progress->RequestCancel();
        }
    };

    mutable std::mutex mutex_;
    std::unordered_map<std::string, Entry> operations_;
};

// Builds the operationId string. Split out as a free function so the wire
// format is pinned by a test rather than by whatever the call site happens to
// print. `randomBits` is a parameter, not something this function draws, which
// keeps it deterministic; callers supply a value from their own generator so an
// id cannot be guessed by a page that only watched the sequence advance.
std::string FormatAsyncOperationId(const std::string& prefix,
                                   uint64_t sequence,
                                   uint64_t randomBits);

// Decides when a producer loop should emit its accumulated batch.
//
// Emitting one event per produced item floods the bridge - the same reason the
// drag-drop design refuses a per-DragOver event. Emitting only at the end
// leaves the page with no progress signal at all. This paces between the two:
// flush once `flushCount` items have piled up, or once `flushIntervalMs` has
// passed since the last flush, whichever comes first.
//
// The pending items live in the caller, not here; this class is policy only.
// Time is passed in rather than read, so the policy is testable without
// sleeping. Callers must still emit any residue after their loop ends - a
// scheduler that never says "flush" is not the same as "nothing left to send".
class BatchEmitScheduler {
public:
    // 64 items is large enough that a cached-metadata batch collapses into a
    // handful of events, small enough that one event stays a reasonable JSON
    // payload. 100ms keeps the progress bar moving when each item costs a disk
    // read, which is the case this whole code path exists for.
    static constexpr size_t kDefaultFlushCount = 64;
    static constexpr int64_t kDefaultFlushIntervalMs = 100;

    explicit BatchEmitScheduler(size_t flushCount = kDefaultFlushCount,
                                int64_t flushIntervalMs = kDefaultFlushIntervalMs);

    // Marks the start of the run; the interval is measured from here.
    void Start(int64_t nowMs);

    // Whether `pendingCount` items should be emitted now. Always false for an
    // empty batch: the interval must never produce an empty event.
    bool ShouldFlush(size_t pendingCount, int64_t nowMs) const;

    // Records that a flush actually happened, restarting the interval.
    void MarkFlushed(int64_t nowMs);

    size_t FlushCount() const { return flushCount_; }
    int64_t FlushIntervalMs() const { return flushIntervalMs_; }

private:
    size_t flushCount_;
    int64_t flushIntervalMs_;
    int64_t lastFlushMs_ = 0;
};

}  // namespace fb2k_api
