#include "pch.h"
#include "api/DndResolveApi.h"
#include "api/TypedApi.h"
#include "webview/dnd/DndResolveNative.h"

namespace {
namespace wire = api::dnd;
using fb2k_dnd::CaptureResolveOwner;
using fb2k_dnd::ResolveService;

void Resolve(const wire::ResolveAsyncParams& params, const CallerContext& caller, const DeferredResponder& responder) {
    ResolveService().Resolve(CaptureResolveOwner(caller.callerHwnd), params,
        [responder](const api::Result<wire::ResolveAsyncResult>& result) { api::Send(responder, result); });
}

api::Result<wire::GetResolveStateResult> State(const wire::GetResolveStateParams& params, const CallerContext& caller) {
    return ResolveService().State(CaptureResolveOwner(caller.callerHwnd), params.operationId);
}

void Page(const wire::GetResolvedItemsParams& params, const CallerContext& caller, const DeferredResponder& responder) {
    ResolveService().Page(CaptureResolveOwner(caller.callerHwnd), params.operationId, params.start, params.count,
        [responder](const api::Result<wire::GetResolvedItemsResult>& result) { api::Send(responder, result); });
}

api::Result<wire::CancelResolveResult> Cancel(const wire::CancelResolveParams& params, const CallerContext& caller) {
    return ResolveService().Cancel(CaptureResolveOwner(caller.callerHwnd), params.operationId);
}

api::Result<void> Release(const wire::ReleaseResolvedParams& params, const CallerContext& caller) {
    return ResolveService().Release(CaptureResolveOwner(caller.callerHwnd), params.operationId);
}

void Suggest(const wire::SuggestPlaylistNameParams& params, const CallerContext& caller, const DeferredResponder& responder) {
    ResolveService().SuggestName(CaptureResolveOwner(caller.callerHwnd), params.operationId,
        [responder](const api::Result<wire::SuggestPlaylistNameResult>& result) { api::Send(responder, result); });
}
}

void RegisterDndResolveApi() {
    static_assert(wire::ResolveAsyncParams::kPathParams.empty(),
                  "Resolve validates MediaRead manually after checking the document origin");
    api::RegisterApiDeferred("dnd.resolveAsync", Resolve);
    api::RegisterApi("dnd.getResolveState", State);
    api::RegisterApiDeferred("dnd.getResolvedItems", Page);
    api::RegisterApi("dnd.cancelResolve", Cancel);
    api::RegisterApi("dnd.releaseResolved", Release);
    api::RegisterApiDeferred("dnd.suggestPlaylistName", Suggest);
}
