#include "pch.h"
#if __has_include("compat/fb2k_types.h")
#include "compat/fb2k_types.h"
#endif
#include "media/ContainerReader.h"

#include <algorithm>
#include <memory>

namespace media {

api::media::GetContainerInfoResult InspectContainer(std::uint64_t size, ContainerRead read) {
    detail::Reader reader(size, std::move(read));
    if (size < 4) return {};
    const auto magic = reader.Read(0, static_cast<std::size_t>(size < 8 ? size : 8));
    if (detail::Unsigned(magic, 0, 4) == 0x1a45dfa3) return detail::ReadMatroska(reader);
    if (magic.size() < 8) return {};
    const auto type = detail::String(detail::View(magic).subspan(4));
    if (type == "ftyp" || type == "moov" || type == "mdat" || type == "wide" || type == "free" || type == "skip") {
        return detail::ReadMp4(reader);
    }
    return {};
}

namespace {
constexpr std::size_t kWindow = 64 * 1024;

// 遍历块时逐个读几字节的元素头；不超过 64 KiB 的读取从同一个窗口取，减少文件读取次数
ContainerRead Windowed(std::uint64_t size, ContainerRead read) {
    struct Window { std::uint64_t start = 0; std::vector<std::uint8_t> data; };
    auto window = std::make_shared<Window>();
    return [size, read = std::move(read), window](std::uint64_t offset, std::size_t length) {
        if (length > kWindow) return read(offset, length);
        if (offset < window->start || offset - window->start > window->data.size() || length > window->data.size() - (offset - window->start)) {
            window->data = read(offset, static_cast<std::size_t>(std::min<std::uint64_t>(kWindow, size - offset)));
            window->start = offset;
        }
        const auto begin = window->data.begin() + static_cast<std::ptrdiff_t>(offset - window->start);
        return std::vector<std::uint8_t>(begin, begin + static_cast<std::ptrdiff_t>(length));
    };
}
}

SubtitleTracks ReadSubtitleTracks(std::uint64_t size, ContainerRead read, std::string_view trackId) {
    detail::Reader reader(size, Windowed(size, std::move(read)), 1024u * 1024 * 1024, 20000000);
    if (size >= 8) {
        const auto magic = reader.Read(0, 8);
        if (detail::Unsigned(magic, 0, 4) == 0x1a45dfa3) return detail::ReadMatroskaSubtitles(reader, trackId);
        const auto type = detail::String(detail::View(magic).subspan(4));
        if (type == "ftyp" || type == "moov" || type == "mdat" || type == "wide" || type == "free" || type == "skip") {
            return detail::ReadMp4Subtitles(reader, trackId);
        }
    }
    throw TrackUnavailable("Subtitle track not found", "NOT_FOUND");
}

api::media::GetKeyframesResult ReadKeyframes(std::uint64_t size, ContainerRead read, std::string_view trackId) {
    detail::Reader reader(size, Windowed(size, std::move(read)), 1024u * 1024 * 1024, 20000000);
    if (size >= 8) {
        const auto magic = reader.Read(0, 8);
        if (detail::Unsigned(magic, 0, 4) == 0x1a45dfa3) return detail::ReadMatroskaKeyframes(reader, trackId);
        const auto type = detail::String(detail::View(magic).subspan(4));
        if (type == "ftyp" || type == "moov" || type == "mdat" || type == "wide" || type == "free" || type == "skip") {
            return detail::ReadMp4Keyframes(reader, trackId);
        }
    }
    throw TrackUnavailable("Container is not supported", "NOT_SUPPORTED");
}

} // namespace media
