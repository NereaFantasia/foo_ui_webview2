# `fb.playlist` playlist management

Every method on this page that takes a playlist (`index`, `playlistIndex`) accepts a `PlaylistRef`: the playlist's index, or the `guid` string that `getAll()`, `getActive()`, `create()` and `duplicate()` report. An index names whichever playlist is at that position when the host handles the call; a `guid` keeps naming the same playlist while others are added, removed or reordered, and normally fails with `NOT_FOUND` once that playlist is gone. For a missing playlist, `getTracks()` and `getTracksAt()` return empty pages, `getCount()` returns 0 and `getFocused()` returns `index: -1`. `fb.library.addToPlaylist` and `fb.artwork.getByPlaylistItem` take a `PlaylistRef` too.

## getAll()

Signature: `fb.playlist.getAll(): Promise<PlaylistGetAllResponse>`

Resolves with `{ playlists, count }`, every playlist as `PlaylistInfo[]` in playlist order, or with a failure envelope.

```javascript
const res = await fb.playlist.getAll();
if (res.success === false) throw new Error(res.error);
// res.playlists: [{index: 0, guid: "{…}", name: "Default", trackCount: 100, isActive: true, isPlaying: false, isLocked: false, canReorder: true, isAutoplaylist: false}, ...]
```

::: tip `PlaylistInfo` has no duration
`PlaylistInfo` does not expose a `duration` field. Its fields are `index`, `guid`, `name`, `trackCount`, `isActive`, `isPlaying`, `isLocked`, `canReorder` and `isAutoplaylist`; `getActive()` and `getPlaying()` report the duration.
:::

When populating menus or selectors, store the `guid` of each playlist and pass it upon user selection:

```javascript
const res = await fb.playlist.getAll();
if (res.success === false) throw new Error(res.error);
const target = res.playlists.find((p) => p.name === 'Favorites');
// Using GUID ensures targeting the intended playlist even if indices shift concurrently
if (target) await fb.library.addToPlaylist(['E:\\Music\\song.flac'], target.guid);
```

## getActive() / setActive(index)

Signature: `fb.playlist.getActive(): Promise<PlaylistGetActiveResponse>`

Signature: `fb.playlist.setActive(index: PlaylistRef): Promise<PlaylistSetActiveResponse>`

Gets or sets the active playlist. `getActive()` resolves with `PlaylistGetActiveResponse`: `found` is `false`, and the other fields are absent, when there is no active playlist.

```javascript
const info = await fb.playlist.getActive();
if (info.success === false) throw new Error(info.error);
// {found, index, guid, name, trackCount, isActive, isPlaying, isLocked, canReorder, duration}
if (info.found) console.log(info.index, info.name);

await fb.playlist.setActive(1);
```

## getTracks(index, start, count)

Signature: `fb.playlist.getTracks(playlist: PlaylistRef, start?: number, count?: number, formats?: Record<string, string>, fields?: string[]): Promise<PlaylistGetTracksResponse>`

Fetches a slice of playlist tracks. Resolves with the page object `{ playlist, start, count, total, tracks }`, where `tracks` contains `PlaylistTrackPartial` rows.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `start` | `number?` | Start offset, default 0 |
| `count` | `number?` | Maximum number of tracks, default 100 |
| `formats` | `Record<string, string>?` | Named Title Formatting columns; each row carries their values under `formats` |
| `fields` | `string[]?` | Nonempty list of track keys. Each row also keeps `index` and any requested `formats` |

```javascript
const page = await fb.playlist.getTracks(0, 200, 200, undefined, ['title', 'album']);
if (page.success === false) throw new Error(page.error);
console.log(`${page.tracks.length} of ${page.total}`);
```

`fields` draws from the same case-sensitive list `library.query` takes. Omit it to keep the whole row, which also carries `composer`, `comment` and the foo_playcount statistics. A rejected request, such as one naming an unknown field, resolves with `{ success: false, code: 'INVALID_PARAMS' }`.

Pages for an existing playlist carry `playlistGuid` and `contentVersion`, as does `getGroupRuns()`. Matching versions identify the same row order, even if tags have changed. Pass the version to methods accepting `expectedVersion` to reject stale row numbers with `STALE_TARGET`. A differing `contentVersion` indicates rows were inserted, deleted, reordered, or replaced concurrently, even if `total` remains unchanged.

## getTracksPage(index, start, count, formats?, fields?)

Signature: `fb.playlist.getTracksPage(index: PlaylistRef, start?: number, count?: number, formats?: Record<string, string>, fields?: string[]): Promise<PlaylistGetTracksResponse>`

Deprecated: the same call as `getTracks()`, resolving with the same page. Use `getTracks()`.

## getGroupRuns(patterns, index?)

Signature: `fb.playlist.getGroupRuns(patterns: string[], index?: PlaylistRef): Promise<PlaylistGetGroupRunsResponse>`

Calculates playlist groupings in order, returning boundary positions and counts without track rows.

A run is a maximal stretch of adjacent tracks whose group key is equal, compared case-insensitively over ASCII `A-Z`/`a-z`. Grouping preserves track order without reordering rows, so runs strictly mirror the playlist's physical sequence.

| Parameter | Type | Description |
| --- | --- | --- |
| `patterns` | `string[]` | One or two Title Formatting expressions; the second sub-groups within each run |
| `index` | `PlaylistRef?` | Playlist to group; defaults to the active playlist |

```javascript
const res = await fb.playlist.getGroupRuns([
  '%album artist% | %album%',
  "$if(%discnumber%,'Disc '%discnumber%,)",
]);
if (res.success === false) throw new Error(res.error);
const { runs, total } = res;
// runs[1].sub[0].start is an absolute row index, not an offset in the parent
```

On success, `runs` covers the whole playlist. For a non-empty playlist, `runs[0].start` is 0, adjacent runs meet end to end, and the `count` values sum to `total`. An empty playlist returns `total: 0` and `runs: []`. `sub` appears only when two patterns are specified, and its `start` uses the same absolute basis as the parent's.

Pair it with `getTracks()` to drive a grouped virtual list: runs provide group header positions to compute total scroll height, while track rows in the visible viewport are fetched on demand. A 100k-track playlist yields roughly 10k top-level runs only if each run contains about 10 tracks on average. Response overhead depends on group key lengths and secondary runs, whereas track rows scale with requested fields and metadata.

If a pattern places every track into its own group, `runs` length equals `total`. The host imposes no arbitrary ceiling on run counts; choose patterns that effectively consolidate contiguous tracks.

Malformed `patterns` or expressions that fail to compile resolve with `{ success: false, code: 'INVALID_PARAMS' }`; for empty or unparseable patterns, `details.pattern` indicates the failing index. A playlist index outside the valid range resolves with `INVALID_INDEX`; omitting the index when there is no active playlist resolves with `NO_ACTIVE_ITEM`.

## getMatchingRows(query, index?) / getTracksAt(index, rows, formats?, fields?)

Signature: `fb.playlist.getMatchingRows(query: string, index?: PlaylistRef): Promise<PlaylistGetMatchingRowsResponse>`

Signature: `fb.playlist.getTracksAt(index: PlaylistRef, rows: readonly number[], formats?: Record<string, string>, fields?: string[]): Promise<PlaylistGetTracksAtResponse>`

Filtering large playlists requires two steps: `getMatchingRows()` executes the query and returns matching row indices (`{ playlist, playlistGuid, contentVersion, total, items, count }`, with `items` in ascending order), followed by `getTracksAt()` to fetch row data for selected indices. `getTracksAt()` preserves the input order (matching `getTracks()` row format); indices past the end are skipped, negative indices fail with `INVALID_PARAMS`, and each returned row includes `index`.

```javascript
const guid = '{A9624480-77F0-4A2B-A76F-7EAB0C2EEC1C}';
const hits = await fb.playlist.getMatchingRows('artist HAS nachi', guid);
if (hits.success === false) {
  // details.param is 'query' when the query itself was refused
} else {
  const page = await fb.playlist.getTracksAt(guid, hits.items.slice(0, 50), undefined, ['title']);
  if (page.success && page.contentVersion === hits.contentVersion) console.log(page.tracks);
}
```

Queries rejected by the parser or containing `SORT BY` fail with `INVALID_PARAMS` carrying `details.param: 'query'`; the `error` text is in the host's language. Lowercase search terms match case-insensitively, while uppercase characters match exact casing only. When the targeted playlist does not exist, `getMatchingRows()` fails (with `INVALID_INDEX`, `NOT_FOUND`, or `NO_ACTIVE_ITEM`), whereas `getTracksAt()` returns an empty result identical to `getTracks()`.

The returned rows represent a point-in-time snapshot. When a `playlist:itemsAdded`, `itemsRemoved`, `itemsReordered`, or `itemsReplaced` event arrives with a mismatched `contentVersion`, discard the snapshot and re-query; because tag edits do not bump `contentVersion`, `metadb:changed` events also warrant re-fetching. Additionally, time-dependent queries (such as `%added% DURING LAST 2 WEEKS`) drift naturally without playlist events.

## playTrack(playlistIndex, trackIndex, options?)

Signature: `fb.playlist.playTrack(playlistIndex: PlaylistRef, trackIndex: number, options?: Omit<PlaylistPlayTrackParams, 'playlist' | 'playlistGuid' | 'index'>): Promise<PlaylistPlayTrackResponse>`

Starts a specific playlist item, as double-clicking it does. Resolves with `PlaylistPlayTrackResponse`; a row past the last one fails with `INVALID_INDEX`. With `deferred: true`, the host rechecks the playlist, row and any `expectedVersion` after the reply and skips playback if they no longer match. `muted: true` mutes before scheduling and does not restore the volume.

| Parameter | Type | Description |
| --- | --- | --- |
| `playlistIndex` | `PlaylistRef` | Playlist index or GUID |
| `trackIndex` | `number` | Track index |
| `options` | `Omit<PlaylistPlayTrackParams, 'playlist' \| 'playlistGuid' \| 'index'>?` | `deferred` and `muted` default to `false`. `expectedVersion` checks the row order |

```javascript
await fb.playlist.playTrack(0, 4); // Fifth item in the first playlist
await fb.playlist.playTrack(0, 0, { muted: true });
```

## add(index, paths)

Signature: `fb.playlist.add(index: PlaylistRef, paths: string[]): Promise<PlaylistAddPathsResponse>`

Adds files, folders or URLs. Explicit subsongs come first. foobar2000 expands, deduplicates and sorts the remaining paths. Paths over 2048 UTF-8 bytes are skipped and counted in `invalidCount`. Use `addSequential()` to preserve input order.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `paths` | `string[]` | Paths or URLs |

```javascript
const r = await fb.playlist.add(0, ['E:\\Music\\song1.flac', 'E:\\Music\\song2.mp3']);
if (r.success === false) throw new Error(r.error);
console.log(`Added ${r.addedCount} tracks`);
```

## removeTracks(index, indices)

Signature: `fb.playlist.removeTracks(playlist: PlaylistRef, indices: number[], expectedVersion?: string): Promise<PlaylistRemoveTracksResponse>`

Removes the specified track indices; indices past the last row are ignored, and negative indices fail with `INVALID_PARAMS`. Resolves with `PlaylistRemoveTracksResponse`; a playlist that blocks removing tracks, or whose lock refuses the change, fails with `LOCKED`.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `indices` | `number[]` | Track indices to remove |

```javascript
await fb.playlist.removeTracks(0, [0, 2, 5]);
```

## getPlaying()

Signature: `fb.playlist.getPlaying(): Promise<PlaylistGetPlayingResponse>`

Resolves with `PlaylistGetPlayingResponse`, the same shape as `getActive()`; `found` is `false` when foobar2000 has no playing playlist. The last playing playlist can still be available after stopping.

```javascript
const playing = await fb.playlist.getPlaying();
```

## getCount(index)

Signature: `fb.playlist.getCount(index: PlaylistRef): Promise<PlaylistGetTrackCountResponse>`

Returns the number of tracks in the playlist at `index` as `{ count }`; `count` is `0` when the playlist does not exist. It calls the host's `playlist.getTrackCount`. The host's `playlist.getCount` returns the number of playlists, which the SDK exposes as [`getPlaylistCount()`](#getplaylistcount).

```javascript
const r = await fb.playlist.getCount(0);
if (r.success === false) throw new Error(r.error);
console.log(r.count);
```

## create(name?)

Signature: `fb.playlist.create(name?: string, options?: Omit<PlaylistCreateParams, 'name'>): Promise<PlaylistCreateResponse>`

Creates an empty playlist and returns its `index` and `guid`. With no name, the host tries `New Playlist`, `New Playlist (2)`, `New Playlist (3)` and so on until it finds an unused name, ignoring case. If you delete `New Playlist (2)`, the next call can reuse it.

| Parameter | Type | Description |
| --- | --- | --- |
| `name` | `string?` | Omit or pass `undefined` for automatic naming. An empty string or an existing name is used as given. |
| `options` | `Omit<PlaylistCreateParams, 'name'>?` | Set `position` to insert the playlist at a specific index. By default it goes at the end. |

```javascript
const r = await fb.playlist.create();
if (r.success === false) throw new Error(r.error);
console.log(`New playlist index: ${r.index}`);
```

## remove(index) / clear(index)

Signature: `fb.playlist.remove(index: PlaylistRef): Promise<PlaylistRemoveResponse>`

Signature: `fb.playlist.clear(index: PlaylistRef): Promise<PlaylistClearResponse>`

Removes a playlist or clears all of its tracks.

```javascript
await fb.playlist.remove(2);
await fb.playlist.clear(0);  // Keep the playlist, remove its tracks
```

## rename(index, name)

Signature: `fb.playlist.rename(index: PlaylistRef, name: string): Promise<PlaylistRenameResponse>`

Renames a playlist. Resolves with `PlaylistRenameResponse`; a lock that refuses the new name fails with `LOCKED`.

```javascript
await fb.playlist.rename(0, 'Favorites');
```

## duplicate(index, name?)

Signature: `fb.playlist.duplicate(index: PlaylistRef, name?: string): Promise<PlaylistDuplicateResponse>`

Duplicates a playlist and resolves with `PlaylistDuplicateResponse`, whose `index` and `guid` identify the copy and `sourcePlaylist` and `sourcePlaylistGuid` identify the original. When `name` is omitted or empty, the new playlist is named with ` (Copy)` appended to the original name.

```javascript
const r = await fb.playlist.duplicate(0);
if (r.success === false) throw new Error(r.error);
console.log(`Duplicate index: ${r.index}`);
```

## addAsync(index, paths) / addSequential(index, paths)

Signature: `fb.playlist.addAsync(index: PlaylistRef, paths: string[]): Promise<PlaylistAddPathsAsyncResponse>`

Signature: `fb.playlist.addSequential(index: PlaylistRef, paths: string[]): Promise<PlaylistAddPathsSequentialResponse>`

[`addAsync`](../api/playlist.md#playlist-addpathsasync) adds direct stream URLs and explicit subsongs first, then files and folder contents in input order, retaining duplicates. Chapter expansion follows the player’s Add Files settings. Playlist files expand after the receipt. Match [`playlist:addComplete`](../api/events.md#playlist-addcomplete) by the receipt's `operationId` and read the number of rows added from the event's `addedCount`. `totalCount` counts accepted paths. Check `status` for `completed`, `partial`, `failed` or `cancelled`, since `success` is always `true`.

[`addSequential`](../api/playlist.md#playlist-addpathssequential) preserves the input order across all paths and returns the row of each track added.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `paths` | `string[]` | Files, folders or URLs |

```javascript
await fb.playlist.addAsync(0, ['E:\\Music\\Album']);
await fb.playlist.addSequential(0, paths);
```

## addHandles(index, handles)

Signature: `fb.playlist.addHandles(playlist: PlaylistRef, handles: PlaylistHandleRef[], options?: InsertedRowOptions): Promise<PlaylistAddHandlesResponse>`

Adds tracks by reference, without expanding folders or cue sheets. Each `PlaylistHandleRef` is a path with an optional `|subsong:N` suffix, or `{ path, subsong }`. Unusable entries are counted in `invalidCount`; when none is usable the call fails with `NOT_FOUND`.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `handles` | `PlaylistHandleRef[]` | Tracks to append |
| `options` | `InsertedRowOptions` | Optional. `clearSelection` clears the previous selection, `selectInserted` selects the new rows and `focusInserted` focuses the first new row, without activating the playlist or starting playback. Each defaults to `false` |

```javascript
await fb.playlist.addHandles(0, [
    { path: 'E:\\Music\\album.cue', subsong: 1 },
    { path: 'E:\\Music\\album.cue', subsong: 2 },
]);
```

## insertTracks(index, insertIndex, handles)

Signature: `fb.playlist.insertTracks(playlist: PlaylistRef, insertIndex: number, handles: PlaylistHandleRef[], expectedVersion?: string, options?: InsertedRowOptions): Promise<PlaylistInsertTracksResponse>`

Inserts tracks before row `insertIndex`; past the last row, they are appended. Resolves with `PlaylistInsertTracksResponse`.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `insertIndex` | `number` | Insertion position |
| `handles` | `PlaylistHandleRef[]` | Tracks to insert, as for `addHandles()` |
| `options` | `InsertedRowOptions` | Optional. `clearSelection` clears the previous selection, `selectInserted` selects the new rows and `focusInserted` focuses the first new row, without activating the playlist or starting playback. Each defaults to `false` |

```javascript
await fb.playlist.insertTracks(0, 5, handles);
```

## removeSelectedTracks(index)

Signature: `fb.playlist.removeSelectedTracks(index: PlaylistRef): Promise<PlaylistRemoveSelectedTracksResponse>`

Removes the selected rows from the playlist, saving an undo point first. A playlist that blocks removing tracks, or whose lock refuses the change, fails with `LOCKED`.

```javascript
await fb.playlist.removeSelectedTracks(0);
```

## getFocused(index) / setFocused(index, trackIndex)

Signature: `fb.playlist.getFocused(index: PlaylistRef): Promise<PlaylistGetFocusedTrackResponse>`

Signature: `fb.playlist.setFocused(playlist: PlaylistRef, trackIndex: number, expectedVersion?: string): Promise<PlaylistSetFocusedTrackResponse>`

Gets or sets the focused playlist track (cursor position). `getFocused()` returns `{ playlist, playlistGuid, index }`. With no focus, `index` is `-1`. A missing playlist returns only `index: -1` in addition to `success`. A negative `trackIndex` clears focus.

```javascript
const r = await fb.playlist.getFocused(0);
if (r.success === false) throw new Error(r.error);
console.log(`Focused index: ${r.index}`);
await fb.playlist.setFocused(0, 10);
```

## getSelection(index) / getSelectedTracks(index)

Signature: `fb.playlist.getSelection(index: PlaylistRef): Promise<PlaylistGetSelectionResponse>`

Signature: `fb.playlist.getSelectedTracks(index: PlaylistRef): Promise<PlaylistGetSelectedTracksResponse>`

Gets selected indices or selected track details.

- `getSelection()` resolves with `{ items: number[], count, playlist, playlistGuid, contentVersion }`.
- `getSelectedTracks()` resolves with `{ playlist, playlistGuid, contentVersion, count, tracks }`, where rows are complete `PlaylistTrack` objects without play statistics. An empty selection returns `tracks: []`; if the targeted playlist does not exist, it resolves with a failure envelope.

```javascript
const sel = await fb.playlist.getSelection(0); // {items: [0, 5, 10], count: 3}
const selected = await fb.playlist.getSelectedTracks(0);
if (selected.success === false) throw new Error(selected.error);
console.log(selected.tracks.length);
```

## setSelection(index, indices, clearOthers?) / selectAll(index) / deselectAll(index)

Signature: `fb.playlist.setSelection(playlist: PlaylistRef, indices: number[], clearOthers?: boolean, expectedVersion?: string): Promise<PlaylistSetSelectionResponse>`

Signature: `fb.playlist.selectAll(index: PlaylistRef): Promise<PlaylistSelectAllResponse>`

Signature: `fb.playlist.deselectAll(index: PlaylistRef): Promise<PlaylistDeselectAllResponse>`

Sets, selects all, or clears selection. `setSelection()` ignores indices past the last row and fails with `INVALID_PARAMS` on negative indices.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `indices` | `number[]` | Track indices to select |
| `clearOthers` | `boolean` | Clear existing selection first; defaults to `true` |

```javascript
await fb.playlist.setSelection(0, [1, 3, 5]);
await fb.playlist.selectAll(0);
await fb.playlist.deselectAll(0);
```

## moveTracks(index, indices, delta)

Signature: `fb.playlist.moveTracks(playlist: PlaylistRef, indices: number[], delta: number, expectedVersion?: string): Promise<PlaylistMoveTracksResponse>`

Moves playlist items by a relative delta. The call first replaces the selection with `indices`, so the caller's own selection is lost; an empty `indices` moves the current selection.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `indices` | `number[]` | Item indices to move |
| `delta` | `number` | Relative offset; positive moves down, negative moves up |

```javascript
await fb.playlist.moveTracks(0, [0, 1], 3);  // Down three slots
await fb.playlist.moveTracks(0, [5, 6], -2); // Up two slots
```

## sort(index, pattern, descending?, selectedOnly?)

Signature: `fb.playlist.sort(index: PlaylistRef, pattern: string, descending?: boolean, selectedOnly?: boolean): Promise<PlaylistSortResponse>`

Sorts tracks using a Title Formatting expression.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `PlaylistRef` | Playlist index or GUID |
| `pattern` | `string` | Title Formatting expression |
| `descending` | `boolean` | Descending order; defaults to `false` |
| `selectedOnly` | `boolean` | Sort selected items only; defaults to `false` |

```javascript
await fb.playlist.sort(0, '%artist%');
await fb.playlist.sort(0, '%date%', true); // Descending by date
```

## reorder(index, order) / shuffle(index) / reverse(index)

Signature: `fb.playlist.reorder(playlist: PlaylistRef, order: number[], expectedVersion?: string): Promise<PlaylistReorderResponse>`

Signature: `fb.playlist.shuffle(index: PlaylistRef): Promise<PlaylistShuffleResponse>`

Signature: `fb.playlist.reverse(index: PlaylistRef): Promise<PlaylistReverseResponse>`

Applies an explicit item order, shuffles tracks, or reverses the playlist. `order` must list each existing row exactly once. `order[i]` is the old index of the new row `i`.

```javascript
await fb.playlist.reorder(0, [3, 1, 0, 2]);
await fb.playlist.shuffle(0);
await fb.playlist.reverse(0);
```

## undo(index) / redo(index)

Signature: `fb.playlist.undo(index: PlaylistRef): Promise<PlaylistUndoResponse>`

Signature: `fb.playlist.redo(index: PlaylistRef): Promise<PlaylistRedoResponse>`

Undoes or redoes a playlist operation.

```javascript
await fb.playlist.undo(0);
await fb.playlist.redo(0);
```

## getUndoState(index)

Signature: `fb.playlist.getUndoState(index: PlaylistRef): Promise<PlaylistGetUndoStateResponse>`

Reports whether the playlist has a change to undo (`canUndo`) and a change to redo (`canRedo`). A lock on the playlist can still refuse `undo` or `redo` while `canUndo` or `canRedo` is `true`. The [`playlist:undoStateChanged`](../api/events.md#playlist-undostatechanged) event carries the same fields whenever they change, including after changes made outside the page.

```javascript
const state = await fb.playlist.getUndoState(0);
if (state.success) console.log(state.canUndo, state.canRedo);

fb.on('playlist:undoStateChanged', ({ playlistGuid, canUndo, canRedo }) => {
  console.log(playlistGuid, canUndo, canRedo);
});
```

## Autoplaylists

### isAutoplaylist(index)

Signature: `fb.playlist.isAutoplaylist(index: PlaylistRef): Promise<PlaylistIsAutoplaylistResponse>`

Returns `{ isAutoplaylist }`.

```javascript
const r = await fb.playlist.isAutoplaylist(0);
if (r.success === false) throw new Error(r.error);
if (r.isAutoplaylist) console.log('This is an autoplaylist');
```

### createAutoplaylist(name, query, sort?, keepSorted?)

Signature: `fb.playlist.createAutoplaylist(name: string | undefined, query: string, sort?: string, keepSorted?: boolean): Promise<PlaylistCreateAutoplaylistResponse>`

Creates an autoplaylist and returns its `index`, `guid` and actual `name` along with `playlist` and `query`. A query that foobar2000 cannot parse gives an empty playlist, and the call still succeeds.

| Parameter | Type | Description |
| --- | --- | --- |
| `name` | `string \| undefined` | Pass `undefined` for the first unused name among `New Autoplaylist`, `New Autoplaylist (2)`, `New Autoplaylist (3)` and so on, ignoring case. An empty string or an existing name is used as given. |
| `query` | `string` | foobar2000 query expression |
| `sort` | `string?` | Optional Title Formatting sort expression. When set, it overrides a `SORT BY` clause in `query`. For descending order, write `SORT DESCENDING BY` in `query` and omit `sort` |
| `keepSorted` | `boolean?` | Keep the list sorted; defaults to `false` |

```javascript
await fb.playlist.createAutoplaylist(
    undefined,
    '%added% DURING LAST 2 WEEKS',
    '%added%',
    true
);
```

### getAutoplaylistInfo(index)

Signature: `fb.playlist.getAutoplaylistInfo(index: PlaylistRef): Promise<PlaylistGetAutoplaylistInfoResponse>`

Reads autoplaylist metadata and editor capability without opening UI. Every successful response includes `editorAvailability` and `editorAvailabilityReason`, including ordinary playlists:

| `editorAvailability` | `editorAvailabilityReason` | Meaning |
| --- | --- | --- |
| `available` | `supported` | The provider declares editor support |
| `unavailable` | `noEditor` | The provider explicitly reports no editor |
| `unknown` | `legacyClient` | The client has no capability probe |
| `unknown` | `unverifiedLock` | An automatic-playlist lock has no capability probe |
| `unavailable` | `notAutoplaylist` | Standard static playlist |

`available` does not guarantee a dialog window will open. `unknown` permits an invocation attempt but cannot predict the result. An internal exception during provider query fails with `OPERATION_FAILED` rather than being classified as `unavailable`.

Use `provider` from either `getAutoplaylistInfo` or `getAutoplaylistQuery` to choose the editing method. Ordinary playlists report `isAutoplaylist: false` and omit `provider`, `source` and `keepSorted`.

| `provider` | `source` | Rules |
| --- | --- | --- |
| `builtin` | `sdk` | Read with `getAutoplaylistQuery` and edit with `setAutoplaylistQuery`. |
| `managed` | `sdk` | Read with `getAutoplaylistConfig` and edit with `setAutoplaylistConfig`. |
| `external` | `sdk` | Another or unidentified client owns the rules. Check native editor availability. |
| `lock` | `dui` | The lock's rules are unreadable. `keepSorted: false` is a placeholder. |

`source: 'dui'` means the playlist has no manager client and the lock name contains `Auto`. The name can match unrelated locks. It cannot tell you whether the Default UI created the playlist.

```javascript
const info = await fb.playlist.getAutoplaylistInfo(0);
if (info.success === false) throw new Error(info.error);
if (info.isAutoplaylist) {
    console.log(info.provider, info.source, info.keepSorted);
}
```

### getAutoplaylistQuery(index)

Signature: `fb.playlist.getAutoplaylistQuery(index: PlaylistRef): Promise<PlaylistGetAutoplaylistQueryResponse>`

Read the current `query` and `sort` from a built-in autoplaylist. Sorting embedded in the query stays in `query`. With no independent sort, `sort` is an empty string. Other providers and unreadable configurations return `null` for both fields and explain why in `note`. Older hosts may omit `sort`. Check both values before editing. Use `getAutoplaylistInfo` for editor availability.

```javascript
const res = await fb.playlist.getAutoplaylistQuery(0);
```

### setAutoplaylistQuery(playlist, options)

Signature: `fb.playlist.setAutoplaylistQuery(playlist: PlaylistRef, options: Omit<PlaylistSetAutoplaylistQueryParams, 'playlist' | 'playlistGuid'>): Promise<PlaylistSetAutoplaylistQueryResponse>`

Update a built-in autoplaylist using the exact texts from `getAutoplaylistQuery`. A mismatch returns `STALE_TARGET` with the current rules in `details.current`. The host compares text, so it cannot detect an edit that restored the original text. If `OPERATION_FAILED` includes `details.reason: "rollbackFailed"`, the rules are in an unknown state. Read them again before retrying.

| Option | Type | Meaning |
| --- | --- | --- |
| `expectedQuery` | `string` | Required. The previous query, including any sort clause. |
| `expectedSort` | `string` | Required. The previous independent sort, including an empty string. |
| `query` | `string` | New query. For descending order, include `SORT DESCENDING BY <pattern>` and set `sort` to `''`. |
| `sort` | `string` | Independent Title Formatting expression. Pass `''` to clear it. An explicit query sort conflicts with a nonempty `sort`. |
| `keepSorted` | `boolean` | Set to `true` to keep tracks sorted and prevent manual reordering. |

Supply at least one change. Omitted fields keep their values. A valid query can match no tracks. To preview the count, read `total` from `fb.library.query(query, undefined, 0)`. With a sort clause, use `fb.library.search(query, 0)` as in this example, which skips empty results.

```javascript
const before = await fb.playlist.getAutoplaylistQuery(0);
if (before.success && before.provider === 'builtin' &&
    typeof before.query === 'string' && typeof before.sort === 'string') {
    const query = '%genre% IS Rock SORT DESCENDING BY %date%';
    const preview = await fb.library.search(query, 0);
    if (preview.success && preview.total > 0) {
        const saved = await fb.playlist.setAutoplaylistQuery(before.playlistGuid, {
            expectedQuery: before.query,
            expectedSort: before.sort,
            query,
            sort: '',
            keepSorted: true,
        });
        if (saved.success === false) console.error(saved.code, saved.details);
    }
}
```

Success confirms the rules. Tracks rebuild asynchronously. Call `getTracks` again or listen for `playlist:itemsAdded`, `playlist:itemsRemoved`, `playlist:itemsReordered` and `playlist:itemsReplaced`.

To restore the previous rules, call `setAutoplaylistQuery` with `saved.query` and `saved.sort` as the expected texts and the previous `query`, `sort` and `keepSorted` from `before` as the new values.

### showAutoplaylistUI(playlist)

Signature: `fb.playlist.showAutoplaylistUI(playlist: PlaylistRef): Promise<PlaylistShowAutoplaylistUIResponse>`

Requests the native editor for a required `PlaylistRef`, without activating the playlist or starting playback. A numeric index selects the playlist at that position when the host first handles the request; all later work follows the resolved GUID. Pass a GUID when the target must remain stable during that first queueing period.

The promise resolves with `{ success: true, accepted: true, operationId, playlistGuid }` on acceptance. It does not wait for the native call or window to finish. Business failures before acceptance resolve with `{ success: false, error, code, details }`; after acceptance, failures arrive only through `onAutoplaylistUIResult`. Bridge transport failures can still reject the promise. See the [API error table and lifecycle rules](../api/playlist.md#playlist-showautoplaylistui).

Only one queued or executing call per GUID is allowed across the foobar2000 process. This protection ends when the native call returns, which may happen while a non-modal editor remains open. The provider decides window ownership and whether later calls reuse its window; the SDK cannot select an owner or promise reuse.

### onAutoplaylistUIResult(callback)

Signature: `fb.playlist.onAutoplaylistUIResult(callback: (event: PlaylistAutoplaylistUIResultPayload) => void): () => void`

Subscribes to `playlist:autoplaylistUIResult` and returns a function that removes the subscription. Subscribe **before** calling `showAutoplaylistUI`: the event may arrive before your code handles the acceptance response. Match by `operationId`, checking `playlistGuid` for the expected target. Each accepted operation produces at most one result for its original document; navigation or destruction discards delivery, with no fallback to the main window.

`success: true` means the native call returned normally; a lock entry also had to return `true`. It does not establish that a window appeared, changes were saved, editing was cancelled, or the window closed. Failure events carry `error`, `code` and `reason`. If the original document remains valid but the target was deleted during the call, `NOT_FOUND` / `targetGone` takes precedence over a simultaneous provider failure. Native actions already performed are not undone.

This example owns editor requests for one page. It tracks at most 16 requests and retains at most 16 early results. Dispose it when its view unmounts; `pagehide` also cleans up the page. Stopping observation does not close a provider's editor. Route the page's editor requests through the same consumer so other calls do not fill its early-result buffer.

```typescript
import { playlist, type PlaylistRef } from 'foo-webview-sdk/bridge';
import type { FBEventPayloadMap } from 'foo-webview-sdk';

type EditorResult = FBEventPayloadMap['playlist:autoplaylistUIResult'];
const MAX_PENDING = 16;
const pending = new Map<string, string>();
const early = new Map<string, EditorResult>();
let accepting = 0;
let disposed = false;

function handleResult(event: EditorResult) {
  if (pending.get(event.operationId) !== event.playlistGuid) return;
  pending.delete(event.operationId);
  if (event.success) {
    console.log('Native editor call returned', event.playlistGuid);
  } else {
    console.error(event.code, event.reason, event.error);
  }
}

const off = playlist.onAutoplaylistUIResult((event) => {
  if (disposed) return;
  if (pending.has(event.operationId)) {
    handleResult(event);
  } else if (accepting > 0) {
    if (early.size >= MAX_PENDING) {
      const oldest = early.keys().next().value;
      if (oldest !== undefined) early.delete(oldest);
      console.warn('An unmatched editor result was discarded');
    }
    early.set(event.operationId, event);
  }
});

async function openEditor(target: PlaylistRef) {
  if (disposed || pending.size + accepting >= MAX_PENDING) {
    throw new Error('Editor request tracking is unavailable');
  }
  accepting++;
  try {
    const accepted = await playlist.showAutoplaylistUI(target);
    if (disposed) return accepted;
    if (accepted.success === false) {
      console.error(accepted.code, accepted.details, accepted.error);
      return accepted;
    }
    pending.set(accepted.operationId, accepted.playlistGuid);
    const cached = early.get(accepted.operationId);
    early.delete(accepted.operationId);
    if (cached) handleResult(cached);
    return accepted;
  } finally {
    accepting--;
    if (accepting === 0) early.clear();
  }
}

function dispose() {
  disposed = true;
  off();
  pending.clear();
  early.clear();
  window.removeEventListener('pagehide', dispose);
}
window.addEventListener('pagehide', dispose, { once: true });

void openEditor('{12345678-1111-2222-3031-323334353637}').catch(console.error);
// Call dispose() when this view unmounts, too
```

Use actual `playlist:itemsAdded`, `playlist:itemsRemoved`, `playlist:itemsReordered`, `playlist:itemsReplaced` and `playlist:lockChanged` events to refresh affected state. A call result can prompt one reread, but does not report a configuration change or later edits in a non-modal window. Do not synthesize a changed event from it or wait for saved, cancelled or closed events.

### convertToAutoplaylist(index, query, sort?, keepSorted?)

Signature: `fb.playlist.convertToAutoplaylist(index: PlaylistRef, query: string, sort?: string, keepSorted?: boolean): Promise<PlaylistConvertToAutoplaylistResponse>`

Converts an existing playlist to an autoplaylist and keeps its name. Pass the playlist index or GUID followed by the query and optional sort settings.

```javascript
await fb.playlist.convertToAutoplaylist(0, '%rating% GREATER 3', '%rating%', true);
```

### removeAutoplaylist(index)

Signature: `fb.playlist.removeAutoplaylist(index: PlaylistRef): Promise<PlaylistRemoveAutoplaylistResponse>`

Releases an autoplaylist-manager client, including a third-party client, and keeps the current tracks in an ordinary playlist; the response's `source` is then `sdk`. If there is no manager client and only a compatible automatic-playlist lock is recognized, the call returns `source: 'dui'` with `note` and leaves the playlist unmodified; call `remove()` to delete it. A playlist that is not an autoplaylist fails with `NOT_FOUND`.

```javascript
await fb.playlist.removeAutoplaylist(0);
```

## isLocked(index) / getLockInfo(index)

Signature: `fb.playlist.isLocked(index: PlaylistRef): Promise<PlaylistIsLockedResponse>`

Signature: `fb.playlist.getLockInfo(index: PlaylistRef): Promise<PlaylistGetLockInfoResponse>`

`isLocked` reports whether the playlist has a lock. `getLockInfo` lists the operations the lock controls in `blockedOperations`. For `defaultAction`, the lock can handle the action or allow normal playback. `canReorder` is true when reordering is allowed. An autoplaylist blocks reordering while it keeps itself sorted. Only the host can add, remove, reorder or replace tracks in the JIT shadow playlist and `__webview_restore__` playlists. `pageLock` indicates a lock placed by `lock()`.

```javascript
const locked = await fb.playlist.isLocked(0);   // {isLocked}
const info = await fb.playlist.getLockInfo(0);   // {playlist, playlistGuid, isLocked, canReorder, blockedOperations, pageLock}
```

## lock(index, operations?) / unlock(index)

Signature: `fb.playlist.lock(index: PlaylistRef, operations?: readonly PageLockOperation[]): Promise<PlaylistLockResponse>`

Signature: `fb.playlist.unlock(index: PlaylistRef): Promise<PlaylistUnlockResponse>`

`lock` makes foobar2000 refuse the given operations on the playlist, whether foobar2000's user interface, another component or a method requests them. `operations` takes `add`, `remove`, `reorder`, `replace`, `rename` and `removePlaylist`; omitted, all six are refused. The lock is kept across restarts. Locking the playlist again replaces the operations. A playlist that another component already locks, such as an autoplaylist, fails with `LOCKED`.

`unlock` removes the lock. The user can remove it as well, under View > WebView2 UI > Unlock Playlist, because foobar2000's own interface does not show which playlists are locked.

```javascript
await fb.playlist.lock(0, ['add', 'remove', 'rename', 'removePlaylist']);
await fb.playlist.unlock(0);
```

## replaceAllAndPlay(options)

Signature: `fb.playlist.replaceAllAndPlay(options: PlaylistReplaceAllAndPlayParams): Promise<PlaylistReplaceAllAndPlayResponse>`

The host clears the playlist **before** resolving `paths`. If no tracks resolve, the call fails with `NOT_FOUND` and leaves the playlist empty. Set `stopFirst: false` to skip the initial stop. On success the host preserves path order, activates the playlist and plays or focuses `playIndex`. See [`playlist.replaceAllAndPlay`](../api/playlist.md#playlist-replaceallandplay) for other failure cases.

| Parameter | Type | Description |
| --- | --- | --- |
| `options.playlist` | `number?` | Playlist index. Use `playlistGuid` instead for a GUID. Omit both for the active playlist |
| `options.paths` | `string[]` | Paths to load; the rows follow this order |
| `options.playIndex` | `number?` | Row after expansion and skipping invalid paths. Defaults to `0` and falls back to `0` past the last row |
| `options.stopFirst` | `boolean?` | Stop current playback first; host default is `true` |
| `options.autoPlay` | `boolean?` | Start playback; host default is `true` |

```javascript
await fb.playlist.replaceAllAndPlay({
    playlist: 0,
    paths: ['E:\\Music\\album\\*.flac'],
    playIndex: 0
});
```

## reorderPlaylists(order)

Signature: `fb.playlist.reorderPlaylists(order: readonly number[] | readonly string[]): Promise<PlaylistReorderPlaylistsResponse>`

Reorders all playlists. `order` specifies the new arrangement, where every playlist must appear exactly once: pass either current numeric indices or `guid` identifiers obtained from `getAll()`. Indices are evaluated against the playlist collection at the time of execution, where concurrent insertions or deletions may cause playlist mismatch; using GUIDs guarantees targeting the intended playlists, and referencing a missing GUID fails with `NOT_FOUND`.

```javascript
await fb.playlist.reorderPlaylists([2, 0, 1]);

const all = await fb.playlist.getAll();
if (all.success) {
  await fb.playlist.reorderPlaylists(all.playlists.map((p) => p.guid).reverse());
}
```

## focusTrack(playlistIndex, trackIndex)

Signature: `fb.playlist.focusTrack(playlistIndex: PlaylistRef, trackIndex: number): Promise<PlaylistFocusTrackResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `playlistIndex` | `PlaylistRef` | Yes | Playlist index or GUID |
| `trackIndex` | `number` | Yes | Track index |

Deprecated: the same operation as `setFocused()`.

```javascript
await fb.playlist.focusTrack(0, 12);
```

## getAvailableColumns()

Signature: `fb.playlist.getAvailableColumns(): Promise<PlaylistGetAvailableColumnsResponse>`

Resolves with `{ columns, count }`: the playlist columns that foobar2000 and the installed components define for the Default UI playlist view.

```javascript
const res = await fb.playlist.getAvailableColumns();
if (res.success === false) throw new Error(res.error);
console.log(res.columns.map((c) => c.name));
```

## getFocusTrack(index)

Signature: `fb.playlist.getFocusTrack(index: PlaylistRef): Promise<PlaylistGetFocusTrackResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `index` | `PlaylistRef` | Yes | Playlist index or GUID |

Deprecated. Returns `{ playlist, playlistGuid, index }`. A missing playlist fails with `INVALID_INDEX` for an index or `NOT_FOUND` for a GUID.

```javascript
const focus = await fb.playlist.getFocusTrack(0);
```

## getPlaylistCount()

Signature: `fb.playlist.getPlaylistCount(): Promise<PlaylistGetCountResponse>`

Reports how many playlists there are, as `count`.

```javascript
const res = await fb.playlist.getPlaylistCount();
if (res.success === false) throw new Error(res.error);
const { count } = res;
```

## createManagedAutoplaylist(name, query, sort?, keepSorted?)

Signature: `fb.playlist.createManagedAutoplaylist(name: string | undefined, query: string, sort?: string, keepSorted?: boolean): Promise<PlaylistCreateManagedAutoplaylistResponse>`

Create an autoplaylist whose rules this component manages. It **requires foo_ui_webview2 to remain installed**. For built-in playlists created with `createAutoplaylist` or `convertToAutoplaylist`, use `getAutoplaylistQuery` and `setAutoplaylistQuery`.

Pass `undefined` for `name` to use the same `New Autoplaylist`, `New Autoplaylist (2)`, … sequence as `createAutoplaylist`. Both methods check names against all playlists.

```javascript
const created = await fb.playlist.createManagedAutoplaylist(
  'Favourites', '%rating% GREATER 3', '%artist%|%album%|%tracknumber%', true
);
if (created.success === false) throw new Error(created.error);
console.log(created.playlistGuid, created.revision);
```

## getAutoplaylistConfig(playlist)

Signature: `fb.playlist.getAutoplaylistConfig(playlist: PlaylistRef): Promise<PlaylistGetAutoplaylistConfigResponse>`

Read the managed provider's original query, independent sort, keep-sorted flag and configuration revision. Pass a GUID to address the same playlist after reordering. `getAutoplaylistInfo().configAvailability` reports support for the managed configuration methods. Other providers return `NOT_SUPPORTED` here. For `provider: 'builtin'`, use `getAutoplaylistQuery` and `setAutoplaylistQuery`.

## setAutoplaylistConfig(playlist, options)

Signature: `fb.playlist.setAutoplaylistConfig(playlist: PlaylistRef, options: Omit<PlaylistSetAutoplaylistConfigParams, 'playlist' | 'playlistGuid'>): Promise<PlaylistSetAutoplaylistConfigResponse>`

Read before editing and send that snapshot's `revision` as `expectedRevision`. Supply at least one of `query`, `sort`, or `keepSorted`. Omission preserves the current value; `sort: ''` clears the independent sort and `keepSorted: false` allows manual reordering. Explicit query `SORT BY` cannot be combined with a nonempty independent sort.

```javascript
const all = await fb.playlist.getAll();
if (all.success) {
  const target = all.playlists.find((p) => p.name === 'Favourites');
  if (target) {
    const current = await fb.playlist.getAutoplaylistConfig(target.guid);
    if (current.success) {
      const result = await fb.playlist.setAutoplaylistConfig(target.guid, {
        expectedRevision: current.revision,
        query: '%rating% GREATER 4',
        sort: '',
        keepSorted: false,
      });
      if (result.success === false) console.error(result.code, result.error, result.details);
    }
  }
}
```

A stale revision returns `OPERATION_FAILED` with `details.reason: 'revisionConflict'`. Re-read and let the user resolve competing edits before retrying. Revisions are invalid after restart or provider replacement; they are not playlist-content versions.

Host failures can leave partial changes. `details.state` compares configuration before and after the call: `unchanged`, `changed`, or `unknown`; a confirmed snapshot is included as `details.current`. Neither success nor failure proves that rebuilding finished or the settings reached disk. Business failures resolve with the normal failure envelope; transport failures can reject.

## onAutoplaylistConfigChanged(callback)

Signature: `fb.playlist.onAutoplaylistConfigChanged(callback: (event: PlaylistAutoplaylistConfigChangedPayload) => void): () => void`

Observes confirmed configuration changes, including externally changed keep-sorted flags, across component windows. The payload contains `playlistGuid` and `revision`. Re-read before editing; an event can be missed while a page is disconnected. Track changes continue to use the items events.

```javascript
const unsubscribe = fb.playlist.onAutoplaylistConfigChanged((event) => {
  console.log('Configuration changed', event.playlistGuid, event.revision);
});
// When the consumer is disposed:
unsubscribe();
```
