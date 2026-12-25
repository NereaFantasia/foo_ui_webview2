#pragma once

#include "api/generated/MediaSchema.h"

#include <cstddef>
#include <cstdint>
#include <functional>
#include <map>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

namespace media {

// offset 为文件起点后的字节偏移；回调须读满指定长度或抛异常，解析器不接受短读。
using ContainerRead = std::function<std::vector<std::uint8_t>(std::uint64_t, std::size_t)>;

class ContainerError : public std::runtime_error {
public:
    using std::runtime_error::runtime_error;
};

// 同步解析整份容器的元数据，不解码媒体；调用方负责后台调度和文件身份复查。
// 未识别返回 recognized:false；读取错误直接传播，已识别结构损坏或超预算抛 ContainerError。
api::media::GetContainerInfoResult InspectContainer(std::uint64_t size, ContainerRead read);

// 请求的轨道取不出字幕或关键帧。code 是应答的错误码：轨道不存在或类别不符为 NOT_FOUND，容器、编码或压缩方式不支持为 NOT_SUPPORTED
class TrackUnavailable : public std::runtime_error {
public:
    TrackUnavailable(const char* message, const char* code) : std::runtime_error(message), code(code) {}
    const char* code;
};

// 按轨道 id 索引的字幕文件
using SubtitleTracks = std::map<std::string, api::media::ReadSubtitleTrackResult, std::less<>>;

// 同步读出 trackId 所在文件中全部可提取的文本字幕轨，结果一定含 trackId。Matroska 要遍历整个文件的块。
// trackId 取不出时抛 TrackUnavailable；结构损坏或超出上限抛 ContainerError；读取错误直接传播
SubtitleTracks ReadSubtitleTracks(std::uint64_t size, ContainerRead read, std::string_view trackId);

// 同步读出一条视频轨的关键帧索引，trackId 为空时取第一条视频轨。没有 Cues 的 Matroska 要遍历整个文件的块。
// 取不出时抛 TrackUnavailable；结构损坏或超出上限抛 ContainerError；读取错误直接传播
api::media::GetKeyframesResult ReadKeyframes(std::uint64_t size, ContainerRead read, std::string_view trackId);

} // namespace media
