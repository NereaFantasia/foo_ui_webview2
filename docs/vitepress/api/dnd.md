# Drag and Drop API

Provides external file drag-in path bypass, native drop zone integration, track resolution, and drag-out operations.

::: warning Experimental
Methods marked experimental below, and the events `dnd:copyCompleted`, `dnd:receiveChanged` and `dnd:resolveCompleted`, may change in later 2.x releases. They require component version 2.4.0 or later. See [Experimental APIs](../reference/versioning.md#experimental-apis).
:::

### dnd:copyCompleted

<!-- api-schema:begin event:dnd:copyCompleted -->
Recorded COPY terminal state, sent at most once to the live originating document. A successful query or event delivery does not imply COPY succeeded.

Sent to the page of the window or panel it concerns.

**Payload**

| Field | Type | Description |
| --- | --- | --- |
| `copyId` | `string` | Opaque COPY ticket. |
| `status` | `"prepared" \| "pending" \| "committing" \| "completed" \| "partial" \| "cancelled" \| "failed" \| "unknown"` | Recorded state; unknown must never be automatically retried. |
| `cancellationRequested` | `boolean` | Whether cancellation was requested. |
| `count` | `integer` | Requested source count, not proof of inserted count. |
| `playlistGuid` | `string` | Requested target GUID; empty for a new-playlist ticket. |
| `backupAttempted` | `boolean` | Entered the native undo backup call. |
| `backupReturned` | `boolean` | Backup returned normally, without proving undo history is reversible. |
| `undoHistoryMayHaveChanged` | `boolean` | Undo history may have changed, even if insertion failed. |
| `selectionApplied` | `boolean` | Requested selection combination was confirmed; false is not proof of no effect. |
| `focusApplied` | `boolean` | Requested focus was confirmed; false is not proof of no effect. |
| `actualPlaylistGuid` | `string` | Confirmed target, omitted when unknown. |
| `insertedCount` | `integer` | Observed inserted count, never inferred from the requested count. |
| `position` | `integer` | Confirmed zero-based insertion position; absent for empty sources. |
| `failureCode` | `string` | Failure code when known. |
| `newPlaylistName` | `string` | Exact requested name, present only for a new-playlist ticket. |
| `creationAttempted` | `boolean` | Entered the native playlist creation call. |
| `creationReturned` | `boolean` | Creation returned normally; later verification can still fail. |
| `playlistCreated` | `boolean` | Creation and its GUID were confirmed; false does not rule out an unknown creation effect. |
| `effect` | `"copy" \| "move"` | Requested effect. |
| `movedCount` | `integer` | Rows a same-playlist MOVE was observed to move; insertedCount stays absent. |
| `sourceRemovalAttempted` | `boolean` | Entered the source playlist's undo backup; its undo history may have changed. |
| `sourceRemovalReturned` | `boolean` | The source row removal call returned. |
| `sourceRemovedCount` | `integer` | Source rows confirmed removed; 0 when none were. Absent with sourceFailureCode when the removal call was entered but its effect could not be confirmed, so rows may have been removed. |
| `sourceFailureCode` | `string` | Why source removal did not complete after a confirmed insertion; the status is then partial. sourceRemovedCount tells whether the rows were kept. |
<!-- api-schema:end -->

### dnd.getPlaylistSnapshot

<!-- api-schema:begin dnd.getPlaylistSnapshot -->
Experimental API; it may change in future releases.

Read a versioned continuous page of an existing playlist. Internal queue playlists are unavailable. Any content change during the read fails with STALE_TARGET.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `playlistGuid` | `string` | Yes | Existing playlist GUID. |
| `start` | `integer` | No | Zero-based page start. Between `0` and `9007199254740991` inclusive. Default: `0`. |
| `count` | `integer` | No | Maximum page size. Between `1` and `256` inclusive. Default: `100`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `playlistGuid` | `string` | Confirmed playlist GUID. |
| `contentVersion` | `string` | Opaque content version; selection and focus do not advance it. |
| `start` | `integer` | Requested start, unchanged. |
| `count` | `integer` | Actual continuous item count, limited by a 64 KiB response budget. |
| `total` | `integer` | Total playlist item count. |
| `items` | `DndPlaylistItem[]` | Continuous page; MediaRead rejection fails the whole page. |
| `items[].index` | `integer` | Zero-based playlist position. |
| `items[].handle` | `string` | Public handle including the subsong suffix when needed. |
| `items[].path` | `string` | Canonical media location. |
| `items[].subsong` | `integer` | Decoder-assigned subsong identifier. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.prepareCopy

<!-- api-schema:begin dnd.prepareCopy -->
Experimental API; it may change in future releases.

Prepare a document-owned COPY ticket from a ready resolve result without writing playlist content or undo history. Insert requires the original snapshot version.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `resolveOperationId` | `string` | Yes | Ready operation belonging to this exact document. |
| `playlistGuid` | `string` | Yes | Existing target playlist GUID. |
| `placement` | `"append" \| "insert"` | Yes | Append at the current end, or insert using the original snapshot. |
| `position` | `integer` | No | Required for insert, forbidden for append. Between `0` and `9007199254740991` inclusive. |
| `contentVersion` | `string` | No | Original snapshot version; required for insert, forbidden for append. |
| `effect` | `"copy" \| "move"` | No | copy inserts the tracks. move needs a rows result: within its source playlist it reorders once; elsewhere it removes the source rows after the insertion is confirmed. Rows moved to another playlist while playing or queued keep playing and stay queued, without a playlist position. Default: `"copy"`. |
| `clearSelection` | `boolean` | No | Clear previous selection after confirmed insertion. Default: `false`. |
| `selectInserted` | `boolean` | No | Select the inserted rows after confirmed insertion. Default: `false`. |
| `focusInserted` | `boolean` | No | Focus the first inserted row without activating or playing it. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `copyId` | `string` | Opaque COPY ticket. |
| `status` | `"prepared"` | Prepared without playlist writes. |
| `count` | `integer` | Requested source count. |
| `playlistGuid` | `string` | Target playlist GUID. |
| `expiresInMs` | `integer` | Remaining lifetime in milliseconds; reads do not extend it. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.prepareNewPlaylistCopy

<!-- api-schema:begin dnd.prepareNewPlaylistCopy -->
Experimental API; it may change in future releases.

Prepare a COPY into a new playlist without creating it. Empty sources never create a playlist. Use commitCopy once prepared; failed submissions never delete a created playlist.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `resolveOperationId` | `string` | Yes | Ready operation belonging to this exact document. |
| `name` | `string` | Yes | Exact playlist name, including an explicit empty string; at most 1024 UTF-8 bytes, without NUL. Use suggestPlaylistName for a suggestion. |
| `clearSelection` | `boolean` | No | Clear selection after confirmed insertion. Default: `false`. |
| `selectInserted` | `boolean` | No | Select the inserted rows after confirmed insertion. Default: `false`. |
| `focusInserted` | `boolean` | No | Focus the first inserted row without activating or playing it. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `copyId` | `string` | Opaque COPY ticket accepted by commitCopy and the other COPY methods. |
| `status` | `"prepared"` | Prepared without creating a playlist. |
| `count` | `integer` | Requested source count; zero will not create a playlist. |
| `name` | `string` | Exact requested playlist name. |
| `expiresInMs` | `integer` | Remaining lifetime in milliseconds; reads do not extend it. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

An empty resolved collection completes without creating a playlist. Supply the exact
name, or first ask `dnd.suggestPlaylistName` for a suggestion. Creation and insertion
are separate native actions: a failure can leave a playlist. Inspect `status`,
`playlistCreated`, and `actualPlaylistGuid`; the host never deletes it automatically.
`unknown` preserves confirmed creation facts but omits any unconfirmed insertion count.

### dnd.commitCopy

<!-- api-schema:begin dnd.commitCopy -->
Experimental API; it may change in future releases.

Accept a prepared COPY once. Repeated calls only return its current state; query getCopyState for the actual result. Native calls already entered cannot be revoked.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `copyId` | `string` | Yes | Opaque ticket owned by this exact document. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `copyId` | `string` | Opaque COPY ticket. |
| `status` | `"prepared" \| "pending" \| "committing" \| "completed" \| "partial" \| "cancelled" \| "failed" \| "unknown"` | Current state; pending is acceptance, not completion. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.getCopyState

<!-- api-schema:begin dnd.getCopyState -->
Experimental API; it may change in future releases.

Query the recorded COPY result, even after its source or target became unavailable.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `copyId` | `string` | Yes | Opaque ticket owned by this exact document. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `copyId` | `string` | Opaque COPY ticket. |
| `status` | `"prepared" \| "pending" \| "committing" \| "completed" \| "partial" \| "cancelled" \| "failed" \| "unknown"` | Recorded state; unknown must never be automatically retried. |
| `cancellationRequested` | `boolean` | Whether cancellation was requested. |
| `count` | `integer` | Requested source count, not proof of inserted count. |
| `playlistGuid` | `string` | Requested target GUID; empty for a new-playlist ticket. |
| `backupAttempted` | `boolean` | Entered the native undo backup call. |
| `backupReturned` | `boolean` | Backup returned normally, without proving undo history is reversible. |
| `undoHistoryMayHaveChanged` | `boolean` | Undo history may have changed, even if insertion failed. |
| `selectionApplied` | `boolean` | Requested selection combination was confirmed; false is not proof of no effect. |
| `focusApplied` | `boolean` | Requested focus was confirmed; false is not proof of no effect. |
| `actualPlaylistGuid` | `string` | Confirmed target, omitted when unknown. |
| `insertedCount` | `integer` | Observed inserted count, never inferred from the requested count. |
| `position` | `integer` | Confirmed zero-based insertion position; absent for empty sources. |
| `failureCode` | `string` | Failure code when known. |
| `newPlaylistName` | `string` | Exact requested name, present only for a new-playlist ticket. |
| `creationAttempted` | `boolean` | Entered the native playlist creation call. |
| `creationReturned` | `boolean` | Creation returned normally; later verification can still fail. |
| `playlistCreated` | `boolean` | Creation and its GUID were confirmed; false does not rule out an unknown creation effect. |
| `effect` | `"copy" \| "move"` | Requested effect. |
| `movedCount` | `integer` | Rows a same-playlist MOVE was observed to move; insertedCount stays absent. |
| `sourceRemovalAttempted` | `boolean` | Entered the source playlist's undo backup; its undo history may have changed. |
| `sourceRemovalReturned` | `boolean` | The source row removal call returned. |
| `sourceRemovedCount` | `integer` | Source rows confirmed removed; 0 when none were. Absent with sourceFailureCode when the removal call was entered but its effect could not be confirmed, so rows may have been removed. |
| `sourceFailureCode` | `string` | Why source removal did not complete after a confirmed insertion; the status is then partial. sourceRemovedCount tells whether the rows were kept. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.cancelCopy

<!-- api-schema:begin dnd.cancelCopy -->
Experimental API; it may change in future releases.

Stop steps not yet entered. Cancellation after creation or backup may leave a playlist or undo-history effects. It cannot revoke a native call already entered.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `copyId` | `string` | Yes | Opaque ticket owned by this exact document. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `cancellationRequested` | `boolean` | Recorded cancellation request; terminal calls leave it unchanged. |
| `tooLate` | `boolean` | Creation or backup was already entered; zero-side-effect cancellation is no longer guaranteed. |
| `status` | `"prepared" \| "pending" \| "committing" \| "completed" \| "partial" \| "cancelled" \| "failed" \| "unknown"` | Actual current state. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.releaseCopy

<!-- api-schema:begin dnd.releaseCopy -->
Experimental API; it may change in future releases.

Release a prepared or terminal ticket. Pending and committing tickets fail with OPERATION_PENDING.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `copyId` | `string` | Yes | Opaque ticket owned by this exact document. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

## dnd

External file drop. Windows hands the dropped file list to the native window
rather than the page, and the HTML5 `File` object hides its filesystem path, so
this namespace acts as a side channel for the host's own view of a drag. It does
not replace HTML5 drag and drop: `dragenter` / `dragover` / `drop` keep firing.

Events: `dnd:enter`, `dnd:leave`, `dnd:drop`, `dnd:capabilitiesChanged`, and
`dnd:dragEnded` and `dnd:dragCompleted` for the outbound direction (see
`dnd.prepareDrag`). There is deliberately **no** `dnd:over` — a single drag produces hundreds of `DragOver`
calls, so pages track the cursor with the HTML5 `dragover` event instead.

**A page accepts a drop the HTML5 way**, by calling `preventDefault()` in `dragover`
over the element that takes it. Where no handler does, the host refuses the drop on
the page's behalf: the cursor shows "forbidden", the drop is rejected, no `dnd:drop`
event is emitted, and the browser is prevented from opening the file. Text
fields keep their default text drop. During the first 500 ms after entering the window, the cursor defaults to "copy" before the page responds, preventing cursor flicker; drops released during this interval are delivered normally.

`dnd:enter`, `dnd:drop` and `dnd.getPathsAsync` report the drag's `source`:
`self` when it started in this window's page, `other-window` when it started in
another window of the same foobar2000, `external` otherwise. A page that already
handles its own drag through HTML5 events can use it to ignore the host's copy of
the same files. The host reads it from a marker it adds to drags that start in a
window it hosts; any program can imitate the marker, so it is a hint, not a
security check.

The reverse direction — dragging tracks *out of* the window as real files — goes
through `dnd.prepareDrag`.

### dnd.getCapabilities

<!-- api-schema:begin dnd.getCapabilities -->
Report what this window's drag-drop integration can currently deliver. Fails with `NOT_FOUND` when the calling window has no drag-drop registration.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `html5` | `boolean` | The page receives standard HTML5 drag events; `false` means the window has no drag-drop support at all. |
| `paths` | `boolean` | Real filesystem paths are obtainable through `dnd.getPathsAsync` and the `dnd:*` events. Not fixed for the window's lifetime: a navigation or Chromium re-registering its own drop target can withdraw it, announced by `dnd:capabilitiesChanged`. |
| `hosting` | `"visual" \| "standard"` | How the window hosts its WebView: `visual` for the main and popup windows, `standard` for a DUI or CUI panel. |
| `pathsUnavailableReason` | `"register-failed" \| "forward-unavailable" \| "inner-target-not-found" \| "chain-failed" \| "origin-untrusted"` | Why `paths` is `false`; its presence always means `paths` is `false`. |
| `dragOut` | `boolean` | Files can be dragged out of the window through `dnd.prepareDrag`. Independent of `paths`. |
| `dragOutUnavailableReason` | `"not-visual-hosting" \| "runtime-too-old" \| "register-failed"` | Why `dragOut` is `false`; its presence always means `dragOut` is `false`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

`html5`, `paths` and `dragOut` are independent: a panel-mode host can lose the
path side channel while HTML5 drag events keep working, because Chromium handles
those itself, and `dragOut` additionally depends on the WebView2 Runtime. `hosting`
is `"visual"` (main or popup window) or `"standard"` (DUI / CUI panel, where paths
are unavailable). `pathsUnavailableReason` appears only when `paths` is `false`,
and is one of `origin-untrusted`, `inner-target-not-found`, `forward-unavailable`,
`chain-failed`, `register-failed`.

`dragOut` is `true` when the page can drag files out through `dnd.prepareDrag`.
`dragOutUnavailableReason` appears only when it is `false`: `not-visual-hosting`
(panel mode, Chromium owns the drag source), `runtime-too-old` (the WebView2
Runtime predates the drag-start event; Edge 144 or newer is required), or
`register-failed`.

Capabilities are not constant for the window's lifetime; navigating to a different
origin withdraws path access and emits `dnd:capabilitiesChanged` with the same
fields.

```js
const caps = await fb2k.invoke('dnd.getCapabilities');
```

### dnd.getPathsAsync

<!-- api-schema:begin dnd.getPathsAsync -->
Read the real filesystem paths of a drag session from host memory, so the answer does not depend on the delivery order of `dnd:*` messages and stays valid after an `await`. Fails with `NOT_FOUND` when the calling window has no drag-drop registration.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `sessionId` | `string` | No | Session to query, from a `dnd:*` payload. Omit it, or pass an empty string, for the session that is active or most recently ended for this window. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `sessionId` | `string` | Session the paths belong to; an empty string when no session was found, so a caller can tell "nothing to report" from "a session with no files". |
| `paths` | `string[]` | Real paths in `DataTransfer.files` order; empty when the session expired, carried no file list, or the document origin is not trusted with paths. |
| `resolvedPaths` | `(string \| null)[]` | Target of the `.lnk` shortcut at the same index of `paths`, or `null` when the entry is not a shortcut, points at a shell object rather than a file, has a target too long to read back intact, or could not be resolved; never an empty string. A broken shortcut still reports the path it recorded. Always the same length as `paths`. |
| `source` | `"self" \| "other-window" \| "external"` | Where the session's drag came from, as in `dnd:enter`; absent when no session was found. Reported even when the paths are withheld, since it reveals no path. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The reliable way to obtain paths inside a HTML5 `drop` handler: it reads host
session state rather than a snapshot pushed to the page, so it does not depend on
message delivery order. Paths come back in the same order as
`DataTransfer.files`, so a page can pair them by index.

`paths` is an empty array when the session is unknown, expired, carried no file
list, or the origin is not trusted with paths. Sessions are stored per window, so
a session id alone cannot read another window's paths.

`resolvedPaths` carries shortcut (`.lnk`) targets and is **always the same length
as `paths`**, so an index valid for one is valid for the other; entries that are
not shortcuts are `null`. It is emptied together with `paths`, never separately.

```js
const res = await fb2k.invoke('dnd.getPathsAsync');
if (res.success === false) throw new Error(res.error);
const { paths } = res;
```

### dnd.prepareDrag

<!-- api-schema:begin dnd.prepareDrag -->
Exchange paths for a one-shot token that lets the next drag out of this window carry those files. Parameter shape errors are reported first; then the document origin is checked (`ORIGIN_DENIED`) before any path is resolved or validated, then the window's `dragOut` capability (`NOT_SUPPORTED`), then each path must resolve to a local file (`INVALID_PATH`) and pass path security (`PERMISSION_DENIED`).

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | Yes | Locations to drag out: native paths, `file://` and `file-relative://` URLs, `archive://` / `unpack://` entries, and `path\|subsong:N`. File existence is not checked. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `token` | `string` | Opaque one-shot token of 32 lowercase hex characters, valid for 30 seconds, bound to the requesting window and superseded by the next successful call. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Exchanges a list of tracks for a one-shot **token** that lets the next drag out of
this window carry those files. The host checks the parameter shape, then the
document origin, then normalises the paths to native paths and validates them the same way as
`queue.addPaths`; only then is a token minted. When the drag actually starts the
host swaps the token for that already-validated list — **no path travels through
the page at drag time**.

**Get the token before `dragstart`.** The drag data store is writable only while
the `dragstart` handler runs synchronously; awaiting this call inside it makes the
later `setData` fail silently and the drag goes out empty. Request it on
`pointerdown`, keep it, and use it synchronously in `dragstart`. A very fast
press-and-move can still outrun the request; without a token the drag is an
ordinary page drag.

The token is valid for 30 seconds, spent by the first drag that uses it, bound to
the requesting window, and superseded by the next successful call from the same window even
if it has not expired.

**Two things must be written in `dragstart`:**

1. `e.dataTransfer.setData('text/plain', 'fb2k-dnd-token/1:' + token)` — the host
   recognises a drag-out by this prefix. The `text/plain` slot is therefore taken;
   the host blanks it before the drag leaves, so text targets receive an empty
   string rather than the token.
2. `e.dataTransfer.effectAllowed = 'copy'` — **required**. Once files are
   attached, a *move* is carried out by the drop target (Explorer moves by default
   when the destination is on the source's drive), so the host attaches no files
   to a drag whose allowed effects are wider than copy. Leaving it unset means
   `copy | move | link`, which gets no files.

**The outcome of a drag-out:**

- When the host accepts the token, it runs the drag itself with the files attached.
  When the drag ends, the page's `dragend` reports the outcome in
  `dataTransfer.dropEffect`: `'copy'` when a target took the files, `'none'` when the
  drag was cancelled or no target accepted it. The host also sends
  `dnd:dragCompleted` with the same `result`. The two travel separately; if the event
  arrives after `dragend`, that `dragend` reports `'none'` and the event is the
  authoritative result.
- When the host refuses, it sends `dnd:dragEnded` with
  `{ result: 'failed', code, error }` as the drag
  starts. `code` is `PERMISSION_DENIED` (token unknown, expired, spent, superseded
  or from another window), `INVALID_PARAMS` (`effectAllowed` was not `'copy'`) or
  `OPERATION_FAILED` (the file list could not be attached). The drag is not
  cancelled: the host clears the token string and the drag goes on as a web drag
  without files, so a drop inside the page (such as dragging an album onto a
  playlist) still works. The host cancels the drag only if the token string cannot
  be cleared.

While the drag is in progress the host window waits for the drop target exactly
as it does for a plain HTML5 drag. Drags without the token prefix continue
normally and send neither event.

What lands is always a physical file: a track inside a cue sheet or multi-track
container drags the whole container, an `archive://` / `unpack://` entry drags the
whole archive, and several requested entries can collapse into one file.

Error codes: `NOT_FOUND` (calling window has no drag-drop registration),
`ORIGIN_DENIED` (origin not trusted; reported after shape errors and before any path is looked at),
`NOT_SUPPORTED` (`dragOut` is `false`), `INVALID_PARAMS` (`paths` missing, empty
or not all strings), `INVALID_PATH` (an entry has no local file behind it;
`paths[i]` indexes the supplied array), `PERMISSION_DENIED` (an entry refused by
path security; `paths[i]` indexes the normalised, de-duplicated list),
`OPERATION_FAILED` (a token could not be created). Messages never contain a path.
Handler failures resolve with an error envelope; transport failures can still reject.
A valid token is consumed before checking the allowed effects or attaching files,
so a drag-start failure also requires a fresh token before retrying.

```js
let token = null;
el.addEventListener('pointerdown', async () => {
    token = null;
    const r = await fb2k.invoke('dnd.prepareDrag', { paths: [trackPath] });
    if (r.success) token = r.token;
});
el.addEventListener('dragstart', (e) => {
    if (!token) return;
    e.dataTransfer.setData('text/plain', 'fb2k-dnd-token/1:' + token);
    e.dataTransfer.effectAllowed = 'copy';
});
fb2k.on('dnd:dragEnded', (p) => console.warn('drag-out refused:', p.code, p.error));
fb2k.on('dnd:dragCompleted', (p) => console.log('drag-out ended:', p.result));
```

### dnd.startDrag

<!-- api-schema:begin dnd.startDrag -->
Not implemented: always fails with `NOT_SUPPORTED`. Use `dnd.prepareDrag` instead.

This method takes no parameters.

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

::: tip Drag Out Delegation
Drag out functionality is provided by `dnd.prepareDrag`. This method returns `{ success: false, code: 'NOT_SUPPORTED' }`.

The Promise resolves to this error envelope rather than rejecting — the host delivers handler-level errors as normal responses, so check `res.success` explicitly. Transport failures can still reject.
:::

```js
const r = await fb2k.invoke('dnd.startDrag'); // resolves: { success: false, code: 'NOT_SUPPORTED' }
```

## Interaction delivery and limitations

`dnd.getPathsAsync` and `dnd.getCapabilities` both resolve the calling window
from the message's own HWND, so a page cannot read another window's drag session.
Paths are withheld from untrusted origins while HTML5 drag events keep working, so
branch on `paths` and `html5` independently rather than hiding all drop
affordances at once. `dnd.startDrag` reports the current native limitation for
dragging content out of the window rather than implementing an OLE drag source.


## Independent resolution

### dnd.resolveAsync

<!-- api-schema:begin dnd.resolveAsync -->
Experimental API; it may change in future releases.

Resolve explicit paths, handles or playlist rows without changing playlists, the queue, or file tags. Exactly one input is required; empty path and handle arrays are allowed. Native processing can update metadata caches and show progress UI. The receipt means accepted, not completed.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | No | Paths to expand with native filtering; use handles for an explicit subsong. At most 256 items. |
| `handles` | `ResolveHandle[]` | No | Handles to load metadata for, preserving order, duplicates, and subsongs. At most 256 items. |
| `handles[].path` | `string` | Yes | Media location without a \|subsong:N suffix. Must not be empty. |
| `handles[].subsong` | `integer` | No | Decoder-assigned subsong identifier; zero for an ordinary single-track file. Between `0` and `4294967295` inclusive. Default: `0`. |
| `rows` | `DndRowSource` | No | Playlist rows at a snapshot version, taken without filtering or expansion. The result remembers them as the source of a later MOVE. |
| `rows.playlistGuid` | `string` | Yes | Source playlist GUID. |
| `rows.contentVersion` | `string` | Yes | contentVersion of the dnd.getPlaylistSnapshot pages the rows were read from. |
| `rows.indices` | `integer[]` | Yes | Rows in ascending order, without duplicates. Must not be empty. At most 2048 items. Each item: at least `0`. |
| `noFilter` | `boolean` | No | Disable native presorting and duplicate removal for paths. Input restriction and exclusion preferences still apply. Allowed only with paths; defaults to false. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `operationId` | `string` | Opaque operation identifier. |
| `status` | `"pending"` | Current operation state. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.getResolveState

<!-- api-schema:begin dnd.getResolveState -->
Experimental API; it may change in future releases.

Query this document's operation, including when completion preceded its receipt. Unknown, expired, released, and other documents' IDs all fail with NOT_FOUND.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `operationId` | `string` | Yes | Opaque ID bound to the exact window and document that accepted the operation. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `status` | `"pending" \| "ready" \| "cancelled" \| "failed"` | Current operation state. |
| `cancellationRequested` | `boolean` | Whether result cancellation has been requested. |
| `nativePending` | `boolean` | True until an actual native callback reaches the main thread. False does not imply the work slot is free: result validation can still be pending. |
| `count` | `integer` | Item count, present only for ready results. |
| `failureCode` | `string` | Failure reason, present only for failed results. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.getResolvedItems

<!-- api-schema:begin dnd.getResolvedItems -->
Experimental API; it may change in future releases.

Read a continuous page from a ready result without parsing or reading files again. The actual count can be smaller than requested to fit the 64 KiB response budget.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `operationId` | `string` | Yes | ID returned by resolveAsync in this document. Must not be empty. |
| `start` | `integer` | No | Zero-based start; values at or past the end return an empty page. Between `0` and `9007199254740991` inclusive. Default: `0`. |
| `count` | `integer` | No | Maximum number of items to return. Between `1` and `256` inclusive. Default: `100`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `operationId` | `string` | Opaque operation identifier. |
| `start` | `integer` | Requested zero-based start, echoed unchanged. |
| `count` | `integer` | Actual item count; advance by start + count to read the next page. |
| `total` | `integer` | Total number of items in the ready collection. |
| `items` | `ResolvedItem[]` | Continuous prefix fitting the requested count and response budget. |
| `items[].index` | `integer` | Stable zero-based position in the result. |
| `items[].handle` | `string` | Public handle key, including the subsong suffix when needed. |
| `items[].path` | `string` | Canonical media location. |
| `items[].subsong` | `integer` | Decoder-assigned subsong identifier; not necessarily a consecutive index. |
| `items[].metadataAvailable` | `boolean` | Metadata cache availability, not a playback or decoding guarantee. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.cancelResolve

<!-- api-schema:begin dnd.cancelResolve -->
Experimental API; it may change in future releases.

Give up this operation's host result. This does not promise to stop native work or revoke ordinary handles already returned. Native work keeps its slot until callback.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `operationId` | `string` | Yes | Opaque ID bound to the exact window and document that accepted the operation. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `cancellationRequested` | `boolean` | Whether result cancellation has been requested. |
| `nativePending` | `boolean` | Whether an actual native callback is still outstanding. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.releaseResolved

<!-- api-schema:begin dnd.releaseResolved -->
Experimental API; it may change in future releases.

Release a terminal operation. Pending operations fail with OPERATION_PENDING. Unknown native work retains its internal reservation even after release.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `operationId` | `string` | Yes | Opaque ID bound to the exact window and document that accepted the operation. Must not be empty. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.suggestPlaylistName

<!-- api-schema:begin dnd.suggestPlaylistName -->
Experimental API; it may change in future releases.

Ask foobar2000 for a playlist name using the same ready handle collection. No playlist is created; an unavailable suggestion has an empty name.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `operationId` | `string` | Yes | Opaque ID bound to the exact window and document that accepted the operation. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `available` | `boolean` | Whether foobar2000 suggested a name. |
| `name` | `string` | Suggested name, or an empty string when unavailable. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd:resolveCompleted

<!-- api-schema:begin event:dnd:resolveCompleted -->
First terminal state, delivered once only to the live originating document. It may precede the receipt; use getResolveState to recover. Later cancellation, invalidation, and release do not emit it again. Completion does not prove every file was readable.

Sent to the page of the window or panel it concerns.

**Payload**

| Field | Type | Description |
| --- | --- | --- |
| `operationId` | `string` | Opaque operation identifier. |
| `status` | `"ready" \| "cancelled" \| "failed"` | Current operation state. |
| `count` | `integer` | Item count, present only for ready results. |
| `failureCode` | `string` | Failure reason, present only for failed results. |
<!-- api-schema:end -->

### dnd.setReceiveEnabled

<!-- api-schema:begin dnd.setReceiveEnabled -->
Experimental API; it may change in future releases.

Enable native COPY reception for subsequent gestures in the Visual main window. Drags started in a page of this component, in this window or another, and data foobar2000 cannot import stay with the page's HTML5 handling. Disabling immediately revokes the active region; a gesture taken over never falls back to HTML5.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | Yes | False also revokes the current region immediately. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `enabled` | `boolean` | Whether subsequent Enter callbacks use native reception. |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | Accepted means owned input was queued, not that parsing or COPY completed. |
| `supported` | `boolean` | Format check only; does not guarantee readable media. |
| `nativeSource` | `boolean` | SDK format classification, not source authorization. |
| `retiredThrough` | `integer` | Highest retired layout version. |
| `sessionId` | `string` | Latest gesture in this document. |
| `requestId` | `string` | Query to answer; absent when no query is pending. |
| `requestExpiresInMs` | `integer` | Remaining query lifetime; reads do not extend it. |
| `layoutVersion` | `integer` | Last authorized layout; its grant may have expired. |
| `targetId` | `string` | Last authorized page target. |
| `operationId` | `string` | Use existing resolve methods to query this document-owned operation. |
| `failureCode` | `string` | Reason for rejection when known. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.getReceiveState

<!-- api-schema:begin dnd.getReceiveState -->
Experimental API; it may change in future releases.

Recover the latest receive state and pending region query for this document.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `enabled` | `boolean` | Whether subsequent Enter callbacks use native reception. |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | Accepted means owned input was queued, not that parsing or COPY completed. |
| `supported` | `boolean` | Format check only; does not guarantee readable media. |
| `nativeSource` | `boolean` | SDK format classification, not source authorization. |
| `retiredThrough` | `integer` | Highest retired layout version. |
| `sessionId` | `string` | Latest gesture in this document. |
| `requestId` | `string` | Query to answer; absent when no query is pending. |
| `requestExpiresInMs` | `integer` | Remaining query lifetime; reads do not extend it. |
| `layoutVersion` | `integer` | Last authorized layout; its grant may have expired. |
| `targetId` | `string` | Last authorized page target. |
| `operationId` | `string` | Use existing resolve methods to query this document-owned operation. |
| `failureCode` | `string` | Reason for rejection when known. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.setReceiveRegion

<!-- api-schema:begin dnd.setReceiveRegion -->
Experimental API; it may change in future releases.

Authorize one immutable rectangular target for the current host query. Late or retired queries fail with STALE_TARGET. Keep the region unchanged until revocation is acknowledged.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `sessionId` | `string` | Yes | Opaque session from this document's receive state. |
| `requestId` | `string` | Yes | Current host-issued query, valid for 250 ms from issue. |
| `layoutVersion` | `integer` | Yes | Retire the previous layout before changing the region. Between `1` and `9007199254740991` inclusive. |
| `targetId` | `string` | Yes | Page-defined target identity, at most 128 UTF-8 bytes. |
| `rect` | `DndReceiveRect` | Yes | Entire receiving rectangle, without holes or occlusion. |
| `rect.left` | `number` | Yes | Inclusive CSS-pixel left edge. |
| `rect.top` | `number` | Yes | Inclusive CSS-pixel top edge. |
| `rect.right` | `number` | Yes | Exclusive CSS-pixel right edge. |
| `rect.bottom` | `number` | Yes | Exclusive CSS-pixel bottom edge. |
| `viewport` | `DndReceiveViewport` | Yes | Viewport measured with the rectangle. |
| `viewport.width` | `number` | Yes | Window innerWidth in CSS pixels. |
| `viewport.height` | `number` | Yes | Window innerHeight in CSS pixels. |
| `viewport.devicePixelRatio` | `number` | Yes | Window devicePixelRatio at measurement. |
| `viewport.scale` | `number` | Yes | visualViewport.scale; must equal 1. |
| `viewport.offsetX` | `number` | Yes | visualViewport.offsetLeft; must equal 0. |
| `viewport.offsetY` | `number` | Yes | visualViewport.offsetTop; must equal 0. |
| `viewport.scrollX` | `number` | Yes | Window scrollX; must equal 0. |
| `viewport.scrollY` | `number` | Yes | Window scrollY; must equal 0. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `enabled` | `boolean` | Whether subsequent Enter callbacks use native reception. |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | Accepted means owned input was queued, not that parsing or COPY completed. |
| `supported` | `boolean` | Format check only; does not guarantee readable media. |
| `nativeSource` | `boolean` | SDK format classification, not source authorization. |
| `retiredThrough` | `integer` | Highest retired layout version. |
| `sessionId` | `string` | Latest gesture in this document. |
| `requestId` | `string` | Query to answer; absent when no query is pending. |
| `requestExpiresInMs` | `integer` | Remaining query lifetime; reads do not extend it. |
| `layoutVersion` | `integer` | Last authorized layout; its grant may have expired. |
| `targetId` | `string` | Last authorized page target. |
| `operationId` | `string` | Use existing resolve methods to query this document-owned operation. |
| `failureCode` | `string` | Reason for rejection when known. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd.revokeReceiveRegion

<!-- api-schema:begin dnd.revokeReceiveRegion -->
Experimental API; it may change in future releases.

Retire a layout and acknowledge that it can be changed. Repeating the same revocation is safe.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `sessionId` | `string` | Yes | Session whose layout is being retired. |
| `layoutVersion` | `integer` | Yes | Retire this layout and all earlier versions; await the reply before changing DOM. Between `1` and `9007199254740991` inclusive. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `enabled` | `boolean` | Whether subsequent Enter callbacks use native reception. |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | Accepted means owned input was queued, not that parsing or COPY completed. |
| `supported` | `boolean` | Format check only; does not guarantee readable media. |
| `nativeSource` | `boolean` | SDK format classification, not source authorization. |
| `retiredThrough` | `integer` | Highest retired layout version. |
| `sessionId` | `string` | Latest gesture in this document. |
| `requestId` | `string` | Query to answer; absent when no query is pending. |
| `requestExpiresInMs` | `integer` | Remaining query lifetime; reads do not extend it. |
| `layoutVersion` | `integer` | Last authorized layout; its grant may have expired. |
| `targetId` | `string` | Last authorized page target. |
| `operationId` | `string` | Use existing resolve methods to query this document-owned operation. |
| `failureCode` | `string` | Reason for rejection when known. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### dnd:receiveChanged

<!-- api-schema:begin event:dnd:receiveChanged -->
Native receive state or region query for the owning document. Query getReceiveState to recover a missed event.

Sent to the page of the window or panel it concerns.

**Payload**

| Field | Type | Description |
| --- | --- | --- |
| `enabled` | `boolean` | Whether subsequent Enter callbacks use native reception. |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | Accepted means owned input was queued, not that parsing or COPY completed. |
| `supported` | `boolean` | Format check only; does not guarantee readable media. |
| `nativeSource` | `boolean` | SDK format classification, not source authorization. |
| `retiredThrough` | `integer` | Highest retired layout version. |
| `sessionId` | `string` | Latest gesture in this document. |
| `requestId` | `string` | Query to answer; absent when no query is pending. |
| `requestExpiresInMs` | `integer` | Remaining query lifetime; reads do not extend it. |
| `layoutVersion` | `integer` | Last authorized layout; its grant may have expired. |
| `targetId` | `string` | Last authorized page target. |
| `operationId` | `string` | Use existing resolve methods to query this document-owned operation. |
| `failureCode` | `string` | Reason for rejection when known. |
<!-- api-schema:end -->

### dnd.getHoverSummary

<!-- api-schema:begin dnd.getHoverSummary -->
Experimental API; it may change in future releases.

Classify the calling document's actual drag session without reading file contents or expanding directories. The first query starts bounded attribute work. Counts are type hints; filter settings and addability remain unknown.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `sessionId` | `string` | Yes | Explicit session from dnd:enter or receiveChanged; arbitrary paths are not accepted. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `sessionId` | `string` | Actual Enter session belonging to this document. |
| `state` | `"pending" \| "ready" \| "unavailable"` | Query again while pending; unavailable does not mean an empty payload. |
| `basis` | `"enter-file-list"` | Counts describe only the CF_HDROP snapshot captured at Enter. |
| `addability` | `"unknown"` | User filtering and successful decoding are not established by this query. |
| `total` | `integer` | File-list entries, not expanded track count; omitted when the count is unknown. |
| `counts` | `DndHoverCounts` | Mutually exclusive categories whose sum equals total; present only when ready. |
| `counts.mediaCandidates` | `integer` | Files recognized by an installed input's path predicate, not successful decodes. |
| `counts.playlists` | `integer` | Files matching an installed playlist loader's declared extension. |
| `counts.archives` | `integer` | Files matching extensions declared by installed archive readers. |
| `counts.imageCandidates` | `integer` | Files matching the SDK picture-picker mask, not successful image decodes. |
| `counts.directories` | `integer` | Directories identified from attributes without expansion. |
| `counts.unknown` | `integer` | Entries whose type could not be classified without content access. |
| `reason` | `"no-file-list" \| "input-limit" \| "classification-failed"` | Why classification was unavailable, without disclosing paths. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->
