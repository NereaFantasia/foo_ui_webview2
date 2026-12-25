#pragma once

#include "webview/dnd/DndResolveService.h"

class WebViewHost;

namespace fb2k_dnd {
// The process-wide service uses exact HWND/document ownership, independent of
// whether the host currently has an OLE drop-target registration.
DndResolveService& ResolveService();
ResolveOwnedInput AcquireDropInput(const ResolveOwner& owner, IDataObject* data);
ResolveOwner CaptureResolveOwner(HWND hwnd);
std::string ValidateResolveOwner(const ResolveOwner& owner);
std::string NewDndId();
// The reference must not outlive the caller's lease.
metadb_handle_list_cref NativeResolvedHandles(const ResolveLease& lease);
std::shared_ptr<const ResolveCollection> MakeNativeCollection(metadb_handle_list_cref handles);
void InvalidateResolveDocument(HWND hwnd, const WebViewHost& host);
} // namespace fb2k_dnd
