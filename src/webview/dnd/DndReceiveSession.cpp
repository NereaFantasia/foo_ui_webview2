#include "pch.h"
#include "webview/dnd/DndReceiveSession.h"
#include "webview/dnd/DndResolveNative.h"
#include "webview/dnd/DndTrace.h"
#include "webview/dnd/DndHoverSummary.h"
#include "api/EventEmit.h"
#include "core/WebViewContext.h"
#include "webview/WebViewHost.h"
#include "webview/dnd/DndRegistrar.h"
#include "window/WindowManager.h"
#include "window/MainWindow.h"

namespace fb2k_dnd {
namespace {
namespace wire = api::dnd;

WebViewHost* ReceiveHost(const ResolveOwner& owner) {
    auto* host = WebViewContext::GetInstance().GetWebViewHost(reinterpret_cast<HWND>(owner.hwnd));
    const WebViewHost::DocumentStamp stamp{owner.hostSerial, owner.navigationGeneration, owner.hostGeneration};
    return host && host->IsCurrentDocument(stamp) ? host : nullptr;
}

std::optional<ReceiveView> ReadReceiveView(const ResolveOwner& owner) {
    auto* host = ReceiveHost(owner);
    if (!host) return std::nullopt;
    const wil::com_ptr<ICoreWebView2Controller> controller = host->GetController();
    if (!controller) return std::nullopt;
    const auto scaled = controller.try_query<ICoreWebView2Controller3>();
    const HWND hwnd = reinterpret_cast<HWND>(owner.hwnd);
    ReceiveView view;
    RECT bounds{}, client{};
    POINT origin{};
    BOOL visible = FALSE;
    COREWEBVIEW2_BOUNDS_MODE mode{};
    if (!scaled || FAILED(controller->get_Bounds(&bounds)) ||
        FAILED(controller->get_IsVisible(&visible)) || !visible ||
        FAILED(controller->get_ZoomFactor(&view.zoom)) ||
        FAILED(scaled->get_RasterizationScale(&view.scale)) ||
        FAILED(scaled->get_BoundsMode(&mode)) || mode != COREWEBVIEW2_BOUNDS_MODE_USE_RAW_PIXELS ||
        !GetClientRect(hwnd, &client) || !ClientToScreen(hwnd, &origin) ||
        bounds.left < 0 || bounds.top < 0 || bounds.right > client.right || bounds.bottom > client.bottom ||
        !std::isfinite(view.zoom) || !std::isfinite(view.scale) || view.zoom <= 0 || view.scale <= 0) {
        return std::nullopt;
    }
    view.bounds = {origin.x + bounds.left, origin.y + bounds.top, origin.x + bounds.right, origin.y + bounds.bottom};
    view.dpi = GetDpiForWindow(hwnd);
    if (!view.bounds.Valid() || !view.dpi || !ValidateResolveOwner(owner).empty()) return std::nullopt;
    return view;
}

std::optional<ReceiveRect> RegionPixels(const wire::SetReceiveRegionParams& params, const ReceiveView& view) {
    const auto& v = params.viewport;
    const auto& r = params.rect;
    return ReceiveRegionPixels({r.left, r.top, r.right, r.bottom},
                               {v.width, v.height, v.devicePixelRatio, v.scale, v.offsetX, v.offsetY, v.scrollX, v.scrollY},
                               view);
}
}

struct DndReceiveSession::Gesture {
    ResolveOwner owner;
    std::string id;
    DndReceiveRegion region;
    std::optional<ReceiveView> view;
    std::string status = "hovering", failure, operation;
    bool supported = false, native = false, interrupted = false;
    std::shared_ptr<DndHoverSummary> hover;
};

std::shared_ptr<DndHoverSummary> DndReceiveSession::HoverSummary() const {
    return gesture_ ? gesture_->hover : nullptr;
}

std::string DndReceiveSession::Bind(const ResolveOwner& owner) {
    if (shutdown_ || owner.hwnd != reinterpret_cast<std::uintptr_t>(window_)) return "NOT_FOUND";
    auto error = ValidateResolveOwner(owner);
    if (!error.empty()) return error;
    if (shutdown_ || !ReceiveHost(owner)) return "NOT_FOUND";
    if (owner_ != owner) {
        if (gesture_) gesture_->region.End();
        gesture_.reset();
        enabled_ = false;
        owner_ = owner;
    }
    return {};
}

bool DndReceiveSession::Current(const std::shared_ptr<Gesture>& gesture) const {
    if (!gesture || shutdown_ || gesture_ != gesture || owner_ != gesture->owner) return false;
    const auto error = ValidateResolveOwner(gesture->owner);
    return error.empty() && !shutdown_ && gesture_ == gesture && owner_ == gesture->owner;
}

bool DndReceiveSession::CheckView(const std::shared_ptr<Gesture>& gesture) {
    if (!gesture || !gesture->region.Active()) return false;
    const auto view = ReadReceiveView(gesture->owner);
    if (!Current(gesture) || !view || (gesture->view && *gesture->view != *view)) {
        Finish(gesture, "ended", "STALE_TARGET");
        return false;
    }
    gesture->view = view;
    return true;
}

wire::ReceiveChangedPayload DndReceiveSession::Snapshot() const {
    wire::ReceiveChangedPayload state;
    state.enabled = Enabled();
    state.status = "idle";
    const auto gesture = gesture_;
    if (!gesture) return state;
    state.status = gesture->status;
    state.sessionId = gesture->id;
    state.supported = gesture->supported;
    state.nativeSource = gesture->native;
    state.retiredThrough = gesture->region.RetiredThrough();
    if (const auto& query = gesture->region.Query()) {
        state.requestId = query->id;
        state.requestExpiresInMs = std::max<std::int64_t>(0,
            DndReceiveRegion::kGrantLifetimeMs - (DndTraceNowMs() - query->started));
    }
    if (const auto& grant = gesture->region.Grant()) {
        state.layoutVersion = grant->version;
        state.targetId = grant->target;
    }
    if (!gesture->operation.empty()) state.operationId = gesture->operation;
    if (!gesture->failure.empty()) state.failureCode = gesture->failure;
    return state;
}

void DndReceiveSession::Emit() noexcept try {
    const auto owner = owner_;
    if (shutdown_ || !ValidateResolveOwner(owner).empty() || owner_ != owner) return;
    if (auto* host = ReceiveHost(owner)) api::emit::Post<wire::events::ReceiveChanged>(*host, Snapshot());
} catch (...) {}

void DndReceiveSession::Finish(const std::shared_ptr<Gesture>& gesture, const char* status, const char* error) {
    if (!gesture) return;
    gesture->region.End();
    if (gesture->hover) gesture->hover->End(DndTraceNowMs());
    gesture->status = status;
    gesture->failure = error;
    if (gesture_ == gesture) Emit();
}

void DndReceiveSession::Poll(const std::shared_ptr<Gesture>& gesture) {
    if (!gesture || !gesture->supported || !CheckView(gesture)) return;
    const auto now = DndTraceNowMs();
    if (gesture->region.NeedsQuery(now) && gesture->region.Request(NewDndId(), now)) Emit();
}

ReceiveReply DndReceiveSession::Enable(const ResolveOwner& owner, bool enabled) {
    const auto error = Bind(owner);
    if (!error.empty()) return {{}, error};
    enabled_ = enabled;
    if (!enabled && gesture_) gesture_->interrupted = true;
    if (!enabled && gesture_ && gesture_->region.Active()) Finish(gesture_, "ended", "CANCELLED");
    return {Snapshot(), {}};
}

ReceiveReply DndReceiveSession::State(const ResolveOwner& owner) {
    const auto error = Bind(owner);
    if (!error.empty()) return {{}, error};
    const auto gesture = gesture_;
    Poll(gesture);
    if (!ReceiveHost(owner) || owner_ != owner) return {{}, "NOT_FOUND"};
    return {Snapshot(), {}};
}

ReceiveReply DndReceiveSession::Grant(const ResolveOwner& owner, const wire::SetReceiveRegionParams& params) {
    const auto error = Bind(owner);
    if (!error.empty()) return {{}, error};
    const auto gesture = gesture_;
    if (!gesture || gesture->id != params.sessionId || !CheckView(gesture)) return {{}, "STALE_TARGET"};
    if (params.targetId.empty() || params.targetId.size() > 128 || params.targetId.find('\0') != std::string::npos) {
        return {{}, "INVALID_PARAMS"};
    }
    const auto pixels = RegionPixels(params, *gesture->view);
    if (!pixels) {
        if (DndTraceEnabled()) {
            const auto& v = *gesture->view;
            const auto& p = params.viewport;
            DndTrace("[receive] grant.invalid bounds=" + std::to_string(v.bounds.right - v.bounds.left) + "x" +
                     std::to_string(v.bounds.bottom - v.bounds.top) + " zoom=" + std::to_string(v.zoom) +
                     " scale=" + std::to_string(v.scale) + " viewport=" + std::to_string(p.width) + "x" +
                     std::to_string(p.height) + " dpr=" + std::to_string(p.devicePixelRatio) +
                     " rect=" + std::to_string(params.rect.left) + "," + std::to_string(params.rect.top) + "," +
                     std::to_string(params.rect.right) + "," + std::to_string(params.rect.bottom));
        }
        return {{}, "INVALID_PARAMS"};
    }
    const ReceiveGrant grant{params.layoutVersion, params.targetId, *pixels};
    if (!gesture->region.Answer(params.requestId, grant, DndTraceNowMs())) return {{}, "STALE_TARGET"};
    return {Snapshot(), {}};
}

ReceiveReply DndReceiveSession::Revoke(const ResolveOwner& owner, const wire::RevokeReceiveRegionParams& params) {
    const auto error = Bind(owner);
    if (!error.empty()) return {{}, error};
    const auto gesture = gesture_;
    if (!gesture || gesture->id != params.sessionId) return {{}, "NOT_FOUND"};
    if (!gesture->region.Revoke(params.layoutVersion)) return {{}, "STALE_TARGET"};
    return {Snapshot(), {}};
}

bool DndReceiveSession::Enter(IDataObject* data, DWORD allowed, DragSource source) noexcept {
    std::shared_ptr<Gesture> gesture;
    try {
        Leave();
        // 本组件页面发起的拖动（本窗口或另一个窗口）和 SDK 认不出的格式留给页面，启用接收
        // 不能让页面失去自己的 HTML5 拖放；另一个窗口拖来的行即使带着拖出用的 CF_HDROP，
        // 也要交给页面才能做 MOVE。来源标记只决定路径：伪造它只得到未启用接收时的行为，
        // 同一手势不会两条路径都走。
        if (!Enabled() || StartedInComponentPage(source)) return false;
        DWORD checked = allowed;
        bool native = false;
        const HRESULT hr = ole_interaction::get()->check_dataobject(pfc::com_ptr_t<IDataObject>(data), checked, native);
        if (FAILED(hr) || checked == DROPEFFECT_NONE) return false;
        gesture = std::make_shared<Gesture>();
        gesture->owner = owner_;
        gesture->id = NewDndId();
        gesture->native = native;
        gesture_ = gesture;
        if (gesture->id.empty() || !Current(gesture)) { Finish(gesture, "rejected", "NOT_FOUND"); return true; }
        try { gesture->hover = DndHoverSummary::FromDataObject(gesture->owner, gesture->id, data); }
        catch (...) { gesture->hover.reset(); }
        // SDK 可能为文件报告 LINK；COPY 许可单独取自源端。
        gesture->supported = (allowed & DROPEFFECT_COPY) && Current(gesture);
        DndTrace("[receive] enter session=" + gesture->id + " supported=" + std::to_string(gesture->supported));
        if (!gesture->supported) Finish(gesture, "rejected", "NOT_SUPPORTED");
        else Poll(gesture);
        return true;
    } catch (...) {
        // 归属未定时出错按未启用处理；已建立的手势在原生路径内拒绝。
        if (!gesture) return false;
        try { Finish(gesture, "rejected", "OPERATION_FAILED"); } catch (...) {}
        return true;
    }
}

DWORD DndReceiveSession::Over(POINTL point, DWORD allowed) noexcept try {
    const auto gesture = gesture_;
    Poll(gesture);
    if (!gesture || !gesture->region.Active() || !gesture->supported || !Current(gesture)) return DROPEFFECT_NONE;
    const auto error = ResolveService().AdmissionError(gesture->owner);
    if (!error.empty() || !Current(gesture)) return DROPEFFECT_NONE;
    return gesture->region.CanDrop({point.x, point.y}, (allowed & DROPEFFECT_COPY) != 0, DndTraceNowMs())
        ? DROPEFFECT_COPY : DROPEFFECT_NONE;
} catch (...) { return DROPEFFECT_NONE; }

DWORD DndReceiveSession::Drop(IDataObject* data, POINTL point, DWORD allowed) noexcept try {
    const auto gesture = gesture_;
    if (!gesture || !gesture->supported || !CheckView(gesture)) return DROPEFFECT_NONE;
    if (!gesture->region.TakeDrop({point.x, point.y}, (allowed & DROPEFFECT_COPY) != 0, DndTraceNowMs())) {
        Finish(gesture, "rejected", "STALE_TARGET");
        return DROPEFFECT_NONE;
    }
    const auto receipt = ResolveService().AcceptOwned(gesture->owner, [this, gesture, data] {
        auto input = AcquireDropInput(gesture->owner, data);
        const auto view = ReadReceiveView(gesture->owner);
        if (!Enabled() || gesture->interrupted || !Current(gesture) || !view || !gesture->view || *view != *gesture->view) {
            return ResolveOwnedInput{nullptr, "STALE_TARGET"};
        }
        return input;
    });
    const bool accepted = receipt.error.empty();
    try {
        gesture->operation = receipt.operationId;
        Finish(gesture, accepted ? "accepted" : "rejected", receipt.error.c_str());
        DndTrace("[receive] drop session=" + gesture->id + " operation=" + receipt.operationId +
            " effect=" + std::to_string(accepted ? DROPEFFECT_COPY : DROPEFFECT_NONE));
    } catch (...) {}
    return accepted ? DROPEFFECT_COPY : DROPEFFECT_NONE;
} catch (...) {
    try { Finish(gesture_, "rejected", "OPERATION_FAILED"); } catch (...) {}
    return DROPEFFECT_NONE;
}

void DndReceiveSession::Leave() noexcept try {
    const auto gesture = gesture_;
    if (gesture && gesture->region.Active()) Finish(gesture, "ended");
} catch (...) {}

void DndReceiveSession::Invalidate(const ResolveOwner& owner) noexcept {
    if (owner_ != owner) return;
    enabled_ = false;
    if (gesture_) gesture_->interrupted = true;
    if (gesture_ && gesture_->hover) gesture_->hover->Cancel();
    Leave();
}

void DndReceiveSession::Shutdown() noexcept {
    shutdown_ = true;
    enabled_ = false;
    if (gesture_) gesture_->region.End();
    if (gesture_ && gesture_->hover) gesture_->hover->Cancel();
}

std::shared_ptr<DndReceiveSession> FindReceiveSession(HWND window) {
    auto* main = WindowManager::GetInstance().GetMainWindow();
    if (!main || main->GetHwnd() != window) return nullptr;
    auto* registrar = main->GetDndRegistrar();
    if (!registrar || !registrar->Capabilities().visualHosting || !registrar->Bridge()) return nullptr;
    return registrar->Bridge()->Receiver();
}

} // namespace fb2k_dnd
