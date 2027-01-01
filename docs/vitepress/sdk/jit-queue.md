# fb.jitQueue Just-in-Time Queue

`fb.jitQueue` controls the streaming preload queue used for adaptive playback. It is separate from `fb.queue`, which represents the foobar2000 playback queue. Tracks are identified by a caller-assigned `trackId` together with a `title` and a `url`, not by playlist indices.

## getState()

Signature: `fb.jitQueue.getState(): Promise<JitQueueGetStateResponse>`

Returns the current queue state, including `isActive`, `state`, `currentTrackId`, `nextTrackId`, `bufferSize`, and `shadowPlaylist`. `state` is one of `Idle`, `Active`, `WaitingNext`, `Exhausted`, and `Unknown`; `shadowPlaylist` is `-1` until the shadow playlist has been created.

```javascript
const state = await fb.jitQueue.getState();
```

## enqueueNext(opts)

Signature: `fb.jitQueue.enqueueNext(opts: JitQueueEnqueueNextParams): Promise<JitQueueEnqueueNextResponse>`

Queues the next adaptive-playback item, usually in answer to `jitQueue:needNext`. `opts` accepts `trackId`, `title`, and `url`. URLs longer than 2048 UTF-8 bytes resolve with `success: false` and the code `INVALID_PARAMS`. The call is refused with `NO_ACTIVE_ITEM` unless a session is playing or waiting for its next track.

The response carries the `trackId` given and `bufferSize`, the number of rows in the shadow playlist at the time of the reply. The track is added after the call has returned, so a track that cannot be added is reported only through `jitQueue:error`.

```javascript
await fb.jitQueue.enqueueNext({
	trackId: 'track-42',
	title: 'Next track',
	url: 'https://media.example.com/next.flac'
});
```

## playNow(opts)

Signature: `fb.jitQueue.playNow(opts: JitQueuePlayNowParams): Promise<JitQueuePlayNowResponse>`

Starts a new session and schedules the item for playback. It accepts the same `trackId`, `title`, and `url` fields as `enqueueNext()`, including the 2048-byte UTF-8 URL limit.

`playNow()` and `preloadBatch()` switch the playback order to Default. `stop()` and `clear()` restore the saved order. A `jitQueue` write can take over an active `jitSession`. The host detects the kind of `url` itself: `http(s)://` addresses are streams, Windows and UNC paths are local files. The response carries the `trackId` given and `shadowPlaylist`, the shadow playlist's index. As with `enqueueNext()`, a track that cannot be added is reported through `jitQueue:error`.

```javascript
await fb.jitQueue.playNow({
	trackId: 'track-41',
	title: 'Current track',
	url: 'https://media.example.com/current.flac'
});
```

## clear()

Signature: `fb.jitQueue.clear(): Promise<JitQueueClearResponse>`

Clears the buffered just-in-time queue and returns the session to idle.

```javascript
await fb.jitQueue.clear();
```

## notifyEmpty()

Signature: `fb.jitQueue.notifyEmpty(): Promise<JitQueueNotifyEmptyResponse>`

Notifies the host that the producer has no more items to enqueue. The session moves to `Exhausted` and the host emits `jitQueue:listExhausted`, even when no session is active.

```javascript
await fb.jitQueue.notifyEmpty();
```

## preloadBatch(opts)

Signature: `fb.jitQueue.preloadBatch(opts: JitQueuePreloadBatchParams): Promise<JitQueuePreloadBatchResponse>`

| Field | Type | Description |
| --- | --- | --- |
| `urls` | `string[]` | Track URLs or `path\|subsong:N` values to insert |
| `startIndex` | `number` | Start index in the filtered batch, default `0`. Playback starts here unless appending in the `Active` state |
| `replace` | `boolean` | Whether to replace the existing preload list; `false` appends. Defaults to `true` |

Inserts a batch of tracks into the shadow playlist. Entries over 2048 UTF-8 bytes are skipped and counted in `invalidCount`. The remaining batch must contain 1–10000 entries. `startIndex` must be in range even when appending.

The response carries `tracksAdded` and `invalidCount`. `jitQueue:preloadComplete` is sent before the call returns; a failed call sends nothing.

```javascript
const result = await fb.jitQueue.preloadBatch({
	urls: ['https://media.example.com/1.flac', 'https://media.example.com/2.flac'],
	startIndex: 0,
	replace: true
});
```

## skip()

Signature: `fb.jitQueue.skip(): Promise<JitQueueSkipResponse>`

Skips to the next buffered item. The response carries `currentTrackId`, read when the call returns: the skipped-to track has not started yet, so it is still the track being skipped. Wait for `jitQueue:trackChanged` to learn the new track. The call is refused with `NO_ACTIVE_ITEM` while no session is active.

The native playback queue is left alone only when a buffered item follows the playing one. Without one, the skip acts as foobar2000's Next command: it plays the first track of the native playback queue when the queue is not empty, and the JIT session ends.

```javascript
const result = await fb.jitQueue.skip();
```

## stop(opts?)

Signature: `fb.jitQueue.stop(opts?: JitQueueStopParams): Promise<JitQueueStopResponse>`

Stops foobar2000 playback, even if the JIT queue is idle. `opts.clearBuffer` also empties the buffer and defaults to `true`; pass `{ clearBuffer: false }` to keep the buffered tracks.

```javascript
await fb.jitQueue.stop();
await fb.jitQueue.stop({ clearBuffer: false });
```

## Events

Subscribe through `fb.on()` using colon-separated event names:

- `jitQueue:needNext` — `{ currentTrackId, reason }`
- `jitQueue:trackChanged` — `{ trackId, title }`. Batch rows have no ID of their own. They keep the previous values, or empty strings when a batch starts playback.
- `jitQueue:listExhausted` — `{ lastTrackId }`
- `jitQueue:preloadComplete` — `{ count, startIndex, replace }`
- `jitQueue:error` — `{ trackId, error, url? }` or `{ trackId, error, path? }`

The payload types (`JitQueueNeedNextPayload`, `JitQueueTrackChangedPayload`, `JitQueueListExhaustedPayload`, `JitQueuePreloadCompletePayload`, `JitQueueErrorPayload`) are exported from the package root.

The events go to the page that started the session, with `playNow()` or with a `preloadBatch()` that started playback. `jitQueue:needNext` fires when no next track is buffered and no earlier request is still waiting for an answer; answer it with `enqueueNext()`, or with `notifyEmpty()` when there are no more tracks.

```javascript
const off = fb.on('jitQueue:needNext', ({ currentTrackId, reason }) => {
	console.log(currentTrackId, reason);
});
```
