#pragma once

#include <cstddef>
#include <cstdint>
#include <optional>

namespace fb2k_dnd {

constexpr std::size_t kHoverMaxItems = 256;
constexpr std::size_t kHoverMaxPathBytes = 4096;
constexpr std::size_t kHoverMaxBytes = 65536;

enum class HoverFileKind { Unknown, File, Directory };
enum class HoverCategory { Unknown, Media, Playlist, Archive, Image, Directory };

struct HoverFormats {
    bool media = false, playlist = false, archive = false, image = false;
};

inline HoverCategory ClassifyHoverItem(HoverFileKind kind, const HoverFormats& formats) {
    if (kind == HoverFileKind::Directory) return HoverCategory::Directory;
    if (kind != HoverFileKind::File) return HoverCategory::Unknown;
    if (formats.playlist) return HoverCategory::Playlist;
    if (formats.archive) return HoverCategory::Archive;
    if (formats.media) return HoverCategory::Media;
    if (formats.image) return HoverCategory::Image;
    return HoverCategory::Unknown;
}

inline bool HoverSummaryExpired(std::int64_t started, std::optional<std::int64_t> ended, std::int64_t now) {
    const auto since = ended.value_or(started);
    return (ended && (*ended < started || *ended - started > 300000)) ||
        now < since || now - since > (ended ? 60000 : 300000);
}

} // namespace fb2k_dnd
