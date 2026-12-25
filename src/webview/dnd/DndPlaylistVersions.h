#pragma once

#include <cstdint>
#include <map>
#include <optional>
#include <string>
#include <vector>

namespace fb2k_dnd {
struct PlaylistVersion {
    std::size_t index = 0;
    std::string value;
};

// Main-thread, callback-maintained identities. No SDK calls or playlist writes.
class DndPlaylistVersions {
public:
    explicit DndPlaylistVersions(std::string processId) : processId_(std::move(processId)) {}
    PlaylistVersion Observe(const std::string& guid, std::size_t index);
    std::optional<PlaylistVersion> Find(const std::string& guid) const;
    void ContentChanged(std::size_t index);
    void Created(std::size_t index);
    void Removed(const std::vector<bool>& mask);
    void Reordered(const std::vector<std::size_t>& order);
private:
    std::string Next();
    std::string processId_;
    std::uint64_t sequence_ = 0;
    std::map<std::string, PlaylistVersion> entries_;
};
} // namespace fb2k_dnd
