#include "pch.h"
#include "api/DndCopyApi.h"
#include "api/TypedApi.h"
#include "webview/dnd/DndCopyNative.h"
#include "webview/dnd/DndResolveNative.h"

namespace {
namespace wire = api::dnd;
using fb2k_dnd::CaptureResolveOwner;
using fb2k_dnd::CopyService;

api::Result<wire::GetPlaylistSnapshotResult> Snapshot(const wire::GetPlaylistSnapshotParams& p, const CallerContext& caller) {
    return fb2k_dnd::GetPlaylistSnapshot(CaptureResolveOwner(caller.callerHwnd), p);
}
api::Result<wire::PrepareCopyResult> Prepare(const wire::PrepareCopyParams& p, const CallerContext& caller) {
    return CopyService().Prepare(CaptureResolveOwner(caller.callerHwnd), p);
}
api::Result<wire::CommitCopyResult> Commit(const wire::CommitCopyParams& p, const CallerContext& caller) {
    return CopyService().Commit(CaptureResolveOwner(caller.callerHwnd), p.copyId);
}
api::Result<wire::PrepareNewPlaylistCopyResult> PrepareNew(
    const wire::PrepareNewPlaylistCopyParams& p, const CallerContext& caller) {
    return CopyService().PrepareNew(CaptureResolveOwner(caller.callerHwnd), p);
}
api::Result<wire::GetCopyStateResult> State(const wire::GetCopyStateParams& p, const CallerContext& caller) {
    return CopyService().State(CaptureResolveOwner(caller.callerHwnd), p.copyId);
}
api::Result<wire::CancelCopyResult> Cancel(const wire::CancelCopyParams& p, const CallerContext& caller) {
    return CopyService().Cancel(CaptureResolveOwner(caller.callerHwnd), p.copyId);
}
api::Result<void> Release(const wire::ReleaseCopyParams& p, const CallerContext& caller) {
    return CopyService().Release(CaptureResolveOwner(caller.callerHwnd), p.copyId);
}
}

void RegisterDndCopyApi() {
    api::RegisterApi("dnd.getPlaylistSnapshot", Snapshot);
    api::RegisterApi("dnd.prepareCopy", Prepare);
    api::RegisterApi("dnd.prepareNewPlaylistCopy", PrepareNew);
    api::RegisterApi("dnd.commitCopy", Commit);
    api::RegisterApi("dnd.getCopyState", State);
    api::RegisterApi("dnd.cancelCopy", Cancel);
    api::RegisterApi("dnd.releaseCopy", Release);
}
