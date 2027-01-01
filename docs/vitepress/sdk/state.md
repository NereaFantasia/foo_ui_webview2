# fb.state Playback State Mirror

`fb.state` stores the latest playback events received by the SDK. It starts with default values. To display playback already in progress when the page loads, call `fb.player.getState()` and `fb.player.getCurrentTrack()` to initialize your UI.

## Properties

| Property | Type | Description |
| --- | --- | --- |
| volume | number | Last reported volume (0–100), initially `0`. Call `fb.player.getVolume()` for the current value |
| isPlaying | boolean | `trackChanged` sets it to `true` even when starting paused. The following `stateChanged` sets it to `true` only for `playing` |
| currentTrack | `TrackInfo \| null` | Most recently announced now-playing track. Initially `null`; stopping playback does not clear it |
| position | number | Playback position in seconds. The host skips time updates while all windows are hidden. |

## Automatic Updates

`fb.state` listens to these events:

| Event | Updated fields |
| --- | --- |
| `playback:stateChanged` | Updates `isPlaying` from `state` and updates `position` when present |
| `playback:trackChanged` | Replaces `currentTrack` and sets `isPlaying = true` |
| `playback:stopped` | Sets `isPlaying = false` and `position = 0` |
| `playback:volumeChanged` | Updates `volume` when present |
| `playback:time` | Updates `position` when present |

## Examples

### Basic Reads

```javascript
console.log(fb.state.isPlaying);     // true
console.log(fb.state.volume);        // 80
console.log(fb.state.position);      // 42.5
console.log(fb.state.currentTrack);  // {title, artist, album, ...}
```

### Polling UI Updates

```javascript
setInterval(() => {
    document.getElementById('playing').textContent = fb.state.isPlaying ? '▶' : '⏸';
    document.getElementById('position').textContent = Math.floor(fb.state.position) + 's';
}, 500);
```

### Reading State from an Event Handler

```javascript
// The SDK updates state before consumer handlers run for this event
fb.on('playback:trackChanged', () => {
    const track = fb.state.currentTrack;
    if (track) document.title = `${track.title} - ${track.artist}`;
});
```

::: tip State semantics
`fb.state` is a mutable snapshot, not a Proxy or framework-reactive object. Subscribe through `fb.on()` for change notifications. Use APIs such as `fb.player.getState()` or `fb.player.getPosition()` when an authoritative value is required on demand.
:::

::: warning SMP compatibility layer
`fb.state` tracks only these four playback fields. For the broader cached state used by the SMP compatibility layer, including playlists and configuration, use `window.smp.cache`; see [SMP Compatibility](/reference/smp-compat).
:::
