#include "pch.h"
#include "compat/fb2k_types.h"

#include <atomic>
#include <deque>
#include <functional>
#include <thread>
#include <utility>

// 派工与回调分开推进，测试可以在后台完成和窗口线程取回结果之间插入导航
namespace {
using Task = std::function<void()>;
std::deque<Task> workers, replies;
bool rejectWorker = false, rejectReply = false;

void RunWorkers() {
    while (!workers.empty()) {
        auto task = std::move(workers.front());
        workers.pop_front();
        std::thread(std::move(task)).join();
    }
}

void RunReplies() {
    while (!replies.empty()) {
        auto task = std::move(replies.front());
        replies.pop_front();
        task();
    }
}
}  // namespace

struct abort_callback {
    bool stopped = false;
    bool is_aborting() const { return stopped; }
    void abort() { stopped = true; }
};
using abort_callback_impl = abort_callback;
struct exception_aborted {};
struct album_art_data { using ptr = std::shared_ptr<album_art_data>; };
struct metadb_handle;
using metadb_handle_ptr = std::shared_ptr<metadb_handle>;

namespace fb2k {
abort_callback noAbort;
void inCpuWorkerThread(Task task) {
    if (std::exchange(rejectWorker, false)) throw std::bad_alloc();
    workers.push_back(std::move(task));
}
void inMainThread(Task task) {
    if (std::exchange(rejectReply, false)) throw std::bad_alloc();
    // SDK 把闭包复制到主线程回调对象，工作线程随后释放自己的副本
    replies.push_back(task);
}
}  // namespace fb2k

namespace pfc::stringcvt {
struct string_wide_from_utf8 {
    explicit string_wide_from_utf8(const char*) {}
    const wchar_t* get_ptr() const {
        ADD_FAILURE() << "封面测试只使用内存数据";
        return L"";
    }
};
}  // namespace pfc::stringcvt

#include "api/MediaReadQueue.h"

// 测试预编译头的空宏会消去异常参数，保留日志调用的实参求值
#undef LOG
static void LOG(const char*, const char* = nullptr) noexcept {}

#include "webview/ArtworkWorkerQueue.h"

namespace media::browse_artwork {
std::string UrlFor(const std::string& path) {
    return path == "online-cover" ? "https://example.invalid/cover.png" : "";
}
}  // namespace media::browse_artwork

namespace artwork_internal {
bool GetArtworkBinaryForPath(const std::string&, const std::string&, BinaryArtwork& out, abort_callback&) {
    out.bytes = {1, 2, 3};
    return true;
}
}  // namespace artwork_internal

namespace {
using namespace artwork_worker;

struct OwnerReference {
    DWORD owner = GetCurrentThreadId();
    std::atomic<int>& violations;
    explicit OwnerReference(std::atomic<int>& counter) : violations(counter) {}
    OwnerReference(const OwnerReference& ref) : owner(ref.owner), violations(ref.violations) { Check(); }
    ~OwnerReference() { Check(); }
    void Check() const {
        if (GetCurrentThreadId() != owner) ++violations;
    }
};

WorkItem Request(uint64_t id, uint64_t nav, std::string path) {
    WorkItem item;
    item.requestId = id;
    item.navGen = nav;
    item.hostGen = 1;
    item.flightKey = path;
    item.pathUtf8 = std::move(path);
    item.abort = std::make_shared<abort_callback_impl>();
    item.authorize = [](const WorkItem&, abort_callback&) { return Access::Allowed; };
    return item;
}

TEST(MediaWorkerQueues, ArtworkCompletionReferencesStayOnTheWindowThread) {
    std::atomic<int> violations{0};
    std::vector<int> codes;
    {
        ArtworkWorkerQueue queue;
        const auto complete = [ref = OwnerReference(violations), &codes](const ArtworkResult& result) {
            ref.Check();
            codes.push_back(result.statusCode);
        };
        EXPECT_TRUE(queue.Submit(Request(1, 1, "cover"), complete));
        EXPECT_TRUE(queue.Submit(Request(2, 1, "cover"), complete));
        RunWorkers();
        queue.CancelStale(2, 1);
        EXPECT_TRUE(queue.Submit(Request(3, 2, "cover"), complete));
        RunReplies();
        EXPECT_EQ(codes, std::vector<int>({503, 503}));
        RunWorkers();
        RunReplies();
        EXPECT_EQ(codes, std::vector<int>({503, 503, 200}));
    }
    EXPECT_EQ(violations.load(), 0);
}

TEST(MediaWorkerQueues, ArtworkDispatchFailuresNeverStrandTheNextRequest) {
    std::vector<int> codes;
    ArtworkWorkerQueue queue;
    const auto complete = [&](const ArtworkResult& result) { codes.push_back(result.statusCode); };
    rejectWorker = true;
    EXPECT_FALSE(queue.Submit(Request(1, 1, "cover"), complete));
    EXPECT_TRUE(queue.Submit(Request(2, 1, "https://example.invalid/slow"), complete));
    rejectWorker = true;
    EXPECT_TRUE(queue.Submit(Request(3, 1, "cover"), complete));
    RunWorkers();
    RunReplies();
    rejectReply = true;
    EXPECT_TRUE(queue.Submit(Request(4, 1, "reply"), complete));
    RunWorkers();
    RunReplies();
    EXPECT_TRUE(queue.Submit(Request(5, 1, "https://example.invalid/slow"), complete));
    RunWorkers();
    RunReplies();
    EXPECT_EQ(codes, std::vector<int>({500, 200, 500, 200}));
}

TEST(MediaWorkerQueues, ALocalTrackWithAnOnlineCoverDoesNotHoldUpLocalCovers) {
    std::vector<int> order;
    ArtworkWorkerQueue queue;
    const auto record = [&](int id) { return [&order, id](const ArtworkResult&) { order.push_back(id); }; };
    EXPECT_TRUE(queue.Submit(Request(1, 1, "online-cover"), record(1)));
    EXPECT_TRUE(queue.Submit(Request(2, 1, "cover"), record(2)));
    RunWorkers();
    RunReplies();
    EXPECT_EQ(order, std::vector<int>({2, 1}));
}

TEST(MediaWorkerQueues, WithoutASourceFingerprintTheEtagFollowsThePicture) {
    std::vector<ArtworkResult> results;
    ArtworkWorkerQueue queue;
    const auto collect = [&](const ArtworkResult& result) { results.push_back(result); };
    EXPECT_TRUE(queue.Submit(Request(1, 1, "cover"), collect));
    RunWorkers();
    RunReplies();
    ASSERT_EQ(results.size(), 1u);
    EXPECT_FALSE(results[0].etag.empty());
    EXPECT_FALSE(results[0].is304);

    auto revalidate = Request(2, 1, "cover");
    revalidate.ifNoneMatchEtag = results[0].etag;
    EXPECT_TRUE(queue.Submit(std::move(revalidate), collect));
    auto changed = Request(3, 1, "other");
    changed.ifNoneMatchEtag = "\"older picture\"";
    EXPECT_TRUE(queue.Submit(std::move(changed), collect));
    RunWorkers();
    RunReplies();
    ASSERT_EQ(results.size(), 3u);
    EXPECT_TRUE(results[1].is304);
    EXPECT_FALSE(results[2].is304);
}

TEST(MediaWorkerQueues, FailedDispatchNeitherReplaysRejectedWorkNorDropsSlowReads) {
    api::MediaReadQueue queue;
    std::vector<int> completed;
    rejectWorker = true;
    EXPECT_THROW(queue.Add([&] { completed.push_back(0); }), std::bad_alloc);
    queue.Add([&] { completed.push_back(1); }, {"https://example.invalid/slow"});
    rejectWorker = true;
    queue.Add([&] { completed.push_back(2); });
    RunWorkers();
    EXPECT_EQ(completed, std::vector<int>({1, 2}));
}
}  // namespace
