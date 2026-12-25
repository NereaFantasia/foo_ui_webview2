#include "pch.h"
#include "api/HttpJobs.h"

#include <chrono>
#include <deque>
#include <functional>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

struct TestCancel {
    bool cancelled = false;
    void Cancel() noexcept { cancelled = true; }
};

using Jobs = fb2k_api::HttpJobs<TestCancel>;
using Failure = fb2k_api::HttpJobFailure;

// Hold workers until the test chooses which one may run.
struct Launcher {
    std::deque<std::function<void()>> workers;
    int attempts = 0;
    bool fail = false;

    void Start(std::function<void()> worker) {
        ++attempts;
        if (fail) throw std::runtime_error("worker unavailable");
        workers.push_back(std::move(worker));
    }

    void RunNext() {
        ASSERT_FALSE(workers.empty());
        auto worker = std::move(workers.front());
        workers.pop_front();
        worker();
    }
};

class HttpJobsTest : public ::testing::Test {
protected:
    Launcher launcher;
    Jobs jobs{1, [this](auto worker) { launcher.Start(std::move(worker)); }};
    std::vector<std::string> ran;
    std::vector<Failure> failed;

    std::shared_ptr<TestCancel> Submit(const std::string& id, const std::string& window = "main") {
        auto cancel = std::make_shared<TestCancel>();
        jobs.Submit(id, window, cancel, [this, id] { ran.push_back(id); },
                    [this](Failure why) { failed.push_back(why); });
        return cancel;
    }

    bool Idle() { return jobs.WaitIdle(std::chrono::milliseconds(0)); }
};

TEST_F(HttpJobsTest, FailedLaunchRejectsOnceAndReleasesTheIdAndSlot) {
    launcher.fail = true;
    jobs.Submit("request", "main", std::make_shared<TestCancel>(), [] { FAIL(); },
                [&](Failure why) {
                    failed.push_back(why);
                    EXPECT_FALSE(jobs.Abort("request"));
                    EXPECT_TRUE(Idle());
                });
    EXPECT_EQ(failed, std::vector<Failure>{Failure::LaunchFailed});
    launcher.fail = false;
    Submit("next");
    EXPECT_FALSE(Idle());
    launcher.RunNext();
    EXPECT_EQ(ran, std::vector<std::string>{"next"});
    EXPECT_TRUE(Idle());
}

TEST_F(HttpJobsTest, SynchronousAndPreflightFailuresDoNotStrandWaiters) {
    launcher.fail = true;
    Submit("");
    EXPECT_EQ(failed, std::vector<Failure>{Failure::LaunchFailed});
    EXPECT_FALSE(jobs.RunNow([] { FAIL(); }));
    EXPECT_TRUE(Idle());
    EXPECT_TRUE(launcher.workers.empty());
}

TEST_F(HttpJobsTest, WorkerDrainsQueuedJobsEvenIfNewThreadsCannotStart) {
    Submit("first");
    Submit("second");
    Submit("third");
    ASSERT_EQ(launcher.workers.size(), 1u);
    launcher.fail = true;
    launcher.RunNext();
    EXPECT_EQ(ran, (std::vector<std::string>{"first", "second", "third"}));
    EXPECT_EQ(launcher.attempts, 1);
    EXPECT_TRUE(failed.empty());
    EXPECT_FALSE(jobs.Abort("second"));
    EXPECT_TRUE(Idle());
}

TEST_F(HttpJobsTest, ARejectedDuplicateCannotReplaceTheLiveCancellationToken) {
    const auto first = Submit("request");
    const auto second = Submit("request");
    EXPECT_EQ(failed, std::vector<Failure>{Failure::LaunchFailed});
    EXPECT_TRUE(jobs.Abort("request"));
    EXPECT_TRUE(first->cancelled);
    EXPECT_FALSE(second->cancelled);
    launcher.RunNext();
    EXPECT_EQ(ran, std::vector<std::string>{"request"});
    EXPECT_TRUE(Idle());
}

TEST_F(HttpJobsTest, CancelQueuedWithoutLaunchingOrWaitingForTheActiveWorker) {
    const auto active = Submit("active");
    Submit("waiting");
    Submit("other");
    launcher.fail = true;
    EXPECT_TRUE(jobs.Abort("waiting"));
    EXPECT_FALSE(jobs.Abort("waiting"));
    EXPECT_EQ(launcher.attempts, 1);
    EXPECT_FALSE(active->cancelled);
    EXPECT_EQ(failed, std::vector<Failure>{Failure::Cancelled});
    EXPECT_FALSE(Idle());
    launcher.RunNext();
    EXPECT_EQ(ran, (std::vector<std::string>{"active", "other"}));
    EXPECT_TRUE(Idle());
}

TEST_F(HttpJobsTest, WindowCancellationLeavesOtherWindowsQueued) {
    const auto active = Submit("active", "popup");
    Submit("main");
    Submit("queued", "popup");
    EXPECT_EQ(jobs.AbortWindow(""), 0);
    EXPECT_EQ(jobs.AbortWindow("popup"), 2);
    EXPECT_TRUE(active->cancelled);
    EXPECT_EQ(launcher.attempts, 1);
    EXPECT_EQ(failed, std::vector<Failure>{Failure::Cancelled});
    launcher.RunNext();
    EXPECT_EQ(ran, (std::vector<std::string>{"active", "main"}));
    EXPECT_TRUE(Idle());
}

TEST_F(HttpJobsTest, AFailedCancellationCallbackCannotStrandAnotherQueuedJob) {
    Submit("active");
    jobs.Submit("first", "popup", std::make_shared<TestCancel>(), [] { FAIL(); }, [&](Failure why) {
        EXPECT_EQ(why, Failure::Cancelled);
        EXPECT_FALSE(jobs.Abort("first"));
        EXPECT_FALSE(Idle());
        throw std::runtime_error("page closed");
    });
    Submit("second", "popup");
    EXPECT_EQ(jobs.AbortWindow("popup"), 2);
    EXPECT_EQ(failed, std::vector<Failure>{Failure::Cancelled});
    EXPECT_FALSE(jobs.Abort("second"));
    launcher.RunNext();
    EXPECT_EQ(ran, std::vector<std::string>{"active"});
    EXPECT_TRUE(Idle());
}

TEST_F(HttpJobsTest, PreflightDoesNotConsumeARequestSlotAndShutdownDrainsWorkers) {
    int prepared = 0;
    ASSERT_TRUE(jobs.RunNow([&] { ++prepared; }));
    const auto running = Submit("active");
    for (size_t i = 0; i < Jobs::kMaxQueued; ++i) Submit("queued" + std::to_string(i));
    Submit("overflow");
    EXPECT_FALSE(jobs.Abort("overflow"));
    EXPECT_EQ(failed, std::vector<Failure>{Failure::NoCapacity});
    ASSERT_EQ(launcher.workers.size(), 2u);
    jobs.Close();
    EXPECT_TRUE(running->cancelled);
    EXPECT_FALSE(jobs.Abort("queued0"));
    EXPECT_FALSE(jobs.RunNow([] { FAIL(); }));
    Submit("closed");
    EXPECT_EQ(failed, (std::vector<Failure>{Failure::NoCapacity, Failure::NoCapacity}));
    launcher.RunNext();
    EXPECT_EQ(prepared, 1);
    EXPECT_FALSE(Idle());
    launcher.RunNext();
    EXPECT_EQ(ran, std::vector<std::string>{"active"});
    EXPECT_TRUE(Idle());
}

} // namespace
