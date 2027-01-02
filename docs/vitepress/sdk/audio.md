# fb.audio Audio Analysis

## subscribeSpectrum(callback, options?)

Signature: `fb.audio.subscribeSpectrum(callback: SpectrumCallback | SpectrumBinsCallback, options?: AudioSubscribeSpectrumParams): SpectrumSubscription`

Subscribes to real-time spectrum data. The SDK starts the host spectrum pipeline automatically and returns an unsubscribe function that also stops the host-side subscription.

| Parameter | Type | Description |
| --- | --- | --- |
| callback | function | Receives this subscription's frames only. Band output passes `AudioSpectrumPayload`: `spectrum` plus the frame fields listed under [`audio.subscribeSpectrum`](../api/audio.md#audio-subscribespectrum) (`subscriptionId`, `bands`, `fftSize`, `scale`, `sampleRate`, `state`, `streamTime`, `hostTime` and more); older hosts send `spectrum` only. With `output: 'bins'` it passes `SpectrumBinsFrame`: `firstBin` plus `spectrum` for `channels: 'mix'`, or `left` and `right` for `'stereo'` |
| options.fftSize | number | FFT size; a power of two from 256 to 65536. Defaults to 1024. 65536 is this component's ceiling and is only worth it when you need raw bin resolution. Bin output uses it as given; band output raises it for 32 or more bands |
| options.bands | number | Band count, clamped to 8 through `fftSize / 2`. The SDK uses 48 when omitted or `0` |
| options.fps | number | Refresh rate, clamped to 1–60 FPS. The SDK uses 30 when omitted or `0` |
| options.scale | `'weighted' \| 'db'` | `'weighted'` (default) is a display curve in `[0, 1]`; `'db'` is band power in dB where a full-scale sine reads 0 dB. Bin output is always in dB: omit it or pass `'db'` |
| options.output | `'bands' \| 'bins'` | `'bins'` delivers the FFT's linear bins as power in dB instead of bands; see [Bin output](../api/audio.md#bin-output). `'bands'` (default) is kept for compatibility |
| options.channels | `'mix' \| 'stereo'` | Bin output only: `'mix'` (default) averages the channels into `spectrum`, `'stereo'` delivers `left` and `right` |
| options.backgroundThrottle | boolean | Defaults to `true`, which limits the subscription to at most 12 FPS, usually 10 to 12, while another application is in the foreground. Pass `false` to keep the full rate. Hidden pages receive no frames either way |
| options.minFrequency | number | Lower edge of the band range in Hz, at least 1. Defaults to 20 |
| options.maxFrequency | number | Upper edge in Hz, greater than `minFrequency`; capped at half the stream's sample rate, which is also the default |
| options.event | string | Custom event name. Defaults to `audio:spectrum`; distinct names can isolate data across panels |

The returned function has a `ready` property: a promise that settles with the host's answer and never rejects. It resolves to `{ ok: true, subscriptionId, fftSize, bands, fps, scale, output, channels, backgroundThrottle, minFrequency, maxFrequency, streamReady }` once the subscription is registered (`maxFrequency` is `null` when the range follows half the sample rate; a host without bin output reports `output: 'bands'` for a bin request, and the callback then receives nothing), or to `{ ok: false, code, error }`: `code` is `INVALID_PARAMS` for rejected options, `NOT_SUPPORTED` without a host, and `UNKNOWN_ERROR` when the call itself failed.

```javascript
// Basic usage
const stopBasic = fb.audio.subscribeSpectrum((data) => {
    renderVisualizer(data.spectrum);
});

// Custom options
const unsubscribe = fb.audio.subscribeSpectrum(
    (data) => renderVisualizer(data.spectrum),
    { fftSize: 2048, bands: 96, fps: 60 }
);

// Custom event name
const unsubscribeCustom = fb.audio.subscribeSpectrum(
    (data) => renderVisualizer(data.spectrum),
    { fftSize: 1024, bands: 48, fps: 30, event: 'audio:panelSpectrum' }
);

// Band power in dB at the full frame rate; check the registration
const meter = fb.audio.subscribeSpectrum(
    (frame) => drawMeter(frame.spectrum, frame.state),
    { bands: 64, fftSize: 8192, scale: 'db', backgroundThrottle: false }
);
const outcome = await meter.ready;
if (outcome.ok === false) console.warn('spectrum subscription failed', outcome.code, outcome.error);

// Linear bins in dB for the left and right channels
const bins = fb.audio.subscribeSpectrum(
    (frame) => {
        if (frame.channels === 'stereo') console.log(frame.firstBin, frame.left.length, frame.right.length);
    },
    { output: 'bins', channels: 'stereo', fftSize: 16384, backgroundThrottle: false }
);
const binsOutcome = await bins.ready;
if (binsOutcome.ok && binsOutcome.output !== 'bins') console.warn('this host has no bin output');

// When finished, unsubscribe from all five streams
stopBasic();
unsubscribe();
unsubscribeCustom();
meter();
bins();
```

::: warning Important
The returned function calls `audio.unsubscribeSpectrum` to release host visualization resources. Always call it when spectrum data is no longer needed.
:::

::: tip Low-level control
`fb.audio.subscribeSpectrum()` automatically generates and manages its own `subscriptionId`; retrieve it from the resolved `ready` object when polling via `getSpectrum()`. Use low-level `fb2k.invoke('audio.subscribeSpectrum', ...)` when you need to specify custom subscription identifiers, replace a same-ID subscription, or run caller-level diagnostics.
:::

## getSpectrum(options?)

Signature: `fb.audio.getSpectrum(options?: AudioGetSpectrumParams): Promise<AudioGetSpectrumResponse>`

Polls the current spectrum buffer once. An active `subscribeSpectrum` host subscription is required. Resolves with `AudioGetSpectrumResponse` containing spectrum frame data: a silence frame while playback is paused or stopped, or `success: false` when data has not yet been generated. For displays synchronized with refresh rates, supply the resolved `subscriptionId` in `requestAnimationFrame`, one call at a time and no more often than the target frame rate; see [`audio.getSpectrum`](../api/audio.md#audio-getspectrum).

| Parameter | Type | Description |
| --- | --- | --- |
| options.subscriptionId | string | Compute the frame with this subscription's parameters, bin output included (`bands`, `scale`, `output`, `channels` and the frequency range are then ignored) |
| options.bands | number | Requested band count for this poll. When omitted or `0`, the largest band count among the subscriptions is used |
| options.scale | `'weighted' \| 'db'` | Scale for this poll when no `subscriptionId` is given. Defaults to `'weighted'` |
| options.minFrequency / options.maxFrequency | number | Band range for this poll when no `subscriptionId` is given, as in `subscribeSpectrum` |
| options.output / options.channels | string | Without `subscriptionId` only `'bands'` and `'mix'` are accepted; bin output needs a subscription of its own |

```javascript
// Start the spectrum pipeline first
const unsubscribe = fb.audio.subscribeSpectrum(() => {}, { bands: 96 });

// Poll the current spectrum once
const result = await fb.audio.getSpectrum({ bands: 96 });
if (result.success === false) throw new Error(result.error);
console.log(result.spectrum);
console.log(result.bands);

unsubscribe();
```

## getWaveform(options?)

Signature: `fb.audio.getWaveform(pathOrOpts?: string | AudioGetWaveformParams, opts?: AudioGetWaveformParams): Promise<AudioGetWaveformResponse>`

Returns a short waveform window from the current playback stream. Call `subscribeSpectrum` first to start the visualization pipeline.

| Parameter | Type | Description |
| --- | --- | --- |
| options.duration | number | Window duration in seconds, greater than 0 and at most 1: the most recent `duration` seconds, ending at the visualization stream's current time. Defaults to `0.05` |
| options.signed | boolean | Preserve signed PCM polarity, clamped to `[-1, 1]`. Defaults to `false` |
| options.channels | `'mix' \| 'stereo'` | `'mix'` (default) returns one averaged `waveform`; `'stereo'` returns the first two channels as `left` and `right`, with `right` equal to `left` on a mono stream |
| options.points | number | Number of evenly spaced samples to extract without averaging; an integer in `[2, 65536]`. Omitted, all samples in the window are returned |

The answer also carries `channels`, `sampleRate` and `channelCount` of the visualization stream. Invalid options fail with `code: 'INVALID_PARAMS'`.

::: warning Important
This method reads a real-time window from the **current playback stream**, not an offline file waveform. Use `generateFullWaveform` for a complete file waveform. The legacy `(path, options)` overload ignores `path`.
:::

```javascript
// Subscribe first to start the visualization pipeline
const unsubscribe = fb.audio.subscribeSpectrum(() => {});

// Get a 0.1-second waveform window
const result = await fb.audio.getWaveform({ duration: 0.1 });
if (result.success === false) throw new Error(result.error);
console.log('Waveform:', result.waveform);

// Both channels, 256 samples each
const res = await fb.audio.getWaveform({
  duration: 0.05,
  signed: true,
  channels: 'stereo',
  points: 256,
});
if (res.success === false) throw new Error(res.error);
const { left, right } = res;

unsubscribe();
```

## generateFullWaveform(path, options?)

Signature: `fb.audio.generateFullWaveform(path: string, options?: FullWaveformOptions & { timeout?: number; signal?: AbortSignal }): Promise<FullWaveformResult>`

Generates a complete file waveform with background decoding, caching, and asynchronous completion events. It is suitable for seek-bar overviews, waveform cards, and chapter previews.

| Parameter | Type | Description |
| --- | --- | --- |
| path | string | Audio file path; supports the `path\|subsong:N` form |
| options.resolution | number | Number of waveform points, clamped to 64–4096. Defaults to 256 |
| options.method | `'peak' \| 'rms'` | Aggregation method. Defaults to `'rms'` |
| options.scale | `'linear' \| 'db'` | Amplitude scale. Defaults to `'linear'` |
| options.signed | boolean | Preserve signed polarity. Defaults to `false` |
| options.preferCache | boolean | Return a cached result when available. Defaults to `true` |
| options.cueIndex | number | Explicit CUE subsong index; takes precedence over `path\|subsong:N` |
| options.timeout | number | SDK wait timeout in milliseconds for a pending task. Defaults to 60000; values `<= 0` disable the timeout |
| options.signal | AbortSignal | Ends the wait early; see below |

> The SDK forwards generation options to `audio.generateFullWaveform`, except `timeout` and `signal`, which the SDK consumes. The host parses `path|subsong:N`, canonicalizes the path, and attempts a direct file read when cached metadata lacks the required technical fields.

**Returns:** A promise for `FullWaveformResult`. A cache hit resolves immediately with `status: 'ready'`; on a cache miss, the SDK waits for the matching completion event. `result.maxAmplitude` is the largest value of the selected sequence before normalization, in linear full-scale units: on the `linear` scale `waveform[i] * maxAmplitude` restores the level, on `db` the dBFS value is `(v * 60 - 60) + 20 * log10(maxAmplitude)`.

**Ending the wait early:** an aborted `signal` rejects with a `DOMException` named `AbortError`, the timeout rejects with `{ success: false, error: 'TIMEOUT' }`, and both cancel the host task through `cancelFullWaveform`; the host drops a queued decode or interrupts a running one only when no other request is waiting for it. A signal that is already aborted rejects without calling the host. A cache hit resolves whatever the signal does.

**Failures:** a request the host refuses up front (missing or invalid path, permission, shutdown) resolves with `{ success: false, error, code }`, so check `success`; a decode that fails later rejects with the `audio:fullWaveformFailed` payload; a bridge-level error rejects with an `Error`.

```javascript
// Basic usage; resolves immediately on a cache hit
const result = await fb.audio.generateFullWaveform('E:\\Music\\song.flac', {
    resolution: 256,
    method: 'peak'
});

console.log('Waveform:', result.waveform);
console.log('Duration:', result.duration);
console.log('From cache:', result.cached);

// Subsong path form
const result2 = await fb.audio.generateFullWaveform('E:\\Music\\disc.flac|subsong:2', {
    resolution: 512
});

// cueIndex takes precedence over a subsong suffix
const result3 = await fb.audio.generateFullWaveform('E:\\Music\\album.cue', {
    cueIndex: 3,
    resolution: 256
});

// RMS mode produces a smoother energy envelope
const result4 = await fb.audio.generateFullWaveform('E:\\Music\\song.flac', {
    resolution: 512,
    method: 'rms'
});

// Cancel in-flight request when track changes
const controller = new AbortController();
fb.audio.generateFullWaveform('E:\\Music\\song.flac', { signal: controller.signal })
    .catch((err) => {
        if (err.name !== 'AbortError') throw err;
    });
controller.abort();
```

**Aggregation methods:**

- `peak`: Uses the largest absolute sample across channels in each window; suitable for waveform overviews and seek bars.
- `rms`: Uses the root mean square across each window to produce a smoother energy envelope.

**Cache behavior:**

- The cache key includes the canonical path, subsong, resolution, file size, and modification time. An entry holds the raw values of one decode, so every `method` / `signed` / `scale` is computed from it.
- At most 50 entries are retained using LRU eviction.
- Changing the file invalidates its cached waveform.

**Queue behavior:**

- On a cache miss, requests for the same track and resolution that are already in flight share one decode; each gets its own result.
- The host decodes two tracks at a time and queues the rest in submission order. Time spent in the queue counts toward `timeout`, so cancel requests you no longer need.

::: tip Asynchronous completion
The SDK handles both paths automatically:
- Cache hit: resolves immediately.
- Cache miss: waits for `audio:fullWaveformReady` or rejects on `audio:fullWaveformFailed` or timeout.

Callers can simply `await` the method and do not need to subscribe to these events manually.
:::

## cancelFullWaveform(taskId)

Signature: `fb.audio.cancelFullWaveform(taskId: string): Promise<AudioCancelFullWaveformResponse>`

Cancels a pending `generateFullWaveform` request by the `taskId` of its `pending` answer. Only the caller that made the request can cancel it. `generateFullWaveform` already calls this on `signal` abort and on timeout; call it directly when you hold a `taskId` from `fb2k.invoke`.

| Parameter | Type | Description |
| --- | --- | --- |
| taskId | string | The `taskId` of a `pending` answer |

**Returns:** A promise for `{ success: true, cancelled: boolean }`. `cancelled: false` means the task has already finished, does not exist, or belongs to another caller. A cancelled task receives one `audio:fullWaveformFailed` with `code: 'CANCELLED'`, which may arrive before this answer. Hosts before 1.14 do not have this endpoint and reject the call with `Method not found`.

```javascript
const pending = await fb2k.invoke('audio.generateFullWaveform', { path: 'E:\\Music\\song.flac' });
if (pending.success === false) throw new Error(pending.error);
if (pending.status === 'pending') {
    const res = await fb.audio.cancelFullWaveform(pending.taskId);
    if (res.success === false) throw new Error(res.error);
    const { cancelled } = res;
}
```

## decodePcm(path, options?)

Signature: `fb.audio.decodePcm(path: string, options?: DecodePcmOptions): Promise<PcmBuffer>`

Experimental API; it may change in future releases.

Decodes a track, or a range of it, into float32 PCM and resolves with a `PcmBuffer` that reads the samples in place, the way Web Audio's `decodeAudioData` hands back an `AudioBuffer`. The host posts the samples as a shared buffer; the SDK pairs it with the `audio:pcmReady` event, so do not handle `sharedbufferreceived` for `audio.decodePcm` yourself on a page that uses this method.

If your theme will play the samples, pass `{ replayGain: true }` to apply the same ReplayGain adjustment as foobar2000. The host uses the [ReplayGain settings](./replaygain.md#getsettings) and playback order in effect when you request the samples. For analysis or waveform display, leave the option off to preserve the original levels.

You can pass a URL without queueing or playing the track first. For a recognized remote URL with subsong 0, the host reads missing technical information in the background. If the stream has no known duration, the host needs a valid sample rate, channel count and a finite `end` to size the buffer. If the stream ends early, you receive the frames decoded so far. Decoding fails if the range contains no frames.

| Parameter | Type | Description |
| --- | --- | --- |
| path | string | Track path; a `\|subsong:N` suffix selects a subsong |
| options.cueIndex | number | Cue subsong index, 0-based; takes precedence over a subsong in `path` |
| options.start | number | Start of the range in seconds; defaults to `0` |
| options.end | number | End in seconds, finite and greater than `start`. Required for streams of unknown duration. Otherwise defaults to the end of the track and is capped at its length |
| options.sampleRate | number | Sample rate to convert to, 8000 to 192000; defaults to the source rate |
| options.mono | boolean | Average all channels into one |
| options.replayGain | boolean | Apply ReplayGain before resampling or mixing down to mono. Defaults to `false` |
| options.signal | AbortSignal | Aborting cancels the host task and rejects with a `DOMException` named `AbortError` |
| options.timeoutMs | number | Wait limit in milliseconds, queueing included; defaults to `120000`, `0` waits forever |

**Returns:** a promise for a `PcmBuffer`:

| Member | Description |
| --- | --- |
| `sampleRate`, `channels`, `frames` | Format of the samples; `channels` is 1 when `mono` was requested |
| `duration` | `frames / sampleRate`, in seconds |
| `start` | Track time of the first frame, in seconds |
| `truncated` | The audio ran past the size estimated from the track length, or its format changed partway; the samples end at the cut |
| `resampled` | Converted to `sampleRate` with foobar2000's resampler |
| `getChannelView(c)` | Zero-copy `Float32Array` of channel `c`, `frames` samples long |
| `toAudioBuffer()` | Copies the samples into a new `AudioBuffer` |
| `transfer()` | Hands over the underlying `ArrayBuffer`, for `worker.postMessage(buffer, [buffer])` |
| `release()` | Frees the shared memory; safe to call twice |
| `available` | `false` after `release()` or `transfer()` |

::: danger Read-only memory
`getChannelView()` returns views of read-only shared memory. Writing to them crashes the renderer process, which takes the whole foobar2000 window with it. The method is deliberately not called `getChannelData`: Web Audio's method of that name returns an array you may modify. Use `toAudioBuffer()` when you need a copy you can change.
:::

Call `release()` when finished to free shared memory. After `transfer()` is invoked, this `PcmBuffer` can no longer create new views and `release()` becomes a no-op; views obtained earlier remain readable until the buffer is transferred via `postMessage`, after which they become detached (`byteLength` 0). A Web Worker cannot release the buffer; to free it early, transfer it back to the page and pass it to `chrome.webview.releaseBuffer`. The buffer header contains audio format metadata readable via `readPcmHeader()`.

**Buffer limit.** A single buffer can hold up to 256 MiB in 64-bit foobar2000 or 64 MiB in 32-bit foobar2000. For a stream of unknown duration, the estimate covers `end - start` plus one second. A larger estimate fails with `INVALID_PARAMS`.

One task runs at a time. Queueing and reading track information both count toward `timeoutMs`. Identical requests in flight share one decode.

```javascript
const pcm = await fb.audio.decodePcm('E:\\Music\\song.flac', {
    start: 30,
    end: 60,
    sampleRate: 22050,
    mono: true,
});
try {
    const samples = pcm.getChannelView(0);
    let sum = 0;
    for (const s of samples) sum += s * s;
    console.log('RMS', Math.sqrt(sum / pcm.frames));
} finally {
    pcm.release();
}
```

### PcmDecodeError

If the host rejects the request or sends [`audio:pcmFailed`](../api/events.md#audio-pcmfailed), the promise rejects with a `PcmDecodeError`. Use its read-only fields to inspect the failure.

| Field | Meaning |
| --- | --- |
| `code` | The [host error code](../api/audio.md#audio-decodepcm), `NOT_SUPPORTED` outside WebView2, or `TIMEOUT` when the SDK stops waiting |
| `taskId` | Set once the host accepts the request |
| `reason` | `'not-found'`, `'unsupported-format'` or `'read-error'` when the host can identify why opening or reading the source failed. Otherwise `undefined`, including on older hosts |

Aborting with `signal` cancels the host task and rejects with a `DOMException` named `AbortError`.

### Check a URL before playback {#check-url-before-playback}

Decode the first 50 ms to check whether foobar2000 can open the URL and decode audio. This makes real network requests and may read more than 50 ms of data. Set `timeoutMs` because a server can accept a connection and then send no data for a long time. The SDK cancels the host task on timeout.

If `reason` is `unsupported-format`, try playing the source in the page. A `read-error`, `not-found` or `TIMEOUT` only describes this attempt. Allow a retry without permanently marking the format as unsupported.

```ts
import fb, { PcmDecodeError } from 'foo-webview-sdk';

async function choosePlayer(url: string) {
    try {
        const pcm = await fb.audio.decodePcm(url, { start: 0, end: 0.05, timeoutMs: 5000 });
        pcm.release();
        return 'foobar2000';
    } catch (error) {
        if (!(error instanceof PcmDecodeError)) throw error;
        if (error.reason === 'unsupported-format') return 'page';
        if (error.reason === 'read-error' || error.reason === 'not-found' || error.code === 'TIMEOUT') {
            return 'retry';
        }
        throw error;
    }
}
```

## cancelDecodePcm(taskId)

Signature: `fb.audio.cancelDecodePcm(taskId: string): Promise<AudioCancelDecodePcmResponse>`

Experimental API; it may change in future releases.

Cancels a pending `audio.decodePcm` task by its `taskId`. `decodePcm()` already calls this on abort and on timeout; call it directly only for tasks started with `fb2k.invoke`. `cancelled: false` means the task has already settled, does not exist, or belongs to another page. A cancelled task receives one `audio:pcmFailed` with `code: 'CANCELLED'`.

```javascript
const pending = await fb2k.invoke('audio.decodePcm', { path: 'E:\\Music\\song.flac' });
if (pending.success === false) throw new Error(pending.error);
const res = await fb.audio.cancelDecodePcm(pending.taskId);
if (res.success === false) throw new Error(res.error);
const { cancelled } = res;
```

## createSplice(buffer, options) {#createsplice}

Signature: `fb.audio.createSplice(buffer: AudioBuffer, options: SpliceOptions): Promise<Splice>`

Experimental API. Play a mix rendered by your theme between the current track A and its successor B. Prepare and submit it as soon as A starts because the player reads ahead. See [Blend one track into the next](../how-to/blend-tracks.md) for a complete playlist example.

Suppose A lasts 180 seconds. Mix its last four seconds with the first four seconds of B to make a four-second `AudioBuffer`. All three times are in seconds, each measured from a different starting point.

| Parameter | Measured from | What happens in this example |
| --- | --- | --- |
| `from.leaveAt` | Start of A | At 176 seconds into A, the mix begins |
| `switchAt` | Start of the mix | Two seconds into the mix, the player displays B. Defaults to the midpoint |
| `to.enterAt` | Start of B | When the mix ends, B resumes at four seconds so its opening plays only once |

```ts
async function playMix(buffer: AudioBuffer, aHandle: string, bHandle: string) {
    const splice = await fb.audio.createSplice(buffer, {
        from: { path: aHandle, leaveAt: 176 },
        to: { path: bHandle, enterAt: 4 },
        switchAt: 2,
    });
    const { warnings } = await splice.finished;
    for (const message of warnings) console.warn(message);
}
```

- `buffer` must be stereo, match the decoded sample rate of A (3000–768000 Hz) and fit in 64 MiB. B must use the same rate unless `allowRateChange` is `true`. Allow about 6 ms at each end for a short fade. Place `switchAt` between the two fades.
- Pass the playing track as `from.path` and its known successor as `to.path`. Either track can be local or online. Both must have a known duration and support seeking. Use `track.handle` to preserve the subsong index for cue sheets.
- Keep `leaveAt + switchAt` within A's duration and set `enterAt` to at least the duration of the mix after `switchAt`, but before the end of B.
- Set `allowRateChange: true` to mix into a track at another sample rate. Decode the start of B with [`decodePcm`](#decodepcm-path-options) and `sampleRate: buffer.sampleRate`, and keep `enterAt` in seconds of B. After the mix, B plays at its own rate. This works only with foobar2000's Default output in shared mode. Exclusive output pauses when the rate changes, so submission fails with `format-mismatch` and the tracks play normally.
- You can change the tempo in the mix, but the displayed track position advances at normal speed.
- Pass an `AbortSignal` as `signal` to cancel the upload, preparation or wait for the cut. Once the player enters the mix, it keeps playing.

`createSplice` resolves to a `Splice` when preparation finishes. If submission fails, playback continues normally. See [SpliceError](#spliceerror) for the causes. Only one transition can be scheduled at a time.

| Member | Meaning |
| --- | --- |
| `state` | `pending` while preparing or waiting for the cut, `playing` during the mix, `finished` after returning to B, or `aborted` on interruption |
| `finished` | Resolves to `{ warnings }` on return to B. If either end of the mix differs significantly from the original audio, `warnings` identifies the affected end. Rejects with a `SpliceError` on interruption |
| `cancel()` | Resolves to `true` only if this call prevented the transition. It returns `false` once the player starts processing the mix, even before you hear it |

## getSplice() {#getsplice}

Signature: `fb.audio.getSplice(): Promise<Splice | null>`

Experimental API. After a reload, a page in the same window and origin can keep observing or cancel the transition. Returns `null` if no transition is being prepared, waiting for the cut or playing. Completed transitions are no longer available.

```js
const current = await fb.audio.getSplice();
if (current) {
    console.log(current.state);
    try {
        const { warnings } = await current.finished;
        console.log(current.state, warnings);
    } catch (error) {
        if (!(error instanceof fb.SpliceError)) throw error;
        console.warn(error.reason, error.message);
    }
}
```

## SpliceError {#spliceerror}

Experimental API. Import `SpliceError` from `foo-webview-sdk` or use `fb.SpliceError`. Branch on `reason` (the `SpliceReason` union) and read `message` for details. The error's `name` is `AbortError` for cancellation and `SpliceError` otherwise. Bridge errors such as a disconnection, a timeout or an unknown method on an older component pass through unchanged.

| `reason` | When it occurs | What the theme can do |
| --- | --- | --- |
| `invalid-params` | A parameter is missing, a time or sample is invalid, or the mix is too short or too large | Check the field and range in the message, including times in seconds, stereo settings and sample values |
| `format-mismatch` | A track is not stereo or decodes at a different sample rate from the mix. With `allowRateChange`, B's rate differs and the output is not Default in shared mode | Render at A's sample rate. For a different rate in B, set `allowRateChange`. Otherwise skip the pair |
| `unsupported-source` | The protocol is unrecognized, the duration is unknown, seeking is unavailable or the decoded sample rate differs from the reported rate (as with DSD) | Skip the transition and let the tracks play normally |
| `source-mismatch` | A changed or the subsong is wrong | Read the playing track again and use its `handle` |
| `next-mismatch` | B is not next or the player cannot determine the next track, for example when Playback Follows Cursor is on and the queue is empty | Check the playback order and Stop after current. Turn off Playback Follows Cursor or put B first in the queue |
| `too-late` | Playback reached the cut or decoding passed it at submission, while queued or during preparation | Submit when A starts or choose a later cut |
| `busy` | An upload or transition is already in progress | Find this window's transition with `getSplice()` and wait for it to end |
| `jit-active` | A JIT session is active at submission or during preparation | Wait for the session to end |
| `incompatible-chain` | Crossfader or another DSP that requires track boundaries conflicts with the mix | Skip the mix or ask the listener to disable the DSP named in the message. foobar2000's built-in Skip Silence can stay enabled |
| `unsupported` | The page or WebView2 runtime cannot use shared buffers | Open the theme in the player and check the WebView2 version |
| `prepare-failed` | Upload, file access, memory allocation or DSP insertion failed | Check the file and DSP settings as directed by the message. Shorten the mix if needed |
| `cancelled` | Cancellation succeeded or the page closed during preparation | Clear the pending indicator and wait for another request |
| `next-changed` | The next track changed or the listener enabled Stop after current | Respect the new order and wait for the next track to start |
| `playback-changed` | The listener skipped or restarted a track | Choose a new mix for the track now playing |
| `stopped` | Playback stopped | Wait for playback to restart |
| `seek` | Seeking invalidated the transition | Check the new position and skip any cut already passed |
| `chain-changed` | The listener added, removed or reordered DSPs | Wait until the settings settle before preparing the next mix |
| `position-unknown` | The player could not determine the exact playback position | Skip this pair and prepare from the start of the next track |
| `source-ended` | A ended before the cut, B ended before the return point or the decoded format changed | Check for missing audio or format changes and skip this pair |

## subscribeStream(options?)

Experimental API; it may change in future releases.

Signature: `fb.audio.subscribeStream(options?: PcmStreamOptions): PcmStream`

Subscribes to the audio foobar2000 is playing and returns a `PcmStream` handle at once. The host copies every chunk it plays into a ring buffer shared with the page; `read()` copies the frames written since the previous call out of it, one `Float32Array` per channel, together with `dropped`, the number of frames the ring overwrote before they were read. Poll it from `requestAnimationFrame` or a timer: the host cannot notify the page when frames arrive.

- The samples are what the DSP chain outputs, before ReplayGain and the volume control; unlike `audio:spectrum` they do not include ReplayGain.
- `ready` resolves with the host's answer and never rejects: `{ ok: true, subscriptionId }`, or `{ ok: false, code, error }` with `NOT_SUPPORTED` outside a WebView2 host or on a runtime without shared buffers, `OPERATION_FAILED` when the page already has 8 stream subscriptions, `INVALID_PARAMS` for values out of range.
- `format` is `null` until the first chunk of audio arrives, then `{ sampleRate, channels, capacityFrames, epoch }`; `onFormat(listener)` fires for the first buffer and again whenever the sample rate or channel count changes. Frames of the previous format that were not read before the change are discarded with its buffer and counted in the `dropped` of the next `read()` that returns frames.
- `read()` returns `null` while nothing new was written (playback stopped or paused), before the first buffer, after the stream ends, or if concurrent writes prevent a consistent read. In the last case, try again on the next frame.
- The result also carries `segments`: the frames cut where media time restarts (a start, seek or track change), each run as `{ offset, segment, startSeconds, reason, estimated }` with `offset` its first index in the planes. A host that writes version-1 buffers has no segment table, so there is always one run with `segment: null`.
- `ended` turns `true`, and `onEnded(listener)` fires once, after `unsubscribe()`, when the host refused the subscription, or when the SDK detects the buffer’s `ended` flag and no new buffer follows within a second. Pausing playback alone does not end the stream.
- `options.interval` asks the core for a callback interval in seconds (0.01 to 0.2). The core rounds it to about 16 ms steps, defaults to 200 ms, and applies the shortest interval any stream subscription in the component asked for. `options.bufferSeconds` (0.1 to 10, default 1) sizes the ring; the first chunk after playback starts can hold up to 0.8 s of audio.
- Call `unsubscribe()` when done: it removes the subscription on the host and releases the page's view of the shared memory.

```javascript
const stream = fb.audio.subscribeStream({ bufferSeconds: 0.5 });
const outcome = await stream.ready;
if (outcome.ok === false) throw new Error(outcome.code);
const tick = () => {
    const chunk = stream.read();
    if (chunk) {
        const left = chunk.planes[0];
        let peak = 0;
        for (const sample of left) peak = Math.max(peak, Math.abs(sample));
        console.log(stream.format?.sampleRate, chunk.frames, chunk.dropped, peak);
    }
    if (!stream.ended) requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
// later
stream.unsubscribe();
```

### Custom spectrum calculation {#computing-a-spectrum-yourself}

Bin output uses foobar2000's FFT, whose Gaussian window is fixed. To choose custom window functions, zero-padding, or alternative transforms, compute directly from the live PCM stream:

- Request `interval: 0.016` for a callback about every 16 ms (the default 200 ms updates only ~5 times per second). This setting affects all active stream subscriptions across the component.
- Chunks arrive every 16 ms on average with dynamic jitter (approx. 3–50 ms); when a rendering frame receives no new samples, redraw the previous frame or apply temporal smoothing.
- Samples are tapped before ReplayGain processing, so levels differ from `audio:spectrum` by the ReplayGain gain. Relative latency to audible output mirrors the standard visualization pipeline (~10+ ms plus chunk buffering).
- `read()` delivers only frames written since the previous call; maintain a local history buffer of the most recent `N` samples for FFT analysis. `segments` marks where media time restarts after a seek or track change; clear the history there so that one spectrum does not mix the two.

```javascript
/**
 * A 4096-point spectrum of the left channel, redrawn on every display frame.
 * @param {(samples: Float32Array) => Float32Array} fft magnitudes from your FFT library
 * @param {(spectrum: Float32Array) => void} draw
 */
function startLiveSpectrum(fft, draw) {
    const N = 4096;
    const history = new Float32Array(N); // the last N samples, oldest first
    const hann = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
    const live = fb.audio.subscribeStream({ interval: 0.016, bufferSeconds: 1 });
    const tick = () => {
        const chunk = live.read();
        if (chunk) {
            const fresh = chunk.planes[0];
            const keep = Math.max(0, N - fresh.length);
            history.copyWithin(0, N - keep); // drop the oldest samples
            history.set(fresh.subarray(Math.max(0, fresh.length - N)), keep);
            draw(fft(history.map((s, i) => s * hann[i])));
        }
        if (!live.ended) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return live;
}
```

## unsubscribeStream(subscriptionId?)

Experimental API; it may change in future releases.

Signature: `fb.audio.unsubscribeStream(subscriptionId?: string): Promise<AudioUnsubscribeStreamResponse>`

Removes this page's stream subscriptions on the host: the one with `subscriptionId`, or all of them when omitted. `PcmStream.unsubscribe()` handles its own teardown; call this directly only for subscriptions made with `fb2k.invoke`. Resolves with `removed`, the number of subscriptions removed; subscriptions of other pages are unaffected.

```javascript
const res = await fb.audio.unsubscribeStream();
if (res.success === false) throw new Error(res.error);
const { removed } = res;
```

## analyzeBPM(path, options?)

Signature: `fb.audio.analyzeBPM(path: string): Promise<AudioAnalyzeBPMResponse>`

Reads the file's `BPM` tag; the host does not detect tempo. Without a tag holding a number between 0 and 500 (exclusive) it resolves `success: false` with `code: 'NOT_FOUND'`.

| Parameter | Type | Description |
| --- | --- | --- |
| path | string | Audio file path |
| options.forceAnalysis | boolean | Deprecated and ignored |

```javascript
const result = await fb.audio.analyzeBPM('E:\\Music\\song.flac');
if (result.success) {
    console.log(`BPM: ${result.bpm}`);
}
```

## setChannelMode(mode)

Signature: `fb.audio.setChannelMode(mode: NonNullable<AudioSetChannelModeParams['mode']>): Promise<AudioSetChannelModeResponse>`

Configures channels included in the visualization pipeline, applying to spectrum frames and `getWaveform()` without affecting audible playback. Unsupported `mode` values fail with `INVALID_PARAMS`.

| Parameter | Type | Description |
| --- | --- | --- |
| mode | `'default' \| 'mono' \| 'front' \| 'back'` | Channels the visualization stream carries |

```javascript
const res = await fb.audio.setChannelMode('mono'); // mode === 'mono';
if (res.success === false) throw new Error(res.error);
const { mode } = res;
```

## getSpectrumDebugState()

Signature: `fb.audio.getSpectrumDebugState(): Promise<AudioGetSpectrumDebugStateResponse>`

Returns internal spectrum diagnostics, including active subscriptions with their `scale`, `backgroundThrottle` and frequency range, dispatch targets, the largest requested FFT/FPS/band settings, `framesComputed`, stream readiness, and the state of the beat thread that pushes frames (`timerRunning`, `beatSource`, `beatIntervalMs`, `beatsCoalesced`).

```javascript
const debug = await fb.audio.getSpectrumDebugState();
if (debug.success === false) throw new Error(debug.error);
console.log(debug.subscriptions, debug.effectiveFps);
```

## getPcmDebugState()

Signature: `fb.audio.getPcmDebugState(): Promise<AudioGetPcmDebugStateResponse>`

Experimental API; it may change in future releases.

Returns whether this page can receive shared buffers (`runtime.environment12`, `runtime.webview17`, the installed WebView2 version) and the state of the decode queue (`decode.active`, `decode.queued`, `decode.openBufferBytes`), for tests and diagnostics.

```javascript
const res = await fb.audio.getPcmDebugState();
if (res.success === false) throw new Error(res.error);
const { runtime, decode } = res;
console.log(runtime.version, decode.active);
```

## getOutputInfo()

Signature: `fb.audio.getOutputInfo(): Promise<AudioGetOutputInfoResponse>`

Returns the current native volume in dB and `volumePercent` on a 0-100 scale.

```javascript
const output = await fb.audio.getOutputInfo();
if (output.success === false) throw new Error(output.error);
console.log(output.volume, output.volumePercent);
```

## getStreamInfo()

Signature: `fb.audio.getStreamInfo(): Promise<AudioGetStreamInfoResponse>`

Returns `{ playing }`. While playback is active, it also includes `sampleRate`, `channels`, `bitrate`, `codec`, and `duration` when available.

```javascript
const stream = await fb.audio.getStreamInfo();
if (stream.success === false) throw new Error(stream.error);
console.log(stream.channels, stream.sampleRate);
```

## getAudioStreams()

Signature: `fb.audio.getAudioStreams(path: string): Promise<AudioGetAudioStreamsResponse>`

Experimental API; it may change in future releases.

Lists the audio streams of a file and marks the default stream (`default`) and the one foobar2000 decodes (`selected`). `streams` is empty for a file whose input offers no stream information. Not related to `subscribeStream()`, which delivers live PCM.

```javascript
const res = await fb.audio.getAudioStreams('D:\\Video\\movie.mkv');
if (res.success === false) throw new Error(res.error);
for (const stream of res.streams) {
  console.log(stream.index, stream.codec, stream.language, stream.selected);
}
```

## getAudioStreamSelection()

Signature: `fb.audio.getAudioStreamSelection(path: string): Promise<AudioGetAudioStreamSelectionResponse>`

Experimental API; it may change in future releases.

Returns `selectedIndex`, the stream foobar2000 decodes, or `null` when the file's input offers no stream information. Polling reuses the cached stream layout. Files without stream information and paths no longer in the cache are opened again.

## setAudioStream()

Signature: `fb.audio.setAudioStream(path: string, index?: number, options?: { restart?: boolean }): Promise<AudioSetAudioStreamResponse>`

Experimental API; it may change in future releases.

Stores the audio stream foobar2000 decodes for a file, as the preference the built-in stream selector shares. Omit `index` to use the default stream again. An `index` greater than or equal to the stream count fails with `INVALID_PARAMS`; a file without selectable streams fails with `NOT_SUPPORTED`.

The stream changes when the file is opened again. When the selection changes for the playing file, the host restarts it at its current position if it can locate the playing playlist item (`restarted: true`). If the item cannot be located or `restart: false` is set, playback continues with the old stream.

To follow the selection, listen to `audio:audioStreamChanged` for changes made through this method. A change made elsewhere, such as by the built-in stream selector, reaches the page as `metadb:changed` for the file's tracks and, for the playing track, `playback:edited`; read `getAudioStreams()` again after them.

```javascript
const res = await fb.audio.setAudioStream('D:\\Video\\movie.mkv', 1);
if (res.success === false) throw new Error(res.error);
console.log(res.selectedIndex, res.restarted);
```

## isVisualizationAvailable()

Signature: `fb.audio.isVisualizationAvailable(): Promise<AudioIsVisualizationAvailableResponse>`

Returns `available` indicating whether foobar2000 supports the visualization pipeline (required by spectrum frames and `getWaveform()`).

```javascript
const res = await fb.audio.isVisualizationAvailable();
if (res.success === false) throw new Error(res.error);
const { available } = res;
```
