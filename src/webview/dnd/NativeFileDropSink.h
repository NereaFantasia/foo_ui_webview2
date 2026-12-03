// NativeFileDropSink.h - a host-side receiver that takes file drops before the page sees them.
#pragma once

#include <string>
#include <vector>

namespace fb2k_dnd {

// Installed on DropTargetBridge through a weak_ptr. While Active() holds at DragEnter, a
// drag carrying CF_HDROP is answered with DROPEFFECT_COPY and never reaches the WebView:
// no DOM drag events, no dnd:* events, no paths exposed to the page.
//
// Every method runs inside an OLE callback on the window's thread and must return
// promptly. None of them may touch the dropped paths on disk, since a source can be a
// network share that blocks.
class NativeFileDropSink {
public:
    virtual ~NativeFileDropSink() = default;
    // Queried once per gesture, at DragEnter.
    virtual bool Active() const = 0;
    // Brackets a gesture this sink owns. OnLeave also runs right before Take.
    virtual void OnEnter() = 0;
    virtual void OnLeave() = 0;
    // The list read at Drop, never empty.
    virtual void Take(std::vector<std::wstring> paths) = 0;
};

}  // namespace fb2k_dnd
