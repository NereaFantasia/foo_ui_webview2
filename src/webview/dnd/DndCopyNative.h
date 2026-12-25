#pragma once

#include "webview/dnd/DndCopyService.h"

namespace fb2k_dnd {
DndCopyService& CopyService();
ResolveRowCapture CapturePlaylistRows(const ResolveOwner& owner, const api::dnd::DndRowSource& rows);
api::Result<api::dnd::GetPlaylistSnapshotResult> GetPlaylistSnapshot(
    const ResolveOwner& owner, const api::dnd::GetPlaylistSnapshotParams& params);
} // namespace fb2k_dnd
