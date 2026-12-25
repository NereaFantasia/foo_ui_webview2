#pragma once

#include "media/ContainerInfo.h"

#include <algorithm>
#include <bit>
#include <cmath>
#include <cstdio>
#include <limits>
#include <span>
#include <utility>

namespace media::detail {

using Bytes = std::vector<std::uint8_t>;
using View = std::span<const std::uint8_t>;

inline void Require(bool condition, const char* message) {
    if (!condition) throw ContainerError(message);
}

inline std::uint64_t Unsigned(View data, std::size_t offset, std::size_t length) {
    Require(length <= 8 && offset <= data.size() && length <= data.size() - offset, "Truncated metadata field");
    std::uint64_t result = 0;
    for (std::size_t i = 0; i < length; ++i) result = (result << 8) | data[offset + i];
    return result;
}

inline std::string String(View data) {
    std::string result(data.begin(), data.end());
    while (!result.empty() && result.back() == '\0') result.pop_back();
    return result;
}

inline double Float(View data) {
    Require(data.size() == 4 || data.size() == 8, "Invalid floating point metadata width");
    const auto value = Unsigned(data, 0, data.size());
    const double result = data.size() == 4 ? static_cast<double>(std::bit_cast<float>(static_cast<std::uint32_t>(value)))
                                         : std::bit_cast<double>(value);
    Require(std::isfinite(result), "Non-finite metadata value");
    return result;
}

inline std::int64_t SignedSize(std::uint64_t value) {
    Require(value <= static_cast<std::uint64_t>(std::numeric_limits<std::int64_t>::max()), "Metadata integer is out of range");
    return static_cast<std::int64_t>(value);
}

inline bool IsUtf8(std::string_view text) {
    for (std::size_t i = 0; i < text.size();) {
        const auto lead = static_cast<std::uint8_t>(text[i]);
        std::size_t length = 1;
        std::uint32_t minimum = 0;
        std::uint32_t code = lead;
        if (lead >= 0xc2 && lead <= 0xdf) { length = 2; minimum = 0x80; code = lead & 0x1f; }
        else if (lead >= 0xe0 && lead <= 0xef) { length = 3; minimum = 0x800; code = lead & 0x0f; }
        else if (lead >= 0xf0 && lead <= 0xf4) { length = 4; minimum = 0x10000; code = lead & 0x07; }
        else if (lead >= 0x80) return false;
        if (length > text.size() - i) return false;
        for (std::size_t k = 1; k < length; ++k) {
            const auto next = static_cast<std::uint8_t>(text[i + k]);
            if ((next & 0xc0) != 0x80) return false;
            code = (code << 6) | (next & 0x3f);
        }
        if (code < minimum || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return false;
        i += length;
    }
    return true;
}

// 容器里的文本不保证是 UTF-8；回包序列化遇到非法字节会让整个调用失败，可选字段遇到就省略。
inline std::optional<std::string> OptionalText(std::string text) {
    if (text.empty() || !IsUtf8(text)) return std::nullopt;
    return text;
}

// 未配对的代理项按非法文本处理，由调用方省略该字段。
inline std::string Utf16ToUtf8(View data, bool bigEndian) {
    std::string out;
    for (std::size_t i = 0; i + 1 < data.size(); i += 2) {
        auto unit = [&data, bigEndian](std::size_t at) {
            return static_cast<std::uint32_t>(bigEndian ? (data[at] << 8) | data[at + 1] : (data[at + 1] << 8) | data[at]);
        };
        std::uint32_t code = unit(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 3 < data.size() && unit(i + 2) >= 0xdc00 && unit(i + 2) <= 0xdfff) {
            code = 0x10000 + ((code - 0xd800) << 10) + (unit(i + 2) - 0xdc00);
            i += 2;
        } else if (code >= 0xd800 && code <= 0xdfff) {
            return {};
        }
        if (code < 0x80) out.push_back(static_cast<char>(code));
        else if (code < 0x800) { out.push_back(static_cast<char>(0xc0 | (code >> 6))); out.push_back(static_cast<char>(0x80 | (code & 0x3f))); }
        else if (code < 0x10000) {
            out.push_back(static_cast<char>(0xe0 | (code >> 12)));
            out.push_back(static_cast<char>(0x80 | ((code >> 6) & 0x3f)));
            out.push_back(static_cast<char>(0x80 | (code & 0x3f)));
        } else {
            out.push_back(static_cast<char>(0xf0 | (code >> 18)));
            out.push_back(static_cast<char>(0x80 | ((code >> 12) & 0x3f)));
            out.push_back(static_cast<char>(0x80 | ((code >> 6) & 0x3f)));
            out.push_back(static_cast<char>(0x80 | (code & 0x3f)));
        }
    }
    return out;
}

using Chapters = std::vector<api::media::ContainerChapter>;

// 没声明终点的章节取同一套版本里下一章的起点，最后一章取容器时长；只接受晚于起点的值。
inline void FillChapterEnds(Chapters& chapters, std::optional<double> duration) {
    for (std::size_t i = 0; i < chapters.size(); ++i) {
        auto& chapter = chapters[i];
        if (chapter.end.has_value()) continue;
        if (i + 1 < chapters.size() && chapters[i + 1].edition == chapter.edition) {
            if (chapters[i + 1].start > chapter.start) chapter.end = chapters[i + 1].start;
        } else if (duration.has_value() && *duration > chapter.start) chapter.end = duration;
    }
}

// 章节结构损坏或用尽预算只省略章节，轨道照常返回；文件读取错误不是结构问题，照常抛出。
template<class Parse>
std::optional<Chapters> TryChapters(Parse parse) {
    try {
        return parse();
    } catch (const ContainerError&) {
        return std::nullopt;
    }
}

// 两种容器共用同一资源预算。跳过媒体正文仍计元素数，防止小元素或深层嵌套耗尽 CPU。
// 字幕提取要遍历整个文件的块，使用更大的读取量与元素数上限
class Reader {
public:
    static constexpr std::size_t kMaxRead = 16 * 1024 * 1024;
    static constexpr std::size_t kReadBudget = 32 * 1024 * 1024;
    static constexpr std::size_t kMetadataLimit = 1024 * 1024;
    static constexpr std::size_t kEntryLimit = 1024;
    static constexpr std::size_t kElementLimit = 100000;

    Reader(std::uint64_t size, ContainerRead read, std::size_t readBudget = kReadBudget, std::size_t elementLimit = kElementLimit)
        : size_(size), read_(std::move(read)), readBudget_(readBudget), elementLimit_(elementLimit) {}
    std::uint64_t Size() const { return size_; }

    Bytes Read(std::uint64_t offset, std::size_t count) {
        Require(offset <= size_ && count <= size_ - offset, "Metadata read escapes file bounds");
        Require(count <= kMaxRead && count <= readBudget_ - bytesRead_, "Container read budget exceeded");
        // 重复读取也计入预算；预算限制解析工作的总读取量，不是文件中互不重叠的区间总长。
        bytesRead_ += count;
        if (count == 0) return {};
        auto bytes = read_(offset, count);
        Require(bytes.size() == count, "Short container read");
        return bytes;
    }

    Bytes Metadata(std::uint64_t offset, std::uint64_t count) {
        Require(count <= kMetadataLimit, "Container metadata field exceeds size limit");
        return Read(offset, static_cast<std::size_t>(count));
    }

    void Element(unsigned depth) {
        Require(depth <= 32, "Container nesting limit exceeded");
        Require(++elements_ <= elementLimit_, "Container element limit exceeded");
    }

private:
    std::uint64_t size_;
    ContainerRead read_;
    std::size_t readBudget_;
    std::size_t elementLimit_;
    std::size_t bytesRead_ = 0;
    std::size_t elements_ = 0;
};

api::media::GetContainerInfoResult ReadMp4(Reader& reader);
api::media::GetContainerInfoResult ReadMatroska(Reader& reader);
SubtitleTracks ReadMp4Subtitles(Reader& reader, std::string_view trackId);
SubtitleTracks ReadMatroskaSubtitles(Reader& reader, std::string_view trackId);
api::media::GetKeyframesResult ReadMp4Keyframes(Reader& reader, std::string_view trackId);
api::media::GetKeyframesResult ReadMatroskaKeyframes(Reader& reader, std::string_view trackId);

inline constexpr std::size_t kKeyframeLimit = 20000;

// 按显示时间排序。超过上限时把首尾之间的时长等分成 kKeyframeLimit 份，每份只留最早的一个
inline void FinishKeyframes(std::vector<api::media::VideoKeyframe>& keyframes) {
    std::ranges::stable_sort(keyframes, {}, &api::media::VideoKeyframe::time);
    if (keyframes.size() <= kKeyframeLimit) return;
    const double first = keyframes.front().time;
    const double span = keyframes.back().time - first;
    std::vector<api::media::VideoKeyframe> kept;
    std::size_t share = SIZE_MAX;
    for (const auto& frame : keyframes) {
        const auto index = span > 0 ? std::min(kKeyframeLimit - 1, static_cast<std::size_t>((frame.time - first) / span * kKeyframeLimit)) : 0;
        if (index == share) continue;
        share = index;
        kept.push_back(frame);
    }
    keyframes = std::move(kept);
}

struct SubtitleCue {
    double start = 0;
    std::optional<double> end;
    std::string text;
};

inline constexpr std::size_t kSubtitleTextLimit = 16 * 1024 * 1024;
inline constexpr std::size_t kSubtitleEntryLimit = 1000000;

// 秒数按 fractionDigits 位小数取整后写成「时:分:秒」加小数，hourDigits 为小时的最少位数
inline std::string SubtitleTime(double seconds, unsigned fractionDigits, char separator, unsigned hourDigits) {
    const std::uint64_t unit = fractionDigits == 3 ? 1000 : 100;
    const auto total = static_cast<std::uint64_t>(std::llround(std::max(0.0, seconds) * static_cast<double>(unit)));
    const auto fraction = total % unit, whole = total / unit;
    char buffer[48];
    std::snprintf(buffer, sizeof buffer, "%0*llu:%02llu:%02llu%c%0*llu", static_cast<int>(hourDigits),
        static_cast<unsigned long long>(whole / 3600), static_cast<unsigned long long>(whole / 60 % 60),
        static_cast<unsigned long long>(whole % 60), separator, static_cast<int>(fractionDigits), static_cast<unsigned long long>(fraction));
    return buffer;
}

// 按起点排序；没有终点的条目结束于下一条的起点，最后一条结束于自身起点
inline void SortCues(std::vector<SubtitleCue>& cues) {
    std::ranges::stable_sort(cues, {}, &SubtitleCue::start);
    for (std::size_t i = 0; i < cues.size(); ++i) {
        if (!cues[i].end) cues[i].end = i + 1 < cues.size() ? cues[i + 1].start : cues[i].start;
    }
}

inline void AppendSubtitle(std::string& out, std::string_view text) {
    Require(text.size() <= kSubtitleTextLimit - out.size(), "Subtitle text exceeds 16 MiB");
    out.append(text);
}

// 条目文本去掉首尾换行，按 SRT 或 WebVTT 的块格式拼接
inline std::string WriteCues(std::vector<SubtitleCue> cues, bool vtt, std::string_view header) {
    SortCues(cues);
    std::string out;
    if (vtt) {
        AppendSubtitle(out, header);
        AppendSubtitle(out, "\n\n");
    }
    std::size_t index = 0;
    for (const auto& cue : cues) {
        const auto first = cue.text.find_first_not_of("\r\n");
        if (first == std::string::npos) continue;
        const auto text = std::string_view(cue.text).substr(first, cue.text.find_last_not_of("\r\n") - first + 1);
        std::string block = vtt ? std::string() : std::to_string(++index) + "\n";
        block += SubtitleTime(cue.start, 3, vtt ? '.' : ',', 2) + " --> " + SubtitleTime(*cue.end, 3, vtt ? '.' : ',', 2) + "\n";
        block.append(text);
        block += "\n\n";
        AppendSubtitle(out, block);
    }
    return out;
}

} // namespace media::detail
