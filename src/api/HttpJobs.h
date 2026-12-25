#pragma once

#include <chrono>
#include <condition_variable>
#include <cstddef>
#include <functional>
#include <list>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <thread>
#include <unordered_map>
#include <utility>

namespace fb2k_api {

enum class HttpJobFailure { NoCapacity, LaunchFailed, Cancelled };

// 普通请求和流式请求各有独立的并发额度。预检线程只计入关停等待
template <class CancelSource>
class HttpJobs {
public:
    using Work = std::function<void()>;
    using Reject = std::function<void(HttpJobFailure)>;
    using Launcher = std::function<void(Work)>;
    static constexpr std::size_t kMaxQueued = 64;

    // 启动器须异步执行任务，启动失败时抛出异常且不保留任务
    explicit HttpJobs(int maxRunning, Launcher launch = [](Work worker) {
        std::thread(std::move(worker)).detach();
    }) : maxRunning_(maxRunning), launch_(std::move(launch)) {}

    static HttpJobs& Get() {
        static HttpJobs jobs(10);
        return jobs;
    }

    static HttpJobs& Fetch() {
        static HttpJobs jobs(16);
        return jobs;
    }

    // 未能启动的任务由提交方报告失败。回调可能再次访问调度器，必须在锁外调用
    void Submit(std::string id, std::string windowId, std::shared_ptr<CancelSource> cancel,
                Work work, Reject reject) {
        Job job{std::move(id), std::move(work), std::move(reject)};
        if (auto failure = Schedule(job, std::move(windowId), std::move(cancel))) {
            job.reject(*failure);
        }
    }

    [[nodiscard]] bool RunNow(Work work) {
        std::lock_guard lock(mutex_);
        if (closed_) return false;
        Job job{{}, std::move(work), {}};
        return StartLocked(job, false);
    }

    bool Abort(const std::string& id) {
        return AbortMatching([&id](const auto& item) { return item.first == id; }) != 0;
    }

    int AbortWindow(const std::string& windowId) {
        if (windowId.empty()) return 0;
        return AbortMatching([&windowId](const auto& item) { return item.second.windowId == windowId; });
    }

    // 关停时页面可能已经销毁，尚未运行的任务不再投递事件
    void Close() {
        std::lock_guard lock(mutex_);
        closed_ = true;
        for (const auto& [id, entry] : live_) entry.cancel->Cancel();
        for (const auto& job : queued_) live_.erase(job.id);
        queued_.clear();
    }

    bool WaitIdle(std::chrono::milliseconds wait) {
        std::unique_lock lock(mutex_);
        return idle_.wait_for(lock, wait, [this] { return threads_ == 0; });
    }

private:
    struct Job {
        std::string id;
        Work work;
        Reject reject;
    };

    struct Entry {
        std::shared_ptr<CancelSource> cancel;
        std::string windowId;
    };

    std::optional<HttpJobFailure> Schedule(Job& job, std::string windowId, std::shared_ptr<CancelSource> cancel) {
        std::lock_guard lock(mutex_);
        if (closed_ || (running_ >= maxRunning_ && queued_.size() >= kMaxQueued)) {
            return HttpJobFailure::NoCapacity;
        }
        bool registered = false;
        try {
            if (!job.id.empty()) {
                registered = live_.try_emplace(job.id, Entry{std::move(cancel), std::move(windowId)}).second;
                if (!registered) return HttpJobFailure::LaunchFailed;
            }
            if (running_ >= maxRunning_) {
                queued_.push_back(std::move(job));
                return std::nullopt;
            }
            if (StartLocked(job, true)) return std::nullopt;
        } catch (...) {
            // 队列节点分配失败也要撤销本次登记，保留原任务的失败回调
        }
        if (registered) live_.erase(job.id);
        return HttpJobFailure::LaunchFailed;
    }

    template <class Matches>
    int AbortMatching(Matches matches) {
        std::list<Job> cancelled;
        int count = 0;
        {
            std::lock_guard lock(mutex_);
            for (const auto& item : live_) {
                if (!matches(item)) continue;
                item.second.cancel->Cancel();
                ++count;
            }
            // 排队中的任务还没有发出请求，可直接报告取消，无需临时启动线程
            for (auto it = queued_.begin(); it != queued_.end();) {
                auto current = it++;
                const auto entry = live_.find(current->id);
                if (entry != live_.end() && matches(*entry)) {
                    live_.erase(entry);
                    cancelled.splice(cancelled.end(), queued_, current);
                }
            }
        }
        for (const auto& job : cancelled) {
            try {
                job.reject(HttpJobFailure::Cancelled);
            } catch (...) {
                // 同一窗口的其他请求仍须各自完成清理
            }
        }
        return count;
    }

    bool StartLocked(Job& job, bool counted) {
        try {
            // 线程构造失败时闭包会销毁，提交方仍需保留 id 和失败回调
            launch_([this, active = Job{job.id, std::move(job.work), {}}, counted]() mutable noexcept {
                try {
                    Run(active, counted);
                } catch (...) {
                    // 无法完成线程记账时保留占用计数，关停超时后宿主会固定模块
                }
            });
        } catch (...) {
            return false;
        }
        ++threads_;
        if (counted) ++running_;
        return true;
    }

    void Run(Job& job, bool counted) {
        for (;;) {
            try {
                job.work();
            } catch (...) {
            }
            // WaitIdle 返回前必须释放请求和应答对象
            job.work = nullptr;
            job.reject = nullptr;
            std::lock_guard lock(mutex_);
            if (!job.id.empty()) live_.erase(job.id);
            if (counted && !closed_ && !queued_.empty()) {
                // 沿用当前线程和名额，已受理的请求无需再次创建线程
                job = std::move(queued_.front());
                queued_.pop_front();
                continue;
            }
            if (counted) --running_;
            if (--threads_ == 0) idle_.notify_all();
            return;
        }
    }

    const int maxRunning_;
    Launcher launch_;
    std::mutex mutex_;
    std::condition_variable idle_;
    int running_ = 0;
    int threads_ = 0;
    bool closed_ = false;
    std::list<Job> queued_;
    std::unordered_map<std::string, Entry> live_;
};

}  // namespace fb2k_api
