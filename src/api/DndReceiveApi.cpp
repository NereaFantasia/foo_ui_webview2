#include "pch.h"
#include "api/DndReceiveApi.h"
#include "api/TypedApi.h"
#include "webview/dnd/DndReceiveSession.h"
#include "webview/dnd/DndResolveNative.h"

namespace {
namespace wire = api::dnd;

template<class Result, class Action>
api::Result<Result> Receive(const CallerContext& caller, Action action) {
    const auto receiver = fb2k_dnd::FindReceiveSession(caller.callerHwnd);
    if (!receiver) return api::Fail("Native reception requires the Visual main window.", "NOT_SUPPORTED");
    const auto reply = action(*receiver, fb2k_dnd::CaptureResolveOwner(caller.callerHwnd));
    if (!reply.error.empty()) return api::Fail("Could not update native reception: " + reply.error, reply.error);
    const auto& state = reply.state;
    Result result;
    result.enabled = state.enabled;
    result.status = state.status;
    result.supported = state.supported;
    result.nativeSource = state.nativeSource;
    result.retiredThrough = state.retiredThrough;
    result.sessionId = state.sessionId;
    result.requestId = state.requestId;
    result.requestExpiresInMs = state.requestExpiresInMs;
    result.layoutVersion = state.layoutVersion;
    result.targetId = state.targetId;
    result.operationId = state.operationId;
    result.failureCode = state.failureCode;
    return result;
}

api::Result<wire::SetReceiveEnabledResult> Enable(const wire::SetReceiveEnabledParams& params, const CallerContext& caller) {
    return Receive<wire::SetReceiveEnabledResult>(caller, [&params](auto& receiver, const auto& owner) {
        return receiver.Enable(owner, params.enabled);
    });
}
api::Result<wire::GetReceiveStateResult> State(const wire::GetReceiveStateParams&, const CallerContext& caller) {
    return Receive<wire::GetReceiveStateResult>(caller, [](auto& receiver, const auto& owner) {
        return receiver.State(owner);
    });
}
api::Result<wire::SetReceiveRegionResult> Grant(const wire::SetReceiveRegionParams& params, const CallerContext& caller) {
    return Receive<wire::SetReceiveRegionResult>(caller, [&params](auto& receiver, const auto& owner) {
        return receiver.Grant(owner, params);
    });
}
api::Result<wire::RevokeReceiveRegionResult> Revoke(const wire::RevokeReceiveRegionParams& params, const CallerContext& caller) {
    return Receive<wire::RevokeReceiveRegionResult>(caller, [&params](auto& receiver, const auto& owner) {
        return receiver.Revoke(owner, params);
    });
}
}

void RegisterDndReceiveApi() {
    api::RegisterApi("dnd.setReceiveEnabled", Enable);
    api::RegisterApi("dnd.getReceiveState", State);
    api::RegisterApi("dnd.setReceiveRegion", Grant);
    api::RegisterApi("dnd.revokeReceiveRegion", Revoke);
}
