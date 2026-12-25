#include "pch.h"
#include "webview/dnd/DndPlaylistVersions.h"
#include <algorithm>
#include <limits>
#include <stdexcept>

namespace fb2k_dnd {
std::string DndPlaylistVersions::Next() {
    if (processId_.empty() || sequence_ == (std::numeric_limits<std::uint64_t>::max)()) {
        throw std::overflow_error("Playlist version unavailable");
    }
    return processId_ + ":" + std::to_string(++sequence_);
}
PlaylistVersion DndPlaylistVersions::Observe(const std::string& guid, std::size_t index) {
    const auto found = entries_.find(guid);
    if (found != entries_.end() && found->second.index == index) return found->second;
    auto entry = PlaylistVersion{index, Next()};
    entries_[guid] = entry;
    return entry;
}
std::optional<PlaylistVersion> DndPlaylistVersions::Find(const std::string& guid) const {
    const auto found = entries_.find(guid);
    if (found == entries_.end()) return std::nullopt;
    return found->second;
}
void DndPlaylistVersions::ContentChanged(std::size_t index) {
    for (auto& [guid, entry] : entries_) {
        if (entry.index == index) entry.value = Next();
    }
}
void DndPlaylistVersions::Created(std::size_t index) {
    for (auto& [guid, entry] : entries_) if (entry.index >= index) ++entry.index;
}
void DndPlaylistVersions::Removed(const std::vector<bool>& mask) {
    for (auto it = entries_.begin(); it != entries_.end();) {
        const auto index = it->second.index;
        if (index >= mask.size() || mask[index]) { it = entries_.erase(it); continue; }
        std::size_t removed = 0;
        for (std::size_t i = 0; i < index; ++i) if (mask[i]) ++removed;
        it->second.index -= removed;
        ++it;
    }
}
void DndPlaylistVersions::Reordered(const std::vector<std::size_t>& order) {
    for (auto it = entries_.begin(); it != entries_.end();) {
        const auto found = std::find(order.begin(), order.end(), it->second.index);
        if (found == order.end()) { it = entries_.erase(it); continue; }
        it->second.index = static_cast<std::size_t>(found - order.begin());
        ++it;
    }
}
} // namespace fb2k_dnd
