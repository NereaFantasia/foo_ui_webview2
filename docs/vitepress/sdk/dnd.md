# fb.dnd Drag and Drop

`fb.dnd` exposes the host's view of an external file drag so a page can obtain
real filesystem paths, which the HTML5 `File` object deliberately withholds. It also
lets a page drag tracks *out* of the window as real files; see
[Dragging files out](#dragging-files-out).

::: warning Experimental
The methods and events in [Hover classification](#hover-classification),
[Native reception](#native-reception),
[Copying resolved tracks to an existing playlist](#copying-resolved-tracks-to-an-existing-playlist),
[Dragging rows between windows](#dragging-rows-between-windows) and
[Resolve paths or handles](#resolve-paths-or-handles) may change in later 2.x releases. They
require version 2.4.0 or later of the component and the SDK. See
[Experimental APIs](../reference/versioning.md#experimental-apis).
:::

## Hover classification

### getHoverSummary(sessionId)

Signature: `fb.dnd.getHoverSummary(sessionId: string): Promise<DndGetHoverSummaryResponse>`

Query candidate type counts for a session received through `dnd:enter` or `onReceiveChanged`.
The first call starts attribute queries; poll again while `state` is `pending`. `BUSY` means
another session owns the single classification slot. No file contents are read and directories
are not expanded. Pages allowed to call the bridge can obtain counts even without path access. This method never
accepts arbitrary paths or returns filenames.

When ready, `counts` separates `mediaCandidates`, `playlists`, `archives`, `imageCandidates`,
`directories` and `unknown`. Categories are exclusive and sum to `total`, the CF_HDROP entry
count at Enter. Mixed native data is not counted beyond its file-list projection. Without a
usable file list, `state` is `unavailable`; an unknown total is omitted rather than reported as zero.

Installed inputs provide path-only media predicates; playlist and archive categories use their
registered extensions. Image candidates follow the SDK picture-picker mask. Local fixed-disk
attributes distinguish files from directories. Explicit UNC paths, non-fixed drives, reparse points,
offline items and failed attribute queries remain unknown. A parent directory can still redirect
a fixed-drive path to other storage; attribute calls have no guaranteed time limit.
Limits are 256 entries, 4096 UTF-8 bytes per path and
64 KiB total. `reason` reports `no-file-list`, `input-limit` or `classification-failed` when unavailable.

`addability` remains `unknown`: the public SDK does not expose the current incoming restriction
and exclusion masks, and path recognition does not prove successful decoding. This query does not
promise import counts or alter drop acceptance. The snapshot belongs to the original document,
expires 60 seconds after leave/drop or after five minutes without an end, and is replaced by the
next Enter. A changed payload at Drop does not rewrite the Enter snapshot.

## Native reception

The Visual main window can receive native track objects without converting them to file lists.
Reception only parses the input. Once ready, use the existing COPY methods to add it to a playlist.
Other hosting modes currently return `NOT_SUPPORTED`.

Subscribe before enabling reception. Each query carries a `sessionId` and `requestId`.
Answer with one stable, unobscured rectangle and the measured viewport. Queries are issued at
most every 100 ms and expire 250 ms after issue, including communication time. A missed query
or accepted `operationId` can be recovered with `getReceiveState`.

Before moving, covering or disabling the target, call `revokeReceiveRegion` and await its
successful reply. Then change the DOM and use a higher `layoutVersion`. Expiration alone does
not release this obligation; a confirmed ended session does. Keep root scrolling, automatic
layout changes and visual viewport panning disabled while authorized. Window geometry, DPI
or zoom changes end the gesture.

An accepted drop returns COPY and an `operationId`; this does not prove parsing or insertion
succeeded. Query the resolve state or wait for its completion event, then prepare and commit
a COPY. A gesture taken over never reaches HTML5 or older `dnd:drop` listeners, even on rejection.
Drags started in a page of this component, such as reordering rows or rows dragged in from a popup,
and data foobar2000 cannot import are not taken over: they keep the HTML5 events and `dnd:*` events
they had with reception disabled, even when they carry files for dragging out.

### setReceiveEnabled(enabled)

Signature: `fb.dnd.setReceiveEnabled(enabled: boolean): Promise<DndSetReceiveEnabledResponse>`

Enable the next gesture. Disabling immediately revokes the active region. Navigation and
host recreation discard the setting; it is not persisted.

### getReceiveState()

Signature: `fb.dnd.getReceiveState(): Promise<DndGetReceiveStateResponse>`

Read this document's latest gesture. The next gesture replaces it; accepted resolve operations
remain queryable under the existing resolve lifetime rules.

### setReceiveRegion(options)

Signature: `fb.dnd.setReceiveRegion(options: DndSetReceiveRegionParams): Promise<DndSetReceiveRegionResponse>`

Supply `sessionId`, `requestId`, `layoutVersion`, `targetId`, `rect` and `viewport`.
The rectangle uses CSS pixels and exclusive right/bottom edges. The viewport contains
`width`, `height`, `devicePixelRatio`, `scale`, `offsetX`, `offsetY`, `scrollX` and `scrollY`.
`scale` must be 1; offsets and root scroll positions must be zero. Renewals preserve the same
rectangle and target until revocation. Late answers return `STALE_TARGET`.

### revokeReceiveRegion(sessionId, layoutVersion)

Signature: `fb.dnd.revokeReceiveRegion(sessionId: string, layoutVersion: number): Promise<DndRevokeReceiveRegionResponse>`

Retire a layout and pending answers. Repeating the same revocation is safe. A missing or failed
reply does not authorize a DOM change; retry or query until the session is confirmed ended.

### onReceiveChanged(handler)

Signature: `fb.dnd.onReceiveChanged(handler: (payload: DndReceiveChangedPayload) => void): () => void`

Receive region queries and state updates for this document. Call the returned function to unsubscribe.

## Copying resolved tracks to an existing playlist

A ready resolve result can be copied directly into a specified existing playlist. The host
retains the original native collection; the page does not need to rebuild it from handle
strings. A new playlist uses `prepareNewPlaylistCopy`. A result resolved from playlist rows
can also be moved, within its own playlist or to another one. Linking is not supported.

### getPlaylistSnapshot(playlistGuid, start?, count?)

Signature: `fb.dnd.getPlaylistSnapshot(playlistGuid: string, start?: number, count?: number): Promise<DndGetPlaylistSnapshotResponse>`

Returns the GUID, opaque content version and a continuous page of track identities. Pages
contain at most 256 items and fit a 64 KiB response budget. Use the returned count to advance.
Content edits, including a reorder of identical tracks, invalidate the version; selection,
focus, renaming and reordering playlists do not.

### prepareCopy(options)

Signature: `fb.dnd.prepareCopy(options: DndPrepareCopyParams): Promise<DndPrepareCopyResponse>`

Pass `resolveOperationId`, `playlistGuid`, and `placement: 'append' | 'insert'`.
Insert requires `position` and the original `contentVersion`; append forbids both.
The independent `clearSelection`, `selectInserted`, and `focusInserted` options default to
false. Focus does not activate the playlist or start playback. Empty sources skip backup,
insertion, selection and focus.

`effect` is `'copy'` by default. `'move'` needs a result resolved from `rows`:

- Into the rows' own playlist, the rows are reordered in one call. `position` and
  `contentVersion` use the coordinates and version the rows were read at. A move that
  changes nothing completes without an undo point.
- Into another playlist, the source rows are removed only after the insertion is confirmed.
  If removal does not complete, the status is `partial`, the inserted rows stay, and
  `sourceFailureCode` gives the reason. `sourceRemovedCount` is `0` when the source rows were
  kept; when it is absent, removal started but could not be confirmed, so the rows may be gone.
  Each playlist gets its own undo point; the two steps are not one transaction.

Moving a playing or queued row to another playlist keeps playback and the queue entry,
but they lose their playlist position.

Preparation does not write playlist content or undo history. Tickets belong to the exact
document: at most two per document and four per process, with one active COPY at a time.
Preparation expires after 120 seconds or the source's original expiry, whichever is earlier.
Internal queue playlists are unavailable.

### prepareNewPlaylistCopy(options)

Signature: `fb.dnd.prepareNewPlaylistCopy(options: DndPrepareNewPlaylistCopyParams): Promise<DndPrepareNewPlaylistCopyResponse>`

Prepare a COPY into a new playlist with `resolveOperationId` and the exact `name`.
The name may be empty, must not contain NUL, and is limited to 1024 UTF-8 bytes.
Use `fb.dnd.suggestPlaylistName(resolveOperationId)` first if the page needs a suggested name.
The selection and focus options are the same as for `prepareCopy`.

```typescript
import { fb } from 'foo-webview-sdk/bridge';

async function prepareNewList(resolveOperationId: string, name: string) {
    const ticket = await fb.dnd.prepareNewPlaylistCopy({
        resolveOperationId, name, selectInserted: true, focusInserted: true,
    });
    if (ticket.success === false) throw new Error(ticket.error);
    return ticket.copyId;
}
```

Pass that ID to `commitCopy`, then use the same state, cancellation and release methods.
Preparation does not create anything; committing an empty source also creates nothing.
For these tickets, `newPlaylistName` identifies the intent and `playlistGuid` is empty.
After confirmed creation, `playlistCreated` is true and `actualPlaylistGuid` identifies
the created playlist. Creation or insertion failures never trigger automatic deletion.
One undo can remove the copied tracks, but does not remove the playlist itself.

### commitCopy(copyId)

Signature: `fb.dnd.commitCopy(copyId: string): Promise<DndCommitCopyResponse>`

The first receipt reports acceptance as `pending`. Repeating the call reads the current
state and never repeats the write. Source permissions are checked before backup and again
before insertion. These checks cannot make the native SDK call atomic.

### getCopyState(copyId)

Signature: `fb.dnd.getCopyState(copyId: string): Promise<DndGetCopyStateResponse>`

Query the actual result even if the source was released or the target later disappeared.
`completed` confirms all requested actions; `partial` confirms creation or insertion but not
all requested actions; `unknown` means a creation or insertion result could not be determined.
An unknown insertion can still retain a confirmed `playlistCreated` and `actualPlaylistGuid`.
Never automatically retry an unknown outcome.

`insertedCount` is present only when observed. `selectionApplied` and `focusApplied` confirm
the requested actions; false means not requested or not confirmed, not proof of no effect.
A move within one playlist reports `movedCount` and the block's new `position` instead of
`insertedCount`. A move to another playlist also reports the source side:
`sourceRemovalAttempted` means its undo backup was entered, `sourceRemovalReturned` that the
removal call returned, and `sourceRemovedCount` is present only when observed: `0` means
no row was removed, and its absence next to `sourceFailureCode` means the rows may have been removed.
`undoHistoryMayHaveChanged` remains true once backup was entered, even if COPY later failed.
The host does not automatically undo failed work. Terminal results remain available for 120 seconds.

### cancelCopy(copyId)

Signature: `fb.dnd.cancelCopy(copyId: string): Promise<DndCancelCopyResponse>`

Cancellation before creation or backup has no playlist or undo effects. Once `tooLate` is true, cancellation
only prevents later steps; it cannot revoke a native call already entered. Cancellation after
backup but before insertion preserves the backup evidence: it records `failed` for an existing
target or `partial` if this ticket already created a playlist.

### releaseCopy(copyId)

Signature: `fb.dnd.releaseCopy(copyId: string): Promise<DndReleaseCopyResponse>`

Release prepared or terminal tickets when done. Pending and committing tickets return
`OPERATION_PENDING`. Navigation hides the old document's tickets and suppresses its events.

### onCopyCompleted(handler)

Signature: `fb.dnd.onCopyCompleted(handler: (payload: DndCopyCompletedPayload) => void): () => void`

Subscribe before committing. The terminal event is sent at most once to the originating
document and can precede the receipt. Query `getCopyState` to recover a missed event, and call
the returned function to unsubscribe. A successful query means the result was read, not that
COPY itself succeeded.

## Dragging rows between windows

Rows can be dragged between the main window and a popup, and the window that takes the drop
copies or moves them. The host does not carry rows from page to page: the source page puts a
row descriptor into the drag under a data type of its own, and the target page reads it on
`drop` and commits it as it would its own rows. The resolve result and the COPY ticket belong
to the target document. Default UI and Columns UI panels are not covered; their drags arrive as
`'external'` and are limited to COPY.

```typescript
import { fb } from 'foo-webview-sdk/bridge';

const ROWS = 'application/x-my-theme-rows+json';

// Source page. contentVersion is the one getPlaylistSnapshot returned with these rows.
function startRowDrag(e: DragEvent, playlistGuid: string, contentVersion: string, indices: number[]) {
    e.dataTransfer?.setData(ROWS, JSON.stringify({ playlistGuid, contentVersion, indices }));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove';
}

// Target page.
function onRowDragOver(e: DragEvent) {
    if (!e.dataTransfer?.types.includes(ROWS)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move';
}

async function onRowDrop(e: DragEvent, playlistGuid: string, contentVersion: string, position: number) {
    const raw = e.dataTransfer?.getData(ROWS);
    if (!raw) return;
    e.preventDefault();
    const effect = e.dataTransfer?.dropEffect;
    if (effect !== 'copy' && effect !== 'move') return;
    const accepted = await fb.dnd.resolveAsync({ rows: JSON.parse(raw) });
    if (accepted.success === false) return; // STALE_TARGET: the source rows changed
    let state = await fb.dnd.getResolveState(accepted.operationId);
    while (state.success && state.status === 'pending') {
        await new Promise(resolve => setTimeout(resolve, 30));
        state = await fb.dnd.getResolveState(accepted.operationId);
    }
    if (state.success === false || state.status !== 'ready') return;
    const ticket = await fb.dnd.prepareCopy({
        resolveOperationId: accepted.operationId, playlistGuid,
        placement: 'insert', position, contentVersion, effect,
    });
    if (ticket.success === false) return;
    await fb.dnd.commitCopy(ticket.copyId);
    // Once getCopyState reports a terminal status, call releaseCopy and releaseResolved.
}
```

The browser's default `dropEffect` does not inspect modifier keys (it remains `copy` regardless of whether Ctrl or Shift is pressed), so page scripts must inspect modifier states and assign `dropEffect` explicitly as shown above. When a page reports `link`, the host relays `link` to the source window but takes no native action; `prepareCopy` accepts only `copy` and `move`.

With native reception enabled, rows dragged from another window are still delivered to the page; rows carrying drag-out files follow the same handling.

Receiving `'move'` in the source page `dragend` event indicates only that the target accepted the gesture. The target commits changes after drop, and commit operations may still fail with `STALE_TARGET` or `LOCKED`, or complete in `partial` state. Do not delete the source rows yourself. Listen for `playlist:itemsReordered` for moves within a playlist, and `playlist:itemsAdded` and `playlist:itemsRemoved` for moves between playlists.

Any page or external process can construct row descriptors. A `contentVersion` mismatch rejects stale rows with `STALE_TARGET`. The version does not authenticate the sender. `source: 'other-window'` indicates gesture origin only and carries no security authorization.

## How it works

Windows delivers a dropped file list to the native window, not to the page, and
the browser’s `File` object does not expose the filesystem path. Unless native reception takes over a gesture, `fb.dnd` supplies these paths alongside HTML5 drag events.

The host tracks each drag as a *session* with an id, and publishes it to the
top-level document as `window.__fbDndSession` before any `dnd:*` listener runs.

## Accepting a drop

A page accepts a drop the HTML5 way: `dragover` calls `preventDefault()` over the
element that takes it. Where no handler does, the host refuses the drop for the
page: the cursor shows "forbidden", releasing there emits no `dnd:drop`, and the browser does not open the file. File inputs still accept files, and editable fields still accept text.

During the first 500 ms after entering the window, the cursor defaults to copy before the page responds, preventing transient flashes of the forbidden icon; drops during this interval are delivered normally. Thereafter, the cursor updates dynamically based on page responses.

```javascript
document.getElementById('playlist')?.addEventListener('dragover', (event) => {
    if (fb.dnd.hasFiles()) {
        event.preventDefault(); // accept here; everywhere else is refused
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    }
});
```

## Reading paths

Three ways, in decreasing reliability.

### getPathsAsync(sessionId?)

Signature: `fb.dnd.getPathsAsync(sessionId?: string): Promise<DndGetPathsAsyncResponse>`

Queries the host directly. This is the reliable choice, and the one to use inside
a HTML5 `drop` handler: it reads host state rather than a snapshot pushed to the
page, so it does not depend on message delivery order. Safe to call after `await`,
since it never touches `event.dataTransfer`.

Paths come back in the same order as `DataTransfer.files`, so a page can pair them
by index.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `sessionId` | `string` | No | Session to query, from a `dnd:*` payload. Omit to query the session that is active or most recently ended for this window |

Returns `{ sessionId, paths, resolvedPaths, source? }`. A new drag replaces the session. An ended session remains available for 60 seconds. Without a leave or drop it expires after five minutes. A missing session has `sessionId: ""` and no `source`. `paths` and `resolvedPaths` are
always the same length, and both are empty when the session expired, carried no
file list, or the origin is not trusted with paths. See
[Shortcut targets](#shortcut-targets) for `resolvedPaths`.

Reads host memory only. The shortcut targets were resolved once when the drag
arrived, so calling this repeatedly costs no filesystem access.

```javascript
document.addEventListener('drop', async (event) => {
    event.preventDefault();
    const res = await fb.dnd.getPathsAsync();
    if (res.success === false) throw new Error(res.error);
    const { paths } = res;
    if (paths.length) {
        await fb2k.invoke('playlist.addPaths', { paths });
    }
});
```

### The `dnd:drop` event

Authoritative, because the drop payload carries the final list — a source may
change it after `dnd:enter`. It arrives on its own schedule relative to the page's
own `drop` handler, so treat it as a notification rather than a replacement for
the handler.

```javascript
fb.on('dnd:drop', (data) => {
    console.log(data.sessionId, data.paths, data.x, data.y);
});
```

| Field | Type | Description |
| --- | --- | --- |
| `sessionId` | `string` | Correlates `dnd:enter`, `dnd:leave` and `dnd:drop` for one drag gesture |
| `paths` | `string[]` | Absolute filesystem paths, in `DataTransfer.files` order; empty when withheld |
| `resolvedPaths` | `(string \| null)[]` | Shortcut target per index, or `null`. Always the same length as `paths`. See [Shortcut targets](#shortcut-targets) |
| `x`, `y` | `number` | Cursor position in client-area physical pixels — divide by `devicePixelRatio` for CSS pixels |
| `keyState` | `number` | Win32 `MK_*` modifier / mouse-button mask at drop time |
| `source` | `'self' \| 'other-window' \| 'external'` | Where the drag came from. See [Where a drag came from](#where-a-drag-came-from) |

`dnd:enter` carries `sessionId`, `paths`, `resolvedPaths`, `hasFiles`, `source` and
the same cursor fields; `dnd:leave` carries only `sessionId`.

### Where a drag came from

The `source` field in `dnd:enter`, `dnd:drop`, and `getPathsAsync` distinguishes between gestures originating from the current window and files dragged from outside. If the page already handles internal drag-and-drop via HTML5 events, this property allows ignoring duplicate host-dispatched paths:

| Value | The drag started in |
| --- | --- |
| `'self'` | this window's page, with or without a drag token |
| `'other-window'` | another window of the same foobar2000: the main window or a popup |
| `'external'` | anywhere else: Explorer, another application, another foobar2000 process, or a Default UI / Columns UI panel |

The host tags drag gestures initiated within its managed windows and reads the tag when entering destination windows. Because external applications could fabricate similar tags, `source` should only guide drop handling and must not serve as a security boundary.

```javascript
fb.on('dnd:drop', ({ source, paths }) => {
    if (source === 'self') return; // the page's own drop handler has it
    void fb.queue.addPaths(paths);
});
```

### getPaths()

Signature: `fb.dnd.getPaths(): string[]`

The snapshot stays available for 1.5 seconds after leave or drop unless replaced earlier. Returns an empty array when
there is no snapshot, when the drag carries no file list, when the origin is not
trusted with paths, or when the host has not published the session yet — a fast
drag can reach the page's `drop` handler before publication completes. This method is
recommended only for optimistic UI rendering; use `getPathsAsync` for reliable data fetching.

```javascript
const optimistic = fb.dnd.getPaths();
```

### hasFiles()

Signature: `fb.dnd.hasFiles(): boolean`

Useful during `dragover`, when `dataTransfer.files` is empty. The page can also check `dataTransfer.types.includes('Files')`. Carries the same timing caveat as `getPaths`; the authoritative
value is the `hasFiles` field of the `dnd:enter` payload.

```javascript
element.addEventListener('dragover', (event) => {
    if (fb.dnd.hasFiles()) {
        event.preventDefault();
    }
});
```

## Shortcut targets

Dragging a shortcut puts the `.lnk` file itself in the dropped list, and
foobar2000 cannot play it directly. So each path source above is accompanied by a corresponding
array of shortcut targets: `resolvedPaths` on the `dnd:enter` / `dnd:drop`
payloads and on `getPathsAsync`, and `getResolvedPaths()` for the snapshot.

`paths` is never rewritten. Its indices align strictly with `DataTransfer.files`; resolved targets are provided alongside original paths rather than replacing them, allowing applications to select the appropriate path.

### getResolvedPaths()

Signature: `fb.dnd.getResolvedPaths(): (string | null)[]`

Always the same length as `getPaths()`. An entry is `null` whenever no target is
available:

- the path is not a `.lnk` shortcut
- the shortcut points at a shell namespace object such as the recycle bin rather
  than at a file
- the recorded target is too long to be read back intact. Windows caps the target
  it hands out at `MAX_PATH`, and a truncated path would name a *different* file,
  so it is refused rather than reported
- COM was not available on the host thread that reads shortcuts
- resolution was skipped to keep the drop responsive

`null` is used in every one of those cases — never an empty string — so a
truthiness test is enough to tell "resolved" from "not resolved".

::: warning Resolved targets represent recorded paths and do not guarantee file existence
Broken shortcuts do not return `null`. Windows returns the static target path recorded inside the `.lnk` file regardless of whether the file still exists on disk, so a non-null entry indicates only that a target path was recorded.

The host deliberately omits disk probing to avoid blocking the drag-source UI thread during synchronous drag interactions. Applications should handle nonexistent targets when consuming paths, for example by checking `addedCount` and `invalidCount` returned by `playlist.addPaths`.
:::

```javascript
const paths = fb.dnd.getPaths();
const targets = fb.dnd.getResolvedPaths();

// A shortcut plays its target; anything else plays itself
const playable = paths.map((path, i) => targets[i] ?? path);
await fb2k.invoke('playlist.addPaths', { paths: playable });
```

Synchronous snapshot read, so it carries the same timing caveat as `getPaths()`.
The reliable equivalent is the `resolvedPaths` field of `getPathsAsync()`.

Only `.lnk` is resolved. `.url` internet shortcuts, `.library-ms` library
definitions and virtual search results all report `null`.

::: tip Why resolution can be skipped
The host reads shortcut targets on its UI thread while the source application
waits for the drop to be accepted, so blocking there would freeze drag and drop
system-wide. A shortcut pointing at an unreachable network share can block for
seconds inside Windows, with no way to interrupt it. The host therefore works to
a time budget for the whole drop and reports `null` for whatever is left, rather
than making the user wait. Ordinary files never consume any of that budget.
:::

## Capabilities

### getCapabilities()

Signature: `fb.dnd.getCapabilities(): Promise<DndGetCapabilitiesResponse>`

What this window's integration can currently deliver. Not constant for the
window's lifetime: navigating to a different origin can withdraw path access while
leaving HTML5 drag events intact.

| Field | Type | Description |
| --- | --- | --- |
| `html5` | `boolean` | Page still receives standard HTML5 drag events |
| `paths` | `boolean` | Real filesystem paths are obtainable |
| `hosting` | `'visual' \| 'standard'` | How the window hosts its WebView |
| `pathsUnavailableReason` | `string` | Present only when `paths` is `false` |
| `dragOut` | `boolean` | Files can be dragged out through [`prepareDrag`](#preparedrag-paths) |
| `dragOutUnavailableReason` | `string` | Present only when `dragOut` is `false` |

```javascript
const caps = await fb.dnd.getCapabilities();
if (caps.success === false) throw new Error(caps.error);
if (!caps.paths) {
    console.warn('paths unavailable:', caps.pathsUnavailableReason);
}
```

`pathsUnavailableReason` is one of `origin-untrusted`, `inner-target-not-found`,
`forward-unavailable`, `chain-failed`, or `register-failed`.

`dragOutUnavailableReason` is one of `not-visual-hosting` (a DUI / CUI panel, where
Chromium owns the drag source), `runtime-too-old` (the WebView2 Runtime predates
the drag-start event this feature needs; Edge 144 or newer is required), or
`register-failed`. `paths` and `dragOut` are independent: check the one you need.

Subscribe to `dnd:capabilitiesChanged` to react to a change. Its payload carries
the same `html5`, `paths`, `hosting`, `pathsUnavailableReason`, `dragOut` and
`dragOutUnavailableReason` fields.

```javascript
fb.on('dnd:capabilitiesChanged', (caps) => {
    dropZoneEl.hidden = !caps.paths;
});
```

## Where paths are available

| Host | HTML5 drag events | Real paths |
| --- | --- | --- |
| Main window, popup window (`hosting: 'visual'`) | Yes | Yes |
| DUI / CUI panel (`hosting: 'standard'`) | Yes | No — reports `inner-target-not-found` |

A panel's WebView owns its drop target in a separate process, which the host
cannot take over. Check `getCapabilities()` before showing UI that depends on
paths, rather than assuming the outcome from the window type.

Only the built-in virtual origin and the current development server origin qualify for real paths. Other pages with bridge access receive empty path arrays. An untrusted page’s bridge calls reject with `ORIGIN_DENIED`. HTML5 drag events keep working in
that case, so a page that hides all drop affordances when `paths` is `false` loses
working functionality — branch on the two flags independently.

### Iframes

Paths are published to the top-level document only. Inside an `<iframe>`,
`window.__fbDndSession` stays `null`, and `getPaths()` / `getResolvedPaths()`
return an empty array rather than throwing. A framed page that needs paths must
receive them from the main frame over `postMessage`, which puts the decision to
share them where it belongs.

## Dragging files out

Reverse drag-out: allows users to drag draggable page elements directly into Windows File Explorer or external applications as real files. The page never directly handles raw paths during the drag gesture; instead, it requests a single-use token in advance. When the drag starts, the token is written to DataTransfer, and the host resolves it to the validated file list and runs the drag itself. When the drag ends, [`dnd:dragCompleted`](#ondragcompleted-handler) and the `dropEffect` of the element's `dragend` report the outcome.

Check `dragOut` on [`getCapabilities()`](#getcapabilities) before offering the
gesture.

### prepareDrag(paths)

Signature: `fb.dnd.prepareDrag(paths: string[]): Promise<DndPrepareDragResponse>`

Validates the paths and returns a token for the next drag out of this window.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | Yes | Locations to drag out, at least one. Accepts native paths, `file://` URLs, `file-relative://` URLs (portable-mode relative paths resolved by foobar2000), `archive://` and `unpack://` entries, and `path\|subsong:N` syntax (the subsong suffix is stripped to drag the container); accepts either `path` or `absolutePath` from track objects |

Returns `{ success: true, token }`. The token is opaque; the only thing to do with
it is pass it to [`applyDragToken`](#applydragtoken-datatransfer-token).

::: warning Call before drag begins, not inside `dragstart`
The drag data store is writable only during synchronous execution of the `dragstart` handler. Performing `await` inside `dragstart` causes subsequent `setData` calls to fail silently, resulting in drops without files. Request and cache tokens during `pointerdown` (or `mousedown`), then inject the token synchronously inside `dragstart`. If dragging begins before token acquisition completes, the operation proceeds as a standard web drag gesture.
:::

Token rules:

- valid for **30 seconds**
- **spent** by the first drag that uses it
- bound to the **window** that requested it
- **superseded** by the next successful `prepareDrag` from the same window, even if it has
  not expired — only the most recent token is live

A token that breaks any of these is refused when the drag starts, with a
`dnd:dragEnded` of `PERMISSION_DENIED`, and the drag goes on as an ordinary page
drag without files.

::: tip What arrives at the target is always a physical file
A track inside a CUE sheet or multi-track container exports the underlying container file; `archive://` and `unpack://` items export the entire archive file. Multiple track entries may coalesce into a single physical file, and internal cuesheet/subsong offsets do not accompany the exported files.
:::

Paths are normalised to native paths and then validated the same way as for
`queue.addPaths`. Handler failures resolve with an error envelope rather than
rejecting; test `success`. Transport failures can still reject.

::: warning No existence check
Validation does not guarantee that the file exists. A deleted or renamed file
can still get a token, but an accepted drop does not prove that the target copied
it. If the list can go stale, check the files before calling or verify the copied
files independently of `dragend`.
:::

| `code` | Meaning |
| --- | --- |
| `NOT_FOUND` | The calling window has no drag-drop registration |
| `ORIGIN_DENIED` | The document origin is not trusted to drag files out. Checked before any path is inspected |
| `NOT_SUPPORTED` | `dragOut` is `false` for this window |
| `INVALID_PARAMS` | `paths` missing, empty, or not all strings |
| `INVALID_PATH` | Specified item does not map to a local file (e.g. network stream or `cdda://` track); `paths[i]` reflects the index in the input array |
| `PERMISSION_DENIED` | Specified item rejected by path security policy; `paths[i]` reflects the index in the normalized, deduplicated list |
| `OPERATION_FAILED` | A token could not be created |

Error messages never contain a path.

### applyDragToken(dataTransfer, token)

Signature: `fb.dnd.applyDragToken(dataTransfer: DataTransfer, token: string): void`

Writes the token into a `dragstart` event so the host attaches the files. Must be
called synchronously inside the `dragstart` handler. It does two things, and both
are required:

1. Sets `text/plain` to the token payload (`fb2k-dnd-token/1:` followed by token), overriding existing text content so the host recognizes the gesture as a file drag-out
2. Sets `effectAllowed` to `'copy'`

::: danger `effectAllowed` must be exactly `'copy'`
After files are attached, the drop action is executed directly by the destination application. When destination and source reside on the same drive partition, Windows File Explorer defaults to moving files. To prevent source files from being deleted by external targets, the host strictly requires copy-only gestures: if `effectAllowed` permits wider operations than copy, the host refuses to attach files (emitting `dnd:dragEnded` with `INVALID_PARAMS`) and falls back to a standard web drag. Omitting `effectAllowed` implies `copy | move | link` and likewise prevents file attachment. Do not modify `effectAllowed` after calling `applyDragToken`.
:::

The `text/plain` slot is not available for page text during a drag-out. The host
blanks it before the drag leaves, so a text editor as the drop target receives an
empty string, never the token.

Once the host accepts the token, it runs the drag with the page's drag image and
data. The `dragend` that follows reports the outcome in `dropEffect`: `'copy'` when a
target took the files, `'none'` otherwise.
[`onDragCompleted`](#ondragcompleted-handler) receives the same outcome. If that event
arrives after `dragend`, that `dragend` reports `'none'` and the event is the
authoritative result.

```javascript
let token = null;

trackEl.addEventListener('pointerdown', async () => {
    token = null;
    const r = await fb.dnd.prepareDrag([trackPath]);
    if (r.success) token = r.token;
});

trackEl.addEventListener('dragstart', (e) => {
    if (token) fb.dnd.applyDragToken(e.dataTransfer, token);
    // no token yet: an ordinary drag of whatever the page set
});

trackEl.addEventListener('dragend', (e) => {
    // 'copy' — a target took the files; 'none' — cancelled or refused
    console.log(e.dataTransfer.dropEffect);
});
```

### onDragEnded(handler)

Signature: `fb.dnd.onDragEnded(handler: (payload: DndDragEndedPayload) => void): () => void`

Subscribes to `dnd:dragEnded`, sent when the host refuses, at the moment the drag
starts, to attach files. Returns an unsubscribe function.

The drag is not cancelled: it goes on as an ordinary page drag without files, so a
drop inside the page still works. Only in the rare case that the token text cannot be
blanked is the drag cancelled. A drag-out the host accepts does not raise this event;
[`onDragCompleted`](#ondragcompleted-handler) reports its outcome.

| Field | Type | Description |
| --- | --- | --- |
| `result` | `'failed'` | Always `'failed'` |
| `code` | `string` | `PERMISSION_DENIED` (token unknown, expired, spent, superseded or from another window), `INVALID_PARAMS` (`effectAllowed` was not `'copy'`), `OPERATION_FAILED` (the file list could not be attached) |
| `error` | `string` | Human-readable reason. Never contains a path |

A valid token is consumed before checking `effectAllowed` or attaching the file list. After `INVALID_PARAMS` or `OPERATION_FAILED`, request a fresh token before retrying.

```javascript
const off = fb.dnd.onDragEnded(({ code, error }) => {
    token = null; // mint a fresh one next time
    console.warn('drag-out refused:', code, error);
});
```

### onDragCompleted(handler)

Signature: `fb.dnd.onDragCompleted(handler: (payload: DndDragCompletedPayload) => void): () => void`

Subscribes to `dnd:dragCompleted`, sent when a drag-out whose token the host accepted
ends. Returns an unsubscribe function.

| Field | Type | Description |
| --- | --- | --- |
| `result` | `'copy' \| 'none'` | `'copy'` when a target took the files; `'none'` when the drag was cancelled or no target accepted it |

Hosts before 2.4.0 do not send this event; there, read the outcome from the element's
`dragend`. The element's `dragend` fires when the drag ends, so cleanup can stay there.

### What to expect during a drag-out

- Drag gestures with valid tokens attach physical files if accepted by the host; if attachment fails, they fall back to standard web drags without external files, while internal page drop handlers remain functional. Dropping into File Explorer produces neither files nor raw token strings. If token text cannot be sanitized, the gesture is cancelled.
- Drag gestures without tokens (text, images, hyperlinks) are unaffected and raise neither `dnd:dragEnded` nor `dnd:dragCompleted`.
- During drag interactions, the host window waits synchronously for destination responses, as it does for a plain page drag. External application delays cannot be bypassed by the page.
- Inside an `<iframe>`, `prepareDrag()` rejects with `NOT_SUPPORTED`. Request the token in the top-level page. The host cancels touch-initiated drags before page `dragstart` handlers run.

## Not supported

### startDrag(type?)

Signature: `fb.dnd.startDrag(type?: string): Promise<DndStartDragResponse>`

This endpoint does not start a drag and ignores its argument. The host handler
**resolves** with `{ success: false, code: 'NOT_SUPPORTED' }` rather than rejecting.
Test `success`; transport failures can still reject. Use
[`prepareDrag`](#preparedrag-paths) with
[`applyDragToken`](#applydragtoken-datatransfer-token) instead.

```javascript
const r = await fb.dnd.startDrag('files');
if (r.success === false) console.log(r.code); // 'NOT_SUPPORTED'
```

## Resolve paths or handles

Use `resolveAsync({ paths })` to expand explicit paths, `resolveAsync({ handles })`
to retain handle order, duplicates and subsongs while loading metadata, or
`resolveAsync({ rows })` to take playlist rows as they are for a later MOVE. Supply exactly
one input; empty path and handle arrays are valid. `noFilter` applies only to paths.
`rows` takes `playlistGuid`, the `contentVersion` from `getPlaylistSnapshot`, and 1 to
2048 ascending `indices`; a changed version fails with `STALE_TARGET`. String handles split
only a final `|subsong:N`; `#` remains part of the path. Object handles use
`{ path, subsong }`, with no suffix in `path`.

These calls do not change playlists, the queue, or file tags. Native processing can
read files, update metadata caches and show progress UI. It can retain unreadable or
missing files as handles with `metadataAvailable: false`. That flag is a cache
observation, not a playback guarantee.

Subscribe before invoking. The completion event can precede the receipt; querying
the returned ID always recovers the current state. This example uses events for
notification and queries for control flow:

```typescript
import { fb } from 'foo-webview-sdk/bridge';

const off = fb.dnd.onResolveCompleted(event => {
    console.log(event.operationId, event.status);
});
let operationId: string | undefined;
try {
    const accepted = await fb.dnd.resolveAsync({ handles: [] });
    if (accepted.success === false) throw new Error(accepted.error);
    operationId = accepted.operationId;

    let state = await fb.dnd.getResolveState(operationId);
    while (state.success && state.status === 'pending') {
        await new Promise(resolve => setTimeout(resolve, 250));
        state = await fb.dnd.getResolveState(operationId);
    }
    if (state.success === false) throw new Error(state.error);
    if (state.status === 'ready') {
        const page = await fb.dnd.getResolvedItems(operationId, 0, 100);
        if (page.success === false) throw new Error(page.error);
        console.log(page.items);
        // Continue at page.start + page.count until it reaches page.total
        const suggestion = await fb.dnd.suggestPlaylistName(operationId);
        if (suggestion.success && suggestion.available) console.log(suggestion.name);
    }
} finally {
    off();
    if (operationId) {
        await fb.dnd.cancelResolve(operationId);
        await fb.dnd.releaseResolved(operationId);
    }
}
```

Cancellation gives up the result through that operation ID. It does not revoke
handles already read and does not promise to stop native processing. A pending
operation cannot be released; `releaseResolved` returns `OPERATION_PENDING`
until the native callback and result checks finish. If cleanup runs while work is
pending, retry release after a terminal state. No extra completion event follows
cancelling or releasing a ready result.

IDs belong to the exact requesting window and document. Navigation, host replacement
or closing the page invalidates them; unknown, expired, released and foreign IDs
all return `NOT_FOUND`. Untrusted origins return `ORIGIN_DENIED` before path
resolution. Every exposed result passes current MediaRead checks. Those checks do
not sandbox every nested read performed inside native directory, playlist, CUE or
archive expansion.

| Limit | Value |
| --- | --- |
| `paths` or `handles` input | Up to 256 entries, 4096 UTF-8 bytes per path before and after normalization, 64 KiB total. `rows` accepts up to 2048 indices |
| Native work and result validation | One operation per process; cancellation keeps the slot until actual completion |
| Ready result | 2048 handles and 1 MiB compact identity JSON |
| Public registrations | Two per document, four per process, including pending and terminal records |
| Retained results and pending reservations | 4096 handles and 2 MiB; admission reserves one maximum result |
| Page | 1–256 requested items and 64 KiB compact success result |
| Terminal retention | 120 seconds from the first terminal state; reads and cancellation do not extend it |

A page contains a continuous prefix, and `count` is the actual number returned.
Continue at `start + count`. A start at or beyond `total` returns an empty page.
An individual item that cannot fit makes the result fail with `RESOURCE_LIMIT`.
Native expansion can exceed the retention limits before its callback; these limits
do not bound the SDK's internal peak memory.

`getResolveState` distinguishes logical state from `nativePending`.
A dispatch exception still returns the accepted ID, then records `OPERATION_FAILED`.
If dispatch may have started, native occupancy remains until a real callback arrives,
even if the failed public record is released. With no callback, this capability
continues to return `BUSY` until the host restarts.

The methods are `resolveAsync`, `getResolveState`, `getResolvedItems`,
`cancelResolve`, `releaseResolved`, and `suggestPlaylistName`.
Use `onResolveCompleted` for `dnd:resolveCompleted`. See the
[Bridge contracts](../api/dnd.md#independent-resolution) for parameter and result fields.
