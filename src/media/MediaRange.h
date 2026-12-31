#pragma once

#include <algorithm>
#include <charconv>
#include <chrono>
#include <cstdint>
#include <optional>
#include <string_view>
#include <system_error>

namespace media {

inline constexpr std::uint64_t kMediaSegmentBytes = 2u * 1024u * 1024u;
// WebView2 投递响应时，宿主进程的内存峰值约为正文的十倍，32 位进程因此不加大分段
inline constexpr std::uint64_t kMaxMediaSegmentBytes = sizeof(void*) >= 8 ? 4 * kMediaSegmentBytes : kMediaSegmentBytes;
// 一段 2 MiB 耗时 50 ms 时约 40 MB/s，高于常见视频的码率，更快的来源不需要加大分段
inline constexpr std::chrono::milliseconds kSlowMediaSegment{50};

struct ByteRange {
    int status = 416;
    std::uint64_t offset = 0;
    std::uint64_t length = 0;
    bool openEnded = false;  // 请求形如 bytes=N-，没有指定结束位置
};

// 媒体元素收完一段才请求下一段，吞吐受每段的固定耗时限制。连续读取偏慢时加大分段，
// 摊薄这份耗时；跳读从 kMediaSegmentBytes 重新开始，首段不必多等
class SegmentPacer {
public:
    // 取出 offset 处一段的长度上限。同一位置只放大一次，并发的重复请求按 kMediaSegmentBytes 返回
    std::uint64_t Take(std::uint64_t offset) {
        if (next_ != offset) {
            bytes_ = kMediaSegmentBytes;
            fast_ = 0;
        }
        next_.reset();
        return bytes_;
    }
    void Complete(const ByteRange& served, std::chrono::steady_clock::duration elapsed) {
        next_ = served.offset + served.length;
        if (elapsed >= kSlowMediaSegment) {
            bytes_ = std::min(bytes_ * 2, kMaxMediaSegmentBytes);
            fast_ = 0;
        } else if (++fast_ >= kFastStreak) {
            bytes_ = kMediaSegmentBytes;
        }
    }

private:
    // 网络来源的耗时有波动，个别较快的分段不代表来源已经变快
    static constexpr unsigned kFastStreak = 8;
    std::optional<std::uint64_t> next_;
    std::uint64_t bytes_ = kMediaSegmentBytes;
    unsigned fast_ = 0;
};

inline bool ParseByteCount(std::string_view text, std::uint64_t& value) {
    if (text.empty()) return false;
    const auto result = std::from_chars(text.data(), text.data() + text.size(), value);
    return result.ec == std::errc{} && result.ptr == text.data() + text.size();
}

// 206 最多返回所请求范围的前 2 MiB，客户端可继续请求下一段。
// 无 Range 的成功响应必须是完整文件；大文件回 416，避免 fetch 把截断正文当作成功。
inline ByteRange SelectRange(std::string_view header, std::uint64_t size) {
    if (header.empty()) return size <= kMediaSegmentBytes ? ByteRange{200, 0, size} : ByteRange{};
    if (!header.starts_with("bytes=") || size == 0) return {};
    header.remove_prefix(6);
    const auto dash = header.find('-');
    if (dash == std::string_view::npos) return {};
    const auto first = header.substr(0, dash);
    const auto last = header.substr(dash + 1);
    std::uint64_t offset = 0;
    std::uint64_t end = size - 1;
    const bool openEnded = !first.empty() && last.empty();
    if (first.empty()) {
        std::uint64_t suffix = 0;
        if (!ParseByteCount(last, suffix) || suffix == 0) return {};
        offset = size - std::min(size, suffix);
    } else {
        if (!ParseByteCount(first, offset) || offset >= size) return {};
        if (!last.empty()) {
            if (!ParseByteCount(last, end) || end < offset) return {};
            end = std::min(end, size - 1);
        }
    }
    return {206, offset, std::min(end - offset + 1, kMediaSegmentBytes), openEnded};
}

}  // namespace media
