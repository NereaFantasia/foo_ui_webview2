# Audio API

Methods of the `audio` namespace.

## audio

### audio.analyzeBPM

<!-- api-schema:begin audio.analyzeBPM -->
Read the track's `BPM` metadata tag (the host does not perform audio tempo analysis). Uses foobar2000 cached metadata when complete, falling back to reading the file directly so tracks outside playlists or library are also supported.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Track path; a `\|subsong:N` suffix selects a subsong. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `bpm` | `number` | Value of the `BPM` tag, between 0 and 500 (exclusive); a tag outside that range fails with `NOT_FOUND`. |
| `confidence` | `number` | Always `1`. |
| `source` | `"metadata"` | Always `metadata`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The call fails with `NOT_FOUND` when the track has no `BPM` tag or its value is out of range, with `INVALID_HANDLE` or `NO_INFO` when the file cannot be opened or its info cannot be read (for example because the file does not exist), and with `OPERATION_FAILED` for any other error.

```js
const result = await fb2k.invoke('audio.analyzeBPM', {
    path: 'C:\\Music\\song.flac'
});
if (result.success === true) {
    console.log(`BPM: ${result.bpm}`);
} else if (result.code === 'NOT_FOUND') {
    console.log('No BPM tag');
}
```

### audio.beginSplice

<!-- api-schema:begin audio.beginSplice -->
Experimental API; it may change in future releases.

Request a writable buffer for interleaved stereo float32 PCM. The `sharedbufferreceived` event carries the upload id in `additionalData.id`. Commit within 15 seconds of delivery.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `frames` | `integer` | Yes | Number of stereo frames, up to 64 MiB of samples. Between `1` and `8388608` inclusive. |
| `channels` | `integer` | Yes | The buffer must have two channels. Between `2` and `2` inclusive. |
| `sampleRate` | `integer` | Yes | Sample rate of the decoded PCM from the playing track, in Hz. The next track must use the same rate unless `audio.commitSplice` sets `allowRateChange`. Between `3000` and `768000` inclusive. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Identifies the upload and the resulting transition. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### audio.cancelSplice

<!-- api-schema:begin audio.cancelSplice -->
Experimental API; it may change in future releases.

Cancel an upload or pending transition. Once the DSP starts replacing samples, playback continues.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Upload or transition to cancel. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `cancelled` | `boolean` | True only if this call prevented the transition from starting. |
| `splice` | `SpliceSnapshot` | State after the cancellation attempt. |
| `splice.id` | `string` | Upload id returned by `audio.beginSplice`. |
| `splice.state` | `"pending" \| "playing" \| "finished" \| "aborted"` | Preparation and the wait for the first replacement frame both count as `pending`. |
| `splice.warnings` | `string[]` | Non-fatal differences between the uploaded audio and either join. |
| `splice.reason` | `"invalid-params" \| "format-mismatch" \| "unsupported-source" \| "source-mismatch" \| "next-mismatch" \| "too-late" \| "busy" \| "jit-active" \| "incompatible-chain" \| "unsupported" \| "prepare-failed" \| "cancelled" \| "next-changed" \| "playback-changed" \| "stopped" \| "seek" \| "chain-changed" \| "position-unknown" \| "source-ended"` | Machine-readable cause of an aborted transition. |
| `splice.message` | `string` | Explanation of the interruption, present only when aborted. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### audio.commitSplice

<!-- api-schema:begin audio.commitSplice -->
Experimental API; it may change in future releases.

Prepare a transition from the playing track to its known successor. Local and online tracks can be combined in any order. Both must be stereo, have a known duration, support seeking and match the sample rate of the upload. Set `allowRateChange` to accept a next track at another rate. If either decoded sample rate differs from the track information, as with DSD, `details.reason` is `unsupported-source`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Upload id returned by `audio.beginSplice` in this document. Must not be empty. |
| `from` | `SpliceFrom` | Yes | Current track and cut position. |
| `from.path` | `string` | Yes | The playing track. Use `track.handle` to include the subsong index for a cue sheet. Must not be empty. |
| `from.leaveAt` | `number` | Yes | Position in seconds where the mix starts. The current track must last through `leaveAt + switchAt`. At least `0`. |
| `to` | `SpliceTo` | Yes | Next track and return position. |
| `to.path` | `string` | Yes | The next track. Use `track.handle` to include the subsong index for a cue sheet. Must not be empty. |
| `to.enterAt` | `number` | Yes | Position in seconds where the next track resumes. Allow at least the duration of the mix after `switchAt`. At least `0`. |
| `switchAt` | `number` | No | Time in the segment, in seconds, when the player switches tracks. Defaults to the midpoint. At least `0`. |
| `allowRateChange` | `boolean` | No | Accept a next track whose sample rate differs from the upload. It resumes at its own rate after the mix. This requires foobar2000's Default output in shared mode. Other outputs pause when the rate changes, so the commit fails with `format-mismatch`. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `splice` | `SpliceSnapshot` | Snapshot after preparation. |
| `splice.id` | `string` | Upload id returned by `audio.beginSplice`. |
| `splice.state` | `"pending" \| "playing" \| "finished" \| "aborted"` | Preparation and the wait for the first replacement frame both count as `pending`. |
| `splice.warnings` | `string[]` | Non-fatal differences between the uploaded audio and either join. |
| `splice.reason` | `"invalid-params" \| "format-mismatch" \| "unsupported-source" \| "source-mismatch" \| "next-mismatch" \| "too-late" \| "busy" \| "jit-active" \| "incompatible-chain" \| "unsupported" \| "prepare-failed" \| "cancelled" \| "next-changed" \| "playback-changed" \| "stopped" \| "seek" \| "chain-changed" \| "position-unknown" \| "source-ended"` | Machine-readable cause of an aborted transition. |
| `splice.message` | `string` | Explanation of the interruption, present only when aborted. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### audio.getSpliceState

<!-- api-schema:begin audio.getSpliceState -->
Experimental API; it may change in future releases.

Read the transition in the calling window. A page from the same origin can resume observation after reloading. This is a snapshot. A backward seek may return to `playing` before a query observes `pending`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | No | Include the last terminal state when its id matches. Omit to query only the active transition. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `splice` | `SpliceSnapshot \| null` | Null when no matching transition belongs to this window and origin. |
| `splice.id` | `string` | Upload id returned by `audio.beginSplice`. |
| `splice.state` | `"pending" \| "playing" \| "finished" \| "aborted"` | Preparation and the wait for the first replacement frame both count as `pending`. |
| `splice.warnings` | `string[]` | Non-fatal differences between the uploaded audio and either join. |
| `splice.reason` | `"invalid-params" \| "format-mismatch" \| "unsupported-source" \| "source-mismatch" \| "next-mismatch" \| "too-late" \| "busy" \| "jit-active" \| "incompatible-chain" \| "unsupported" \| "prepare-failed" \| "cancelled" \| "next-changed" \| "playback-changed" \| "stopped" \| "seek" \| "chain-changed" \| "position-unknown" \| "source-ended"` | Machine-readable cause of an aborted transition. |
| `splice.message` | `string` | Explanation of the interruption, present only when aborted. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### audio.cancelDecodePcm

<!-- api-schema:begin audio.cancelDecodePcm -->
Experimental API; it may change in future releases.

Cancel a pending decodePcm task started by the same page.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `taskId` | `string` | Yes | Task id from the decodePcm answer. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `cancelled` | `boolean` | `false` when the task has already ended, does not exist or belongs to another page; these cases are not told apart. A cancelled task receives one `audio:pcmFailed` with `code: 'CANCELLED'`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

A successful cancel sends that `taskId` exactly one `audio:pcmFailed` with `code: "CANCELLED"`, which may arrive before this answer, and nothing after it. The decode keeps running while an identical request still waits on it; otherwise a queued task is dropped and a running one is aborted.

```js
const pending = await fb2k.invoke('audio.decodePcm', { path: 'C:\\Music\\song.flac' });
if (pending.success === false) throw new Error(pending.error);
await fb2k.invoke('audio.cancelDecodePcm', { taskId: pending.taskId });
```

### audio.cancelFullWaveform

<!-- api-schema:begin audio.cancelFullWaveform -->
Cancel a pending generateFullWaveform request made by the same page.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `taskId` | `string` | Yes | Task id from a `pending` answer of generateFullWaveform. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `cancelled` | `boolean` | `false` when the task has already ended, does not exist or belongs to another page; these cases are not told apart. A cancelled task receives one `audio:fullWaveformFailed` with `code: 'CANCELLED'`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

A successful cancel sends that `taskId` exactly one `audio:fullWaveformFailed` with `code: "CANCELLED"`, which may arrive before this answer, and nothing after it. The decode keeps running while another request for the same track still waits on it; otherwise a queued decode is dropped and a running one is aborted.

```js
const pending = await fb2k.invoke('audio.generateFullWaveform', { path: 'C:\\Music\\song.flac' });
if (pending.success === false) throw new Error(pending.error);
if (pending.status === 'pending') {
    await fb2k.invoke('audio.cancelFullWaveform', { taskId: pending.taskId });
}
```

### audio.decodePcm

<!-- api-schema:begin audio.decodePcm -->
Experimental API; it may change in future releases.

Decode a track, or a range of it, into float32 planar PCM delivered through a shared buffer. Returns a task id immediately. For a recognized remote URL with subsong 0, the host reads missing technical information in the background. For streams of unknown duration, specify a finite `end`. If the stream ends early, the host returns the frames decoded so far. The task fails if the range contains no frames. Samples arrive in a `sharedbufferreceived` event on `chrome.webview` along with `audio:pcmReady`. Task failures arrive as `audio:pcmFailed`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Path of the track to decode; a `\|subsong:N` suffix selects a subsong. Must not be empty. |
| `cueIndex` | `integer` | No | Cue subsong index, 0-based; takes precedence over a subsong in `path`. At least `0`. |
| `start` | `number` | No | Start of the range, in seconds. At least `0`. |
| `end` | `number` | No | End of the range in seconds. Must be finite and greater than `start`. Required for streams of unknown duration. Otherwise defaults to the end of the track and is capped at its length. At least `0`. |
| `sampleRate` | `integer` | No | Sample rate to convert to with foobar2000's resampler; defaults to the source rate. Between `8000` and `192000` inclusive. |
| `mono` | `boolean` | No | Average all channels into one. |
| `replayGain` | `boolean` | No | Apply foobar2000's ReplayGain settings as of the request, before resampling or mixing down to mono. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `taskId` | `string` | Identifies the task in events, shared-buffer metadata and cancelDecodePcm; `pcm_N`. |
| `status` | `"pending"` | Always `pending`: decoded PCM is never cached. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The samples do not travel through the JSON channel. When decoding finishes, the page receives two messages for the `taskId`, in either order:

- a `sharedbufferreceived` event on `window.chrome.webview`: `e.getBuffer()` returns the samples and `e.additionalData` is `{ purpose: 'audio.decodePcm', taskId, sampleRate, channels, frames, headerBytes: 64 }`;
- an `audio:pcmReady` event: `{ taskId, path, sampleRate, channels, frames, start, end, duration, truncated, resampled }`, where `start` and `end` are the range actually decoded, in seconds.

A failed task sends one [`audio:pcmFailed`](./events.md#audio-pcmfailed) event with `taskId`, `path`, `code`, `error` and an optional `reason`. Subscribe before calling the bridge. The SDK method [`fb.audio.decodePcm`](../sdk/audio.md#decodepcm-path-options) handles the events and shared buffer for you. If you use it, leave buffer handling to the SDK.

You can decode a URL without queueing or playing it first. If foobar2000 cannot open the URL to read track information, the event reports `DECODER_FAILED`. An invalid sample rate or channel count produces `DECODE_FAILED`. A stream whose duration is zero, negative or non-finite also produces `DECODE_FAILED` if you omit `end`. With `end` set, the host sizes the buffer from `end - start` and applies the usual size limit.

For local tracks, unrecognized protocols and nonzero subsongs, missing technical information produces an immediate `NO_INFO` response. If the host can identify why opening or reading the source failed, it reports the cause in `details.reason` for an immediate failure or `reason` on the event. Use this field to distinguish an unsupported format from a missing or unreadable source. The text in `error` varies by language and input component.

The buffer starts with a 64-byte little-endian header followed by float32 samples, one run of `capacityFrames` samples per channel: sample `i` of channel `c` is at byte `64 + (c × capacityFrames + i) × 4`. `capacityFrames` is the u32 at byte 24 of the header; only the first `frames` samples of each run are audio (`frames` is also the u32 at byte 32).

- The buffer is **read-only shared memory**; do not write to it: writing crashes the page's renderer process, and with it the whole foobar2000 window. Copy the samples first (for example into an `AudioBuffer`) if modification is required.
- Every listener of one `sharedbufferreceived` event gets the same `ArrayBuffer`. Call `chrome.webview.releaseBuffer(buffer)` once, after the last use; any access after that throws `TypeError`.
- One buffer holds at most 256 MiB in 64-bit foobar2000 and 64 MiB in 32-bit. The estimate includes one extra second of audio. If the estimate exceeds the limit, the host returns `INVALID_PARAMS` with `details.estimatedBytes` and `details.limitBytes` when the size is known at request time. After a background read, `audio:pcmFailed` carries the same code and both sizes in `error`. Five minutes of 44.1 kHz stereo take about 106 MB. Lower `sampleRate`, set `mono` or decode shorter ranges to stay under the limit.
- `truncated` is `true` when the audio ran past that estimate (the file is longer than its reported length) or its format changed partway, as in chained Ogg streams; the buffer holds the part before the cut.
- One task decodes at a time and the rest wait in submission order. Identical requests (same file, range, `sampleRate` and `mono`) that arrive while one is in flight share its decode; each still gets its own `taskId`, buffer and events.
- Errors known at request time come back in the answer: `INVALID_PARAMS`, `INVALID_PATH`, `INVALID_HANDLE`, `NO_INFO`, `NOT_SUPPORTED` (the WebView2 runtime cannot share buffers, or the calling page cannot be located) and `OPERATION_FAILED` (foobar2000 is shutting down). Later ones arrive as `audio:pcmFailed`: `CANCELLED`, `INVALID_PARAMS` (`start` is at or past the end of the track or the buffer would be too large), `NOT_SUPPORTED` (no resampler handles the conversion), `DECODER_FAILED`, `DECODE_FAILED`, `ORIGIN_DENIED` (the page's origin is no longer trusted), `OPERATION_FAILED` (the buffer could not be allocated or posted) and `UNKNOWN_ERROR`.
- Nothing is sent to a page that navigated away or whose window or panel closed before the result was ready, nor when foobar2000 exits.

```js
fb2k.on('audio:pcmFailed', ({ taskId, code, error }) => console.error(taskId, code, error));
const pending = await fb2k.invoke('audio.decodePcm', {
    path: 'C:\\Music\\song.flac',
    start: 30,
    end: 60,
    sampleRate: 22050,
});
if (pending.success === false) throw new Error(pending.error);
window.chrome.webview.addEventListener('sharedbufferreceived', (e) => {
    const info = e.additionalData;
    if (info?.purpose !== 'audio.decodePcm' || info.taskId !== pending.taskId) return;
    const buffer = e.getBuffer();
    const capacityFrames = new DataView(buffer).getUint32(24, true);
    const channel = (c) => new Float32Array(buffer, 64 + c * capacityFrames * 4, info.frames);
    console.log(info.sampleRate, channel(0).length);
    window.chrome.webview.releaseBuffer(buffer);
});
```

### audio.generateFullWaveform

<!-- api-schema:begin audio.generateFullWaveform -->
Compute a waveform of a whole track. A cache hit answers `ready` with the waveform; otherwise the answer is `pending` with a task id, and the result arrives as `audio:fullWaveformReady` or `audio:fullWaveformFailed`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Track path; a `\|subsong:N` suffix selects a subsong. Must not be empty. |
| `cueIndex` | `integer` | No | Subsong index, 0-based; takes precedence over a subsong in `path`. At least `0`. |
| `resolution` | `integer` | No | Waveform point resolution, clamped to 64..4096. Audio is decoded once per resolution; subsequent variations are computed from cache. Default: `256`. |
| `method` | `"rms" \| "peak"` | No | How each point is taken. Default: `"rms"`. |
| `scale` | `"linear" \| "db"` | No | Scale of the points: `linear`, or `db`, where 60 dB below the track's own maximum maps to 0. Ignored when `signed` is set. Default: `"linear"`. |
| `signed` | `boolean` | No | Keep PCM polarity; points fall in `[-1, 1]`. Default: `false`. |
| `preferCache` | `boolean` | No | Answer from the cache when possible. Default: `true`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `status` | `"ready" \| "pending"` | `ready`: the waveform is in this answer. `pending`: it arrives as an event for `taskId`. |
| `cached` | `boolean` | The answer came from the cache. |
| `taskId` | `string` | Identifies the task in events and cancelFullWaveform; `pending` answers only. |
| `waveform` | `number[]` | `ready` answers: the points, normalized by `maxAmplitude`. |
| `maxAmplitude` | `number` | `ready` answers: the largest value of the selected sequence before normalization, in linear full-scale units. On the `linear` scale `waveform[i] * maxAmplitude` restores the level; on `db`, dBFS is `(v * 60 - 60) + 20 * log10(maxAmplitude)`. |
| `duration` | `number` | `ready` answers: track length in seconds. |
| `sampleRate` | `integer` | `ready` answers: actual decoded PCM sample rate in Hz, which can differ from the file's nominal sample rate. |
| `channels` | `integer` | `ready` answers: actual decoded PCM channel count. |
| `resolution` | `integer` | Point count in use. |
| `method` | `"rms" \| "peak"` | As requested. |
| `scale` | `"linear" \| "db"` | As requested. |
| `signed` | `boolean` | As requested. |
| `path` | `string` | The requested path. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

On a cache miss, requests for the same track and `resolution` that are already in flight share one decode; each keeps its own `taskId` and gets a ready event in its own shape. At most two tracks decode at once and the rest wait in submission order, which counts toward the caller's own timeout. Cancel a request that is no longer needed with `audio.cancelFullWaveform`. Every `taskId` gets exactly one terminal event, ready or failed (`code: "CANCELLED"` when cancelled); a cache hit answers synchronously without one. Requests from a popup that closes, or still pending when foobar2000 exits, are dropped without an event.

Errors known at request time come back in the answer: `INVALID_PARAMS`, `INVALID_PATH` (the file cannot be found or read) and `OPERATION_FAILED` (foobar2000 is shutting down, or any other error). A decode that fails later ends with `audio:fullWaveformFailed`.

::: tip Path and Fallback Semantics

- The C++ layer parses `path|subsong:N`, canonicalizes the path, and uses that canonical path for `handle_create()`, decoding, and cache keys.
- If both `cueIndex` and `path|subsong:N` are supplied, `cueIndex` takes precedence.
- If cached metadata lacks `duration`, `samplerate`, or `channels`, the host attempts a direct file read before reporting failure.
- **Normalization**: Values are normalized against the maximum value of the sequence (`rms` uses maximum window RMS, `peak` uses peak amplitude, `signed` uses absolute peak). This value is returned as `maxAmplitude`. For `linear`, absolute level is restored via `waveform[i] * maxAmplitude`; for `db`, dBFS = `(v * 60 - 60) + 20 * log10(maxAmplitude)`. A track is decoded only once per `resolution`; other combinations of `method`, `signed`, and `scale` are computed from cache.

:::

```js
// Minimal call: cache hit returns status 'ready', otherwise 'pending' + taskId
const res = await fb2k.invoke('audio.generateFullWaveform', {
    path: 'C:\\Music\\song.flac'
});
if (res.success === false) throw new Error(res.error);
const { status, taskId } = res;

// Higher-resolution peak waveform on a dB scale
const detailed = await fb2k.invoke('audio.generateFullWaveform', {
    path: 'C:\\Music\\song.flac',
    resolution: 1000,
    method: 'peak',
    scale: 'db'
});
```

### audio.getOutputInfo

<!-- api-schema:begin audio.getOutputInfo -->
Report foobar2000's volume.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `volume` | `number` | Volume in dB, `-100` (silence) to `0` (full). |
| `volumePercent` | `number` | The same volume as a linear percentage, `100 * 10^(volume / 20)`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('audio.getOutputInfo');
```

### audio.getPcmDebugState

<!-- api-schema:begin audio.getPcmDebugState -->
Experimental API; it may change in future releases.

Report the shared-buffer support of the calling page, the decode task queue and the stream subscriptions, for tests and diagnostics.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `runtime` | `PcmRuntimeState` | Shared-buffer support of the calling page; both flags are `false` when the page cannot be located. |
| `runtime.version` | `string` | Version of the WebView2 runtime installed on the machine, such as `153.0.4234.48`; empty when it cannot be read. |
| `runtime.environment12` | `boolean` | The page's environment can create shared buffers (`ICoreWebView2Environment12`). |
| `runtime.webview17` | `boolean` | The page's webview can receive shared buffers (`ICoreWebView2_17`). |
| `decode` | `PcmDecodeState` | Queue shared by offline decoding and transition preparation. |
| `decode.active` | `integer` | Tasks decoding, including aborted ones whose worker has not returned yet. |
| `decode.queued` | `integer` | Tasks waiting for a free slot. |
| `decode.openBufferBytes` | `integer` | Bytes of decode buffers the host has not closed yet. |
| `stream` | `PcmStreamState` | The stream capture callback and every stream subscription of every page. |
| `stream.callbackRegistered` | `boolean` | The component has a capture callback registered with the core; `false` when no subscription exists. |
| `stream.interval` | `number` | Interval currently requested from the core, in seconds; absent when the core's default is used. |
| `stream.chunkCount` | `integer` | Chunks the callback has received since the component loaded. |
| `stream.chunkCycles` | `integer` | CPU cycles the callback has spent in total, from `QueryThreadCycleTime`. |
| `stream.subscriptions` | `PcmStreamDebugEntry[]` | Every live stream subscription. |
| `stream.subscriptions[].subscriptionId` | `string` | The subscription's id. |
| `stream.subscriptions[].windowId` | `string` | Window id of the subscribing page. |
| `stream.subscriptions[].epoch` | `integer` | Buffer generation, `0` before the first chunk of audio arrived. |
| `stream.subscriptions[].capacityFrames` | `integer` | Frames the current ring holds; `0` before the first chunk. |
| `stream.subscriptions[].writeFrames` | `integer` | Frames written into the current ring so far, wrapping at 2^32. |
| `splice` | `PcmSpliceState` | Resources held by playback transitions. |
| `splice.plans` | `integer` | Plans being prepared, playing, or awaiting release after the last reader exits. |
| `splice.uploads` | `integer` | Writable upload buffers still open on the host. |
| `splice.readers` | `integer` | In-flight readers that can delay plan reclamation. |
| `splice.inChain` | `boolean` | Whether the transition DSP is installed in the playback chain. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

`decode.openBufferBytes` drops back to `0` once every finished task has been delivered and its buffer closed on the host side; pages keep their own views until they release them.

```js
const res = await fb2k.invoke('audio.getPcmDebugState');
if (res.success === false) throw new Error(res.error);
const { runtime, decode } = res;
```

### audio.getSpectrum

<!-- api-schema:begin audio.getSpectrum -->
Compute one spectrum frame on demand. At least one spectrum subscription must exist.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `subscriptionId` | `string` | No | Compute the frame with this subscription's parameters, bin output included; the other parameters are then ignored. An unknown id fails with `NOT_FOUND`. Must not be empty. |
| `bands` | `integer` | No | Used without `subscriptionId`. `0` takes the largest band count among all subscriptions; the value is capped at `fftSize / 2`. At least `0`. Default: `0`. |
| `scale` | `"weighted" \| "db"` | No | Used without `subscriptionId`; as in subscribeSpectrum. Default: `"weighted"`. |
| `minFrequency` | `number` | No | Used without `subscriptionId`; as in subscribeSpectrum. At least `1`. Default: `20`. |
| `maxFrequency` | `number` | No | Used without `subscriptionId`; as in subscribeSpectrum. |
| `output` | `"bands" \| "bins"` | No | Without `subscriptionId` only `bands` is accepted: the FFT size then follows the other subscriptions, so bin output needs a subscription of its own. Default: `"bands"`. |
| `channels` | `"mix" \| "stereo"` | No | Without `subscriptionId` only `mix` is accepted. Default: `"mix"`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `subscriptionId` | `string` | Subscription the frame belongs to; absent when the request named none. |
| `output` | `"bands" \| "bins"` | Output data format contained in this frame. |
| `spectrum` | `number[]` | Band frames: one value per band in the frame's `scale`; `weighted` values lie in `[0, 1]`, `db` values have a floor of `-160`. Bin frames with `channels: 'mix'`: one power value in dB per bin. |
| `left` | `number[]` | Bin frames with `channels: 'stereo'`: the first channel, one dB value per bin. |
| `right` | `number[]` | Bin frames with `channels: 'stereo'`: the second channel, or the first again for a mono stream. |
| `bands` | `integer` | Band frames: length of `spectrum`. |
| `firstBin` | `integer` | Bin frames: FFT bin index of the first value; value `i` is centred at `(firstBin + i) * sampleRate / fftSize` Hz. `0`, with empty arrays, when the range holds no bin. |
| `fftSize` | `integer` | FFT size actually used. |
| `scale` | `"weighted" \| "db"` | Scale of the values; always `db` for bin frames. |
| `channels` | `"mix" \| "stereo"` | Bin frames: the subscription's channel layout. |
| `channelCount` | `integer` | Bin frames: channel count of the visualization stream; `0` when unknown. |
| `sampleRate` | `integer` | Sample rate of the visualization stream in Hz; `0` when unknown. |
| `minFrequency` | `number` | Lower edge of the frequency range in Hz. |
| `maxFrequency` | `number` | Upper edge in Hz: the requested one capped at `sampleRate / 2`, or `sampleRate / 2` when none was given. |
| `state` | `"playing" \| "paused" \| "stopped"` | Paused or stopped frames are silence. |
| `streamTime` | `number` | Seconds since the visualization stream last started; the frame is computed from the `fftSize` samples ending at this time. |
| `hostTime` | `number` | Host system time when the frame was computed, Unix epoch milliseconds. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The answer is one frame with the fields listed under [`audio.subscribeSpectrum`](#audio-subscribespectrum). While playback is paused or stopped the answer is a silence frame whose `state` says which. Without any subscription, or while a new stream has not produced data yet (about 0.7 s after the first subscription), the call fails with `OPERATION_FAILED`.

::: tip Pull or push
Both deliver the same frame. Pull when drawing must follow the display frame by frame or needs more than 60 frames per second: subscribe with `fps: 1` to keep the subscription alive, call `audio.getSpectrum` with its `subscriptionId` from `requestAnimationFrame`, wait for each answer before the next call, and skip frames whose `streamTime` has not changed. Each call computes an FFT on the host's main thread, costing about as much as a pushed frame, so limit the calls to the frame rate you need rather than the display refresh rate. For up to 60 frames per second, pushed frames work equally well.
:::

```js
// Pull from requestAnimationFrame: one call at a time, at most about 60 calls per second
const res = await fb2k.invoke('audio.subscribeSpectrum', { fps: 1 });
if (res.success === false) throw new Error(res.error);
const { subscriptionId } = res;
let pending = false;
let lastCall = 0;
let lastStreamTime;
function tick(now) {
    requestAnimationFrame(tick);
    if (pending || now - lastCall < 15) return;
    pending = true;
    lastCall = now;
    fb2k.invoke('audio.getSpectrum', { subscriptionId })
        .then((frame) => {
            if (frame.success && frame.state === 'playing' && frame.streamTime !== lastStreamTime) {
                lastStreamTime = frame.streamTime;
                draw(frame.spectrum);
            }
        })
        .finally(() => {
            pending = false;
        });
}
requestAnimationFrame(tick);
```

### audio.getSpectrumDebugState

<!-- api-schema:begin audio.getSpectrumDebugState -->
Report the spectrum runtime as the host sees it, for tests and diagnostics. The shape is not a stable contract.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `active` | `boolean` | At least one spectrum subscription is registered. |
| `timerRunning` | `boolean` | The beat thread that pushes frames is running. |
| `timerHwnd` | `integer` | Deprecated; always `0`. |
| `beatSource` | `"high-resolution" \| "standard" \| null` | Timer of the beat thread; `null` while it is not running. |
| `beatIntervalMs` | `number \| null` | Current beat in milliseconds, 1000 / `effectiveFps`; `null` while the beat thread is not running. |
| `beatsCoalesced` | `integer` | Beats dropped because the previous one had not reached the main thread yet; cumulative. |
| `effectiveFftSize` | `integer` | Largest FFT size requested among all subscriptions; each still computes with its own. |
| `effectiveFps` | `integer` | Largest frame rate requested among all subscriptions. |
| `effectiveBands` | `integer` | Largest band count requested among all subscriptions. |
| `skipFrames` | `integer` | Ticks the pushed frames will skip because the last one ran over its interval. |
| `framesComputed` | `integer` | FFTs computed since the host started; flat while playback is paused or stopped. |
| `streamReady` | `boolean` | The visualization stream exists. |
| `subscriptionCount` | `integer` | Length of `subscriptions`. |
| `dispatchTargetCount` | `integer` | Length of `dispatchTargets`. |
| `subscriptions` | `SpectrumDebugSubscription[]` | Every spectrum subscription of every page. |
| `subscriptions[].token` | `string` | The subscription's key. |
| `subscriptions[].windowId` | `string` | Window id of the subscribing page. |
| `subscriptions[].ownerHwnd` | `integer` | Handle of the window that owns the subscription, as a number. |
| `subscriptions[].event` | `string` | Event name of the frames. |
| `subscriptions[].fftSize` | `integer` | Requested FFT size. |
| `subscriptions[].fps` | `integer` | Frame rate after clamping. |
| `subscriptions[].bands` | `integer` | Band count after clamping. |
| `subscriptions[].scale` | `"weighted" \| "db"` | Scale in use. |
| `subscriptions[].backgroundThrottle` | `boolean` | As requested. |
| `subscriptions[].minFrequency` | `number` | Lower edge of the range in Hz. |
| `subscriptions[].maxFrequency` | `number \| null` | Requested upper edge in Hz; `null` when the range follows half the stream's sample rate. |
| `subscriptions[].output` | `"bands" \| "bins"` | Output in use. |
| `subscriptions[].channels` | `"mix" \| "stereo"` | Channel layout in use. |
| `dispatchTargets` | `SpectrumDebugTarget[]` | Windows the pushed frames are delivered to. |
| `dispatchTargets[].windowId` | `string` | Window id the frames go to. |
| `dispatchTargets[].ownerHwnd` | `integer` | Handle of that window, as a number. |
| `dispatchTargets[].event` | `string` | Event name of the frames. |
| `instanceCount` | `integer` | WebView2 instances in the component. |
| `callerHwnd` | `integer` | Window handle of the calling page, as a number; `0` when unknown. |
| `callerWindowId` | `string` | Window id of the calling page; empty when unknown. |
| `callerOwnsSubscription` | `boolean` | The calling page owns at least one subscription. |
| `foregroundHwnd` | `integer` | Handle of the foreground window, as a number. |
| `foregroundPid` | `integer` | Process id of the foreground window. |
| `foregroundIsExternal` | `boolean` | The foreground window belongs to another process, so the background frame limit applies. |
| `foregroundTitle` | `string` | Title of the foreground window. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('audio.getSpectrumDebugState');
```

### audio.getStreamInfo

<!-- api-schema:begin audio.getStreamInfo -->
Report the format of the playing track. For a file with several audio streams this is the selected stream, which changes with `setAudioStream` while the audio keeps coming from the old stream until the track is reopened.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `playing` | `boolean` | A track is playing or paused; the other fields are present only then. |
| `sampleRate` | `integer` | Sample rate in Hz. |
| `channels` | `integer` | Channel count. |
| `bitrate` | `integer` | Bitrate in kbps. |
| `codec` | `string` | Codec name as foobar2000 reports it, or `unknown`. |
| `duration` | `number` | Track length in seconds. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('audio.getStreamInfo');
```

### audio.getAudioStreams

<!-- api-schema:begin audio.getAudioStreams -->
Experimental API; it may change in future releases.

List the audio streams of a file and mark the default one and the one foobar2000 decodes. A file whose input offers no stream information returns an empty list. Unrelated to `subscribeStream`, which delivers live PCM.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | File path; a `\|subsong:N` suffix is ignored. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `path` | `string` | The requested path. |
| `streams` | `AudioStreamInfo[]` | The streams in index order; empty when the file's input offers no stream information. |
| `streams[].index` | `integer` | Zero-based index, the value `setAudioStream` takes. |
| `streams[].default` | `boolean` | The input's default stream. |
| `streams[].selected` | `boolean` | The stream foobar2000 decodes: the user's preference, else the default. |
| `streams[].codec` | `string` | Codec name from the stream's `codec` info field. |
| `streams[].bitrate` | `integer` | Bitrate in kbps, from the `bitrate` info field. |
| `streams[].sampleRate` | `integer` | Sample rate in Hz, from the `samplerate` info field. |
| `streams[].channels` | `integer` | Channel count, from the `channels` info field. |
| `streams[].language` | `string` | Language code from the `stream_language` info field, such as `eng`. |
| `streams[].info` | `Record<string, string>` | Every info field of the stream as foobar2000 reports it. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const res = await fb2k.invoke('audio.getAudioStreams', { path: 'D:\\Video\\movie.mkv' });
if (res.success === false) throw new Error(res.error);
for (const stream of res.streams) {
    console.log(stream.index, stream.codec, stream.language, stream.selected);
}
```

### audio.getAudioStreamSelection

<!-- api-schema:begin audio.getAudioStreamSelection -->
Experimental API; it may change in future releases.

Report which audio stream of a file foobar2000 decodes, without reading the file again once `getAudioStreams` or `setAudioStream` has seen the path. Suited to polling.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | File path; a `\|subsong:N` suffix is ignored. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `path` | `string` | The requested path. |
| `selectedIndex` | `integer \| null` | Index of the stream foobar2000 decodes; `null` when the file's input offers no stream information. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const res = await fb2k.invoke('audio.getAudioStreamSelection', { path: 'D:\\Video\\movie.mkv' });
if (res.success !== false && res.selectedIndex !== null) console.log(res.selectedIndex);
```

### audio.setAudioStream

<!-- api-schema:begin audio.setAudioStream -->
Experimental API; it may change in future releases.

Store the audio stream foobar2000 decodes for a file, as the user's preference that the built-in stream selector shares. The stream changes when the file is opened again: the playing track keeps its current stream, so by default the host restarts it at the current position when it is this file and the selection changed. Fails with `NOT_SUPPORTED` when the file has no selectable streams.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | File path; a `\|subsong:N` suffix is ignored. Must not be empty. |
| `index` | `integer` | No | Index of the stream to decode; omit to clear the preference and use the default stream. An index beyond the stream count fails with `INVALID_PARAMS`. At least `0`. |
| `restart` | `boolean` | No | Restart the playing track at its current position when it is this file and the selected stream changed. With `false` the new stream applies the next time the file is opened. Default: `true`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `path` | `string` | The requested path. |
| `selectedIndex` | `integer` | Index of the stream foobar2000 decodes after the change. |
| `restarted` | `boolean` | The playing track was restarted. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const res = await fb2k.invoke('audio.setAudioStream', { path: 'D:\\Video\\movie.mkv', index: 1 });
if (res.success === false) throw new Error(res.error);
console.log(res.selectedIndex, res.restarted);
```

### audio.getWaveform

<!-- api-schema:begin audio.getWaveform -->
Return the most recent `duration` seconds of the visualization stream, ending at its current time (`streamTime` in spectrum frames). Needs a spectrum subscription.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `duration` | `number` | No | Window length in seconds, greater than 0. At most `1`. Default: `0.05`. |
| `signed` | `boolean` | No | When `true`, preserves bipolar PCM waveform clamped to `[-1, 1]`; when `false`, maps magnitude from -70..0 dB to `[0, 1]`. Default: `false`. |
| `channels` | `"mix" \| "stereo"` | No | `mix` averages the channels into `waveform`; `stereo` returns the first two channels as `left` and `right`. Default: `"mix"`. |
| `points` | `integer` | No | Thin the window to this many evenly spaced samples, without averaging; every sample is returned when omitted. Between `2` and `65536` inclusive. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `waveform` | `number[]` | `mix` answers: one value per sample. |
| `left` | `number[]` | `stereo` answers: the first channel. |
| `right` | `number[]` | `stereo` answers: the second channel; a copy of `left` when the stream has one channel. |
| `duration` | `number` | Window length in seconds, as requested. |
| `signed` | `boolean` | As requested. |
| `channels` | `"mix" \| "stereo"` | As requested. |
| `sampleRate` | `integer` | Sample rate of the visualization stream in Hz. |
| `channelCount` | `integer` | Channel count of the visualization stream; `1` after setChannelMode with `mono`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

::: warning Live Stream Only
This API retrieves real-time waveform slices from the **currently playing stream**, not an offline waveform of the entire track. To generate an offline waveform for a full file, use `audio.generateFullWaveform`.
:::

- With one channel `right` equals `left`. Channels beyond the second are ignored, not mixed in. After `audio.setChannelMode` with `'mono'` the stream has one channel.
- Within `duration` seconds of starting playback, a seek or a manual track change, the part of the window before the restart is zeros.
- Without a spectrum subscription, or when the stream cannot supply the window, the call fails with `OPERATION_FAILED`.

```js
const res = await fb2k.invoke('audio.getWaveform', { duration: 0.1 });
if (res.success === false) throw new Error(res.error);
const { waveform } = res;

// Two channels, 256 evenly spaced samples each (a stereo field display)
const res2 = await fb2k.invoke('audio.getWaveform', {
  duration: 0.05,
  signed: true,
  channels: 'stereo',
  points: 256,
});
if (res2.success === false) throw new Error(res2.error);
const { left, right } = res2;
```

### audio.isVisualizationAvailable

<!-- api-schema:begin audio.isVisualizationAvailable -->
Report whether foobar2000 provides an active visualization stream (required by `subscribeSpectrum` and `getWaveform`).

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `available` | `boolean` | foobar2000 offers a visualization stream. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('audio.isVisualizationAvailable');
```

### audio.setChannelMode

<!-- api-schema:begin audio.setChannelMode -->
Choose which channels the visualization stream carries. Applies to spectrum frames and getWaveform, not to what is heard.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `mode` | `"default" \| "mono" \| "front" \| "back"` | No | Channels the visualization stream carries. Default: `"default"`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `mode` | `"default" \| "mono" \| "front" \| "back"` | The mode now in effect. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('audio.setChannelMode', { mode: 'mono' });
```

### audio.subscribeSpectrum

<!-- api-schema:begin audio.subscribeSpectrum -->
Subscribe to spectrum frames of the playing audio. Each subscription keeps its own parameters; frames arrive under `event` in the calling window only, at up to `fps` frames per second while playback runs, plus one silence frame when it pauses or stops.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `subscriptionId` | `string` | No | Key of the subscription; subscribing again with the same id replaces that subscription. When omitted, the key is derived from the calling window and `event`. Must not be empty. |
| `fftSize` | `integer` | No | FFT size, a power of two; other values fail with `INVALID_PARAMS`. Band output raises it for 32 or more bands; bin output uses it as given. 65536 is this component's ceiling, not a foobar2000 limit, and costs about 1.5 s of PCM per frame. Between `256` and `65536` inclusive. Default: `1024`. |
| `bands` | `integer` | No | Band output only: number of bands, clamped to 8..`fftSize / 2`. Default: `48`. |
| `fps` | `integer` | No | Frames per second, clamped to 1..60. Default: `30`. |
| `scale` | `"weighted" \| "db"` | No | Band scale, `weighted` when omitted. With `output: 'bins'` omit it or pass `db`; anything else fails with `INVALID_PARAMS`. |
| `output` | `"bands" \| "bins"` | No | What the frames carry; `bands` is ignored for bin output. Default: `"bands"`. |
| `channels` | `"mix" \| "stereo"` | No | Bin output only; `stereo` with band output fails with `INVALID_PARAMS`. Default: `"mix"`. |
| `backgroundThrottle` | `boolean` | No | `true` limits this subscription to at most 12 frames per second, usually 10 to 12, while another application is in the foreground; `false` keeps the full rate. Default: `true`. |
| `minFrequency` | `number` | No | Lower edge of the frequency range in Hz; bands divide the range logarithmically. At least `1`. Default: `20`. |
| `maxFrequency` | `number` | No | Upper edge in Hz, greater than `minFrequency`. Capped at half the stream's sample rate when frames are computed, and follows it when omitted. A range entirely above that frequency yields silence frames. |
| `event` | `string` | No | Event name the frames are delivered under. Must not be empty. Default: `"audio:spectrum"`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `subscriptionId` | `string` | Subscription identifier, as explicitly specified or derived by the host. |
| `fftSize` | `integer` | Requested FFT size; frames report the size actually used. |
| `bands` | `integer` | Effective band count after clamping. |
| `fps` | `integer` | Effective frame rate after clamping. |
| `scale` | `"weighted" \| "db"` | Scale in use; always `db` for bin output. |
| `backgroundThrottle` | `boolean` | As requested. |
| `minFrequency` | `number` | Lower edge of the range in Hz, as requested. |
| `maxFrequency` | `number \| null` | Requested upper edge in Hz; `null` when the range follows half the stream's sample rate. |
| `output` | `"bands" \| "bins"` | Output registered. |
| `channels` | `"mix" \| "stereo"` | Channel layout registered. |
| `event` | `string` | Event name the frames arrive under. |
| `streamReady` | `boolean` | `true` once the visualization stream exists, which includes the stopped state; whether audio flows shows in the frames' `state`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Another subscription with a larger FFT size, band count or frame rate does not change the frames this one receives. A registered subscription always answers `success: true`; `streamReady` is `true` once the visualization stream exists, which includes the stopped state. Invalid parameters register nothing and fail with `INVALID_PARAMS`; an `fftSize` that is not a power of two, a `maxFrequency` not above `minFrequency`, `channels: 'stereo'` with band output and a `scale` other than `db` with bin output also carry `details: { param, value }`.

Each frame is delivered to the subscribing window only, under the subscription's `event`:

| Field | Description |
| --- | --- |
| `subscriptionId` | Subscription the frame belongs to. Several subscriptions on the same event name each receive their own frames, so filter on this field. |
| `output` | `bands` or `bins`. Older hosts omit it and send band frames. |
| `spectrum` | Band frames: one value per band in the subscription's `scale`; `weighted` values lie in `[0, 1]`, `db` values have a floor of `-160`. Bin frames with `channels: 'mix'`: one power value in dB per bin. |
| `left`, `right` | Bin frames with `channels: 'stereo'`, in place of `spectrum`: the first two channels of the visualization stream; for a mono stream `right` repeats `left`. |
| `bands` | Band frames: length of `spectrum`. Bin frames do not carry it. |
| `firstBin` | Bin frames: FFT bin index of the first value; value `i` is centred at `(firstBin + i) * sampleRate / fftSize` Hz. `0`, with empty arrays, when the range holds no bin. |
| `fftSize` | FFT size actually used. For band output, band counts of 32 and 64 or more raise it to at least 4096 and 8192; bin output uses the requested size. |
| `scale` | `weighted` or `db`; bin frames always carry `db`. |
| `channels`, `channelCount` | Bin frames: the subscription's `channels` and the channel count of the visualization stream, `0` when unknown. |
| `sampleRate` | Sample rate of the visualization stream in Hz; `0` when unknown. |
| `minFrequency`, `maxFrequency` | Frequency range that bands divide logarithmically and that a bin's centre must lie in: the subscription's `minFrequency` (20 Hz by default) to its `maxFrequency` capped at `sampleRate / 2`, or `sampleRate / 2` when none was given. The answer to the subscription echoes the requested values, with `maxFrequency: null` when it was omitted. |
| `state` | `playing`, `paused` or `stopped`. When playback pauses or stops, each subscription receives one silence frame with the new state and then no frames until playback resumes. |
| `streamTime` | Seconds since the visualization stream last started; the frame is computed from the `fftSize` samples ending at this time. Starting playback, seeking and manual track changes restart it at `0`, where it stays for about 200 ms with silence frames; until `fftSize / sampleRate` seconds have passed, the part of the window before the restart is silence. Natural track transitions do not restart it. The visualization stream runs a little over ten milliseconds behind what is heard (13 ms measured on one setup). |
| `hostTime` | Host system time when the frame was computed, Unix epoch milliseconds. `Date.now() - frame.hostTime` measures delivery latency. |

#### Bin output

With `output: 'bins'` each frame carries the FFT's linear bins without the band processing: no interpolation of narrow low bands, no weighting and no raise of `fftSize`. How to group, interpolate or smooth them is up to the page.

- A value is `10 · log10(p) − 2.75` dB, where `p` is the bin's squared magnitude (`stereo`) or its mean over the channels (`mix`), rounded to 0.01 dB with a floor of `-160`. The powers of the bins a full-scale sine's main lobe covers sum to 0 dB, so adding bins as powers, `10 · log10(Σ 10^(v / 10))`, gives the `db` band value for the same range. The peak bin alone reads lower because foobar2000's FFT uses a Gaussian window, which spreads a sine over neighbouring bins: at 48 kHz and 8192 points a 0 dBFS 1 kHz sine reads -3.18 dB in its peak bin, with six bins within 40 dB of it.
- Bin `k` (from 1; the DC bin is never sent) is included when its centre `k · sampleRate / fftSize` lies in `[minFrequency, maxFrequency)`. Pass a `minFrequency` below 20 to receive the lowest bins as well.
- A silence frame keeps the length and `firstBin` of the subscription's previous frame, filled with `-160`; before any frame it is empty.
- For custom window functions, zero-padding, or alternative transforms, compute directly from `audio.subscribeStream` PCM; see [Custom spectrum calculation](../sdk/audio.md#computing-a-spectrum-yourself).

Frames are JSON, about 7 bytes per value. Estimated sizes and pull round trips at 48 kHz over the default range, from JSON answers of the same size measured on one machine:

| `fftSize` | `channels` | Values | Size | Round trip |
| --- | --- | --- | --- | --- |
| 4096 | `mix` | 2046 | 14 KB | 0.5 ms |
| 16384 | `mix` | 8185 | 56 KB | 1.1 ms |
| 16384 | `stereo` | 16370 | 112 KB | 1.9 ms |
| 65536 | `stereo` | 65480 | 448 KB | 6.6 ms |

Most of this time is spent on foobar2000's main thread, so pick the frame rate by size. When one tick of pushed frames takes longer than the frame interval, every subscription skips the next tick.

::: warning Sampling Size Limit
`fftSize` must be a power of 2 between 256 and 65536; other values return an error. The upper limit of 65536 is enforced by the component rather than foobar2000. At 65536, each frame processes approximately 1.5 seconds of PCM, which is intended primarily for scenarios requiring raw bin resolution.
:::

::: tip Band output
Band output (`output: 'bands'`) is kept for compatibility and its values do not change. It maps the bins onto log-spaced bands, interpolates bands narrower than one bin from the neighbouring bins, and raises `fftSize` to at least 4096 or 8192 for 32 or 64 bands; `weighted` also applies a tilt, a bass shelf below 200 Hz and a display curve. New code should use bin output.
:::

::: tip Subscription and Event Semantics

- `subscriptionId` is optional: without it, the host derives the subscription key from the calling window and `event`. The SDK helper `fb.audio.subscribeSpectrum()` does not expose it.
- Re-supplying an existing `subscriptionId` updates/replaces that subscription.
- The default `audio:spectrum` event and custom named `event` payloads match the spectrum frame table above.

:::

```js
// Minimal call: all defaults, result delivered on 'audio:spectrum'
const res = await fb2k.invoke('audio.subscribeSpectrum');
if (res.success === false) throw new Error(res.error);
const { subscriptionId } = res;

// Explicit configuration
const custom = await fb2k.invoke('audio.subscribeSpectrum', {
    bands: 64,
    fftSize: 2048,
    fps: 60
});

// Linear bins in dB for the left and right channels
const bins = await fb2k.invoke('audio.subscribeSpectrum', {
    output: 'bins',
    channels: 'stereo',
    fftSize: 16384,
    fps: 60
});
```

### audio.subscribeStream

<!-- api-schema:begin audio.subscribeStream -->
Experimental API; it may change in future releases.

Subscribe to live playback PCM audio. Audio chunks played by foobar2000 are copied into a shared memory ring buffer (one dedicated buffer per subscription). The buffer is delivered via a `sharedbufferreceived` event on `chrome.webview` alongside the first audio chunk. When sample rate or channel count changes, a new buffer is allocated (incrementing `epoch`) and `audio:stream` announces the previous epoch has ended. No chunks are delivered while playback is stopped or paused.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `subscriptionId` | `string` | No | Custom subscription ID; when omitted, the host generates one (`pcmstream_N`). Re-subscribing with an existing ID from the same page replaces the previous subscription. Must not be empty. |
| `interval` | `number` | No | Callback interval to request from foobar2000, in seconds. The core rounds it to its own tick of about 16 ms and never goes above 200 ms; one subscription asking for a short interval shortens it for every stream subscription in the component. Defaults to the core's 200 ms. Between `0.01` and `0.2` inclusive. |
| `bufferSeconds` | `number` | No | Ring buffer length, in seconds. Reduced when the buffer would exceed 64 MiB. Between `0.1` and `10` inclusive. Default: `1`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `subscriptionId` | `string` | Subscription ID, as specified by caller or generated by host. |
| `interval` | `number` | Interval requested from the core; absent when the core's default is used. |
| `bufferSeconds` | `number` | Ring buffer length registered, in seconds. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The samples do not travel through the JSON channel. Once audio plays, the page receives a `sharedbufferreceived` event on `window.chrome.webview`: `e.getBuffer()` is the ring buffer and `e.additionalData` is `{ purpose: 'audio.subscribeStream', subscriptionId, epoch, sampleRate, channels, capacityFrames, headerBytes: 64 }`. The same event arrives again with `epoch + 1` when the sample rate or channel count changes (a track in another format, or a DSP that changes the channel count); one `audio:stream` event `{ subscriptionId, type: 'ended', epoch, reason: 'format-change' }` then names the epoch that ended, whose buffer also has its `ended` flag set.

The buffer starts with the same 64-byte header as `audio.decodePcm` buffers, followed by **interleaved** float32 frames: the frame in slot `s` has channel `c` at byte `64 + (s × channels + c) × 4`. In the header, `capacityFrames` (u32 at byte 24) is the number of slots, `writeFrames` (u32 at byte 32) counts frames written so far and wraps at 2^32, `writeSlot` (u32 at byte 60) is the slot the next frame goes to, `seq` (u32 at byte 28) is odd while the host writes, and bit 0 of `flags` (u32 at byte 36) is set once the host stops writing. Consumers must follow the sequence lock protocol: retry if `seq` is odd (host is writing) or if `seq` changes between the start and end of reading; the newest frame ends at `writeSlot`. Readers falling behind by more than `capacityFrames` lose the oldest frames: `dropped = max(0, writeFrames − readFrames − capacityFrames)`. The SDK method `fb.audio.subscribeStream` encapsulates this protocol and delivers planar `Float32Array` chunks directly; a page that uses it should not also handle these buffers itself.

- The samples are taken after the DSP chain and before ReplayGain and the volume control: what the DSP chain outputs, at full scale. Unlike `audio:spectrum`, they do not include ReplayGain.
- The buffer is **read-only shared memory**; do not write to it: writing crashes the page's renderer process, and with it the whole foobar2000 window. Call `chrome.webview.releaseBuffer(buffer)` when finished with an epoch, including when `audio:stream` reports an epoch ended and for the final epoch after unsubscribing.
- Chunks arrive about every 200 ms by default and at most about every 16 ms (`interval`). The first chunk after playback starts or resumes can hold up to 0.8 s of audio, so a `bufferSeconds` below that loses frames at every start.
- While playback is stopped or paused, no new samples are written and `writeFrames` ceases incrementing. Seeking and track changes within the same format do not reset the buffer.
- Each page supports up to 8 active stream subscriptions; exceeding this limit fails with `OPERATION_FAILED`. Subscribing with an existing `subscriptionId` replaces the previous subscription: its buffer receives the `ended` flag with no event dispatched, and the subsequent epoch continues counting.
- Synchronous validation errors are returned in the response: `INVALID_PARAMS` for out-of-range values or unknown keys, `NOT_SUPPORTED` when the WebView2 runtime cannot share buffers or the calling page cannot be located, and `OPERATION_FAILED` when the host is shutting down or the 8-subscription limit is reached.
- Subscriptions end automatically without emitting events when the page navigates, its window or panel closes, or foobar2000 exits.

```js
const sub = await fb2k.invoke('audio.subscribeStream', { subscriptionId: 'meter', bufferSeconds: 0.5 });
if (sub.success === false) throw new Error(sub.error);
window.chrome.webview.addEventListener('sharedbufferreceived', (e) => {
    const info = e.additionalData;
    if (info?.purpose !== 'audio.subscribeStream' || info.subscriptionId !== sub.subscriptionId) return;
    const buffer = e.getBuffer();
    const header = new DataView(buffer);
    console.log(info.epoch, header.getUint32(16, true), header.getUint32(20, true)); // epoch, sampleRate, channels
});
```

### audio.unsubscribeSpectrum

<!-- api-schema:begin audio.unsubscribeSpectrum -->
Remove spectrum subscriptions of the calling page.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `subscriptionId` | `string` | No | Subscription to remove; omit to remove every spectrum subscription of the calling page. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `removed` | `integer` | Subscriptions removed: 0 or 1 with a `subscriptionId`, any number without. Subscriptions of other pages are never counted or removed. |
| `subscriptionId` | `string` | The requested id; empty when none was given. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('audio.unsubscribeSpectrum', { subscriptionId });
```

### audio.unsubscribeStream

<!-- api-schema:begin audio.unsubscribeStream -->
Experimental API; it may change in future releases.

Remove stream subscriptions of the calling page. Their buffers get the `ended` flag and are closed on the host side; no event is sent.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `subscriptionId` | `string` | No | Subscription to remove; omit to remove every stream subscription of the calling page. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `removed` | `integer` | Subscriptions removed: 0 or 1 with a `subscriptionId`, any number without. Subscriptions of other pages are never counted or removed. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The removed subscriptions' buffers get their `ended` flag (bit 0 of the u32 at byte 36) set before the host closes its side; the page's views stay readable until the page releases them. Removing the last stream subscription in the component also unregisters the capture callback from foobar2000.

```js
await fb2k.invoke('audio.unsubscribeStream', { subscriptionId: 'meter' });
```

## Runtime behavior notes

- **Subscription identity & dispatching**: `audio.subscribeSpectrum` creates a spectrum subscription for the calling window, replacing any existing subscription with the same `subscriptionId`. When `subscriptionId` is omitted, the key is derived from the calling window and `event`. Frames arrive under the specified `event` name (defaulting to `audio:spectrum`). SDK's `fb.audio.subscribeSpectrum()` creates the same underlying subscription.
- **Timer scheduling & FFT deduplication**: Subscriptions maintain independent parameters. A dedicated host timer thread ticks at the highest requested `fps` using high-resolution timers; each subscription delivers a frame only when its own interval elapses, so pushed frames arrive close to the requested rate. Subscriptions sharing the same effective FFT size, band count, `scale`, and frequency range share a single FFT calculation per tick. Host main-thread dispatch overhead scales with frame count (~0.5 ms per frame).
- **Signal tap point**: The `scale: 'db'` mode measures the signal after ReplayGain and DSP processing but before output volume attenuation; adjusting player volume does not alter spectrum readings.
- **Visualization stream dependency**: `audio.getSpectrum` and `audio.getWaveform` query the real-time visualization stream. If no spectrum subscriptions exist, both calls fail with `OPERATION_FAILED`. If playback is active but stream buffers have not yet accumulated data, `audio.getSpectrum` also fails; during pause or stop, it returns a silent frame.
- **Full waveform lifecycle**: `audio.generateFullWaveform` immediately returns `status: "ready"` with cached data on cache hit, or `status: "pending"` with a `taskId` on cache miss. The caller subsequently receives `audio:fullWaveformReady` or `audio:fullWaveformFailed`. An explicit `cueIndex` parameter takes precedence over a `path|subsong:N` suffix.
