# fb.queue Playback Queue

`fb.queue` manages foobar2000's native playback queue (independent of the just-in-time queue exposed by `fb.jitQueue`).

## setContents(items)

Signature: `fb.queue.setContents(items: QueueContentRef[], expectedVersion?: string): Promise<QueueSetContentsResponse>`

Replaces the entire queue with an ordered list of `QueueContentRef` entries — `{ queueIndex }` to keep/reorder an existing queue slot, or `{ playlist, item }` or `{ playlistGuid, item }` to add a playlist row. A row can include `expectedPlaylistVersion`. Pass the queue’s `contentVersion` as `expectedVersion` to detect a changed queue. Either version mismatch returns `STALE_TARGET`.

| Parameter | Type | Description |
| --- | --- | --- |
| `items` | `QueueContentRef[]` | Ordered references, at most `max(256, current queue length)` |

Any entry with an unrecognized shape causes the entire call to be rejected before anything is written (unlike `fb.queue.add`, which skips invalid indices individually). Passing an empty array `[]` clears the queue, equivalent to calling `fb.queue.clear()`.

Call this once when the user releases a drag-to-reorder gesture, not on every intermediate frame: each call flushes and rebuilds the whole queue.

```javascript
// Move the third entry to the front, preserving every other entry
const queue = fb.unwrap(await fb.queue.get());
if (queue.items.length >= 3) {
    const order = queue.items.map(({ queueIndex }) => ({ queueIndex }));
    order.unshift(...order.splice(2, 1));
    fb.unwrap(await fb.queue.setContents(order, queue.contentVersion));
}
```

## insertNext(entries, position?)

Signature: `fb.queue.insertNext(entries: Array<string | QueueListRef>, position?: number, expectedVersion?: string): Promise<QueueInsertNextResponse>`

Inserts tracks so they play next, ahead of everything already queued. Each entry is a file path (`string`) or a playlist position (`QueueListRef`, `{ playlist, item }` or `{ playlistGuid, item }`); a track already in the queue is moved to `position` instead of being queued a second time.

| Parameter | Type | Description |
| --- | --- | --- |
| `entries` | `Array<string \| QueueListRef>` | File paths or URLs (optionally with a `\|subsong:N` suffix), playlist positions, or a mix |
| `position` | `number?` | Insertion index after any moved entries are removed; defaults to `0` |

New path entries are not associated with playlist positions, so the playback cursor cannot follow that track's position; moving an existing entry by path preserves its valid playlist coordinate. Pass a `QueueListRef` to retain playlist context. Mixed arrays are partitioned by type: playlist coordinates are processed in the first block and paths in the second, each preserving its input order. For distinct tracks, the sequence `[p1, I1, p2]` queues as `[I1, p1, p2]`; call `setContents()` afterwards if exact interleaving is required. Entries deduplicate by track identity; for duplicate coordinates, the first coordinate already present in the queue is retained, falling back to the first supplied coordinate. Each track preserves the position of its first occurrence within its block.

The response separates `insertedCount` (new tracks) and `movedCount` (relocated existing entries). `invalidCount` is the input path count minus the resolved track count, floored at zero; folder or container expansion can offset failed paths, so it is not an exact failure count. One bad position entry fails the whole call before anything is written. If the resulting queue exceeds `max(256, current queue length)`, the call fails with `INVALID_PARAMS`.

```javascript
const result = await fb.queue.insertNext(['C:\\Music\\a.flac'], 0);
if (result.success === false) throw new Error(result.error);
console.log(result.insertedCount, result.movedCount);
// Play playlist 0, item 12 next; the cursor follows it
await fb.queue.insertNext([{ playlist: 0, item: 12 }]);
```

## insertNextFromList(listId, indices?, position?)

Signature: `fb.queue.insertNextFromList(listId: string, indices?: number[], position?: number, expectedVersion?: string): Promise<QueueInsertNextResponse>`

Inserts tracks of a list from [`library.createList`](./library.md#createlist-query-sort) so they play next, without adding them to a playlist first. `indices` are positions in the list, in the order to queue; omitted, the whole list is queued. Deduplication, `position` and the response are those of `insertNext`. The entries carry no playlist position, as with paths. A `listId` the page does not hold fails with `NOT_FOUND`, and a position outside the list with `INVALID_PARAMS`. More than `max(256, current queue length)` tracks fail with `INVALID_PARAMS`.

```javascript
const created = await fb.library.createList('genre IS jazz', '%album% | %tracknumber%');
if (created.success === false) throw new Error(created.error);
try {
    const indices = [0, 1, 2].slice(0, created.total);
    if (indices.length) fb.unwrap(await fb.queue.insertNextFromList(created.listId, indices));
} finally {
    await fb.library.releaseList(created.listId);
}
```

## playNow(index?)

Signature: `fb.queue.playNow(index?: number, expectedVersion?: string): Promise<QueuePlayNowResponse>`

Plays the queue entry at `index` immediately, moving it to the front of the queue first if it is not already there. Defaults to `index: 0`, the current queue head. An empty queue returns `NOT_FOUND`.

| Parameter | Type | Description |
| --- | --- | --- |
| `index` | `number?` | Queue index to play; defaults to `0` |

`queueCount` in the response is read immediately after playback starts and is not guaranteed to reflect the state before or after the played entry is consumed — call `fb.queue.getCount()` afterward if the exact post-play length matters.

```javascript
await fb.queue.playNow(); // play the current queue head
await fb.queue.playNow(2); // promote and play the 3rd entry
```

## remove(target)

Signature: `fb.queue.remove(target: number | NonNullable<QueueRemoveParams['indices']>, expectedVersion?: string): Promise<QueueRemoveResponse>`

Removes queue entries: pass a single number to remove by `index`, or an array of numbers to remove multiple entries by `indices` in one call.

| Parameter | Type | Description |
| --- | --- | --- |
| `target` | `number \| number[]` | A queue position, or an array of queue positions |

Negative positions fail with `INVALID_PARAMS`. An empty queue returns `NOT_FOUND`. In an array, duplicates and positions past the end are skipped and the response reports `removedCount`; with a single position it reports `removedIndex`. Both forms return the updated queue length as `queueCount`. If all specified positions are out of range, the call fails with `INVALID_INDEX`. Removing entries in batch via an array avoids index drift caused by sequential removals.

```javascript
const one = await fb.queue.remove(0);
if (one.success === false) throw new Error(one.error);
console.log(one.removedIndex, one.queueCount);

const many = await fb.queue.remove([4, 1, 2]);
if (many.success === false) throw new Error(many.error);
console.log(many.removedCount, many.queueCount);
```

## add(opts)

Signature: `fb.queue.add(opts: QueueAddParams): Promise<QueueAddResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `opts.playlist` | `number` | No | Playlist the rows belong to; the active playlist when omitted |
| `opts.playlistGuid` | `string` | No | The playlist's `guid` from `playlist.getAll`, in place of `playlist` |
| `opts.tracks` | `number[]` | No | Rows to queue, in order; takes precedence over `track` |
| `opts.track` | `number` | No | A single row to queue; read only when `tracks` is omitted |

Queues one or more playlist rows by position. Rows past the last one are skipped; when none is in range the call fails with `INVALID_INDEX`, and a negative row fails with `INVALID_PARAMS`. A `playlist` index past the last playlist fails with `INVALID_INDEX`; with `playlist` omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. Providing both `playlist` and `playlistGuid`, or a malformed GUID, fails with `INVALID_PARAMS`, and a playlist that no longer exists fails with `NOT_FOUND`.

The response carries `addedCount`, the number of rows queued, and `queueCount`, the queue length afterwards.

```javascript
const result = await fb.queue.add({ playlist: 0, tracks: [3, 5] });
if (result.success === false) throw new Error(result.error);
console.log(result.addedCount, result.queueCount);
```

## addPaths(paths, opts?)

Signature: `fb.queue.addPaths(paths: string[], opts?: Omit<QueueAddPathsParams, 'paths'>): Promise<QueueAddPathsResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `paths` | `string[]` | Yes | File paths or URLs, each optionally with a `\|subsong:N` suffix; at least one |
| `opts.useQueuePlaylist` | `boolean` | No | Append to the dedicated `[WebView Queue]` playlist, created when missing; defaults to `true` |
| `opts.playlist` | `number` | No | Target playlist, read only when `useQueuePlaylist` is `false`; the active playlist when omitted |
| `opts.playlistGuid` | `string` | No | The target playlist's `guid` from `playlist.getAll`, in place of `playlist`; read only when `useQueuePlaylist` is `false` |

Queues tracks by path or URL. A queue entry needs playlist membership, so the paths are appended to a playlist first: by default the dedicated `[WebView Queue]` playlist. Each path or URL is limited to 2048 UTF-8 bytes; longer entries are skipped and counted in `invalidCount`.

A target playlist that blocks adding tracks, or whose lock refuses them, fails with `LOCKED`, and nothing is added or queued. With `useQueuePlaylist: false`, specifying both `playlist` and `playlistGuid` or a malformed GUID fails with `INVALID_PARAMS`. A missing GUID target fails with `NOT_FOUND`. The target is looked up again after the paths are resolved: if it moved in the meantime it still gets the tracks and `playlist` in the response is its new index; if it was removed, the call fails with `OPERATION_FAILED` and nothing is queued.

The response includes the playlist index (`playlist`), the number of tracks the queue accepted (`addedCount`), the resulting queue length (`queueCount`) and the number of invalid paths counted by the host (`invalidCount`). Tracks that do not fit in the queue remain in the playlist.

```javascript
const result = await fb.queue.addPaths(['E:\\Music\\song.flac'], { useQueuePlaylist: true });
if (result.success === false) throw new Error(result.error);
console.log(result.addedCount, result.invalidCount, result.queueCount);
```

## clear()

Signature: `fb.queue.clear(): Promise<QueueClearResponse>`

Empties the playback queue. The response carries `clearedCount`, the number of entries the queue held. `flush()` performs the same operation under its older name.

```javascript
const result = await fb.queue.clear();
if (result.success === false) throw new Error(result.error);
console.log(result.clearedCount);
```

## flush()

Signature: `fb.queue.flush(): Promise<QueueFlushResponse>`

Clears the playback queue. `flush()` is the SDK wrapper for the `queue.flush` alias; `clear()` provides the equivalent clear operation through `queue.clear`. The response carries `clearedCount`, the number of entries the queue held.

```javascript
const result = await fb.queue.flush();
```

## get()

Signature: `fb.queue.get(): Promise<QueueGetResponse>`

Reads the entire queue in playback order without pagination, returning `{ items, count, contentVersion }`. Each `QueueItem` contains shared `Track` attributes, the queue index `queueIndex` (0-based), and associated playlist coordinates (`playlist`, `playlistGuid`, and `playlistItem`). All three are `null` if there is no recorded position or it no longer holds this track. `addPaths()` creates playlist rows, whereas a new path entry from `insertNext()` has no playlist coordinates.

```javascript
const queue = await fb.queue.get();
if (queue.success === false) throw new Error(queue.error);
for (const item of queue.items) {
	console.log(item.queueIndex, item.path, item.playlist, item.playlistItem);
}
```

## getCount()

Signature: `fb.queue.getCount(): Promise<QueueGetCountResponse>`

Returns the current queue length as `{ count, hasItems }`; `hasItems` is the same as `count > 0`.

```javascript
const result = await fb.queue.getCount();
if (result.success === false) throw new Error(result.error);
console.log(result.count);
```

## moveToTop(index)

Signature: `fb.queue.moveToTop(index: number, expectedVersion?: string): Promise<QueueMoveToTopResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `index` | `number` | Yes | Queue position of the entry to move; `0` is refused |

Moves a queued entry to the front so it plays next. Only the queue order changes, and the other entries keep their relative order. An `index` of `0`, which is already the front, or one past the end of the queue fails with `INVALID_INDEX`.

The response carries `movedIndex`, the position the entry came from, and `queueCount`.

```javascript
const result = await fb.queue.moveToTop(3);
if (result.success === false) throw new Error(result.error);
console.log(result.movedIndex, result.queueCount);
```
