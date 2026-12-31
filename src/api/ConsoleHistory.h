#pragma once

#include "api/generated/ConsoleSchema.h"

#include <ctime>
#include <deque>
#include <string_view>
#include <utility>

namespace api::console {

// 控制台时间是本地时间。前缀格式不明时保留整行，避免误删正文
inline ConsoleLine ParseLine(std::string_view value) {
    constexpr std::string_view pattern = "0000-00-00 00:00:00.000 ";
    if (value.size() < pattern.size()) return {0, {}, std::string(value)};
    for (size_t i = 0; i < pattern.size(); ++i) {
        if (pattern[i] == '0' ? value[i] < '0' || value[i] > '9' : value[i] != pattern[i]) {
            return {0, {}, std::string(value)};
        }
    }

    auto digits = [&](size_t pos, size_t count = 2) {
        int result = 0;
        for (size_t i = 0; i < count; ++i) result = result * 10 + (value[pos + i] - '0');
        return result;
    };
    std::tm local{};
    local.tm_year = digits(0, 4) - 1900;
    local.tm_mon = digits(5) - 1;
    local.tm_mday = digits(8);
    local.tm_hour = digits(11);
    local.tm_min = digits(14);
    local.tm_sec = digits(17);
    local.tm_isdst = -1;
    auto normalized = local;
    const auto seconds = std::mktime(&normalized);
    ConsoleLine line{0, {}, std::string(value.substr(pattern.size()))};
    // mktime 会把 2 月 30 日等无效日期自动进位
    if (seconds != -1 && normalized.tm_year == local.tm_year && normalized.tm_mon == local.tm_mon &&
        normalized.tm_mday == local.tm_mday && normalized.tm_hour == local.tm_hour &&
        normalized.tm_min == local.tm_min && normalized.tm_sec == local.tm_sec) {
        line.timestamp = static_cast<std::int64_t>(seconds) * 1000 + digits(20, 3);
    }
    return line;
}

class ConsoleHistory {
public:
    void Clear() { saved_.clear(); }

    // 初始快照与刷新时的存量行只供读取
    void Save(ConsoleLine line) {
        line.seq = ++lastSeq_;
        saved_.push_back(std::move(line));
        if (saved_.size() > 1000) saved_.pop_front();
    }

    void Append(ConsoleLine line) {
        Save(std::move(line));
        if (!read_) return;
        // 突发写入可能在计时器触发前就挤掉最早的保存行
        if (pending_.empty() || pending_.back().lines.size() == 200) pending_.emplace_back();
        pending_.back().lines.push_back(saved_.back());
    }

    ReadResult Read(std::int64_t after = 0) {
        read_ = true;
        ReadResult result;
        result.lastSeq = lastSeq_;
        for (const auto& line : saved_) {
            if (line.seq > after || after > lastSeq_) result.lines.push_back(line);
        }
        return result;
    }

    bool HasPending() const { return !pending_.empty(); }
    std::vector<LinesPayload> TakeBatches() { return std::exchange(pending_, {}); }

private:
    std::int64_t lastSeq_ = 0;
    bool read_ = false;
    std::deque<ConsoleLine> saved_;
    std::vector<LinesPayload> pending_;
};

}  // namespace api::console
