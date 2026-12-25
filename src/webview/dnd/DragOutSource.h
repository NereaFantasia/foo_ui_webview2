// DragOutSource.h - the OLE drag the host runs for a drag-out.
#pragma once

#include <Windows.h>
#include <objidl.h>
#include <wrl/client.h>

namespace fb2k_dnd {

// A view of inner without Chromium's renderer-origin marker
// (chromium/x-renderer-taint). Chromium marks every drag a page starts, and a
// Chromium drop target clears the file list of a marked drag. Every other
// format passes through, including those a drop target writes during the drag.
// Formats tied to a target device are left out of the enumeration.
Microsoft::WRL::ComPtr<IDataObject> HideRendererTaint(IDataObject* inner);

// Runs a modal OLE drag of data that offers copy alone, with the
// renderer-origin marker hidden. Returns DROPEFFECT_COPY when a target took the
// drop and DROPEFFECT_NONE otherwise. Call it on the UI thread; it blocks until
// the drag ends.
DWORD RunDragOut(IDataObject* data) noexcept;

}  // namespace fb2k_dnd
