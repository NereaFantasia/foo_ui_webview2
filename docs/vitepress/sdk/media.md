# Local media

`media` reads local container metadata and issues document-bound URLs. `MediaElementFollower` connects a muted browser media element to foobar2000's playback clock. These APIs are experimental.

```ts
import { media, unwrap, canPlay, MediaElementFollower } from 'foo-webview-sdk/bridge';

const info = unwrap(await media.getContainerInfo('E:\\Music\\clip.mp4'));
const videoTrack = info.tracks.find(track => track.type === 'video');
if (videoTrack) console.log(await canPlay(videoTrack));

const element = document.createElement('video');
document.body.append(element);
const follower = new MediaElementFollower(element);
const unsubscribe = follower.onError(error => console.error(error));
await follower.setSource('E:\\Music\\clip.mp4');

// When the view is hidden
follower.suspend();
// When it is shown again
follower.resume();

// When the view is removed
unsubscribe();
follower.dispose();
```

`media.getStreamUrl(path)`, `media.getContainerInfo(path)`, `media.readSubtitleTrack(path, trackId)` and `media.getKeyframes(path, trackId?)` return the host's success/failure envelope; use `unwrap` or check `success`. Paths, permissions, supported containers, URL lifetime, HTTP responses and [embedded subtitles](../api/media.md#media-readsubtitletrack) are described in [Media API](../api/media.md). Stream URLs require a trusted HTTP(S) page and a WebView2 runtime exposing `ICoreWebView2_22`. A range with an explicit end returns at most 2 MiB. For slow consecutive `bytes=N-` reads, responses can grow from 2 to 8 MiB on 64-bit hosts. The 32-bit limit stays at 2 MiB.

## Capability hints

`canPlay(track)`, also available as `media.canPlay(track)`, resolves with:

| Field | Meaning |
| --- | --- |
| `supported` | MediaCapabilities decoding support, or `'unknown'` |
| `smooth` | Expected smooth decoding, or `'unknown'` |
| `powerEfficient` | Expected efficient decoding, or `'unknown'` |
| `canPlayType` | The media element's `''`, `'maybe'` or `'probably'` answer, or `'unknown'` |

Video queries require codec configuration, dimensions and caller-verified limits: `canPlay(track, { maxFrameRate, maxBitrate })`. The limits are the maximum frames per second and maximum bits per second; bitrate must be a positive safe integer. Container frame rate and bitrate can be averages, so the helper does not use them as maxima. Constant frame rate and bitrate may be supplied when the caller has verified them. Without both limits, MediaCapabilities results stay unknown and `canPlayType` is still queried.

Audio queries use the track's average bitrate, channel count, sample rate and codec configuration. Missing inputs keep the result unknown. A positive `canPlayType` answer does not override a negative MediaCapabilities answer. Matroska hints are advisory: actual playback can still fail.

## Following playback

Create `new MediaElementFollower(element, { clock?, offsetSeconds? })`. A supplied `PlaybackClock` remains owned by the caller; otherwise the follower creates and disposes its own. A positive offset places the element ahead of the foobar2000 clock by that many seconds.

When [`PlaybackClock.stalled`](./player.md#playbackclock) is `true`, the follower pauses the element on the current frame without seeking or changing speed. When the clock advances again, the first drift check uses a 50 ms threshold. The follower realigns if needed and resumes unless you called `suspend()`. Custom clocks can omit `stalled` to keep following the playback state and position alone.

Pass an element with no `srcObject` or `<source>` children; the constructor rejects these competing sources. While the follower owns the element, do not change its source from outside. The helper sets `preload="metadata"`, `muted` and anonymous CORS before assigning the source.

Every 100 ms during playback, it leaves errors up to 50 ms alone, uses a playback rate between 0.95 and 1.05 below 250 ms, and seeks for larger errors. A seek decodes from the preceding keyframe, which can take seconds in a video with few keyframes, and seeking again would leave a similar error. So while the element is behind by at most three times the duration of the previous seek, or ahead by at most that duration, it uses a playback rate between 0.25 and 4 instead. While foobar2000 is paused or stopped, it seeks only for errors of 50 ms or more. These checks do not interrupt a seek in progress, and during playback a seek lands ahead of the clock by the time the previous seek of the source took, at most 5 seconds, so a source that takes longer to seek, such as a local server that fetches from the network, still catches up. Explicit host seeks align immediately unless a fresh clock snapshot is still pending. Pausing and stopping pause the element even during a clock read. Initial playback and returning to a visible page wait for a complete, fresh host state and position, including when a new source arrives during that read. A supplied clock must honor `resync({ rejectOnFailure: true })`: either read both values successfully or reject without partially updating its snapshot.

- `setSource(source, { timelineOffset?, renew? })` issues a URL for a local file and loads it. An `http://` or `https://` address is loaded as given; see [Video from a server](#video-from-a-server). `setSource(null)` clears the source. `timelineOffset` is where the track starts in the file, in seconds; it is added to `offsetSeconds`.
- A track change pauses the element until the theme selects the next path. Selecting the same file again, with or without another `|subsong:N` suffix, keeps a loaded resource and only moves to the new `timelineOffset`; another file replaces it. While the URL for that file is still being requested, such a call settles with that request. A resource still loading when the track changes is dropped.
- `resync()` pauses the element, reads the host clock and aligns it after success. A failed clock read keeps playback paused; a later successful call can recover. It also clears a recoverable `play()` rejection; terminal source failures require `setSource`.
- `suspend()` pauses the element and stops following, for example while the element is hidden. The source and its buffered data stay loaded. Track changes and `setSource` still apply but do not start playback. `resume()` follows the clock again with the usual error correction, so after a short suspension the element catches up without seeking. To release the resource, call `setSource(null)`.
- `error` contains the current error or `null`. `onError(listener)` returns an unsubscribe function.
- `dispose()` releases the timer, subscriptions and DOM listeners, clears the source and pauses the element. Subsequent source or resync calls reject.

Browsers expose a media network error without its HTTP status. The follower therefore tries at most two new URLs for `MEDIA_ERR_NETWORK` per explicit source selection: the host issues them for a local file, and `renew` supplies them for an http(s) address. It resumes at the latest clock position; permission failures and decode failures stop recovery. Stale source requests and old `play()` rejections cannot alter a newer source.

The `<script>` bundle exposes the same helpers as `fb.media`, `fb.MediaElementFollower` and `fb.canPlay`. The follower does not look up chapters itself, switch foobar2000's track, select browser audio tracks, or unmute the element.

### Video from a server

`setSource` also accepts an `http://` or `https://` address, such as a music video that the theme's local server provides for an online track. foobar2000 plays the audio and the muted element follows it. The server must:

- Send `Access-Control-Allow-Origin` for the page's origin. The element requests the video with anonymous CORS; without this header it usually reports `MEDIA_ERR_SRC_NOT_SUPPORTED`, and the CORS error appears only in the DevTools console.
- Answer Range requests with `206 Partial Content`. Otherwise seeks and large corrections cannot jump.
- Serve one progressively playable file, such as MP4 or WebM. The server must convert adaptive streams such as DASH or HLS to one video file; `blob:` URLs from Media Source Extensions are not accepted.

Use `127.0.0.1` or `localhost` as the host. Chromium treats loopback addresses as potentially trustworthy, whereas an `http:` address with another host name is mixed content on an `https:` page.

`timelineOffset` is where the track's audio starts in the video, in seconds: positive when the video has an intro, negative when the video starts later than the audio. After a network error, `renew` resolves with a fresh address, for example when an upstream link expires. It is called at most twice per `setSource` call, and a result that arrives after a track change or another `setSource` call is discarded. Without `renew`, network errors are reported through `onError`.

```ts
import { MediaElementFollower } from 'foo-webview-sdk/bridge';

// Asks the theme's server for the track's video and the length of its intro
declare function getVideo(trackId: string): Promise<{ url: string; intro: number }>;

const follower = new MediaElementFollower(document.createElement('video'));

async function followOnlineTrack(trackId: string) {
    const video = await getVideo(trackId);
    await follower.setSource(video.url, {
        timelineOffset: video.intro,
        renew: async () => (await getVideo(trackId)).url,
    });
}
```

### Chapter subsongs

When foobar2000 plays an MP4 or Matroska chapter as a separate subsong, its position is relative to the chapter start. Find the chapter in [`media.getContainerInfo`](../api/media.md#chapters) and pass its start, so consecutive chapters keep using one loaded file:

```ts
import { media, unwrap, MediaElementFollower } from 'foo-webview-sdk/bridge';

const follower = new MediaElementFollower(document.createElement('video'));

async function followTrack(path: string, subsong: number) {
    const info = unwrap(await media.getContainerInfo(path));
    const chapter = info.chapters?.find(item => item.subsong === subsong);
    await follower.setSource(`${path}|subsong:${subsong}`, { timelineOffset: chapter?.start ?? 0 });
    // Chapters of other editions belong to other subsongs
    return info.chapters?.filter(item => item.edition === chapter?.edition) ?? [];
}
```

```ts
import * as fb from 'foo-webview-sdk/bridge';

const path = 'E:\\Music\\clip.mp4';
const url = fb.unwrap(await fb.media.getStreamUrl(path)).url;
const container = fb.unwrap(await fb.media.getContainerInfo(path));
console.log(url, container.tracks);
```

### Embedded subtitles

`media.readSubtitleTrack(path, trackId)` returns one text subtitle track as a complete `srt`, `ass` or `vtt` file, timed on the container timeline; pass the text to the parser used for external subtitle files. Reading a Matroska track scans the whole file the first time. Formats and limits are in [`media.readSubtitleTrack`](../api/media.md#media-readsubtitletrack).

```ts
import * as fb from 'foo-webview-sdk/bridge';

const path = 'E:\\Video\\episode.mkv';
const info = fb.unwrap(await fb.media.getContainerInfo(path));
const track = info.tracks.find(item => item.type === 'subtitle');
if (track) {
    const subtitle = fb.unwrap(await fb.media.readSubtitleTrack(path, track.id));
    console.log(subtitle.format, subtitle.text.length);
}
```

### Seek bar previews

`KeyframePreview` turns a video file's keyframes into thumbnails for a seek bar. It lists keyframes with `media.getKeyframes`, reads them through a `media.getStreamUrl` URL and decodes them with WebCodecs, one frame at a time. `frameAt(seconds)` returns a keyframe time and JPEG object URL, or `null` if there are no keyframes. It chooses the last keyframe at or before the requested time, or the first if the time precedes it. A newer call aborts the pending one, so call it on every pointer move. `prefetch()` fills thumbnails in the background with software decoding where available, and pauses while the page is hidden or while the `video` option plays a picture taller than 1080 pixels. Thumbnail URLs are revoked when the cache drops them and on `dispose()`; assign them right away. Limits are in [`media.getKeyframes`](../api/media.md#media-getkeyframes).

```ts
import * as fb from 'foo-webview-sdk/bridge';

const path = 'E:\\Video\\episode.mkv';
const video = document.querySelector('video')!;
const preview = new fb.KeyframePreview(path, { width: 256, video });
await preview.ready; // rejects with NOT_SUPPORTED when the track cannot be decoded
preview.prefetch({ interval: 10 });

const image = document.querySelector('img')!;
const frame = await preview.frameAt(95);
if (frame) image.src = frame.url;

const index = fb.unwrap(await fb.media.getKeyframes(path));
console.log(index.codec, index.keyframes.length);
preview.dispose();
```
