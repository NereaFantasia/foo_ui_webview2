#include "pch.h"
#include "compat/fb2k_types.h"
#include "api/ConsoleHistory.h"

namespace {

using api::console::ConsoleHistory;
using api::console::ParseLine;
using api::console::ToJson;

TEST(ConsoleHistory, EmptyAndFirstRead) {
    ConsoleHistory history;
    const auto empty = history.Read();
    EXPECT_TRUE(empty.lines.empty());
    EXPECT_EQ(empty.lastSeq, 0);
    EXPECT_FALSE(history.HasPending());

    history.Append({0, 123, "新行"});
    const auto read = history.Read();
    ASSERT_EQ(read.lines.size(), 1u);
    EXPECT_EQ(read.lastSeq, 1);
    const auto batches = history.TakeBatches();
    ASSERT_EQ(batches.size(), 1u);
    EXPECT_EQ(ToJson(batches.front())["lines"], ToJson(read)["lines"]);
}

TEST(ConsoleHistory, SnapshotAndWritesBeforeFirstReadAreNotBroadcast) {
    ConsoleHistory history;
    history.Save({0, 1, "启动"});
    history.Append({0, 2, "页面读取前"});
    EXPECT_FALSE(history.HasPending());
    const auto initial = history.Read();
    ASSERT_EQ(initial.lines.size(), 2u);
    EXPECT_EQ(initial.lines.front().seq, 1);
    EXPECT_EQ(initial.lines.back().seq, 2);
    EXPECT_TRUE(history.TakeBatches().empty());

    history.Append({0, 3, "页面读取后"});
    const auto next = history.Read(initial.lastSeq);
    ASSERT_EQ(next.lines.size(), 1u);
    EXPECT_EQ(next.lines.front().seq, 3);
    EXPECT_EQ(next.lines.front().text, "页面读取后");
    EXPECT_TRUE(history.Read(next.lastSeq).lines.empty());
    EXPECT_EQ(history.Read(next.lastSeq).lastSeq, 3);
    const auto batches = history.TakeBatches();
    ASSERT_EQ(batches.size(), 1u);
    ASSERT_EQ(batches.front().lines.size(), 1u);
    EXPECT_EQ(batches.front().lines.front().seq, 3);
}

TEST(ConsoleHistory, ClearPreservesSequenceAndRefreshDoesNotReplaySnapshot) {
    ConsoleHistory history;
    history.Append({0, {}, "清空前"});
    const auto before = history.Read();
    history.Clear();
    const auto cleared = history.Read();
    EXPECT_TRUE(cleared.lines.empty());
    EXPECT_EQ(cleared.lastSeq, before.lastSeq);
    history.Append({0, {}, "清空后"});
    const auto next = history.Read(before.lastSeq);
    ASSERT_EQ(next.lines.size(), 1u);
    EXPECT_EQ(next.lines.front().seq, before.lastSeq + 1);
    history.TakeBatches();
    history.Clear();
    history.Save({0, {}, "刷新"});
    EXPECT_EQ(history.Read().lastSeq, 3);
    EXPECT_FALSE(history.HasPending());
}

TEST(ConsoleHistory, EvictionAndAfterFromAnotherSession) {
    ConsoleHistory history;
    for (int i = 1; i <= 1200; ++i) history.Append({0, {}, std::to_string(i)});
    const auto all = history.Read();
    ASSERT_EQ(all.lines.size(), 1000u);
    EXPECT_EQ(all.lines.front().seq, 201);
    EXPECT_EQ(all.lastSeq, 1200);
    EXPECT_EQ(ToJson(history.Read(10)), ToJson(all));
    EXPECT_EQ(ToJson(history.Read(1201)), ToJson(all));
    const auto suffix = history.Read(537);
    ASSERT_EQ(suffix.lines.size(), 663u);
    for (int i = 0; i < 663; ++i) {
        EXPECT_EQ(suffix.lines[i].seq, 538 + i);
        EXPECT_EQ(suffix.lines[i].text, std::to_string(538 + i));
    }
}

TEST(ConsoleHistory, PendingBatchesOutliveEvictionAndDetachBeforeBroadcast) {
    ConsoleHistory history;
    history.Read();
    for (int i = 1; i <= 3001; ++i) history.Append({0, i, std::to_string(i)});
    const auto batches = history.TakeBatches();
    ASSERT_EQ(batches.size(), 16u);
    EXPECT_FALSE(history.HasPending());
    history.Append({0, {}, "发送时写入"});
    int seq = 0;
    for (const auto& batch : batches) {
        ASSERT_EQ(batch.lines.size(), seq < 3000 ? 200u : 1u);
        for (const auto& line : batch.lines) {
            ++seq;
            EXPECT_EQ(line.seq, seq);
            EXPECT_EQ(line.timestamp, seq);
            EXPECT_EQ(line.text, std::to_string(seq));
        }
    }
    EXPECT_EQ(seq, 3001);
    const auto next = history.TakeBatches();
    ASSERT_EQ(next.size(), 1u);
    ASSERT_EQ(next.front().lines.size(), 1u);
    EXPECT_EQ(next.front().lines.front().seq, 3002);
}

TEST(ConsoleHistory, LocalTimeKeepsMillisecondsAndLeadingSpaces) {
    const auto line = ParseLine("2026-12-29 12:21:42.369  测试");
    EXPECT_EQ(line.text, " 测试");
    ASSERT_TRUE(line.timestamp.has_value());
    EXPECT_EQ(*line.timestamp % 1000, 369);
    const auto seconds = static_cast<std::time_t>(*line.timestamp / 1000);
    std::tm local{};
    ASSERT_EQ(localtime_s(&local, &seconds), 0);
    char buffer[32]{};
    std::strftime(buffer, sizeof(buffer), "%Y-%m-%d %H:%M:%S", &local);
    EXPECT_STREQ(buffer, "2026-12-29 12:21:42");
}

TEST(ConsoleHistory, InvalidTimeOmitsTimestamp) {
    for (const auto* text : {"短行", "2026/12/29 12:21:42.369 格式不符", "2026-12-29 12:21:42.x00 非数字"}) {
        const auto line = ParseLine(text);
        EXPECT_EQ(line.text, text);
        EXPECT_FALSE(ToJson(line).contains("timestamp"));
    }
    const auto invalid = ParseLine("2026-02-30 12:21:42.369 日期无效");
    EXPECT_EQ(invalid.text, "日期无效");
    EXPECT_FALSE(invalid.timestamp.has_value());
}

TEST(ConsoleHistory, AfterMustBeANonnegativeInteger) {
    api::console::ReadParams params;
    std::string error;
    EXPECT_TRUE(FromJson(json{{"after", 0}}, params, error));
    EXPECT_FALSE(FromJson(json{{"after", -1}}, params, error));
    EXPECT_FALSE(FromJson(json{{"after", 1.5}}, params, error));
    EXPECT_FALSE(FromJson(json{{"after", "2"}}, params, error));
    EXPECT_FALSE(FromJson(json{{"limit", 1}}, params, error));
}

}  // namespace
