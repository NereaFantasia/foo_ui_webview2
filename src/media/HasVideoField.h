#pragma once
// 标题格式字段 %webview_has_video% 的纯数据部分：候选文件判定与持久记录的编码
// 服务注册与后台解析在 HasVideoField.cpp

#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <string_view>

namespace media::has_video {

// 只解析这几种扩展名的文件，它们是 InspectContainer 能识别的视频容器。m4a、mka 按惯例只装音频，不解析。
// 其余文件不读取，字段为空
inline bool IsCandidatePath(std::string_view path) {
    const auto slash = path.find_last_of("\\/");
    const auto name = slash == std::string_view::npos ? path : path.substr(slash + 1);
    const auto dot = name.rfind('.');
    if (dot == std::string_view::npos) return false;
    const auto ext = name.substr(dot + 1);
    if (ext.size() > 4) return false;
    char lower[4] = {};
    for (std::size_t i = 0; i < ext.size(); ++i) {
        const char c = ext[i];
        lower[i] = (c >= 'A' && c <= 'Z') ? static_cast<char>(c - 'A' + 'a') : c;
    }
    const std::string_view e(lower, ext.size());
    return e == "mp4" || e == "m4v" || e == "mov" || e == "mkv" || e == "webm";
}

// 解析结果连同解析时 metadb 记下的文件大小与修改时间一起保存；两者与当前值不同时重新解析
struct Record {
    bool hasVideo = false;
    std::uint64_t size = 0;
    std::uint64_t timestamp = 0;
};

constexpr std::uint8_t kRecordVersion = 1;
constexpr std::size_t kRecordBytes = 18;

// 版本 1 字节、hasVideo 1 字节、大小与时间戳各 8 字节小端
inline std::array<std::uint8_t, kRecordBytes> Encode(const Record& record) {
    std::array<std::uint8_t, kRecordBytes> out{};
    out[0] = kRecordVersion;
    out[1] = record.hasVideo ? 1 : 0;
    for (std::size_t i = 0; i < 8; ++i) {
        out[2 + i] = static_cast<std::uint8_t>(record.size >> (8 * i));
        out[10 + i] = static_cast<std::uint8_t>(record.timestamp >> (8 * i));
    }
    return out;
}

// 长度或版本不符时返回 nullopt，按没有记录处理
inline std::optional<Record> Decode(const std::uint8_t* data, std::size_t size) {
    if (data == nullptr || size != kRecordBytes || data[0] != kRecordVersion) return std::nullopt;
    Record record;
    record.hasVideo = data[1] != 0;
    for (std::size_t i = 0; i < 8; ++i) {
        record.size |= static_cast<std::uint64_t>(data[2 + i]) << (8 * i);
        record.timestamp |= static_cast<std::uint64_t>(data[10 + i]) << (8 * i);
    }
    return record;
}

}  // namespace media::has_video
