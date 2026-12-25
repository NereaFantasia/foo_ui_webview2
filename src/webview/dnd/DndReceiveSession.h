#pragma once

#include "api/generated/DndSchema.h"
#include "webview/dnd/DndReceiveRegion.h"
#include "webview/dnd/DndResolveRegistry.h"
#include "webview/dnd/DragSourceMarker.h"
#include <memory>
#include <oleidl.h>

namespace fb2k_dnd {

class DndHoverSummary;

struct ReceiveReply {
    api::dnd::ReceiveChangedPayload state;
    std::string error;
};

class DndReceiveSession {
public:
    explicit DndReceiveSession(HWND window) : window_(window) {}
    ReceiveReply Enable(const ResolveOwner& owner, bool enabled);
    ReceiveReply State(const ResolveOwner& owner);
    ReceiveReply Grant(const ResolveOwner& owner, const api::dnd::SetReceiveRegionParams& params);
    ReceiveReply Revoke(const ResolveOwner& owner, const api::dnd::RevokeReceiveRegionParams& params);
    bool Enabled() const { return enabled_ && !shutdown_; }
    std::shared_ptr<DndHoverSummary> HoverSummary() const;
    // false: the gesture stays with the page and its HTML5 handling.
    bool Enter(IDataObject* data, DWORD allowed, DragSource source) noexcept;
    DWORD Over(POINTL point, DWORD allowed) noexcept;
    DWORD Drop(IDataObject* data, POINTL point, DWORD allowed) noexcept;
    void Leave() noexcept;
    void Invalidate(const ResolveOwner& owner) noexcept;
    void Shutdown() noexcept;
private:
    struct Gesture;
    std::string Bind(const ResolveOwner& owner);
    bool Current(const std::shared_ptr<Gesture>& gesture) const;
    bool CheckView(const std::shared_ptr<Gesture>& gesture);
    void Poll(const std::shared_ptr<Gesture>& gesture);
    void Finish(const std::shared_ptr<Gesture>& gesture, const char* status, const char* error = "");
    api::dnd::ReceiveChangedPayload Snapshot() const;
    void Emit() noexcept;
    HWND window_;
    ResolveOwner owner_{};
    bool enabled_ = false, shutdown_ = false;
    std::shared_ptr<Gesture> gesture_;
};

std::shared_ptr<DndReceiveSession> FindReceiveSession(HWND window);

} // namespace fb2k_dnd
