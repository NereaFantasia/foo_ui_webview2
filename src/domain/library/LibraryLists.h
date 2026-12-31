#pragma once

#include "media/MediaTokens.h"

#include <algorithm>
#include <cstdint>
#include <functional>
#include <optional>
#include <string>
#include <unordered_map>
#include <utility>

namespace library_lists {

template <class Params>
bool HasOneSource(const Params& p) {
    return p.query.has_value() != p.directory.has_value();
}

// library.createList 创建、由宿主持有的曲目列表。只在主线程访问。
// 列表归发起调用的文档所有，不按时间过期；导航、宿主析构或同一文档的 LRU 淘汰时释放。
template <class Items>
class LibraryLists {
public:
    using TokenSource = std::function<std::string()>;
    static constexpr std::size_t kPerDocumentLimit = 16;

    explicit LibraryLists(TokenSource source, std::size_t perDocumentLimit = kPerDocumentLimit)
        : source_(std::move(source)), limit_(perDocumentLimit) {}

    // 签发不出令牌时为空。文档已持有上限份数时，先淘汰其中最久未用的一份。
    std::optional<std::string> Add(media::DocumentOwner owner, Items items) {
        if (limit_ == 0) return std::nullopt;
        std::string id;
        for (unsigned attempt = 0; attempt < 8 && id.empty(); ++attempt) {
            id = source_();
            if (!IsListId(id) || entries_.contains(id)) id.clear();
        }
        if (id.empty()) return std::nullopt;
        std::size_t count = 0;
        auto oldest = entries_.end();
        for (auto it = entries_.begin(); it != entries_.end(); ++it) {
            if (it->second.owner != owner) continue;
            ++count;
            if (oldest == entries_.end() || it->second.lastUse < oldest->second.lastUse) oldest = it;
        }
        if (count >= limit_) entries_.erase(oldest);
        entries_.try_emplace(id, Entry{owner, std::move(items), ++uses_});
        return id;
    }

    // 找到时记为最近使用。指针在下一次 Add、Release 或 InvalidateHost 之前有效。
    Items* Find(const std::string& id, media::DocumentOwner owner) {
        const auto found = entries_.find(id);
        if (found == entries_.end() || found->second.owner != owner) return nullptr;
        found->second.lastUse = ++uses_;
        return &found->second.items;
    }

    void Release(const std::string& id, media::DocumentOwner owner) {
        const auto found = entries_.find(id);
        if (found != entries_.end() && found->second.owner == owner) entries_.erase(found);
    }

    void InvalidateHost(std::uint64_t hostSerial) {
        std::erase_if(entries_, [hostSerial](const auto& pair) { return pair.second.owner.hostSerial == hostSerial; });
    }

private:
    struct Entry {
        media::DocumentOwner owner;
        Items items;
        std::uint64_t lastUse = 0;  // uses_ 的取值，越大越近
    };

    static bool IsListId(const std::string& id) {
        return id.size() == 32 && std::ranges::all_of(id, [](char c) {
            return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
        });
    }

    TokenSource source_;
    std::size_t limit_;
    std::uint64_t uses_ = 0;
    std::unordered_map<std::string, Entry> entries_;
};

}  // namespace library_lists
