# Media API

The experimental `media` namespace provides methods to access local media bytes and container metadata directly within WebView2 documents. Audio decoding remains the browser's responsibility. See [SDK media helpers](../sdk/media.md) for muted playback following foobar2000 state.

## media.getStreamUrl

<!-- api-schema:begin media.getStreamUrl -->
Experimental API; it may change in future releases.

Issue a URL for a local media file, usable by the calling document until another document replaces it, the file changes or the URL is evicted. Use crossorigin="anonymous" on media elements. Requires a trusted HTTP(S) document and WebView2 ICoreWebView2_22; older runtimes return NOT_SUPPORTED. GET supports one byte range. A range with an end returns at most 2 MiB; one without an end can return up to 8 MiB when it continues a slow previous response. GET without Range rejects files larger than 2 MiB with HTTP 416. HEAD returns metadata without a body. Only native local paths, UNC, foobar2000 file:// paths and file-relative:// are accepted. A subsong suffix selects the container, not a chapter timeline. Network and archive protocols fail with INVALID_PARAMS; denied files with PERMISSION_DENIED; missing files with NOT_FOUND. File IO or resource limits fail with OPERATION_FAILED.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Local container path; a subsong suffix is stripped before file access. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` | Opaque URL bound to the calling document. |
| `size` | `integer` | File size in bytes, within JavaScript's safe integer range. |
| `mimeType` | `string` | MIME type identified from file content; application/octet-stream when unknown. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Use the URL only within the document that requested it. Reloading, moving to another page, closing the window, or modifying the target file invalidates the URL. Up to 64 URLs are retained per document; issuing more evicts the least recently used. URLs contain an opaque random token rather than a file path and have no fixed time-to-live.

The page must use a trusted HTTP(S) origin. Set `crossOrigin = 'anonymous'` **before** assigning `src`. Opaque origins such as `about:blank` and `file:` cannot identify the requesting origin for CORS and cannot request a media stream URL. This restriction does not affect their eligibility for other bridge calls.

| Request | Response |
| --- | --- |
| GET with one valid byte range | 206, at most 2 MiB; the browser can request the next segment |
| GET with `bytes=N-` that continues the previous response | 206, up to 8 MiB while the source responds slowly, such as a NAS; 2 MiB again after a jump. 32-bit foobar2000 stays at 2 MiB |
| GET without Range, file at most 2 MiB | 200 with the whole file |
| GET without Range for a larger file, multiple ranges or an unsatisfiable range | 416 with `Content-Range: bytes */size` |
| HEAD | 200 with full file size, no body |
| OPTIONS | Checks the specific requesting origin, GET/HEAD and the Range header |
| Unknown token, another document or denied access | 403 |
| Issued file removed or its size/mtime changed | 410; request another URL |
| Queue full, shutdown or a persistent sharing conflict | 503 |

Responses use `Cache-Control: no-store`, a size/mtime ETag, and byte-range headers. CORS permits the specific trusted issuing origin, including on error responses. A URL cannot be transferred to another window. Permissions are checked again on every request and before returning bytes.

## media.getContainerInfo

<!-- api-schema:begin media.getContainerInfo -->
Experimental API; it may change in future releases.

Inspect MP4/QuickTime or Matroska/WebM container metadata without decoding. Unknown fields are omitted; an unrecognized format returns recognized:false. Malformed recognized containers and parser resource limits fail with OPERATION_FAILED, not an empty successful track list. Paths follow getStreamUrl. The result describes the whole container, whatever subsong suffix the path has. foobar2000 plays each chapter of an MP4 or Matroska file as its own subsong, timed from the chapter start; a chapter's subsong field names that subsong. Malformed chapter structures only omit chapters. Requires a trusted HTTP(S) document, but not the media routing runtime interface. QuickTime compressed movie headers (cmov) and reference movies (rmra) are recognized but unsupported and fail with OPERATION_FAILED.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Local container path; a subsong suffix is stripped before file access. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `recognized` | `boolean` | Whether the format belongs to a supported container family. |
| `container` | `"mp4" \| "mov" \| "matroska" \| "webm"` | Container identified by its file structure. |
| `mimeType` | `string` | MIME type of this container. |
| `duration` | `number` | Declared presentation duration in seconds, when known. |
| `tracks` | `ContainerTrack[]` | Declared tracks; empty for unrecognized formats. |
| `tracks[].id` | `string` | Container track identifier, preserved as a string. |
| `tracks[].type` | `"video" \| "audio" \| "subtitle" \| "image" \| "other"` | Content category; cover images are not video tracks. |
| `tracks[].codec` | `string` | Original sample entry or Matroska CodecID. |
| `tracks[].codecs` | `string` | RFC 6381 codecs value when fully determined. |
| `tracks[].mimeType` | `string` | Container MIME applicable to this track. |
| `tracks[].duration` | `number` | Declared track duration in seconds. |
| `tracks[].startTime` | `number` | First presentation time on the container timeline, in seconds, when determined. |
| `tracks[].language` | `string` | Track language as stored in the container. |
| `tracks[].name` | `string` | Track display name stored in the container. |
| `tracks[].default` | `boolean` | Container default-track flag, when the format defines it. |
| `tracks[].forced` | `boolean` | Container forced-track flag, when the format defines it. |
| `tracks[].width` | `integer` | Coded width in pixels. |
| `tracks[].height` | `integer` | Coded height in pixels. |
| `tracks[].displayAspectRatio` | `number` | Display width divided by display height. |
| `tracks[].rotation` | `number` | Clockwise display rotation in degrees when the transform is a pure rotation. |
| `tracks[].frameRate` | `number` | Declared or average frame rate, in frames per second; not a VFR maximum. |
| `tracks[].bitrate` | `integer` | Average bit rate in bits per second; the declared value, or for an MP4 video track without one, total sample size divided by track duration. |
| `tracks[].bitDepth` | `integer` | Declared sample precision in bits. |
| `tracks[].colorPrimaries` | `integer` | Colour primaries identifier; the container's value, otherwise the codec configuration's, including the VUI of an H.264 or HEVC sequence parameter set. |
| `tracks[].colorTransfer` | `integer` | Transfer characteristic identifier, including HDR transfer functions; sourced like colorPrimaries. |
| `tracks[].colorMatrix` | `integer` | Matrix coefficients identifier; sourced like colorPrimaries. |
| `tracks[].fullRange` | `boolean` | Full-range video flag when explicitly present; sourced like colorPrimaries. |
| `tracks[].sampleRate` | `number` | Audio sampling frequency in hertz. |
| `tracks[].channels` | `integer` | Declared audio channel count. |
| `attachments` | `ContainerAttachment[]` | Attachment metadata without file contents. |
| `attachments[].id` | `string` | Container attachment identifier. |
| `attachments[].name` | `string` | Stored filename or descriptive name. |
| `attachments[].mimeType` | `string` | Declared attachment MIME. |
| `attachments[].size` | `integer` | Attachment content length in bytes. |
| `chapters` | `ContainerChapter[]` | Chapters in container order, which is foobar2000's subsong order, not sorted by start. MP4 uses the QuickTime chapter track when present, otherwise Nero chpl; Matroska lists the top-level chapters of every edition, hidden ones included. Empty when the container declares none; omitted when the chapter structure is malformed or links other files. |
| `chapters[].start` | `number` | Start on the container timeline, in seconds. |
| `chapters[].end` | `number` | End in seconds: the declared end, else the next chapter's start in the same edition, else the container duration for the last chapter. |
| `chapters[].title` | `string` | Chapter title as stored in the container. |
| `chapters[].language` | `string` | Language of the title as stored in the container. |
| `chapters[].edition` | `integer` | Position of the chapter's Matroska edition in the container, from 0; present only when the file has more than one edition. |
| `chapters[].subsong` | `integer` | foobar2000 subsong that plays this chapter, for `path\|subsong:N`. Present only when foobar2000 splits the file into as many subsongs as there are chapters and their durations agree. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The parser inspects MP4/QuickTime and Matroska/WebM structures without decoding audio or video streams. It skips media payloads and bounds parsing depth, nesting, and element counts. Unrecognized formats return `recognized: false`; a corrupt supported container or exceeded resource limit fails with `OPERATION_FAILED`. QuickTime compressed movie headers (`cmov`) and reference movies (`rmra`) also fail with `OPERATION_FAILED`; external references are not followed.

Track IDs are strings. Times are in seconds, dimensions in pixels, sample rates in hertz, and bitrates in bits per second. Omitted optional fields represent unknown values, as do strings that are not valid UTF-8. Cover art appears as image or attachment metadata rather than a video track. Attachments report names, MIME types, and byte sizes when available, without extraction URLs or payload contents.

### Chapters

foobar2000 plays each chapter of an MP4 or Matroska file as its own subsong, with playback position starting at 0 at chapter start. `chapters` lists them in the same order as the subsongs:

- MP4 uses the QuickTime chapter track when present (following foobar2000 behavior) and Nero `chpl` otherwise. The text track carrying chapter titles is reported with `type: 'other'` rather than subtitles.
- Matroska lists top-level chapters for each edition sequentially, including hidden and disabled entries; nested chapters are omitted. When multiple editions exist, `edition` identifies the owning edition index.
- `subsong` is present only when foobar2000 divides the file into as many subsongs as there are chapters, and each chapter (except the final one) matches subsong duration within 10 ms. foobar2000 extends the final subsong to the end of audio, so its duration is not compared.

To show the picture of a chapter subsong, look up the chapter whose `subsong` matches the playing track and start the video at its `start`:

```ts
import { media, unwrap } from 'foo-webview-sdk/bridge';

async function chapterStart(path: string, subsong: number): Promise<number> {
    const info = unwrap(await media.getContainerInfo(path));
    return info.chapters?.find(chapter => chapter.subsong === subsong)?.start ?? 0;
}
```

Current limits:

- `startTime` is omitted: edit lists, composition offsets, and initial Matroska blocks are not scanned. Chapter times are read as stored; edit lists on chapter tracks are not applied.
- Chapters referencing external Matroska files (`ChapterSegmentUID`) omit `chapters`. Ordered editions are listed by container order rather than as a combined playback timeline.
- MP4 enabled-track flags are not mapped to `default` or `forced`. AVC tracks report no `bitDepth`; their sequence parameter set only fills color fields the container lacks.
- Matroska container duration is not propagated into track objects. Missing frame rate, bitrate, or codec configuration remains omitted.
- When multiple MP4 sample descriptions conflict, only common metadata is returned. Conflicting sample-entry codes produce `codec: 'unknown'`.
- Compressed MP4 audio entries may contain placeholder sample rates and channel counts. These fields are omitted unless confirmed by codec configuration. AAC configuration is parsed; PCE channel layouts and ER/ELD extensions are not supported.

Container recognition does not guarantee browser playback. Use SDK `canPlay(track)` as a capability hint and handle media element error events.

## media.readSubtitleTrack

<!-- api-schema:begin media.readSubtitleTrack -->
Experimental API; it may change in future releases.

Read one text subtitle track of a local MP4 or Matroska file as a complete subtitle file in its own format, timed on the container timeline like chapter starts. Matroska S_TEXT/UTF8 yields srt; S_TEXT/ASS, S_TEXT/SSA and the older S_ASS and S_SSA yield ass; WebVTT tracks yield vtt with cue text and timing only. MP4 tx3g (mov_text) yields srt. A Matroska track is read by scanning the whole file, which can take seconds for large files; the scan keeps every text track of the file for later calls. Entries that are not valid UTF-8 are skipped. Paths follow getStreamUrl; requires a trusted HTTP(S) document. A missing track, or one that is not a subtitle, fails with NOT_FOUND. Bitmap subtitles, other codecs, and zlib-compressed or encrypted Matroska tracks fail with NOT_SUPPORTED. Malformed containers, text over 16 MiB and IO errors fail with OPERATION_FAILED.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Local container path; a subsong suffix is stripped before file access. Must not be empty. |
| `trackId` | `string` | Yes | Track id from getContainerInfo. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `format` | `"srt" \| "ass" \| "vtt"` | Format of text. |
| `text` | `string` | The complete subtitle file. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Chromium does not render subtitle tracks inside MP4 and Matroska files. Find tracks with `type: 'subtitle'` through `media.getContainerInfo`, then read one by its id and pass the text to the parser used for external subtitle files:

```ts
import { media, unwrap } from 'foo-webview-sdk/bridge';

async function embeddedSubtitle(path: string) {
    const info = unwrap(await media.getContainerInfo(path));
    const subtitles = info.tracks.filter(track => track.type === 'subtitle');
    const track = subtitles.find(candidate => candidate.default) ?? subtitles[0];
    if (!track) return null;
    return unwrap(await media.readSubtitleTrack(path, track.id)); // { format, text }
}
```

- Times are on the container timeline. While a chapter subsong plays, subtract that chapter's `start`, as for the video picture.
- `ass` keeps the original script info, styles and event format line; events follow the read order stored in the container. `srt` and `vtt` are sorted by start; a Matroska entry without a duration ends at the next entry's start.
- Matroska subtitle blocks are found by scanning the whole file, which can take tens of seconds for a large file on a hard disk. The same scan keeps the file's other text tracks, so reading them later does not scan again; a changed file is scanned again. Scans run on a separate thread and do not delay reads through `media.getStreamUrl` URLs.
- Bitmap subtitles (PGS, VobSub, DVB) fail with `NOT_SUPPORTED`. Pages can still list these tracks and mark them unavailable.

## media.getKeyframes

<!-- api-schema:begin media.getKeyframes -->
Experimental API; it may change in future releases.

List the keyframes of a video track in a local MP4 or Matroska file, with what a WebCodecs VideoDecoder needs to decode each one on its own. Read a keyframe's bytes through a getStreamUrl URL with a closed Range; a frame over 2 MiB takes several requests. MP4 times include composition offsets and the edit list's start shift. A Matroska track is located through Cues; a file without Cues is scanned whole, which can take seconds for large files. Over 20000 keyframes are thinned to one per equal share of the duration. The index is cached per file. Paths follow getStreamUrl; requires a trusted HTTP(S) document. A missing track, or one that is not video, fails with NOT_FOUND. Unrecognized containers, fragmented MP4, tracks with several sample descriptions or without a codecs value, and Matroska tracks with content encoding or laced blocks fail with NOT_SUPPORTED. Malformed containers and IO errors fail with OPERATION_FAILED.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Local container path; a subsong suffix is stripped before file access. Must not be empty. |
| `trackId` | `string` | No | Track id from getContainerInfo; the first video track when omitted. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `trackId` | `string` | Track the keyframes belong to. |
| `codec` | `string` | RFC 6381 codecs value, for VideoDecoderConfig.codec. |
| `description` | `string` | Base64 of the avcC, hvcC or av1C record, for VideoDecoderConfig.description; absent for other codecs. |
| `keyframes` | `VideoKeyframe[]` | Keyframes in presentation order. |
| `keyframes[].time` | `number` | Presentation time on the container timeline, in seconds. |
| `keyframes[].offset` | `integer` | Byte offset of the frame data in the file. |
| `keyframes[].size` | `integer` | Frame data length in bytes. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Seek bar previews decode keyframes only: each keyframe decodes on its own, so a thumbnail does not wait for the frames between a keyframe and the pointer. The SDK class [`KeyframePreview`](../sdk/media.md#seek-bar-previews) reads, decodes, scales and caches thumbnails from this list; use the method directly only to decode in your own way:

```ts
import { media, unwrap } from 'foo-webview-sdk/bridge';

async function keyframeAt(path: string, seconds: number) {
    const index = unwrap(await media.getKeyframes(path));
    const keyframe = index.keyframes.findLast(frame => frame.time <= seconds) ?? index.keyframes[0];
    if (!keyframe) return null;
    const { url } = unwrap(await media.getStreamUrl(path));
    const end = keyframe.offset + keyframe.size - 1;
    const response = await fetch(url, { headers: { Range: `bytes=${keyframe.offset}-${end}` } });
    return { index, keyframe, data: new Uint8Array(await response.arrayBuffer()) }; // one response holds at most 2 MiB
}
```

- Pass `codec` and the Base64-decoded `description` to `VideoDecoder.configure`, then decode each frame as an `EncodedVideoChunk` of type `key`.
- Times are on the container timeline, as for chapters and subtitles. While a chapter subsong plays, subtract that chapter's `start`.
- A thumbnail shows the keyframe at or before the pointer, so it can be up to one keyframe interval early.
- MP4 indexes come from the sample tables already in the file header. Matroska indexes come from Cues; a file without Cues is scanned whole on a separate thread, as for subtitles. The index is cached per file.
- A Matroska VP9 track usually has no codec configuration; `codec` then takes the profile and bit depth from the first keyframe and states level 1.0.

## Title formatting field `%webview_has_video%`

The component adds the title formatting field `%webview_has_video%`. It is `1` when the file has a video track and empty otherwise; cover art does not count. The field works wherever title formatting does, including library search and autoplaylist queries such as `%webview_has_video% IS 1`.

- Only files with the extensions `.mp4`, `.m4v`, `.mov`, `.mkv`, and `.webm` are examined. For other files the field is always empty.
- A file is examined in the background the first time the field is evaluated for it, with the parser behind `media.getContainerInfo`. Until the result is ready the field is empty. foobar2000 then refreshes the affected tracks, and autoplaylists update. A query over the whole library therefore examines every such file once.
- Results are kept across restarts. A file is examined again when its size or modification time in the foobar2000 database changes.
- A recognized container that is damaged counts as having no video. A file that cannot be read is tried again after foobar2000 restarts.
