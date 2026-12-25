#pragma once

#include "api/generated/DndSchema.h"
#include "webview/dnd/DndHoverClassification.h"
#include "webview/dnd/DndResolveRegistry.h"
#include <atomic>
#include <memory>
#include <set>

struct IDataObject;

namespace fb2k_dnd {

struct HoverWorkSlot;
struct HdropReadInfo;

// Counts belong to an Enter snapshot and its exact document, including untrusted pages.
class DndHoverSummary : public std::enable_shared_from_this<DndHoverSummary> {
public:
    static std::shared_ptr<DndHoverSummary> FromPaths(ResolveOwner owner, const std::string& session,
        const std::vector<std::wstring>& paths, bool hasFileList, const HdropReadInfo* info = nullptr);
    static std::shared_ptr<DndHoverSummary> FromDataObject(ResolveOwner owner, const std::string& session,
        IDataObject* data);
    api::Result<api::dnd::GetHoverSummaryResult> Read(const ResolveOwner& owner, const std::string& session);
    void End(std::int64_t now);
    void Cancel() { cancelled_.store(true, std::memory_order_release); }
private:
    bool Alive() const;
    bool LifetimeValid() const;
    std::string Start();
    void ReadAttributes(const std::shared_ptr<HoverWorkSlot>& slot) noexcept;
    void ClassifyBatch(const std::shared_ptr<std::vector<HoverFileKind>>& kinds,
                       std::size_t offset, const std::shared_ptr<HoverWorkSlot>& slot);
    void Fail();
    void Unavailable(const char* reason);
    ResolveOwner owner_{};
    std::int64_t started_ = 0;
    std::atomic<std::int64_t> ended_{-1};
    std::atomic<bool> cancelled_{false};
    std::atomic<bool> deliveryFailed_{false};
    bool startedWork_ = false;
    api::dnd::GetHoverSummaryResult result_;
    api::dnd::DndHoverCounts counts_;
    std::vector<std::wstring> paths_;
    std::vector<std::string> utf8_;
    std::set<std::string> playlists_, archives_, images_;
};

} // namespace fb2k_dnd
