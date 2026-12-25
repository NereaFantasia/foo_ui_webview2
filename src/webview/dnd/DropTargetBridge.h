// DropTargetBridge.h - the IDropTarget we register on the host window.
#pragma once

#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <vector>

#include <oleidl.h>
#include <nlohmann/json.hpp>

#include "webview/dnd/DragOverThrottle.h"
#include "webview/dnd/DragSession.h"
#include "webview/dnd/IDropTargetDelegate.h"
#include "webview/dnd/NativeFileDropSink.h"

// Generated from src/api/schema/dnd.ts; declared here so this header does not pull the
// generated one into every file that includes it.
namespace api::dnd {
struct CapabilitiesChangedPayload;
struct DragCompletedPayload;
struct DragEndedPayload;
}  // namespace api::dnd

namespace fb2k_dnd {

class DndReceiveSession;
class DndHoverSummary;

// Reads CF_HDROP for the path side channel, then forwards the very same
// IDataObject downstream so the page still gets standard HTML5 drag events.
//
// The IDataObject handed to these callbacks is borrowed: it is used only for
// the duration of the call, never Release()d, and DragFinish is never called
// (that is for WM_DROPFILES HDROPs).
class DropTargetBridge : public IDropTarget {
public:
    // Emits dnd:* events for this window only. Never broadcast: paths are
    // sensitive and other windows must not observe this drag.
    using EventSink = std::function<void(const char* event, const nlohmann::json&)>;

    DropTargetBridge(HWND target, std::unique_ptr<IDropTargetDelegate> delegate,
                     EventSink sink, HWND ownerWindow = nullptr);

    // Stops forwarding and event emission. Called before teardown so a drag
    // in flight cannot reach a half-destroyed WebView.
    void BeginShutdown();

    // Puts back whatever the delegate displaced to make room for this bridge, so
    // the window is never left without the drop target it started with. A no-op
    // unless the delegate chains. Only valid once this bridge's own registration
    // has been revoked, since the window can hold only one drop target.
    void RestoreDisplacedTarget();

    // Whether the page may see real filesystem paths. When false, dnd:enter and
    // dnd:drop report empty paths and resolvedPaths arrays while hasFiles stays
    // accurate, since that flag reveals nothing about the filesystem. A
    // shortcut target is a real path too, so it passes the same gate. Sessions
    // keep the real paths so the gate can reopen on navigation without losing
    // the drag.
    void SetPathsAllowed(bool allowed) { pathsAllowed_ = allowed; }
    bool PathsAllowed() const { return pathsAllowed_; }

    // Reports a capability change to this window. Exposed so the registrar can
    // reach the same point-to-point sink the drag events use instead of keeping
    // a second one. Silent once shutdown has begun.
    void EmitCapabilitiesChanged(const api::dnd::CapabilitiesChangedPayload& payload) const;

    // Report a drag out of this window: EmitDragEnded that the host refused it,
    // EmitDragCompleted how a drag the host ran ended. Same sink and the same
    // shutdown rule as EmitCapabilitiesChanged.
    void EmitDragEnded(const api::dnd::DragEndedPayload& payload) const;
    void EmitDragCompleted(const api::dnd::DragCompletedPayload& payload) const;

    // See NativeFileDropSink.h. Cleared by BeginShutdown.
    void SetNativeFileSink(std::weak_ptr<NativeFileDropSink> sink) { nativeFileSink_ = std::move(sink); }

    DragSessionStore& Sessions() { return sessions_; }
    std::shared_ptr<DndReceiveSession> Receiver() const { return receiver_; }
    std::shared_ptr<DndHoverSummary> HoverSummary() const;

    // IUnknown
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) noexcept override;
    ULONG   STDMETHODCALLTYPE AddRef() noexcept override;
    ULONG   STDMETHODCALLTYPE Release() noexcept override;

    // IDropTarget. noexcept is load-bearing, not documentation: an exception
    // escaping here would unwind into OLE across the COM ABI, so each method
    // catches internally and reports DROPEFFECT_NONE with S_OK instead.
    HRESULT STDMETHODCALLTYPE DragEnter(IDataObject* data, DWORD keyState, POINTL pt,
                                        DWORD* effect) noexcept override;
    HRESULT STDMETHODCALLTYPE DragOver(DWORD keyState, POINTL pt,
                                       DWORD* effect) noexcept override;
    HRESULT STDMETHODCALLTYPE DragLeave() noexcept override;
    HRESULT STDMETHODCALLTYPE Drop(IDataObject* data, DWORD keyState, POINTL pt,
                                   DWORD* effect) noexcept override;

private:
    // Fills both coordinate spaces; each delegate picks the one it needs.
    DragPoint MakePoint(POINTL screen) const;

    // The paths array as the page is allowed to see it: the real list when the
    // origin gate is open, an empty array otherwise. Single choke point so no
    // event payload can bypass the gate.
    std::vector<std::string> VisiblePaths(const std::vector<std::wstring>& paths) const;

    // The shortcut-target array as the page is allowed to see it. Passes the
    // same gate as VisiblePaths, and answers with the same length, so a page can
    // pair the two by index in every case including a closed gate.
    std::vector<std::optional<std::string>> VisibleResolvedPaths(
        const std::vector<std::wstring>& paths,
        const std::vector<ResolvedTarget>& resolved) const;

    // Emits through sink_ if one was supplied, swallowing sink failures so a
    // faulty listener cannot break the drag.
    void Emit(const char* event, const nlohmann::json& payload) const;

    // Emits one declared dnd:* event through the overload above: the name comes
    // from the generated descriptor api::dnd::events::<Event> and the payload is
    // its generated struct. The sink is this window's own channel, which is why
    // the api::emit helpers, all of which address a bridge or a window id, are
    // not used here. Defined and instantiated in the .cpp only.
    template <class E>
    void Emit(const typename E::Payload& payload) const;

    // Whether the native file sink takes this gesture; calls OnEnter when it does.
    bool ClaimForNativeFileSink(IDataObject* data, DWORD allowedMask) const;
    // Hands the Drop-time list to the native file sink. Returns the effect to report.
    DWORD DropOnNativeFileSink(IDataObject* data, DWORD allowedMask) const noexcept;

    // Ends this gesture locally and returns the session id it held. The flag and
    // the id must move together, or Query answers for a gesture already over.
    std::string ClearActiveDrag() noexcept;

    LONG refCount_ = 1;
    HWND target_ = nullptr;
    HWND ownerWindow_ = nullptr;
    std::unique_ptr<IDropTargetDelegate> delegate_;
    EventSink sink_;
    DragSessionStore sessions_;
    std::string activeSessionId_;
    bool enterForwarded_ = false;
    bool shuttingDown_ = false;
    bool pathsAllowed_ = false;
    std::shared_ptr<DndReceiveSession> receiver_;
    bool nativeReceiveOwned_ = false;
    std::weak_ptr<NativeFileDropSink> nativeFileSink_;
    bool nativeFileOwned_ = false;
    std::shared_ptr<DndHoverSummary> hover_;

    // Which DragOver calls reach the WebView (DragOverThrottle.h); reset by
    // DragEnter.
    DragOverForwardState overForward_;
    // Whether the WebView has answered this drag with an effect at least once,
    // for RendererHasAnswered; reset by DragEnter.
    bool sawRendererEffect_ = false;

    // DragOver statistics for the dnd trace (DndTrace.h), reset by DragEnter.
    // A drag makes hundreds of DragOver calls, so the trace writes a line only
    // when the answer changes or one call is slow, and sums up at leave or drop.
    struct OverTrace {
        uint32_t calls = 0;
        uint32_t sent = 0;  // calls passed on to the WebView
        int64_t maxCallMs = 0;
        bool haveLast = false;
        bool lastForwarded = false;
        DWORD lastInner = 0;
        DWORD lastOut = 0;
    };
    OverTrace overTrace_;
};

}  // namespace fb2k_dnd
