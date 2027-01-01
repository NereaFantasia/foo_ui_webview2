# SDK event system

Event names use colon notation, such as `playback:trackChanged`. Method invocations use dot notation, such as `playback.play`.

## Subscribe

```javascript
// Subscribe and retain the returned unsubscribe function
const unsubscribe = fb.on('playback:trackChanged', (track) => {
    console.log('Now playing:', track.title);
});

// Unsubscribe
unsubscribe();
```

## Subscribe once

```javascript
fb.once('playback:trackChanged', (track) => {
    console.log('First track:', track.title);
});
```

## Unsubscribe

```javascript
// Preferred: call the function returned by fb.on()
const unsub = fb.on('playback:time', handler);
unsub();

// Alternatively, remove the same handler explicitly
fb.on('playback:time', handler);
fb.off('playback:time', handler);
```

## Playback events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `playback:trackChanged` | A track starts, including the first track | `PlaybackTrackChangedPayload` |
| `playback:stateChanged` | At playback start, again after `trackChanged` with the opened track’s `canSeek`, on pause or resume, and on user stop or EOF | `{ state, position, duration, canSeek, hostTime }` |
| `playback:paused` | Pause state changes | `{ paused }` |
| `playback:stopped` | Playback stops, including when another track is starting | `{ reason }` |
| `playback:starting` | Playback is about to start | `{ command, paused }` |
| `playback:seeked` | Playback position is changed | `{ position, hostTime }` |
| `playback:volumeChanged` | Volume or mute state changes | `{ volume, volumeDb, muted, isMuted }` |
| `playback:time` | Position updates about once a second while a page is visible | `{ position }` |
| `playback:timeHighRes` | Position updates about every 100 ms during playback while a page is visible | `{ position, hostTime }` |
| `playback:orderChanged` | Playback order changes | `{ orderIndex, order }` |
| `playback:queueChanged` | The queue changes. A `queue.*` call that changes it several times sends one event at the end | `{ origin, count, contentVersion }` |
| `playback:edited` | Current-track metadata changes | `PlaybackEditedPayload` |
| `playback:dynamicInfo` | Stream information changes | `{ bitrate, streamTitle? }` |
| `playback:dynamicInfoTrack` | Dynamic stream-track metadata changes | `{ artist?, title? }` |
| `playback:itemPlayed` | foobar2000 counts a play | [`PlayedTrack`](../reference/types.md#playedtrack) including `hostTime` |
| `playback:stopAfterCurrentChanged` | Stop-after-current changes | `{ enabled }` |
| `playback:followCursorChanged` | Playback-follow-cursor changes | `{ enabled }` |
| `playback:cursorFollowChanged` | Cursor-follow-playback changes | `{ enabled }` |

### Recording a play

foobar2000 counts a play after 60 seconds of listening, or at the end of a track
if at least a third of it played. Use `hostTime` for the history entry. It is the
time of the count in whole Unix milliseconds, even if the page receives the event later.

```ts
const unsubscribe = fb.on('playback:itemPlayed', ({ handle, hostTime }) => {
    console.log(handle, new Date(hostTime).toISOString());
});
```

## Playlist events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `playlist:activated` | Active playlist changes | `{ oldIndex, newIndex, newGuid }` |
| `playlist:created` | A playlist is created | `{ index, guid, name }` |
| `playlist:removed` | A playlist is removed | `{ oldCount, newCount, indices, guids }` |
| `playlist:renamed` | A playlist is renamed | `{ index, guid, name }` |
| `playlist:reordered` | Playlist order changes | `{ count, guids }` |
| `playlist:lockChanged` | Playlist lock state changes | `{ playlist, playlistGuid, locked }` |
| `playlist:itemsAdded` | Items are added | `{ playlist, playlistGuid, start, count, contentVersion }` |
| `playlist:itemsRemoved` | Items are removed | `{ playlist, playlistGuid, oldCount, newCount, contentVersion }` |
| `playlist:itemsReordered` | Items are reordered | `{ playlist, playlistGuid, count, contentVersion }` |
| `playlist:itemsReplaced` | Items are replaced | `{ playlist, playlistGuid, count, contentVersion }` |
| `playlist:selectionChanged` | Selection changes | `{ playlist, playlistGuid }` |
| `playlist:focusChanged` | Focused item changes | `{ playlist, playlistGuid, from, to }` |
| `playlist:defaultFormatChanged` | Default formatting changes | Empty object |
| `playlist:addComplete` | Broadcast after `addPathsAsync` returns a receipt and finishes expanding playlist files. Check `status`, since `success` is always `true` | `{ operationId, playlistGuid, success, status, reason?, addedCount, totalCount }` |
| `playlist:undoStateChanged` | Undo or redo availability changes after a playlist edit | `{ playlist, playlistGuid, canUndo, canRedo }` |
| `playlist:autoplaylistConfigChanged` | A managed autoplaylist’s configuration changes | `{ playlistGuid, revision }` |
| `playlist:autoplaylistUIResult` | A native editor call returns or fails. Only the original document receives the result | `PlaylistAutoplaylistUIResultPayload` |

## Library, metadata, and selection events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `library:itemsAdded` | Library items are added | `{ count, handles, truncated, timestamp }` |
| `library:itemsRemoved` | Library items are removed | `{ count, handles, truncated, timestamp }` |
| `library:itemsModified` | Library items are modified | `{ count, handles, truncated, fromHook, timestamp }` |
| `library:initialized` | Library initialization completes | `{ timestamp }` |
| `library:getAllResult` | An asynchronous `library.getAll` result is ready | `LibraryGetAllResultPayload` |
| `metadata:writeComplete` | An asynchronous metadata write completes | `MetadataWriteCompletePayload` |
| `metadata:probeProgress` | A batch of `metadata.probeBatchAsync` results is ready | `MetadataProbeProgressPayload` |
| `metadata:probeComplete` | An asynchronous batch probe finishes, is cancelled, or fails | `MetadataProbeCompletePayload` |
| `metadb:changed` | Metadata changes | `{ tracks, count, handles, truncated, fromHook, timestamp }` |
| `selection:changed` | Global selection changes less than 50 ms after the last event are skipped | `{ count, type, handles, truncated, track?, nowPlaying? }` |

## Audio events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `audio:spectrum` | Subscribed spectrum data updates: bands, or linear bins with `output: 'bins'` | `{ spectrum?, left?, right?, output?, firstBin?, fftSize?, bands? }` |
| `audio:stream` | An `audio.subscribeStream` buffer was replaced because the audio format changed; the samples themselves never travel through events | `{ subscriptionId, type: 'ended', epoch, reason: 'format-change' }` |
| `audio:dspPresetChanged` | The DSP chain or one of its settings changes | Empty object |
| `audio:outputDeviceChanged` | The output configuration changes | Empty object |
| `audio:replaygainModeChanged` | Any playback ReplayGain setting changes | `{ mode }` |
| `audio:fullWaveformReady` | Full-waveform generation completes | `AudioFullWaveformReadyPayload` |
| `audio:fullWaveformFailed` | Full-waveform generation fails or is cancelled (`code: "CANCELLED"`) | `{ taskId, path, error, code }` |
| `audio:pcmReady` | An `audio.decodePcm` task finishes; its samples arrive as a shared buffer with the same `taskId` | `AudioPcmReadyPayload` |
| `audio:pcmFailed` | An `audio.decodePcm` task fails or is cancelled (`code: "CANCELLED"`). [`reason`](../api/events.md#audio-pcmfailed) identifies source errors when known. | `{ taskId, path, error, code, reason? }` |

## Window, panel, UI, and desktop events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `window:alwaysOnTopChanged` | The foobar2000 Always on top option changes | `{ enabled }` |
| `window:stateChanged` | Broadcast when the main window changes state or a popup enters or leaves fullscreen | `windowId` of the window that changed, canonical `isMaximized`, `isMinimized`, `isActive`, and `isFullscreen` fields plus compatibility aliases |
| `window:activated` | The main window gains or loses activation. Main page only | `WindowActivatedPayload` |
| `window:dpiChanged` | The main window’s DPI changes. Main page only | `WindowDpiChangedPayload` |
| `window:popupOpened` | A popup opens | `{ windowId, title, url }` |
| `window:popupClosed` | A popup closes | `{ windowId }` |
| `window:beforeClose` | A popup with `beforeClose` requests confirmation. It closes after 3 seconds without a reply | `{ windowId }` |
| `window:message` | A cross-window message arrives | `{ sourceWindowId, message }` |
| `window:behaviorChanged` | Popup behavior changes | `{ windowId, profile, behavior, resolvedBehavior }` |
| `window:minimizeSuppressed` | A minimize action is suppressed | `{ windowId, reason }` |
| `window:backdropStateChanged` | A backdrop activation policy is applied | `{ windowId, active, mode, effect }` |
| `window:hoverStateChanged` | The pointer enters or leaves a click-through popup, or click-through is turned off | `{ windowId, hovering }` |
| `panel:initialized` | Panel initialization completes | `PanelInitializedPayload` |
| `panel:focus` / `panel:blur` | Panel focus changes | Empty object |
| `panel:visibilityChanged` | DUI panel visibility changes | `{ visible }` |
| `panel:configChanged` | Panel configuration changes | `PanelConfigChangedPayload` |
| `ui:coloursChanged` | Host colours or dark mode change; Default UI and Columns UI panels only | `HostColourScheme`, as `panel.getColours()` reports it |
| `ui:fontChanged` | Default UI fonts change; Default UI panels only | Empty object |
| `ui:menuItemClicked` | A UI menu item is clicked | `{ id, label }` |
| `ui:toast` | A toast is requested | `{ message, duration, type, position }` |
| `system:themeChanged` | Default UI colours change, dark mode included; Default UI panels only. `darkMode` is Default UI's, which can differ from `system.getTheme()` | `{ darkMode }` |
| `cursor:hiddenChanged` | Cursor hidden state changes | `CursorHiddenChangedPayload` |
| `taskbar:buttonClicked` | A taskbar button is clicked | `{ id }` |
| `webview:processFailed` | A WebView2 process fails; `recovered` tells whether the WebView is usable again | `{ kind, kindRaw, recovered, recoveryAction }` |

## Tray events

The tray icon is application-scoped and has no source window. Its events are broadcast to all windows.

| Event | Emitted when | Payload |
| --- | --- | --- |
| `tray:click` | The tray icon is clicked | `{ button, x, y }` |
| `tray:doubleClick` | The tray icon is double-clicked | `{ x, y }` |
| `tray:beforeContextMenu` | Before the context menu opens | `{ x, y }` |
| `tray:menuItemClicked` | An ordinary tray item is selected or a rich value changes | `{ id, value? }` |

Ordinary user items and now-playing cards report `{ id }`. With `render: 'webview'`, a normal user leaf with `keepOpen: true` reports `{ id }` on every activation and keeps the menu and its open submenus visible. Built-in playback and system items and items declaring `playbackAction`, `playbackOrder` or `bind` run natively and never fire this event.

Value controls report `{ id, value }`. Ratings use `0..max` (five stars by default), sliders use an integer in `[min, max]`, and segmented controls use the selected zero-based index. The WebView menu stays open while a value changes. Native menus close on every pick, offer slider stops and show a segmented control as an ordinary row without `value`.

## Application, keyboard, and menu events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `app:beforeQuit` | foobar2000 is about to quit; sent once to every page, panels included, whatever the interface; best effort, the host does not wait for handlers | Empty object |
| [`prefs:changed`](./prefs.md#onchanged-listener) | Saved component preferences change. Every window and panel receives one event. | `{ changes, restartRequired }` |
| `keyboard:hotkey` | A registered hotkey fires | `{ id, key, action }` |
| `menu:show` | Only the internal menu page receives this event. Theme pages can read `menuId` from the `menu.show` response | `{ menuId }` |
| `menu:select` | A menu item is selected. Only the page that opened the menu receives this event | `{ menuId, itemId }` |
| `menu:valueChanged` | A rating, slider, or segmented control in a custom menu changes value; the menu stays open | `{ menuId, itemId, value }` |
| `menu:dismiss` | A custom menu closes | `{ menuId, reason }` |

## Cross-window events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `port:connected` | A named port connects | `{ portId, name, windowId }` |
| `port:disconnected` | A named port disconnects | `{ portId, name, windowId }` |
| `port:message` | A port message arrives | `{ portId, sourcePortId, sourceWindowId, message }` |
| `state:changed` | Shared state changes | `{ key, value, previousValue, sourceWindowId, expiresAt? }` |
| `state:deleted` | Shared state is removed or expires | `{ key, sourceWindowId, reason }` |

## File operation events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `file:opProgress` | A batch of `file.copyAsync` / `moveAsync` / `deleteAsync` results is ready | `FileOpProgressPayload` |
| `file:opComplete` | An asynchronous file operation finishes or is cancelled | `FileOpCompletePayload` |

Both go to the window that started the operation, so their `results` may carry real paths. Once that window is gone the host cannot resolve it any more and the event falls back to the main instance, or is dropped when that instance has no WebView attached; see [`cancelOp()`](/sdk/file#cancelop-operationid) for when trailing events can still appear. Progress is batched at 64 entries or 100 ms, whichever comes first, and the final partial batch always precedes `file:opComplete`.

## Plugin, HTTP, and JIT queue events

| Event | Emitted when | Payload |
| --- | --- | --- |
| `plugin:registered` / `plugin:unregistered` | An external plugin is registered or removed | `PluginRegisteredPayload` / `PluginUnregisteredPayload` |
| `api:registered` / `api:unregistered` | An external API is registered or removed | `ApiRegisteredPayload` / `ApiUnregisteredPayload` |
| `http:response` | An asynchronous HTTP request completes | `HttpResponsePayload` |
| `http:downloadComplete` | A download completes | `HttpDownloadCompletePayload` |
| `jitQueue:needNext` | The host requests the next item | `{ currentTrackId, reason }` |
| `jitQueue:trackChanged` | The JIT queue's current track changes | `{ trackId, title }` |
| `jitQueue:listExhausted` | The JIT queue buffer is exhausted | `{ lastTrackId }` |
| `jitQueue:preloadComplete` | JIT preloading completes | `JitQueuePreloadCompletePayload` |
| `jitQueue:error` | A JIT queue item fails | `{ trackId, error, url? or path? }` |

Host events are also dispatched as `fb2k:*` DOM `CustomEvent` instances.

Every event and the fields of its payload are listed in [Events API](/api/events). SMP event-name mappings are documented in the [SMP compatibility layer](/reference/smp-compat#smp-events).
