// ─────────────────────────────────────────────────────────────
// GENERATED FILE — DO NOT EDIT
// File: sdk/src/types/generated/params.ts
// Source: src/api/schema/*.ts
// Emitter: scripts/gen_sdk_types.mjs
// Regenerate: npm run gen:types (in sdk/) or `node scripts/gen_sdk_types.mjs --all`
// ─────────────────────────────────────────────────────────────

/* eslint-disable */

import type { JsonValue } from '../json.js';

import type { ArtworkBatchItem, BrowseInfoEntry, CredentialField, DndReceiveRect, DndReceiveViewport, DndRowSource, DspChainSpec, FileFilter, FileOpEntry, LibraryListDirectory, LibrarySortKey, MetadataWriteBatchItem, QueueContentRef, QueueHostList, QueueListRef, ResolveHandle, SpliceFrom, SpliceTo, ThumbnailButton, TitleformatListPage, TrayMenuConfig, TrayMenuItem, UiMenuItem, WindowRegion } from './schema-types.js';

/**
 * Parameters for `artwork.getAvailableArtwork`.
 * Report which picture types a file embeds and which cover files sit next to it. A file that is only in the cloud and not yet downloaded is not opened, so it embeds no pictures.
 */
export interface ArtworkGetAvailableArtworkParams {
    /** Track path; a `|subsong:N` suffix is dropped. */
    path: string;
}

/**
 * Parameters for `artwork.getAvailableTypes`.
 * List the picture types embedded in a file, in the fixed probe order front, back, disc, icon, artist. Without `path` the playing track is used; with nothing playing the call fails with `NO_ACTIVE_ITEM`. A file that is missing, cannot be read or has a format without embedded pictures is not an error: it lists no types. A file that is only in the cloud and not yet downloaded is not opened and lists no types either.
 */
export interface ArtworkGetAvailableTypesParams {
    /** Track path; a `|subsong:N` suffix is dropped. Omitted for the playing track. */
    path?: string;
}

/**
 * Parameters for `artwork.getBatch`.
 * Read one picture type from several files with the album art extractor, one row per path in the given order; a file without the picture gets a row with `available: false`, as does a file that is only in the cloud and not yet downloaded, which is not opened. A URL uses the `artworkUrl` of its track as in `artwork.getByPath`.
 */
export interface ArtworkGetBatchParams {
    /** Track paths; a `|subsong:N` suffix is dropped. */
    paths: string[];
    /**
     * Picture type for every path.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
}

/**
 * Parameters for `artwork.getByPath`.
 * Read an embedded picture from the file at `path`. The extractor ignores `|subsong:N`. If foobar2000 cannot resolve a `file-relative://` path, the call fails with `PERMISSION_DENIED`. A cloud-only file is treated as having no picture and is never opened. For a stream with an `artworkUrl` set by `metadata.setBrowseInfo`, the front cover comes from that URL. The extractor opens the stream only if the download fails.
 */
export interface ArtworkGetByPathParams {
    /** Track path, including native paths, `file://` and `file-relative://`. May include `|subsong:N`. */
    path: string;
    /**
     * Picture type.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
}

/**
 * Parameters for `artwork.getByPlaylistItem`.
 * Read the picture of a playlist row through the album art manager. A negative `playlist` means the active playlist and a negative `index` means the first row. A row past the end, an empty playlist included, fails with `NOT_FOUND`. A playlist index past the last playlist fails with `INVALID_INDEX`, a `playlistGuid` no playlist has with `NOT_FOUND`, and no active playlist when the active one is meant with `NO_ACTIVE_ITEM`. A row without the picture is a success with `available` `false`; so is a row whose file is only in the cloud and not yet downloaded, which is not opened.
 */
export interface ArtworkGetByPlaylistItemParams {
    /**
     * Playlist index; negative for the active playlist. An index past the last playlist fails with `INVALID_INDEX`.
     * @default -1
     */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /**
     * Row index; negative for the first row.
     * @default -1
     */
    index?: number;
    /**
     * Picture type.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
}

/**
 * Parameters for `artwork.getCurrent`.
 * Read the picture of the playing track. Three lookups are tried in order and `source` names the one that answered; `available: false` with `reason: "no_track"` when nothing is playing and `reason: "not_found"` when none of them had a picture. A file that is only in the cloud and not yet downloaded is not opened, so the file lookups find nothing.
 */
export interface ArtworkGetCurrentParams {
    /**
     * Picture type.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
}

/**
 * Parameters for `artwork.getFb2kUrl`.
 * Build the `fb2k://artwork/` URL of the playing track's picture; the resource handler reads and scales the picture when the page loads the URL. `available: false` with `reason: "no_track"` when nothing is playing.
 */
export interface ArtworkGetFb2kUrlParams {
    /**
     * Picture type.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
    /** Longest side in pixels the handler scales the picture down to; omitted or `0` keeps the original size. */
    maxSize?: number;
}

/**
 * Parameters for `artwork.getFb2kUrlByPath`.
 * Build the `fb2k://artwork/` URL for a path. Only a string is built: the file is not opened, so a path with no file behind it is still reported available.
 */
export interface ArtworkGetFb2kUrlByPathParams {
    /** Track path. */
    path: string;
    /**
     * Picture type.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
    /** Longest side in pixels the handler scales the picture down to; omitted or `0` keeps the original size. */
    maxSize?: number;
}

/**
 * Parameters for `artwork.getFb2kUrlByPathBatch`.
 * Build `fb2k://artwork/` URLs for up to 100 entries given as exactly one of `paths` or `items`; giving both or neither fails with `INVALID_PARAMS`. Each row reports its own outcome, so a bad entry does not fail the call.
 */
export interface ArtworkGetFb2kUrlByPathBatchParams {
    /** Track paths; exactly one of `paths` and `items`. */
    paths?: string[];
    /** Entries with their own type or scale limit; exactly one of `paths` and `items`. */
    items?: ArtworkBatchItem[];
    /**
     * Picture type for entries that do not name their own.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
    /** Longest side in pixels for entries that do not name their own; omitted or `0` keeps the original size. */
    maxSize?: number;
}

/**
 * Parameters for `artwork.getFolderImages`.
 * List the image files (`.jpg`, `.jpeg`, `.png`, `.gif`, `.bmp`, `.webp`) directly inside a directory. A directory that is missing, is a file or cannot be listed is not an error: it lists no images.
 */
export interface ArtworkGetFolderImagesParams {
    /** Directory to list. */
    directory: string;
}

/**
 * Parameters for `artwork.getForTrack`.
 * Read embedded or folder artwork through the album art manager. The `|subsong:N` suffix selects the subsong. If foobar2000 cannot resolve a `file-relative://` path, the call fails with `PERMISSION_DENIED`. A cloud-only file is treated as having no picture and is never opened. `width` and `height` come from the PNG header and are `0` for other formats.
 */
export interface ArtworkGetForTrackParams {
    /** Track path, including native paths, `file://` and `file-relative://`. May include `|subsong:N`. */
    path: string;
    /**
     * Picture type.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
}

/**
 * Parameters for `artwork.getLyrics`.
 * Read the lyrics tag of a track. The host's cached track info is used when complete; a local file it has not read is read from disk, and a remote or unrecognised path keeps whatever the cache has. The tags `LYRICS`, `UNSYNCED LYRICS`, `UNSYNCEDLYRICS`, `SYNCEDLYRICS` and `SYNCED LYRICS` are probed in that order and the first non-empty one wins. Without `path` the playing track is used; with nothing playing the call fails with `NO_ACTIVE_ITEM`. A path no track can be made for fails with `NOT_FOUND`, a local file that cannot be read with `OPERATION_FAILED`. Invalid UTF-8 in lyrics is replaced with U+FFFD without changing tags.
 */
export interface ArtworkGetLyricsParams {
    /** Track path; omitted for the playing track. */
    path?: string;
}

/**
 * Parameters for `artwork.getMetadata`.
 * Read the album-level tags of a track, plus whether the file embeds any picture and whether it carries a lyrics tag. The tags come from the host's cached track info when complete; a local file it has not read is read from disk, and a remote or unrecognised path keeps whatever the cache has, which can be blank. Without `path` the playing track is used; with nothing playing the call fails with `NO_ACTIVE_ITEM`. A path no track can be made for fails with `NOT_FOUND`, a local file that cannot be read with `OPERATION_FAILED`. Invalid UTF-8 in returned tag values is replaced with U+FFFD without changing the file. A file that is only in the cloud and not yet downloaded is not opened for the picture check, so `hasEmbedded` is `false`.
 */
export interface ArtworkGetMetadataParams {
    /** Track path; omitted for the playing track. */
    path?: string;
}

/**
 * Parameters for `audio.analyzeBPM`.
 * Read the track's `BPM` metadata tag (the host does not perform audio tempo analysis). Uses foobar2000 cached metadata when complete, falling back to reading the file directly so tracks outside playlists or library are also supported.
 */
export interface AudioAnalyzeBPMParams {
    /** Track path; a `|subsong:N` suffix selects a subsong. */
    path: string;
}

/**
 * Parameters for `audio.beginSplice`.
 * Request a writable buffer for interleaved stereo float32 PCM. The `sharedbufferreceived` event carries the upload id in `additionalData.id`. Commit within 15 seconds of delivery.
 * @experimental
 */
export interface AudioBeginSpliceParams {
    /** Number of stereo frames, up to 64 MiB of samples. */
    frames: number;
    /** The buffer must have two channels. */
    channels: number;
    /** Sample rate of the decoded PCM from the playing track, in Hz. The next track must use the same rate unless `audio.commitSplice` sets `allowRateChange`. */
    sampleRate: number;
}

/**
 * Parameters for `audio.cancelDecodePcm`.
 * Cancel a pending decodePcm task started by the same page.
 * @experimental
 */
export interface AudioCancelDecodePcmParams {
    /** Task id from the decodePcm answer. */
    taskId: string;
}

/**
 * Parameters for `audio.cancelFullWaveform`.
 * Cancel a pending generateFullWaveform request made by the same page.
 */
export interface AudioCancelFullWaveformParams {
    /** Task id from a `pending` answer of generateFullWaveform. */
    taskId: string;
}

/**
 * Parameters for `audio.cancelSplice`.
 * Cancel an upload or pending transition. Once the DSP starts replacing samples, playback continues.
 * @experimental
 */
export interface AudioCancelSpliceParams {
    /** Upload or transition to cancel. */
    id: string;
}

/**
 * Parameters for `audio.commitSplice`.
 * Prepare a transition from the playing track to its known successor. Local and online tracks can be combined in any order. Both must be stereo, have a known duration, support seeking and match the sample rate of the upload. Set `allowRateChange` to accept a next track at another rate. If either decoded sample rate differs from the track information, as with DSD, `details.reason` is `unsupported-source`.
 * @experimental
 */
export interface AudioCommitSpliceParams {
    /** Upload id returned by `audio.beginSplice` in this document. */
    id: string;
    /** Current track and cut position. */
    from: SpliceFrom;
    /** Next track and return position. */
    to: SpliceTo;
    /** Time in the segment, in seconds, when the player switches tracks. Defaults to the midpoint. */
    switchAt?: number;
    /**
     * Accept a next track whose sample rate differs from the upload. It resumes at its own rate after the mix. This requires foobar2000's Default output in shared mode. Other outputs pause when the rate changes, so the commit fails with `format-mismatch`.
     * @default false
     */
    allowRateChange?: boolean;
}

/**
 * Parameters for `audio.decodePcm`.
 * Decode a track, or a range of it, into float32 planar PCM delivered through a shared buffer. Returns a task id immediately. For a recognized remote URL with subsong 0, the host reads missing technical information in the background. For streams of unknown duration, specify a finite `end`. If the stream ends early, the host returns the frames decoded so far. The task fails if the range contains no frames. Samples arrive in a `sharedbufferreceived` event on `chrome.webview` along with `audio:pcmReady`. Task failures arrive as `audio:pcmFailed`.
 * @experimental
 */
export interface AudioDecodePcmParams {
    /** Path of the track to decode; a `|subsong:N` suffix selects a subsong. */
    path: string;
    /** Cue subsong index, 0-based; takes precedence over a subsong in `path`. */
    cueIndex?: number;
    /** Start of the range, in seconds. */
    start?: number;
    /** End of the range in seconds. Must be finite and greater than `start`. Required for streams of unknown duration. Otherwise defaults to the end of the track and is capped at its length. */
    end?: number;
    /** Sample rate to convert to with foobar2000's resampler; defaults to the source rate. */
    sampleRate?: number;
    /** Average all channels into one. */
    mono?: boolean;
    /**
     * Apply foobar2000's ReplayGain settings as of the request, before resampling or mixing down to mono.
     * @default false
     */
    replayGain?: boolean;
}

/**
 * Parameters for `audio.generateFullWaveform`.
 * Compute a waveform of a whole track. A cache hit answers `ready` with the waveform; otherwise the answer is `pending` with a task id, and the result arrives as `audio:fullWaveformReady` or `audio:fullWaveformFailed`.
 */
export interface AudioGenerateFullWaveformParams {
    /** Track path; a `|subsong:N` suffix selects a subsong. */
    path: string;
    /** Subsong index, 0-based; takes precedence over a subsong in `path`. */
    cueIndex?: number;
    /**
     * Waveform point resolution, clamped to 64..4096. Audio is decoded once per resolution; subsequent variations are computed from cache.
     * @default 256
     */
    resolution?: number;
    /**
     * How each point is taken.
     * @default "rms"
     */
    method?: "rms" | "peak";
    /**
     * Scale of the points: `linear`, or `db`, where 60 dB below the track's own maximum maps to 0. Ignored when `signed` is set.
     * @default "linear"
     */
    scale?: "linear" | "db";
    /**
     * Keep PCM polarity; points fall in `[-1, 1]`.
     * @default false
     */
    signed?: boolean;
    /**
     * Answer from the cache when possible.
     * @default true
     */
    preferCache?: boolean;
}

/**
 * Parameters for `audio.getAudioStreams`.
 * List the audio streams of a file and mark the default one and the one foobar2000 decodes. A file whose input offers no stream information returns an empty list. Unrelated to `subscribeStream`, which delivers live PCM.
 * @experimental
 */
export interface AudioGetAudioStreamsParams {
    /** File path; a `|subsong:N` suffix is ignored. */
    path: string;
}

/**
 * Parameters for `audio.getAudioStreamSelection`.
 * Report which audio stream of a file foobar2000 decodes, without reading the file again once `getAudioStreams` or `setAudioStream` has seen the path. Suited to polling.
 * @experimental
 */
export interface AudioGetAudioStreamSelectionParams {
    /** File path; a `|subsong:N` suffix is ignored. */
    path: string;
}

/**
 * Parameters for `audio.getOutputInfo`.
 * Report foobar2000's volume.
 */
export type AudioGetOutputInfoParams = Record<string, never>;

/**
 * Parameters for `audio.getPcmDebugState`.
 * Report the shared-buffer support of the calling page, the decode task queue and the stream subscriptions, for tests and diagnostics.
 * @experimental
 */
export type AudioGetPcmDebugStateParams = Record<string, never>;

/**
 * Parameters for `audio.getSpectrum`.
 * Compute one spectrum frame on demand. At least one spectrum subscription must exist.
 */
export interface AudioGetSpectrumParams {
    /** Compute the frame with this subscription's parameters, bin output included; the other parameters are then ignored. An unknown id fails with `NOT_FOUND`. */
    subscriptionId?: string;
    /**
     * Used without `subscriptionId`. `0` takes the largest band count among all subscriptions; the value is capped at `fftSize / 2`.
     * @default 0
     */
    bands?: number;
    /**
     * Used without `subscriptionId`; as in subscribeSpectrum.
     * @default "weighted"
     */
    scale?: "weighted" | "db";
    /**
     * Used without `subscriptionId`; as in subscribeSpectrum.
     * @default 20
     */
    minFrequency?: number;
    /** Used without `subscriptionId`; as in subscribeSpectrum. */
    maxFrequency?: number;
    /**
     * Without `subscriptionId` only `bands` is accepted: the FFT size then follows the other subscriptions, so bin output needs a subscription of its own.
     * @default "bands"
     */
    output?: "bands" | "bins";
    /**
     * Without `subscriptionId` only `mix` is accepted.
     * @default "mix"
     */
    channels?: "mix" | "stereo";
}

/**
 * Parameters for `audio.getSpectrumDebugState`.
 * Report the spectrum runtime as the host sees it, for tests and diagnostics. The shape is not a stable contract.
 */
export type AudioGetSpectrumDebugStateParams = Record<string, never>;

/**
 * Parameters for `audio.getSpliceState`.
 * Read the transition in the calling window. A page from the same origin can resume observation after reloading. This is a snapshot. A backward seek may return to `playing` before a query observes `pending`.
 * @experimental
 */
export interface AudioGetSpliceStateParams {
    /** Include the last terminal state when its id matches. Omit to query only the active transition. */
    id?: string;
}

/**
 * Parameters for `audio.getStreamInfo`.
 * Report the format of the playing track. For a file with several audio streams this is the selected stream, which changes with `setAudioStream` while the audio keeps coming from the old stream until the track is reopened.
 */
export type AudioGetStreamInfoParams = Record<string, never>;

/**
 * Parameters for `audio.getWaveform`.
 * Return the most recent `duration` seconds of the visualization stream, ending at its current time (`streamTime` in spectrum frames). Needs a spectrum subscription.
 */
export interface AudioGetWaveformParams {
    /**
     * Window length in seconds, greater than 0.
     * @default 0.05
     */
    duration?: number;
    /**
     * When `true`, preserves bipolar PCM waveform clamped to `[-1, 1]`; when `false`, maps magnitude from -70..0 dB to `[0, 1]`.
     * @default false
     */
    signed?: boolean;
    /**
     * `mix` averages the channels into `waveform`; `stereo` returns the first two channels as `left` and `right`.
     * @default "mix"
     */
    channels?: "mix" | "stereo";
    /** Thin the window to this many evenly spaced samples, without averaging; every sample is returned when omitted. */
    points?: number;
}

/**
 * Parameters for `audio.isVisualizationAvailable`.
 * Report whether foobar2000 provides an active visualization stream (required by `subscribeSpectrum` and `getWaveform`).
 */
export type AudioIsVisualizationAvailableParams = Record<string, never>;

/**
 * Parameters for `audio.setAudioStream`.
 * Store the audio stream foobar2000 decodes for a file, as the user's preference that the built-in stream selector shares. The stream changes when the file is opened again: the playing track keeps its current stream, so by default the host restarts it at the current position when it is this file and the selection changed. Fails with `NOT_SUPPORTED` when the file has no selectable streams.
 * @experimental
 */
export interface AudioSetAudioStreamParams {
    /** File path; a `|subsong:N` suffix is ignored. */
    path: string;
    /** Index of the stream to decode; omit to clear the preference and use the default stream. An index beyond the stream count fails with `INVALID_PARAMS`. */
    index?: number;
    /**
     * Restart the playing track at its current position when it is this file and the selected stream changed. With `false` the new stream applies the next time the file is opened.
     * @default true
     */
    restart?: boolean;
}

/**
 * Parameters for `audio.setChannelMode`.
 * Choose which channels the visualization stream carries. Applies to spectrum frames and getWaveform, not to what is heard.
 */
export interface AudioSetChannelModeParams {
    /**
     * Channels the visualization stream carries.
     * @default "default"
     */
    mode?: "default" | "mono" | "front" | "back";
}

/**
 * Parameters for `audio.subscribeSpectrum`.
 * Subscribe to spectrum frames of the playing audio. Each subscription keeps its own parameters; frames arrive under `event` in the calling window only, at up to `fps` frames per second while playback runs, plus one silence frame when it pauses or stops.
 */
export interface AudioSubscribeSpectrumParams {
    /** Key of the subscription; subscribing again with the same id replaces that subscription. When omitted, the key is derived from the calling window and `event`. */
    subscriptionId?: string;
    /**
     * FFT size, a power of two; other values fail with `INVALID_PARAMS`. Band output raises it for 32 or more bands; bin output uses it as given. 65536 is this component's ceiling, not a foobar2000 limit, and costs about 1.5 s of PCM per frame.
     * @default 1024
     */
    fftSize?: number;
    /**
     * Band output only: number of bands, clamped to 8..`fftSize / 2`.
     * @default 48
     */
    bands?: number;
    /**
     * Frames per second, clamped to 1..60.
     * @default 30
     */
    fps?: number;
    /** Band scale, `weighted` when omitted. With `output: 'bins'` omit it or pass `db`; anything else fails with `INVALID_PARAMS`. */
    scale?: "weighted" | "db";
    /**
     * What the frames carry; `bands` is ignored for bin output.
     * @default "bands"
     */
    output?: "bands" | "bins";
    /**
     * Bin output only; `stereo` with band output fails with `INVALID_PARAMS`.
     * @default "mix"
     */
    channels?: "mix" | "stereo";
    /**
     * `true` limits this subscription to at most 12 frames per second, usually 10 to 12, while another application is in the foreground; `false` keeps the full rate.
     * @default true
     */
    backgroundThrottle?: boolean;
    /**
     * Lower edge of the frequency range in Hz; bands divide the range logarithmically.
     * @default 20
     */
    minFrequency?: number;
    /** Upper edge in Hz, greater than `minFrequency`. Capped at half the stream's sample rate when frames are computed, and follows it when omitted. A range entirely above that frequency yields silence frames. */
    maxFrequency?: number;
    /**
     * Event name the frames are delivered under.
     * @default "audio:spectrum"
     */
    event?: string;
}

/**
 * Parameters for `audio.subscribeStream`.
 * Subscribe to live playback PCM audio. Audio chunks played by foobar2000 are copied into a shared memory ring buffer (one dedicated buffer per subscription). The buffer is delivered via a `sharedbufferreceived` event on `chrome.webview` alongside the first audio chunk. When sample rate or channel count changes, a new buffer is allocated (incrementing `epoch`) and `audio:stream` announces the previous epoch has ended. No chunks are delivered while playback is stopped or paused.
 * @experimental
 */
export interface AudioSubscribeStreamParams {
    /** Custom subscription ID; when omitted, the host generates one (`pcmstream_N`). Re-subscribing with an existing ID from the same page replaces the previous subscription. */
    subscriptionId?: string;
    /** Callback interval to request from foobar2000, in seconds. The core rounds it to its own tick of about 16 ms and never goes above 200 ms; one subscription asking for a short interval shortens it for every stream subscription in the component. Defaults to the core's 200 ms. */
    interval?: number;
    /**
     * Ring buffer length, in seconds. Reduced when the buffer would exceed 64 MiB.
     * @default 1
     */
    bufferSeconds?: number;
}

/**
 * Parameters for `audio.unsubscribeSpectrum`.
 * Remove spectrum subscriptions of the calling page.
 */
export interface AudioUnsubscribeSpectrumParams {
    /** Subscription to remove; omit to remove every spectrum subscription of the calling page. */
    subscriptionId?: string;
}

/**
 * Parameters for `audio.unsubscribeStream`.
 * Remove stream subscriptions of the calling page. Their buffers get the `ended` flag and are closed on the host side; no event is sent.
 * @experimental
 */
export interface AudioUnsubscribeStreamParams {
    /** Subscription to remove; omit to remove every stream subscription of the calling page. */
    subscriptionId?: string;
}

/**
 * Parameters for `clipboard.read`.
 * Report what the Windows clipboard holds: text, a file list, an image.
 */
export type ClipboardReadParams = Record<string, never>;

/**
 * Parameters for `clipboard.write`.
 * Replace the clipboard contents with Unicode text.
 */
export interface ClipboardWriteParams {
    /** Text to place on the clipboard. */
    text: string;
}

/**
 * Parameters for `clipboard.writeFiles`.
 * Place a file list on the clipboard (`CF_HDROP`) for Explorer and other shell targets to paste.
 */
export interface ClipboardWriteFilesParams {
    /** Absolute file paths, in the order they are placed on the clipboard. */
    paths: string[];
}

/**
 * Parameters for `clipboard.writeHTML`.
 * Replace the clipboard contents with rich text in `HTML Format`, plus a plain-text fallback.
 */
export interface ClipboardWriteHTMLParams {
    /** HTML fragment to write as `HTML Format`. */
    html: string;
    /** Plain-text fallback written as `CF_UNICODETEXT`; when omitted or empty, the HTML text itself. */
    plainText?: string;
}

/**
 * Parameters for `config.export`.
 * Read the whole store both as a map and as one JSON text.
 */
export type ConfigExportParams = Record<string, never>;

/**
 * Parameters for `config.get`.
 * Read the value stored under a key. A key that is not there is not an error: `found` is `false` and `value` is `default`, or `null` when no default was given. When the store cannot be read, the call fails with `OPERATION_FAILED`; the key may still hold a value, which a `config.set` with defaults would replace.
 */
export interface ConfigGetParams {
    /** Key to read. */
    key: string;
    /** Value to answer with when the key is absent. */
    default?: JsonValue;
}

/**
 * Parameters for `config.getActiveDspPreset`.
 * Report which DSP preset is selected. `index` and `name` are `null` and `isActive` is `false` when none is selected or presets are unavailable.
 */
export type ConfigGetActiveDspPresetParams = Record<string, never>;

/**
 * Parameters for `config.getAdvancedConfig`.
 * List foobar2000's Advanced preferences from the root or below `parentGuid`. Each writable entry reports the same restart hints as `getAdvancedConfigValue` when available.
 */
export interface ConfigGetAdvancedConfigParams {
    /** GUID of the branch to list, rendered as `{...}`; the root of the tree when omitted or empty. A well-formed GUID that names no branch lists nothing. */
    parentGuid?: string;
}

/**
 * Parameters for `config.getAdvancedConfigValue`.
 * Read one Advanced preferences entry by GUID. An integer entry's value comes back as a number here, while `config.getAdvancedConfig` lists it as its decimal text. Restart hints describe what a change requires. Reading or writing the entry does not trigger a restart.
 */
export interface ConfigGetAdvancedConfigValueParams {
    /** Entry GUID rendered as `{...}`. */
    guid: string;
}

/**
 * Parameters for `config.getAll`.
 * Read the whole store: every key with its value.
 */
export type ConfigGetAllParams = Record<string, never>;

/**
 * Parameters for `config.getComponents`.
 * List the installed components with their versions.
 */
export type ConfigGetComponentsParams = Record<string, never>;

/**
 * Parameters for `config.getCursorFollowPlayback`.
 * Report foobar2000's "cursor follows playback" setting.
 */
export type ConfigGetCursorFollowPlaybackParams = Record<string, never>;

/**
 * Parameters for `config.getDspPresets`.
 * List the DSP presets stored in the profile. A host without DSP preset support reports an empty list.
 */
export type ConfigGetDspPresetsParams = Record<string, never>;

/**
 * Parameters for `config.getLibraryFilePatterns`.
 * Report where foobar2000 puts newly encoded, copied or moved tracks and album images. A pattern that is not configured is absent, so with neither configured the response is `{ success: true }` alone.
 */
export type ConfigGetLibraryFilePatternsParams = Record<string, never>;

/**
 * Parameters for `config.getLibraryStatus`.
 * Report whether the media library is enabled and loaded, and how many items it holds. The count walks the whole library on every call.
 */
export type ConfigGetLibraryStatusParams = Record<string, never>;

/**
 * Parameters for `config.getOutputConfig`.
 * Report the output settings in effect: module, device, buffer length, bit depth, dithering and fades.
 */
export type ConfigGetOutputConfigParams = Record<string, never>;

/**
 * Parameters for `config.getOutputDevices`.
 * List the devices of every output module and flag the one in effect. These are the devices `output.getDevices` lists, in a flat shape that pairs each with the GUID of its module.
 */
export type ConfigGetOutputDevicesParams = Record<string, never>;

/**
 * Parameters for `config.getPlaybackFollowCursor`.
 * Report foobar2000's "playback follows cursor" setting.
 */
export type ConfigGetPlaybackFollowCursorParams = Record<string, never>;

/**
 * Parameters for `config.getPreferencesPages`.
 * List every registered preferences page and preferences branch: the pages first, then the branches.
 */
export type ConfigGetPreferencesPagesParams = Record<string, never>;

/**
 * Parameters for `config.getPreferencesStandardGuids`.
 * Report the GUIDs of foobar2000's standard preferences parents, which registered pages and branches name as their parent.
 */
export type ConfigGetPreferencesStandardGuidsParams = Record<string, never>;

/**
 * Parameters for `config.getReplaygainMode`.
 * Report the ReplayGain source mode as a number. `replaygain.getMode` reports the same setting by name.
 */
export type ConfigGetReplaygainModeParams = Record<string, never>;

/**
 * Parameters for `config.getVersionInfo`.
 * Report the foobar2000 version, this component's version and the profile folder.
 */
export type ConfigGetVersionInfoParams = Record<string, never>;

/**
 * Parameters for `config.remove`.
 * Delete a key from the store. Deleting a key that is not there succeeds with `existed: false`.
 */
export interface ConfigRemoveParams {
    /** Key to delete. */
    key: string;
}

/**
 * Parameters for `config.resetAdvancedConfig`.
 * Reset an Advanced preference to its default. For a `radio` entry, reset all radio entries with the same parent to their respective defaults without affecting checkboxes.
 */
export interface ConfigResetAdvancedConfigParams {
    /** Entry GUID rendered as `{...}`. */
    guid: string;
}

/**
 * Parameters for `config.set`.
 * Store a value under a key in this component's own key-value store, replacing any value the key held. The store is kept in foobar2000's configuration store, so it survives a restart. Fails with `OPERATION_FAILED` when the store cannot be read or the value cannot be saved.
 */
export interface ConfigSetParams {
    /** Key to store under. Every page of this component shares one store, so give your keys a prefix of your own. */
    key: string;
    /** Value to store, any JSON value. A top-level `null` counts as missing and is refused, so clear a key with `config.remove`; a `null` inside an object or an array is kept. */
    value: JsonValue;
}

/**
 * Parameters for `config.setActiveDspPreset`.
 * Select a DSP preset by index, which replaces the whole active DSP chain with the preset's; the same operation as `dsp.applyPreset` by index. Nothing selects "no preset" again.
 */
export interface ConfigSetActiveDspPresetParams {
    /** Position of the preset in `config.getDspPresets`. */
    index: number;
}

/**
 * Parameters for `config.setAdvancedConfigValue`.
 * Write an Advanced preference. A `checkbox` or `radio` entry takes a boolean. Setting a `radio` entry to `true` first clears the other radio entries with the same parent. Setting it to `false` clears only that entry. An `integer` or `string` entry accepts a string or a number. Numbers are stored as decimal text (an `integer` entry drops the fraction, a `string` entry keeps six decimals). A `branch` or an entry of another kind cannot be written. This component's security entries, which allow requests to the local network, invalid TLS certificates and insecure HTTP, can only be changed in Preferences. Writing one fails with `PERMISSION_DENIED`.
 */
export interface ConfigSetAdvancedConfigValueParams {
    /** Entry GUID rendered as `{...}`. */
    guid: string;
    /** Value to write; what each kind of entry accepts is in the method description. */
    value: JsonValue;
}

/**
 * Parameters for `config.setCursorFollowPlayback`.
 * Turn foobar2000's "cursor follows playback" setting on or off.
 */
export interface ConfigSetCursorFollowPlaybackParams {
    /** `true` turns the setting on, `false` turns it off. */
    enabled: boolean;
}

/**
 * Parameters for `config.setOutputBuffer`.
 * Set the output buffer length, in seconds (`bufferLength`) or in milliseconds (`milliseconds`). One of the two is required; `milliseconds` wins when both are given, and `bufferLength` is range-checked even then.
 */
export interface ConfigSetOutputBufferParams {
    /** Buffer length in seconds. Ignored when `milliseconds` is given, but range-checked all the same. */
    bufferLength?: number;
    /** Buffer length in milliseconds; takes precedence over `bufferLength`. */
    milliseconds?: number;
}

/**
 * Parameters for `config.setOutputDevice`.
 * Switch output to a device of an output module; take both GUIDs from `config.getOutputDevices`.
 */
export interface ConfigSetOutputDeviceParams {
    /** GUID of the output module, as `config.getOutputDevices` reports it in `outputId`. */
    outputId: string;
    /** GUID of the device, as `config.getOutputDevices` reports it in `deviceId`. */
    deviceId: string;
}

/**
 * Parameters for `config.setPlaybackFollowCursor`.
 * Turn foobar2000's "playback follows cursor" setting on or off.
 */
export interface ConfigSetPlaybackFollowCursorParams {
    /** `true` turns the setting on, `false` turns it off. */
    enabled: boolean;
}

/**
 * Parameters for `config.setReplaygainMode`.
 * Set the ReplayGain source mode by number (`mode`) or by name (`sourceMode`). One of the two is required; `mode` wins when both are given. `replaygain.setMode` changes the same setting by name.
 */
export interface ConfigSetReplaygainModeParams {
    /** Source mode by number, as `config.getReplaygainMode` reports it; takes precedence over `sourceMode`. */
    mode?: number;
    /** Source mode by name: `none` is `0`, `track` `1`, `album` `2`, and `byPlaybackOrder` or its other spelling `auto` is `3`. Read only when `mode` is absent. */
    sourceMode?: "none" | "track" | "album" | "byPlaybackOrder" | "auto";
}

/**
 * Parameters for `config.showLibraryPreferences`.
 * Open foobar2000's Media Library preferences page.
 */
export type ConfigShowLibraryPreferencesParams = Record<string, never>;

/**
 * Parameters for `console.error`.
 * Write an error line to the foobar2000 console, prefixed with `[WebView][ERROR]`.
 */
export interface ConsoleErrorParams {
    /** What to write. A string is written as it is; any other JSON value as its JSON text. Takes precedence over `args`. */
    message?: JsonValue;
    /** Values to write, separated by spaces: strings as they are, other values as their JSON text. Used only when `message` is absent. */
    args?: JsonValue[];
}

/**
 * Parameters for `console.log`.
 * Write a line to the foobar2000 console, prefixed with `[WebView]`.
 */
export interface ConsoleLogParams {
    /** What to write. A string is written as it is; any other JSON value as its JSON text. Takes precedence over `args`. */
    message?: JsonValue;
    /** Values to write, separated by spaces: strings as they are, other values as their JSON text. Used only when `message` is absent. */
    args?: JsonValue[];
}

/**
 * Parameters for `console.read`.
 * Read up to 1000 recent lines from the foobar2000 console, oldest first. The first read enables `console:lines` for all windows.
 */
export interface ConsoleReadParams {
    /** Return only lines with a higher sequence number. Omit this field or pass a value above `lastSeq` to start at the oldest retained line. */
    after?: number;
}

/**
 * Parameters for `console.warn`.
 * Write a warning line to the foobar2000 console, prefixed with `[WebView][WARN]`.
 */
export interface ConsoleWarnParams {
    /** What to write. A string is written as it is; any other JSON value as its JSON text. Takes precedence over `args`. */
    message?: JsonValue;
    /** Values to write, separated by spaces: strings as they are, other values as their JSON text. Used only when `message` is absent. */
    args?: JsonValue[];
}

/**
 * Parameters for `credential.create`.
 * Ask the user to enter a credential in a host dialog, and save it for this page. The dialog names the template or page, shows `label` and one input for each entry of `fields`, and tells the user that this page can read what they enter. The call answers when the user saves or cancels. Saving replaces a credential with the same name. Fails with `RESOURCE_LIMIT` when 64 credentials are already saved for this page and none has this name, with `INVALID_PARAMS` when a parameter is too long or a field name repeats, with `PERMISSION_DENIED` for built-in pages, pages in the component folder and pages that left the address the host loaded, and with `OPERATION_FAILED` while another credential dialog is open.
 */
export interface CredentialCreateParams {
    /** Name to save the credential under; at most 64 characters. Each template, development server and URL page holds at most 64 credentials. */
    name: string;
    /** What the credential is for, shown in the dialog's title line, such as `DeepSeek API key`; at most 64 characters. */
    label: string;
    /** Input fields in display order. At most 16 items. */
    fields: CredentialField[];
}

/**
 * Parameters for `credential.get`.
 * Read a credential saved for this page. A credential that is not there is not an error: `found` is `false`. A credential that cannot be decrypted, for example after a portable installation moved to another computer or Windows user, reads as not found. Fails with `PERMISSION_DENIED` like `credential.create`.
 */
export interface CredentialGetParams {
    /** Name of the credential. */
    name: string;
}

/**
 * Parameters for `credential.list`.
 * List the credentials saved for this page, without their values. Fails with `PERMISSION_DENIED` like `credential.create`.
 */
export type CredentialListParams = Record<string, never>;

/**
 * Parameters for `credential.remove`.
 * Delete a credential saved for this page. Deleting a credential that is not there succeeds. Fails with `PERMISSION_DENIED` like `credential.create`.
 */
export interface CredentialRemoveParams {
    /** Name of the credential. */
    name: string;
}

/**
 * Parameters for `credential.store`.
 * Save a credential for this page without prompting the user. Saving replaces any credential with the same name and refreshes `updatedAt` even if the values are unchanged. Fails with `RESOURCE_LIMIT` when 64 credentials are already saved for this page and none has this name, and with `INVALID_PARAMS` when a parameter exceeds its size limit. The same page restrictions as for `credential.create` apply and violations fail with `PERMISSION_DENIED`.
 */
export interface CredentialStoreParams {
    /** Name to save the credential under, as for `credential.create`. */
    name: string;
    /** Field names and values: 1 to 16 fields, names of at most 64 characters, and values of at most 8 KiB in UTF-8. */
    fields: Record<string, string>;
}

/**
 * Parameters for `cursor.isHidden`.
 * Report whether the calling window's cursor is hidden; `false` when the calling window cannot be resolved.
 */
export type CursorIsHiddenParams = Record<string, never>;

/**
 * Parameters for `cursor.setHidden`.
 * Hide or restore the client-area cursor of the calling window. Only a call that changes the state announces `cursor:hiddenChanged` to that window; repeating the same value reports `changed: false`. Each window keeps its own state. The cursor shows again when the window loads a new page or reloads.
 */
export interface CursorSetHiddenParams {
    /** `true` hides the cursor, `false` restores it. */
    hidden: boolean;
}

/**
 * Parameters for `dialog.confirm`.
 * Show a modal dialog with custom buttons. It follows the light or dark mode of foobar2000, has no close button, and Escape does not dismiss it.
 */
export interface DialogConfirmParams {
    /** Window title. Defaults to "Confirm", localized to the UI language. */
    title?: string;
    /**
     * Body text.
     * @default ""
     */
    message?: string;
    /**
     * Icon. `question` shows the information icon.
     * @default "question"
     */
    type?: "info" | "warning" | "error" | "question";
    /** Button labels, in order. Defaults to OK and Cancel, localized to the UI language. */
    buttons?: string[];
    /**
     * Index of the initially focused button.
     * @default 0
     */
    defaultButton?: number;
}

/**
 * Parameters for `dialog.openFile`.
 * Show the system dialog for opening files. Until the calling page navigates, reloads or closes, it can read the chosen files even where the path rules would refuse them; system directories stay refused.
 */
export interface DialogOpenFileParams {
    /** Window title. Defaults to "Open File", localized to the UI language. */
    title?: string;
    /**
     * Allow selecting several files.
     * @default false
     */
    multiple?: boolean;
    /**
     * Folder the dialog opens in, every time it is shown. `%music%` expands to the Music folder. Ignored when the path does not resolve to a folder.
     * @default ""
     */
    defaultPath?: string;
    /** File type list. When omitted or empty, the dialog shows a single "All Files" entry. */
    filters?: FileFilter[];
}

/**
 * Parameters for `dialog.openFolder`.
 * Show the system dialog for choosing a folder. Until the calling page navigates, reloads or closes, it can read, write, delete and rename the chosen folder and everything in it even where the path rules would refuse them. System directories stay refused, and a user folder itself, or a folder that contains one, still cannot be deleted or moved.
 */
export interface DialogOpenFolderParams {
    /** Window title. Defaults to "Select Folder", localized to the UI language. */
    title?: string;
    /**
     * Folder the dialog opens in, every time it is shown. `%music%` expands to the Music folder. Ignored when the path does not resolve to a folder.
     * @default ""
     */
    defaultPath?: string;
}

/**
 * Parameters for `dialog.saveFile`.
 * Show the system dialog for saving a file. Until the calling page navigates, reloads or closes, it can read, write and delete the chosen file even where the path rules would refuse it; system directories stay refused.
 */
export interface DialogSaveFileParams {
    /** Window title. Defaults to "Save File", localized to the UI language. */
    title?: string;
    /**
     * File name filled in when the dialog opens.
     * @default ""
     */
    defaultName?: string;
    /** File type list. When omitted or empty, the dialog shows a single "All Files" entry. */
    filters?: FileFilter[];
}

/**
 * Parameters for `discovery.executeContextMenuByPath`.
 * Run a context-menu command addressed by its slash-separated label path, such as `Playback Statistics/Rating/5`. Each segment must match one label exactly after normalization (mnemonic `&`, trailing ellipsis, accelerator text and ASCII case are ignored). A path matching several commands is refused with `INVALID_PARAMS` and the candidates listed; one matching none is `NOT_FOUND`. Giving both `trackPath` and a `target` other than `auto` is `INVALID_PARAMS`.
 */
export interface DiscoveryExecuteContextMenuByPathParams {
    /** Slash-separated label path of the command, such as `Playback Statistics/Rating/5`. */
    path: string;
    /** Run against this track instead of the current target. A `|subsong:N` suffix selects a subsong; without one the first subsong of the file is used. */
    trackPath?: string;
    /**
     * Which tracks the command runs against when `trackPath` is absent.
     * @default "auto"
     */
    target?: "auto" | "selection" | "nowPlaying" | "playlistSelection";
}

/**
 * Parameters for `discovery.executeContextMenuCommand`.
 * Run a context-menu command by GUID against the tracks `target` names; by default the playing track, or the active playlist selection when nothing is playing. A command the host would never draw (`FORCE_OFF`) is refused with `NOT_SUPPORTED` unless `force` is set; no target at all is `NO_ACTIVE_ITEM`.
 */
export interface DiscoveryExecuteContextMenuCommandParams {
    /** Command GUID in `{...}` form, as `discovery.getContextMenuCommands` reports it. */
    guid: string;
    /**
     * Dispatch even a command the host would never draw.
     * @default false
     */
    force?: boolean;
    /**
     * Which tracks the command runs against.
     * @default "auto"
     */
    target?: "auto" | "selection" | "nowPlaying" | "playlistSelection";
}

/**
 * Parameters for `discovery.executeMainMenuCommand`.
 * Run a main-menu command by GUID. A child of a dynamic submenu is addressed by its parent's `guid` plus its own `subGuid`. The address must identify one current leaf; dynamic containers cannot be executed. Missing addresses fail with `NOT_FOUND`, ambiguous ones with `MENU_MATCH_AMBIGUOUS`, disabled leaves with `MENU_ITEM_DISABLED`, and unreadable state with `OPERATION_FAILED`.
 */
export interface DiscoveryExecuteMainMenuCommandParams {
    /** Command GUID in `{...}` form. For a dynamic child, its parent command's GUID. */
    guid: string;
    /** `subGuid` of a dynamic child, as `discovery.getMainMenuCommands` reports it. Empty means absent. */
    subGuid?: string;
}

/**
 * Parameters for `discovery.getAllServices`.
 * Count the discoverable service families in the running process: how many main-menu commands, context-menu commands, groups, input formats, UI elements, DSPs, output backends, preference pages and components are registered. Both menu families are counted through the same walks the listing endpoints use, filtered to what the host would show.
 */
export type DiscoveryGetAllServicesParams = Record<string, never>;

/**
 * Parameters for `discovery.getComponents`.
 * List the installed components.
 */
export type DiscoveryGetComponentsParams = Record<string, never>;

/**
 * Parameters for `discovery.getContextMenuCommands`.
 * List the registered context-menu commands, flattened, with their state for the current target. `enabled` and `checked` are only observable with a track selected or playing; check `stateKnown` before trusting them.
 */
export interface DiscoveryGetContextMenuCommandsParams {
    /**
     * Also list entries the host would not show (`FORCE_OFF`, shortcut-list-only).
     * @default false
     */
    includeHidden?: boolean;
}

/**
 * Parameters for `discovery.getContextMenuTree`.
 * Dump the context menu for the current target as a nested tree, keeping submenus and separators. Depth and children per node are bounded; any clipping is reported through the `truncated` flags rather than left silent.
 */
export type DiscoveryGetContextMenuTreeParams = Record<string, never>;

/**
 * Parameters for `discovery.getDspEntries`.
 * List the registered DSP entries.
 */
export type DiscoveryGetDspEntriesParams = Record<string, never>;

/**
 * Parameters for `discovery.getInputFormats`.
 * List the playable input file types, each with a display name and a filename mask.
 */
export type DiscoveryGetInputFormatsParams = Record<string, never>;

/**
 * Parameters for `discovery.getMainMenuCommands`.
 * List the main-menu commands, flattened, with their label path, GUID and display state. Submenus that components build at runtime (`mainmenu_commands_v2`) are expanded by default, so their child commands appear next to the parent slot.
 */
export interface DiscoveryGetMainMenuCommandsParams {
    /**
     * Expand submenus that components build at runtime. `false` lists the static registry only.
     * @default true
     */
    expandDynamic?: boolean;
    /**
     * Also list entries the host would not show.
     * @default false
     */
    includeHidden?: boolean;
}

/**
 * Parameters for `discovery.getMainMenuGroups`.
 * List the groups main-menu commands are filed under.
 */
export type DiscoveryGetMainMenuGroupsParams = Record<string, never>;

/**
 * Parameters for `discovery.getOutputDevices`.
 * List the registered output backends by GUID.
 */
export type DiscoveryGetOutputDevicesParams = Record<string, never>;

/**
 * Parameters for `discovery.getPreferencePages`.
 * List the pages of the Preferences dialog.
 */
export type DiscoveryGetPreferencePagesParams = Record<string, never>;

/**
 * Parameters for `discovery.getUIElements`.
 * List the registered UI elements.
 */
export type DiscoveryGetUIElementsParams = Record<string, never>;

/**
 * Parameters for `discovery.searchCommands`.
 * Search command names, descriptions and menu paths across both menu families, case-insensitively (ASCII folding only). Each hit carries the same state fields the listing endpoints return, so a caller can tell whether it is invocable without a second call.
 */
export interface DiscoverySearchCommandsParams {
    /** Text to look for in names, descriptions and paths; ASCII case is ignored. */
    query: string;
    /**
     * Also search commands expanded from dynamic submenus.
     * @default true
     */
    expandDynamic?: boolean;
    /**
     * Which menu family to search.
     * @default "all"
     */
    scope?: "all" | "mainmenu" | "contextmenu";
    /**
     * Also search entries the host would not show.
     * @default false
     */
    includeHidden?: boolean;
}

/**
 * Parameters for `dnd.cancelCopy`.
 * Stop steps not yet entered. Cancellation after creation or backup may leave a playlist or undo-history effects. It cannot revoke a native call already entered.
 * @experimental
 */
export interface DndCancelCopyParams {
    /** Opaque ticket owned by this exact document. */
    copyId: string;
}

/**
 * Parameters for `dnd.cancelResolve`.
 * Give up this operation's host result. This does not promise to stop native work or revoke ordinary handles already returned. Native work keeps its slot until callback.
 * @experimental
 */
export interface DndCancelResolveParams {
    /** Opaque ID bound to the exact window and document that accepted the operation. */
    operationId: string;
}

/**
 * Parameters for `dnd.commitCopy`.
 * Accept a prepared COPY once. Repeated calls only return its current state; query getCopyState for the actual result. Native calls already entered cannot be revoked.
 * @experimental
 */
export interface DndCommitCopyParams {
    /** Opaque ticket owned by this exact document. */
    copyId: string;
}

/**
 * Parameters for `dnd.getCapabilities`.
 * Report what this window's drag-drop integration can currently deliver. Fails with `NOT_FOUND` when the calling window has no drag-drop registration.
 */
export type DndGetCapabilitiesParams = Record<string, never>;

/**
 * Parameters for `dnd.getCopyState`.
 * Query the recorded COPY result, even after its source or target became unavailable.
 * @experimental
 */
export interface DndGetCopyStateParams {
    /** Opaque ticket owned by this exact document. */
    copyId: string;
}

/**
 * Parameters for `dnd.getHoverSummary`.
 * Classify the calling document's actual drag session without reading file contents or expanding directories. The first query starts bounded attribute work. Counts are type hints; filter settings and addability remain unknown.
 * @experimental
 */
export interface DndGetHoverSummaryParams {
    /** Explicit session from dnd:enter or receiveChanged; arbitrary paths are not accepted. */
    sessionId: string;
}

/**
 * Parameters for `dnd.getPathsAsync`.
 * Read the real filesystem paths of a drag session from host memory, so the answer does not depend on the delivery order of `dnd:*` messages and stays valid after an `await`. Fails with `NOT_FOUND` when the calling window has no drag-drop registration.
 */
export interface DndGetPathsAsyncParams {
    /** Session to query, from a `dnd:*` payload. Omit it, or pass an empty string, for the session that is active or most recently ended for this window. */
    sessionId?: string;
}

/**
 * Parameters for `dnd.getPlaylistSnapshot`.
 * Read a versioned continuous page of an existing playlist. Internal queue playlists are unavailable. Any content change during the read fails with STALE_TARGET.
 * @experimental
 */
export interface DndGetPlaylistSnapshotParams {
    /** Existing playlist GUID. */
    playlistGuid: string;
    /**
     * Zero-based page start.
     * @default 0
     */
    start?: number;
    /**
     * Maximum page size.
     * @default 100
     */
    count?: number;
}

/**
 * Parameters for `dnd.getReceiveState`.
 * Recover the latest receive state and pending region query for this document.
 * @experimental
 */
export type DndGetReceiveStateParams = Record<string, never>;

/**
 * Parameters for `dnd.getResolvedItems`.
 * Read a continuous page from a ready result without parsing or reading files again. The actual count can be smaller than requested to fit the 64 KiB response budget.
 * @experimental
 */
export interface DndGetResolvedItemsParams {
    /** ID returned by resolveAsync in this document. */
    operationId: string;
    /**
     * Zero-based start; values at or past the end return an empty page.
     * @default 0
     */
    start?: number;
    /**
     * Maximum number of items to return.
     * @default 100
     */
    count?: number;
}

/**
 * Parameters for `dnd.getResolveState`.
 * Query this document's operation, including when completion preceded its receipt. Unknown, expired, released, and other documents' IDs all fail with NOT_FOUND.
 * @experimental
 */
export interface DndGetResolveStateParams {
    /** Opaque ID bound to the exact window and document that accepted the operation. */
    operationId: string;
}

/**
 * Parameters for `dnd.prepareCopy`.
 * Prepare a document-owned COPY ticket from a ready resolve result without writing playlist content or undo history. Insert requires the original snapshot version.
 * @experimental
 */
export interface DndPrepareCopyParams {
    /** Ready operation belonging to this exact document. */
    resolveOperationId: string;
    /** Existing target playlist GUID. */
    playlistGuid: string;
    /** Append at the current end, or insert using the original snapshot. */
    placement: "append" | "insert";
    /** Required for insert, forbidden for append. */
    position?: number;
    /** Original snapshot version; required for insert, forbidden for append. */
    contentVersion?: string;
    /**
     * copy inserts the tracks. move needs a rows result: within its source playlist it reorders once; elsewhere it removes the source rows after the insertion is confirmed. Rows moved to another playlist while playing or queued keep playing and stay queued, without a playlist position.
     * @default "copy"
     */
    effect?: "copy" | "move";
    /**
     * Clear previous selection after confirmed insertion.
     * @default false
     */
    clearSelection?: boolean;
    /**
     * Select the inserted rows after confirmed insertion.
     * @default false
     */
    selectInserted?: boolean;
    /**
     * Focus the first inserted row without activating or playing it.
     * @default false
     */
    focusInserted?: boolean;
}

/**
 * Parameters for `dnd.prepareDrag`.
 * Exchange paths for a one-shot token that lets the next drag out of this window carry those files. Parameter shape errors are reported first; then the document origin is checked (`ORIGIN_DENIED`) before any path is resolved or validated, then the window's `dragOut` capability (`NOT_SUPPORTED`), then each path must resolve to a local file (`INVALID_PATH`) and pass path security (`PERMISSION_DENIED`).
 */
export interface DndPrepareDragParams {
    /** Locations to drag out: native paths, `file://` and `file-relative://` URLs, `archive://` / `unpack://` entries, and `path|subsong:N`. File existence is not checked. */
    paths: string[];
}

/**
 * Parameters for `dnd.prepareNewPlaylistCopy`.
 * Prepare a COPY into a new playlist without creating it. Empty sources never create a playlist. Use commitCopy once prepared; failed submissions never delete a created playlist.
 * @experimental
 */
export interface DndPrepareNewPlaylistCopyParams {
    /** Ready operation belonging to this exact document. */
    resolveOperationId: string;
    /** Exact playlist name, including an explicit empty string; at most 1024 UTF-8 bytes, without NUL. Use suggestPlaylistName for a suggestion. */
    name: string;
    /**
     * Clear selection after confirmed insertion.
     * @default false
     */
    clearSelection?: boolean;
    /**
     * Select the inserted rows after confirmed insertion.
     * @default false
     */
    selectInserted?: boolean;
    /**
     * Focus the first inserted row without activating or playing it.
     * @default false
     */
    focusInserted?: boolean;
}

/**
 * Parameters for `dnd.releaseCopy`.
 * Release a prepared or terminal ticket. Pending and committing tickets fail with OPERATION_PENDING.
 * @experimental
 */
export interface DndReleaseCopyParams {
    /** Opaque ticket owned by this exact document. */
    copyId: string;
}

/**
 * Parameters for `dnd.releaseResolved`.
 * Release a terminal operation. Pending operations fail with OPERATION_PENDING. Unknown native work retains its internal reservation even after release.
 * @experimental
 */
export interface DndReleaseResolvedParams {
    /** Opaque ID bound to the exact window and document that accepted the operation. */
    operationId: string;
}

/**
 * Parameters for `dnd.resolveAsync`.
 * Resolve explicit paths, handles or playlist rows without changing playlists, the queue, or file tags. Exactly one input is required; empty path and handle arrays are allowed. Native processing can update metadata caches and show progress UI. The receipt means accepted, not completed.
 * @experimental
 */
export interface DndResolveAsyncParams {
    /** Paths to expand with native filtering; use handles for an explicit subsong. At most 256 items. */
    paths?: string[];
    /** Handles to load metadata for, preserving order, duplicates, and subsongs. At most 256 items. */
    handles?: ResolveHandle[];
    /** Playlist rows at a snapshot version, taken without filtering or expansion. The result remembers them as the source of a later MOVE. */
    rows?: DndRowSource;
    /** Disable native presorting and duplicate removal for paths. Input restriction and exclusion preferences still apply. Allowed only with paths; defaults to false. */
    noFilter?: boolean;
}

/**
 * Parameters for `dnd.revokeReceiveRegion`.
 * Retire a layout and acknowledge that it can be changed. Repeating the same revocation is safe.
 * @experimental
 */
export interface DndRevokeReceiveRegionParams {
    /** Session whose layout is being retired. */
    sessionId: string;
    /** Retire this layout and all earlier versions; await the reply before changing DOM. */
    layoutVersion: number;
}

/**
 * Parameters for `dnd.setReceiveEnabled`.
 * Enable native COPY reception for subsequent gestures in the Visual main window. Drags started in a page of this component, in this window or another, and data foobar2000 cannot import stay with the page's HTML5 handling. Disabling immediately revokes the active region; a gesture taken over never falls back to HTML5.
 * @experimental
 */
export interface DndSetReceiveEnabledParams {
    /** False also revokes the current region immediately. */
    enabled: boolean;
}

/**
 * Parameters for `dnd.setReceiveRegion`.
 * Authorize one immutable rectangular target for the current host query. Late or retired queries fail with STALE_TARGET. Keep the region unchanged until revocation is acknowledged.
 * @experimental
 */
export interface DndSetReceiveRegionParams {
    /** Opaque session from this document's receive state. */
    sessionId: string;
    /** Current host-issued query, valid for 250 ms from issue. */
    requestId: string;
    /** Retire the previous layout before changing the region. */
    layoutVersion: number;
    /** Page-defined target identity, at most 128 UTF-8 bytes. */
    targetId: string;
    /** Entire receiving rectangle, without holes or occlusion. */
    rect: DndReceiveRect;
    /** Viewport measured with the rectangle. */
    viewport: DndReceiveViewport;
}

/**
 * Parameters for `dnd.startDrag`.
 * Not implemented: always fails with `NOT_SUPPORTED`. Use `dnd.prepareDrag` instead.
 */
export type DndStartDragParams = Record<string, never>;

/**
 * Parameters for `dnd.suggestPlaylistName`.
 * Ask foobar2000 for a playlist name using the same ready handle collection. No playlist is created; an unavailable suggestion has an empty name.
 * @experimental
 */
export interface DndSuggestPlaylistNameParams {
    /** Opaque ID bound to the exact window and document that accepted the operation. */
    operationId: string;
}

/**
 * Parameters for `dsp.addDsp`.
 * Insert a processor into the active chain with its default settings.
 */
export interface DspAddDspParams {
    /** GUID of an installed processor, as `dsp.getAvailable` reports it. */
    guid: string;
    /**
     * Position to insert at; any negative position, or one past the end, appends.
     * @default -1
     */
    position?: number;
}

/**
 * Parameters for `dsp.applyPreset`.
 * Make a preset the active chain, by index or by name; `index` wins when both are given. Replaces the whole active chain and never writes the preset file. A name matches exactly, case included, and the first preset of that name is taken. Giving neither fails with `INVALID_PARAMS`, an index past the last preset with `INVALID_INDEX`, a name no preset has with `NOT_FOUND`.
 */
export interface DspApplyPresetParams {
    /** Preset index from `dsp.getPresets`. */
    index?: number;
    /** Preset name from `dsp.getPresets`. */
    name?: string;
}

/**
 * Parameters for `dsp.getAvailable`.
 * List the processors available for selection in foobar2000's DSP Manager.
 */
export type DspGetAvailableParams = Record<string, never>;

/**
 * Parameters for `dsp.getChain`.
 * Read the active DSP chain and which preset, if any, it currently corresponds to.
 */
export type DspGetChainParams = Record<string, never>;

/**
 * Parameters for `dsp.getEqualizer`.
 * Read the built-in equalizer: whether it is usable, whether the active chain holds it, and its 18 band gains. With several equalizer entries in the chain, the first one is read. Read again on `audio:dspPresetChanged`, which also follows this page's own writes.
 */
export type DspGetEqualizerParams = Record<string, never>;

/**
 * Parameters for `dsp.getPresets`.
 * List the DSP presets stored in the profile and which one is selected.
 */
export type DspGetPresetsParams = Record<string, never>;

/**
 * Parameters for `dsp.moveDsp`.
 * Move one entry of the active chain to another position, keeping its settings. Prefer this over `setChain` for reordering: `setChain` rebuilds every entry from its default settings.
 */
export interface DspMoveDspParams {
    /** Current position of the entry. */
    from: number;
    /** Final position in the reordered chain. */
    to: number;
}

/**
 * Parameters for `dsp.removeDsp`.
 * Remove one entry from the active chain.
 */
export interface DspRemoveDspParams {
    /** Position of the entry to remove. */
    index: number;
}

/**
 * Parameters for `dsp.setChain`.
 * Replace the whole active chain, each entry built from its processor's default settings. An empty list clears the chain. One entry that does not resolve to an installed processor fails the whole call and leaves the chain untouched.
 */
export interface DspSetChainParams {
    /** The new chain in processing order; empty clears the chain. */
    dsps: DspChainSpec[];
}

/**
 * Parameters for `dsp.setEqualizer`.
 * Write the built-in equalizer's gains, or turn it on or off, and return its state afterwards. Turning it on inserts it at the head of the active chain, with `gains` or with every band at 0 dB. Turning it off removes every equalizer entry and its gains are lost, so pass `gains` again when turning it back on. `gains` alone writes the first equalizer entry and fails with `NOT_FOUND` when the chain has none. Giving neither key, `gains` together with `enabled: false`, or a `gains` array without exactly 18 values fails with `INVALID_PARAMS`; an equalizer that is not `available` fails with `NOT_SUPPORTED`. The host does not merge calls: each call that changes the state writes the chain once. While gain writes keep arriving, foobar2000 2.25 and later apply them with reduced latency, until 5 seconds pass without one. The reduction takes effect shortly after the first write, so writing the unchanged gains when a drag starts makes its first change audible sooner.
 */
export interface DspSetEqualizerParams {
    /** Gain of each of the 18 bands in dB, in the order of `frequencies` from `dsp.getEqualizer`. */
    gains?: number[];
    /** `true` turns the equalizer on, `false` turns it off. */
    enabled?: boolean;
}

/**
 * Parameters for `dsp.showConfig`.
 * Open the native settings dialog of one entry in the active chain, and answer once the dialog closes; the call does not time out while the dialog is open. Each change made in the dialog is written to that entry at once. Whether cancelling restores the earlier settings depends on the processor; the built-in equalizer restores them. The dialog is owned by the calling page's top-level window, which for a panel is the foobar2000 main window, and that window stays disabled until the dialog closes. An index past the last entry fails with `INVALID_INDEX`, a `guid` other than the entry's with `STALE_TARGET`, a processor without a settings dialog with `NOT_SUPPORTED`, and a call while another dialog opened by this method is still open with `BUSY`.
 */
export interface DspShowConfigParams {
    /** Position of the entry in `dsp.getChain`. */
    index: number;
    /** Processor GUID expected at `index`, as reported by `dsp.getChain`. A different GUID fails with `STALE_TARGET`. Two instances of the same processor share a GUID. */
    guid?: string;
}

/**
 * Parameters for `event.emit`.
 * Broadcast an event to every window. Receivers get an event named `event` whose data is `{ payload, sourceWindowId }`.
 */
export interface EventEmitParams {
    /** Event name the receivers subscribe to. */
    event: string;
    /** Data delivered as `payload`; absent or `null` sends an empty object. */
    payload?: JsonValue;
    /**
     * Leave out the calling window.
     * @default false
     */
    excludeSelf?: boolean;
}

/**
 * Parameters for `event.emitTo`.
 * Send an event to one window. It receives an event named `event` whose data is `{ payload, sourceWindowId }`. A window id no open window has fails with `NOT_FOUND`.
 */
export interface EventEmitToParams {
    /** Event name the receiver subscribes to. */
    event: string;
    /** Id of the window to send to, such as `main` or the `windowId` a port reported. */
    targetWindowId: string;
    /** Data delivered as `payload`; absent or `null` sends an empty object. */
    payload?: JsonValue;
}

/**
 * Parameters for `file.cancelOp`.
 * Stop an operation started by `file.copyAsync`, `file.moveAsync` or `file.deleteAsync`. The entries it has not reached are reported as `skipped` / `cancelled`, and the run still ends with `file:opComplete`.
 */
export interface FileCancelOpParams {
    /** Id from the receipt of `file.copyAsync`, `file.moveAsync` or `file.deleteAsync`. */
    operationId: string;
}

/**
 * Parameters for `file.copy`.
 * Copy a file or a whole directory tree, blocking until the copy is done. A source that does not exist fails with `NOT_FOUND`. Prefer `file.copyAsync` for anything large.
 */
export interface FileCopyParams {
    /** File or directory to copy; a directory is copied with everything below it. */
    source: string;
    /** Target path. Its parent directory has to exist already. */
    destination: string;
    /**
     * Replace files that already exist at the target. Otherwise they are left as they are and the call still succeeds.
     * @default false
     */
    overwrite?: boolean;
}

/**
 * Parameters for `file.copyAsync`.
 * Start a cancellable batch copy on a worker thread and return a receipt at once. The results arrive in batches on `file:opProgress`, followed by one `file:opComplete`. At most 8 batch operations run at a time across the process; beyond that the call fails with `OPERATION_FAILED`.
 */
export interface FileCopyAsyncParams {
    /** Entries to copy, reported one result each, in this order. An entry that is not an object holding exactly the string members `source` and `destination` fails the call with `INVALID_PARAMS`. Every path is checked before anything starts, `source` for reading and `destination` for writing; one refused path, an empty string included, fails the whole call with `PERMISSION_DENIED` and no `operationId`. */
    items: FileOpEntry[];
    /**
     * Replace an existing file destination instead of reporting the entry as `skipped` / `already-exists`. A directory copied onto an existing directory is merged into it either way; the files already inside are skipped, without being reported, unless this is set.
     * @default false
     */
    overwrite?: boolean;
}

/**
 * Parameters for `file.delete`.
 * Delete a file or directory, to the Recycle Bin unless `moveToTrash` is `false`. A path that does not exist fails with `NOT_FOUND`. Playlist entries for deleted files stay in place.
 */
export interface FileDeleteParams {
    /** File or directory to delete. */
    path: string;
    /**
     * Send it to the Recycle Bin. `false` deletes it permanently, which fails on a directory that is not empty.
     * @default true
     */
    moveToTrash?: boolean;
}

/**
 * Parameters for `file.deleteAsync`.
 * Start a cancellable batch delete, with the same receipt and events as `file.copyAsync`; its results carry no `destination`. Recycle Bin deletes run on the main thread in batches of 16, permanent deletes on a worker thread. Playlist entries for deleted files stay in place.
 */
export interface FileDeleteAsyncParams {
    /** Paths to delete, reported one result each, in this order. An entry that is not a string fails the call with `INVALID_PARAMS`. Every path is checked for writing before anything starts; one refused path, an empty string included, fails the whole call with `PERMISSION_DENIED` and no `operationId`. */
    paths: string[];
    /**
     * Send each entry to the Recycle Bin. `false` deletes permanently and removes directories that are not empty, which the synchronous `file.delete` refuses to do.
     * @default true
     */
    moveToTrash?: boolean;
}

/**
 * Parameters for `file.exists`.
 * Check whether a path exists and whether it is a file or a directory.
 */
export interface FileExistsParams {
    /** Path to check. */
    path: string;
}

/**
 * Parameters for `file.getInfo`.
 * Describe a file or directory. A path that does not exist is a success with `exists: false` and no other field.
 */
export interface FileGetInfoParams {
    /** File or directory to describe. */
    path: string;
}

/**
 * Parameters for `file.list`.
 * List the files and subdirectories of a directory. A path that does not exist fails with `NOT_FOUND`, and one that is not a directory with `INVALID_PATH`.
 */
export interface FileListParams {
    /** Directory to list. */
    path: string;
    /**
     * Filter for files; directories are always listed. Only `*`, `*.*` and a single extension such as `*.flac` are understood, and nothing is refused: a pattern that does not start with `*.` (`song*`, `?.txt`) matches every file, while a `*.ext` pattern is compared, ignoring case, with the text from the file name's last dot on, so `*.{flac,mp3}` matches nothing and no `*.ext` matches a file without an extension.
     * @default "*"
     */
    pattern?: string;
    /**
     * Walk the subdirectories as well; the entries are then full paths instead of names. A subdirectory that cannot be read makes the call fail with `OPERATION_FAILED`.
     * @default false
     */
    recursive?: boolean;
}

/**
 * Parameters for `file.mkdir`.
 * Create a directory together with any missing parents. A directory that already exists is a success with `created: false`; a file at the path fails with `INVALID_PATH`.
 */
export interface FileMkdirParams {
    /** Directory to create. */
    path: string;
}

/**
 * Parameters for `file.move`.
 * Move a file or directory, blocking until the move is done. A file can move to another volume; a directory cannot, and that fails with `NOT_SUPPORTED` and `details.reason: "cross-volume"`. A source that does not exist fails with `NOT_FOUND`. Playlist entries for moved files point to their new paths.
 */
export interface FileMoveParams {
    /** File or directory to move. */
    source: string;
    /** Target path. An existing file there is replaced; moving a file onto an existing directory, or under a parent directory that does not exist, fails. */
    destination: string;
}

/**
 * Parameters for `file.moveAsync`.
 * Start a cancellable batch move on a worker thread, with the same receipt and events as `file.copyAsync`. Within one volume a move is a rename; across volumes an entry is copied and its source then deleted. Playlist entries for moved files point to their new paths by the time `file:opProgress` reports the move.
 */
export interface FileMoveAsyncParams {
    /** Entries to move, reported one result each, in this order. An entry that is not an object holding exactly the string members `source` and `destination` fails the call with `INVALID_PARAMS`. Every path is checked for writing before anything starts, `source` included, since a move deletes it; one refused path, an empty string included, fails the whole call with `PERMISSION_DENIED` and no `operationId`. */
    items: FileOpEntry[];
    /**
     * Replace an existing file destination instead of reporting the entry as `skipped` / `already-exists`; the synchronous `file.move` always replaces one. An existing directory destination is never replaced: Windows cannot swap a directory in place, so on the same volume such an entry ends as `skipped` or `failed`.
     * @default false
     */
    overwrite?: boolean;
}

/**
 * Parameters for `file.read`.
 * Read a file as text, or as Base64 with `encoding: "binary"`. A path that does not exist fails with `NOT_FOUND`, and one that is not a regular file with `INVALID_PATH`.
 */
export interface FileReadParams {
    /** File to read. */
    path: string;
    /**
     * Only exactly `binary` reads the raw bytes and returns them as Base64; any other value reads the file as text.
     * @default "utf-8"
     */
    encoding?: string;
}

/**
 * Parameters for `file.rename`.
 * Rename a file or directory within its parent directory. The new path must also pass the `FileWrite` check; when it does not, the call fails with `PERMISSION_DENIED`. A path that does not exist fails with `NOT_FOUND`, and a name that is already taken with `OPERATION_FAILED`. Playlist entries for the renamed file or files in the renamed directory point to their new paths.
 */
export interface FileRenameParams {
    /** File or directory to rename. */
    path: string;
    /** New name, kept in the same directory. A name containing `/`, `\` or `:`, or made up of periods and spaces only (such as `..`), fails with `INVALID_PARAMS`. */
    newName: string;
}

/**
 * Parameters for `file.write`.
 * Write text, or bytes decoded from Base64, to a file. Missing parent directories are created first. A write that cannot be completed, for example because the disk is full, fails with `OPERATION_FAILED` and may leave the file truncated; `atomic` keeps the old content.
 */
export interface FileWriteParams {
    /** File to write; missing parent directories are created. */
    path: string;
    /**
     * What to write. With `encoding: "binary"` a value starting with `base64:` is decoded and the bytes are written: characters outside the Base64 alphabet are skipped and decoding stops at the first `=`. Any other value, plain Base64 or a Data URL included, is written as it is. An empty string empties the file unless `append` is set.
     * @default ""
     */
    content?: string;
    /**
     * Only exactly `binary` changes anything: the file is written in binary mode and a `content` starting with `base64:` is decoded. Any other value writes text.
     * @default "utf-8"
     */
    encoding?: string;
    /**
     * Add to the end of the file instead of replacing its content.
     * @default false
     */
    append?: boolean;
    /**
     * Write a temporary file next to the target, flush it to disk, then replace the target with one rename: readers see the old content or the new content, never a partly written file. If the replacement fails, for example because another program has the target open, the call fails and the target keeps its old content. The temporary file is named `.~<process id>-<sequence>.tmp`, and its path has to fit in 259 characters as well. Cannot be combined with `append`; passing both fails with `INVALID_PARAMS`.
     * @default false
     */
    atomic?: boolean;
}

/**
 * Parameters for `http.abort`.
 * Cancel a queued or running asynchronous request or download. The completion event reports `CANCELLED`. Queued requests need not wait for a free worker to report cancellation.
 */
export interface HttpAbortParams {
    /** Id from the receipt of the request or download. */
    requestId: string;
}

/**
 * Parameters for `http.delete`.
 * Send a DELETE request; otherwise the same as `http.get`.
 */
export interface HttpDeleteParams {
    /** Request URL; only `http` and `https` are allowed. */
    url: string;
    /** Request body: a string is sent as it is, an object or array as its JSON text, and any other value as an empty body. */
    body?: JsonValue;
    /** Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. */
    headers?: Record<string, string>;
    /**
     * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults.
     * @default 30000
     */
    timeout?: number;
    /**
     * Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
     * @default true
     */
    async?: boolean;
    /**
     * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is.
     * @default "follow"
     */
    redirect?: "follow" | "error" | "manual";
    /**
     * `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded.
     * @default "text"
     */
    responseType?: "text" | "base64" | "arraybuffer" | "binary";
    /**
     * Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well.
     * @default false
     */
    insecureTls?: boolean;
}

/**
 * Parameters for `http.download`.
 * Download a URL to a file. The host expands path variables and creates missing parent directories. By default the call waits for the file. With `async: true`, preparation failures still fail the call directly. Once the call returns a receipt, the outcome arrives as `http:downloadComplete`. Downloads over 500 MB fail with `OPERATION_FAILED`.
 */
export interface HttpDownloadParams {
    /** URL to download; only `http` and `https` are allowed. */
    url: string;
    /** File to write; path variables are expanded and missing folders are created. The download is written to `<saveTo>.part` and replaces an existing file only when it completes, so a failed download leaves the existing file unchanged. */
    saveTo: string;
    /** Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. */
    headers?: Record<string, string>;
    /**
     * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults.
     * @default 60000
     */
    timeout?: number;
    /**
     * Return a receipt at once and deliver the outcome as `http:downloadComplete`; `false` blocks until the file is written, and `fb2k.invoke()` stops waiting for it after 30 seconds, so pass `true` for a download that can take longer.
     * @default false
     */
    async?: boolean;
    /**
     * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` saves the redirect response as it is.
     * @default "follow"
     */
    redirect?: "follow" | "error" | "manual";
    /**
     * Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well.
     * @default false
     */
    insecureTls?: boolean;
}

/**
 * Parameters for `http.fetch`.
 * Send a request and stream the response. Use the receipt's `requestId` to match events. A response starts with `http:fetchHead` and may include `http:fetchChunk` events. Wait for `http:fetchEnd` even if no headers arrive. Requests with `bodyFile` or `saveTo` also report progress on `http:fetchProgress`. Only the calling page receives these events. Navigating away or closing the page cancels the request. Requests to local, private or shared (`100.64.0.0/10`) addresses fail with `PERMISSION_DENIED` unless the host allows local network access or the endpoint is on this computer and has been approved through `http.requestLocalAccess`. The host does not automatically send the current Windows user's credentials to servers. The SDK exposes this method as `fb.http.fetch` following WHATWG Fetch.
 */
export interface HttpFetchParams {
    /** Request URL; only `http` and `https` are allowed. */
    url: string;
    /**
     * HTTP method: any RFC 9110 token except `CONNECT`, `TRACE` and `TRACK`, such as `PROPFIND` for WebDAV. `DELETE`, `GET`, `HEAD`, `OPTIONS`, `PATCH`, `POST` and `PUT` match in any case and are sent in uppercase; other methods are sent as given. Any other value fails with `INVALID_PARAMS`.
     * @default "GET"
     */
    method?: string;
    /** Request headers. A header whose name or value contains a line break is dropped. They are kept across same-origin redirects. A cross-origin redirect drops `Authorization`, `Proxy-Authorization`, `Cookie` and `Host`. */
    headers?: Record<string, string>;
    /** Request body sent as UTF-8 text. Give at most one of `body`, `bodyBase64` and `bodyFile`. */
    body?: string;
    /** Request body as Base64-encoded bytes. Give at most one of `body`, `bodyBase64` and `bodyFile`. */
    bodyBase64?: string;
    /** File sent as the request body. Path variables are expanded. The host sets no `Content-Type`; give one in `headers`. The file is read again from the start when the request is sent again, after an authentication challenge or a redirect that keeps the body. A file that cannot be read, is 4 GiB or larger, or gets shorter while it is sent ends the request with `OPERATION_FAILED`. Give at most one of `body`, `bodyBase64` and `bodyFile`. */
    bodyFile?: string;
    /** File that a `2xx` response body is written to instead of `http:fetchChunk`. Path variables are expanded and missing folders are created. The body goes to `<saveTo>.part`, which replaces the file before `http:fetchEnd` is sent; after a failure or cancellation the existing file is unchanged. The body of a response with another status is not written and arrives in `http:fetchChunk`. Fails with `INVALID_PARAMS` for a `HEAD` request. */
    saveTo?: string;
    /**
     * Milliseconds allowed for each redirect hop to resolve, connect and start sending; `0` or less means no limit.
     * @default 30000
     */
    connectTimeout?: number;
    /**
     * Milliseconds allowed between two pieces of progress once the request is being sent, such as waiting for the response or the next piece of the body; `0` or less means no limit. Time the host spends paused, waiting for the page to take earlier pieces, does not count.
     * @default 300000
     */
    idleTimeout?: number;
    /**
     * Milliseconds allowed for the whole request, from the call to the end of the body, including time spent queued behind other requests; `0` or less means no limit.
     * @default 0
     */
    totalTimeout?: number;
    /**
     * `follow` follows up to 10 redirects; `error` ends the request with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is. A redirect from HTTPS to HTTP is always refused. 303 changes the method to `GET` unless it is `GET` or `HEAD`, and 301 and 302 change `POST` to `GET`. A change to `GET` drops the body.
     * @default "follow"
     */
    redirect?: "follow" | "error" | "manual";
    /**
     * Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well.
     * @default false
     */
    insecureTls?: boolean;
    /**
     * Largest response body accepted, in bytes. A larger body ends the request with `OPERATION_FAILED`.
     * @default 104857600
     */
    maxBytes?: number;
    /** User name for HTTP authentication, as in `XMLHttpRequest.open`. When the server answers 401 and accepts Negotiate, NTLM, Digest or Basic, the host answers once with `username` and `password`, preferring the schemes in that order, and sends the request again. A second 401 reaches the page as the response. After a redirect to another origin the host no longer answers. Requests with a user name use connections of their own for each template or page, origin and user name. */
    username?: string;
    /** Password for `username`. Requires `username`. */
    password?: string;
}

/**
 * Parameters for `http.get`.
 * Send a GET request. By default the call returns a receipt at once and the response arrives as `http:response` carrying the same `requestId`; with `async: false` the host blocks until the response is in and returns it. Requests to a local or private network address fail with `PERMISSION_DENIED` unless the host setting allows them, checked again at every redirect.
 */
export interface HttpGetParams {
    /** Request URL; only `http` and `https` are allowed. */
    url: string;
    /** Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. */
    headers?: Record<string, string>;
    /**
     * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults.
     * @default 30000
     */
    timeout?: number;
    /**
     * Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
     * @default true
     */
    async?: boolean;
    /**
     * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is.
     * @default "follow"
     */
    redirect?: "follow" | "error" | "manual";
    /**
     * `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded.
     * @default "text"
     */
    responseType?: "text" | "base64" | "arraybuffer" | "binary";
    /**
     * Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well.
     * @default false
     */
    insecureTls?: boolean;
}

/**
 * Parameters for `http.head`.
 * Send a HEAD request; otherwise the same as `http.get`. The response body is always empty text, and `contentLength` is added when the server sends a numeric `Content-Length`.
 */
export interface HttpHeadParams {
    /** Request URL; only `http` and `https` are allowed. */
    url: string;
    /** Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. */
    headers?: Record<string, string>;
    /**
     * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults.
     * @default 30000
     */
    timeout?: number;
    /**
     * Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
     * @default true
     */
    async?: boolean;
    /**
     * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is.
     * @default "follow"
     */
    redirect?: "follow" | "error" | "manual";
    /**
     * Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well.
     * @default false
     */
    insecureTls?: boolean;
}

/**
 * Parameters for `http.patch`.
 * Send a PATCH request; otherwise the same as `http.get`.
 */
export interface HttpPatchParams {
    /** Request URL; only `http` and `https` are allowed. */
    url: string;
    /** Request body: a string is sent as it is, an object or array as its JSON text, and any other value as an empty body. */
    body?: JsonValue;
    /** Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. */
    headers?: Record<string, string>;
    /**
     * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults.
     * @default 30000
     */
    timeout?: number;
    /**
     * Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
     * @default true
     */
    async?: boolean;
    /**
     * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is.
     * @default "follow"
     */
    redirect?: "follow" | "error" | "manual";
    /**
     * `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded.
     * @default "text"
     */
    responseType?: "text" | "base64" | "arraybuffer" | "binary";
    /**
     * Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well.
     * @default false
     */
    insecureTls?: boolean;
}

/**
 * Parameters for `http.post`.
 * Send a POST request; otherwise the same as `http.get`.
 */
export interface HttpPostParams {
    /** Request URL; only `http` and `https` are allowed. */
    url: string;
    /** Request body: a string is sent as it is, an object or array as its JSON text, and any other value as an empty body. */
    body?: JsonValue;
    /** Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. */
    headers?: Record<string, string>;
    /**
     * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults.
     * @default 30000
     */
    timeout?: number;
    /**
     * Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
     * @default true
     */
    async?: boolean;
    /**
     * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is.
     * @default "follow"
     */
    redirect?: "follow" | "error" | "manual";
    /**
     * `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded.
     * @default "text"
     */
    responseType?: "text" | "base64" | "arraybuffer" | "binary";
    /**
     * Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well.
     * @default false
     */
    insecureTls?: boolean;
}

/**
 * Parameters for `http.put`.
 * Send a PUT request; otherwise the same as `http.get`.
 */
export interface HttpPutParams {
    /** Request URL; only `http` and `https` are allowed. */
    url: string;
    /** Request body: a string is sent as it is, an object or array as its JSON text, and any other value as an empty body. */
    body?: JsonValue;
    /** Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. */
    headers?: Record<string, string>;
    /**
     * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults.
     * @default 30000
     */
    timeout?: number;
    /**
     * Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
     * @default true
     */
    async?: boolean;
    /**
     * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is.
     * @default "follow"
     */
    redirect?: "follow" | "error" | "manual";
    /**
     * `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded.
     * @default "text"
     */
    responseType?: "text" | "base64" | "arraybuffer" | "binary";
    /**
     * Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well.
     * @default false
     */
    insecureTls?: boolean;
}

/**
 * Parameters for `http.requestLocalAccess`.
 * Ask the user to let this page reach a service on this computer through `http.fetch`, such as Ollama at `http://127.0.0.1:11434`. When the endpoint is already allowed for this page, the call answers at once. Otherwise the host shows a dialog that names the template or page, the endpoint and `reason`, and the call answers when the user chooses. Each template, development server and URL page has its own list of allowed endpoints, which the user can revoke in Preferences; a refusal is not kept. Fails with `INVALID_PARAMS` when `origin` is not an endpoint on this computer, with `PERMISSION_DENIED` for built-in pages, pages in the component folder and pages that navigated away from the address the host loaded, and with `OPERATION_FAILED` while another such dialog is open. When the host setting allows local network access, `http.fetch` reaches every local address without this call.
 */
export interface HttpRequestLocalAccessParams {
    /** The endpoint, as `http` or `https`, a host of `localhost`, an address in `127.0.0.0/8` or `[::1]`, and an optional port, with no path, for example `http://127.0.0.1:11434`. `http://localhost:11434` and `http://127.0.0.1:11434` are different endpoints: request the one that the page's URLs use. */
    origin: string;
    /** Why the theme needs the endpoint, shown in the dialog as the theme's words; at most 200 characters. */
    reason: string;
}

/**
 * Parameters for `jitQueue.clear`.
 * Empty the buffer and return the session to idle.
 */
export type JitQueueClearParams = Record<string, never>;

/**
 * Parameters for `jitQueue.enqueueNext`.
 * Preload the next track into the buffer, in answer to `jitQueue:needNext`. Refused with `NO_ACTIVE_ITEM` unless a JIT session is playing or waiting for its next track.
 */
export interface JitQueueEnqueueNextParams {
    /** Caller-assigned identifier of the track. */
    trackId: string;
    /**
     * Display title.
     * @default ""
     */
    title?: string;
    /** Stream URL or file path. At most 2048 characters. */
    url: string;
}

/**
 * Parameters for `jitQueue.getState`.
 * Report the JIT session state.
 */
export type JitQueueGetStateParams = Record<string, never>;

/**
 * Parameters for `jitQueue.notifyEmpty`.
 * Tell the host the page has no more tracks to offer; the session moves to `Exhausted` and `jitQueue:listExhausted` is emitted.
 */
export type JitQueueNotifyEmptyParams = Record<string, never>;

/**
 * Parameters for `jitQueue.playNow`.
 * Start a new JIT session with this track: the buffer is cleared and playback begins. The host detects the URL kind itself (`http(s)://` streams, Windows or UNC paths are local). Tracks in the native playback queue are kept: when this track ends, foobar2000 plays them first and the JIT session ends.
 */
export interface JitQueuePlayNowParams {
    /** Caller-assigned identifier of the track, echoed in the session state and events. */
    trackId: string;
    /**
     * Display title.
     * @default ""
     */
    title?: string;
    /** Stream URL or file path. At most 2048 characters. */
    url: string;
}

/**
 * Parameters for `jitQueue.preloadBatch`.
 * Insert a batch of tracks into the shadow playlist, starting playback from `startIndex` when the session is not already playing.
 */
export interface JitQueuePreloadBatchParams {
    /** Track URLs or `path|subsong:N` values. Entries longer than 2048 characters are dropped and counted in `invalidCount`; at most 10000 entries may remain. */
    urls?: string[];
    /**
     * Which entry to start playing from.
     * @default 0
     */
    startIndex?: number;
    /**
     * Empty the shadow playlist before inserting. `false` appends.
     * @default true
     */
    replace?: boolean;
}

/**
 * Parameters for `jitQueue.skip`.
 * Skip to the next buffered track. When a buffered track follows the playing one, it plays that track and leaves the native playback queue untouched. Otherwise it acts as foobar2000's Next command, which plays the first track of the native playback queue when the queue is not empty. Refused with `NO_ACTIVE_ITEM` while no JIT session is active.
 */
export type JitQueueSkipParams = Record<string, never>;

/**
 * Parameters for `jitQueue.stop`.
 * Stop playback, optionally keeping the buffer.
 */
export interface JitQueueStopParams {
    /**
     * Also empty the buffer.
     * @default true
     */
    clearBuffer?: boolean;
}

/**
 * Parameters for `jitSession.adoptNative`.
 * Adopt the native playback captured by `jitSession.prepareAdoption` without interrupting it. The track playing becomes the current attempt, bound to `currentEntryId`, and keeps decoding; the native playback queue is emptied, its occurrences kept by the host, and the session schedules what follows (`jitSession:needNext` asks for it). Stopping or releasing the session gives the remaining occurrences back to the native queue and continues the playlist after the last row played from it. When no row is left after it, the last occurrence goes into a single-track playlist the host keeps for this (`__webview_restore__`), so playback stops after it instead of continuing the playlist it came from. A `jitQueue` call made while the context is open keeps its usual behavior; the session then stays `stopped` with reason `legacyTakeover`, keeps its control token and accepts only `jitSession.release`. Fails with `CONFLICT` when the snapshot was replaced, expired or already used, or native playback changed since it was taken, and with `NOT_SUPPORTED` when a setting no longer allows adoption; nothing changes then.
 * @experimental
 */
export interface JitSessionAdoptNativeParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
    /** The context returned by `jitSession.prepareAdoption`. */
    contextId: string;
    /** The snapshot token returned with it. */
    snapshotToken: string;
    /** Caller's entry identifier for the track playing. */
    currentEntryId: string;
}

/**
 * Parameters for `jitSession.claimControl`.
 * Take control of a session without restarting what is playing. `resume` is for a page reloaded in the window whose previous page held control; `handover` is for any other page and must name the current `ownerEpoch`. The previous controller's token stops working and its pending operations are kept. Fails with `NOT_OWNER` when resuming is not allowed and with `CONFLICT` when `expectedOwnerEpoch` is out of date.
 * @experimental
 */
export interface JitSessionClaimControlParams {
    /** Session to claim. */
    sessionId: string;
    /** `resume` after reloading in the controlling window, `handover` from any other page. */
    mode: "resume" | "handover";
    /** The `ownerEpoch` being taken over; required for `handover`. */
    expectedOwnerEpoch?: number;
    /** Caller-chosen key that makes a retry return the first answer. */
    requestId: string;
}

/**
 * Parameters for `jitSession.create`.
 * Create a session and take control of it. Creating changes nothing in playback. Fails with `CONFLICT` while another session exists (released sessions excepted), with its `sessionId` in `details`; take it over with `jitSession.claimControl` instead. A retry with the same `requestId` from the same page returns the first answer.
 * @experimental
 */
export interface JitSessionCreateParams {
    /** Caller-chosen key that makes a retry return the first answer. */
    requestId: string;
}

/**
 * Parameters for `jitSession.discover`.
 * Find the session a page can resume or take over, without changing playback or granting control. `canResume` is true for a page reloaded in the window whose previous page held control.
 * @experimental
 */
export type JitSessionDiscoverParams = Record<string, never>;

/**
 * Parameters for `jitSession.getCapabilities`.
 * Report what this host's JIT sessions can and cannot do, so a coordinator can plan around the limits instead of discovering them in playback.
 * @experimental
 */
export type JitSessionGetCapabilitiesParams = Record<string, never>;

/**
 * Parameters for `jitSession.getNativeContext`.
 * Read one page of a native context: the `manual` occurrences captured from the native queue, in their order, or the `source` rows of the playlist being played. Reading changes neither revision; a row read twice keeps its `nativeRef`. Fails with `CONFLICT` when `expectedContextRevision` is out of date, and for `source` pages also when the playlist's content changed since the snapshot; a page past the end is empty.
 * @experimental
 */
export interface JitSessionGetNativeContextParams {
    /** Session the context belongs to. */
    sessionId: string;
    /** Context to read. */
    contextId: string;
    /** The `contextRevision` the page is based on. */
    expectedContextRevision: number;
    /** `manual` for the queue occurrences, `source` for the playlist rows. */
    collection: "manual" | "source";
    /** First item: an occurrence index for `manual`, a playlist row for `source`. */
    offset: number;
    /** Items per page. */
    limit: number;
}

/**
 * Parameters for `jitSession.getOperation`.
 * Read an operation's status. The pending operations and the latest 64 finished ones of a session can be read. After release they remain readable until the next `jitSession.create` or for ten minutes, whichever comes first; an expired record fails with `NOT_FOUND`.
 * @experimental
 */
export interface JitSessionGetOperationParams {
    /** Session the operation belongs to. */
    sessionId: string;
    /** Operation to read. */
    operationId: string;
}

/**
 * Parameters for `jitSession.getState`.
 * Read a consistent snapshot of a session. The snapshot never contains the control token.
 * @experimental
 */
export interface JitSessionGetStateParams {
    /** Session to read. */
    sessionId: string;
}

/**
 * Parameters for `jitSession.play`.
 * Play an entry now as a new attempt. The answer means the command was accepted, not that the resource can play: `jitSession:operationCompleted` reports whether it was added and started, and `jitSession:attemptFinished` how the attempt ended. Tracks in the native playback queue are kept and play first when the attempt ends. Write commands fail with `NOT_OWNER` for a token that is not the current controller's and with `CONFLICT` when `expectedRevision` is out of date or `requestId` was used for a different command.
 * @experimental
 */
export interface JitSessionPlayParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
    /** Caller's identifier of this occurrence in its queue; repeated resources use different ones. */
    entryId: string;
    /**
     * Display title.
     * @default ""
     */
    title?: string;
    /** Resource to play: a file path or `file://` URL, `path|subsong:N` for one subsong, or an `http(s)://` stream. A playlist file that expands to more than one track fails the operation. CUE locations must name a subsong explicitly. At most 2048 characters. */
    location: string;
    /** When the location stops being valid, in Unix milliseconds; recorded only. */
    expiresAt?: number;
}

/**
 * Parameters for `jitSession.playNative`.
 * Play a source row or queue occurrence of the adopted context now, as `jitSession.play` does for a location: the answer means accepted, and `jitSession:operationCompleted` reports the start. The first supply of a `nativeRef` binds it to `entryId`; replaying it keeps that `entryId`, and a different one fails with `CONFLICT`. Starting a queue occurrence consumes it, so it is not given back later; replaying a consumed or removed one does not bring it back. Playing a source row moves the point the playlist continues from when the context is given back.
 * @experimental
 */
export interface JitSessionPlayNativeParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
    /** The adopted context. */
    contextId: string;
    /** A `nativeRef` read from `jitSession.getNativeContext`. */
    nativeRef: string;
    /** Caller's identifier for this entry. */
    entryId: string;
    /** Display title; the track's title tag when left out. */
    title?: string;
}

/**
 * Parameters for `jitSession.prepareAdoption`.
 * Capture the native playback for adoption: the track playing, the native playback queue one occurrence at a time (repeated tracks stay separate) and the playlist it plays from. Nothing in playback, the queue, the playlists or the settings changes; read the occurrences and source rows with `jitSession.getNativeContext`. The session must be new: `CONFLICT` once it has played, while a `jitQueue` buffer is in use or while an adopted context is still open. A new call replaces an unadopted snapshot. Fails with `NOT_SUPPORTED` unless playback is running and not paused from a row of a normal playlist (not an autoplaylist or another locked one), the playback order is Default, cursor and playback following and stop-after-current are off, and the queue holds at most 1024 tracks whose positions match their playlists; `details.reason` names the first failed condition. `jitSession.adoptNative` commits the snapshot.
 * @experimental
 */
export interface JitSessionPrepareAdoptionParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
}

/**
 * Parameters for `jitSession.release`.
 * End the session and give the native context back: the buffer is emptied, the track playing keeps decoding, and the playback order and active playlist saved when the session first played are restored. After `jitSession.adoptNative`, the remaining native queue occurrences are given back first (see `nativeDisposition`); when that fails the session is kept, the error carries `details.contextId` and `details.recoveryId`, and a release with a new `requestId` continues where it stopped. Giving the context back while foobar2000 may already have picked the buffered next entry (see `jitSession.setNext`) fails with `CONFLICT` and `details.reason: "nextPreselected"` and changes nothing; `nativeDisposition: "detach"` is still accepted. Without an adopted context, a next entry picked that way may still play after the release.
 * @experimental
 */
export interface JitSessionReleaseParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
    /** What to do with an adopted native context: `restore` (default) gives the remaining occurrences back to the native queue and continues the playlist; `detach` leaves the native queue and playlists as they are and keeps the occurrences readable. Only for a session that adopted native playback. */
    nativeDisposition?: "restore" | "detach";
}

/**
 * Parameters for `jitSession.setNativeNext`.
 * Set a source row or queue occurrence of the adopted context as the entry after the current attempt, as `jitSession.setNext` does for a location. Binding works as for `jitSession.playNative`; use `jitSession.setNext` without `entryId` to withdraw it. Replacing a buffered next entry fails with `nextPreselected` under the same condition as `jitSession.setNext`.
 * @experimental
 */
export interface JitSessionSetNativeNextParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
    /** The adopted context. */
    contextId: string;
    /** The current attempt the command is meant for. */
    afterAttemptId: string;
    /** A `nativeRef` read from `jitSession.getNativeContext`. */
    nativeRef: string;
    /** Caller's identifier for this entry. */
    entryId: string;
    /** Display title; the track's title tag when left out. */
    title?: string;
}

/**
 * Parameters for `jitSession.setNativeQueue`.
 * Decide which queue occurrences of the adopted context are still to be given back, and in what order: list every pending or queued occurrence to keep; the ones left out are removed and never given back. A removed occurrence that is the next entry is withdrawn from the buffer. Fails with `INVALID_PARAMS` for a repeated or unknown identifier, and with `CONFLICT` when `expectedContextRevision` is out of date or a listed occurrence has meanwhile been handed to playback, and with `CONFLICT` and `details.reason: "nextPreselected"` when removing the buffered next entry under the condition described for `jitSession.setNext`; nothing changes then.
 * @experimental
 */
export interface JitSessionSetNativeQueueParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
    /** The adopted context. */
    contextId: string;
    /** The `contextRevision` the command is based on. */
    expectedContextRevision: number;
    /** Occurrences to keep, in the order to give them back. */
    remainingOccurrenceIds: string[];
}

/**
 * Parameters for `jitSession.setNext`.
 * Set, replace or withdraw the entry after the current attempt. Accepted only while `afterAttemptId` is still the current attempt. A replaced or withdrawn next entry is removed from the buffer and its pending operation ends as `superseded`; the current attempt keeps playing. Without `entryId`, the next entry is withdrawn; `endOfQueue: true` also declares that nothing follows. When the current attempt has already ended and the session is waiting for its next entry, the new entry starts at once. Within the output buffer length plus one second of the current track's end, foobar2000 may already have picked the buffered next entry to follow it, so withdrawing or replacing a buffered entry then fails with `CONFLICT` and `details.reason: "nextPreselected"`: nothing changes and the buffered entry plays next. Once it starts, set what follows it against its attempt. Setting a next entry while none is buffered is still accepted.
 * @experimental
 */
export interface JitSessionSetNextParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
    /** The current attempt the command is meant for. */
    afterAttemptId: string;
    /** Identifier of the next entry; leave out to withdraw the next entry. */
    entryId?: string;
    /** Display title. */
    title?: string;
    /** Resource of the next entry, written as for `jitSession.play`; required with `entryId`. */
    location?: string;
    /** When the location stops being valid, in Unix milliseconds; recorded only. */
    expiresAt?: number;
    /**
     * Declare that nothing follows. Cannot be combined with `entryId`.
     * @default false
     */
    endOfQueue?: boolean;
}

/**
 * Parameters for `jitSession.skip`.
 * End the current attempt and play the buffered next entry, leaving the native playback queue untouched. Accepted only while `attemptId` is the current attempt. Without a ready next entry, fails with `NO_ACTIVE_ITEM`: the current attempt keeps playing, the revision does not change and no operation is created.
 * @experimental
 */
export interface JitSessionSkipParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
    /** The current attempt to end. */
    attemptId: string;
}

/**
 * Parameters for `jitSession.stop`.
 * Stop playback and supersede pending operations. The session stays, in `stopped`, for its state and results to be read; a later `jitSession.play` starts a new attempt. After `jitSession.adoptNative`, the remaining native queue occurrences are given back without starting playback; a failure is recorded in `nativeContext`.
 * @experimental
 */
export interface JitSessionStopParams {
    /** Session to act on. */
    sessionId: string;
    /** Control token from `jitSession.create` or `jitSession.claimControl`. */
    controlToken: string;
    /** The `revision` the command is based on. */
    expectedRevision: number;
    /** Caller-chosen key that makes a retry return the first answer instead of running again. */
    requestId: string;
}

/**
 * Parameters for `keyboard.getRegisteredHotkeys`.
 * List the registered hotkeys followed by the shortcuts. Shortcut entries go away with `registerShortcut` in 3.0.
 */
export type KeyboardGetRegisteredHotkeysParams = Record<string, never>;

/**
 * Parameters for `keyboard.registerHotkey`.
 * Register a system-wide hotkey. When it is pressed the registering window receives `keyboard:hotkey` with `{ id, key, action }`, whichever program has the focus. The combination must hold Ctrl, Alt or Win, except a media key alone; Ctrl+A, C, V, X, Y, Z, Ctrl+Shift+Z, Alt+F4, Alt+Tab, Alt+Space and Ctrl+Esc are refused too, all with `INVALID_PARAMS`. A combination a window of this component already holds fails with `OPERATION_FAILED` naming that window; one Windows refuses, because another program or a global foobar2000 shortcut holds it, fails with `OPERATION_FAILED` and the Windows error in `details.win32Error`. The hotkey is released when the registering page navigates or reloads and when its window closes.
 */
export interface KeyboardRegisterHotkeyParams {
    /** The combination to register. */
    key: string;
    /** Action name reported back in the `keyboard:hotkey` payload. */
    action: string;
    /**
     * Recorded on the entry and reported by `getRegisteredHotkeys`; the hotkey is registered system-wide either way.
     * @default true
     */
    global?: boolean;
}

/**
 * Parameters for `keyboard.registerShortcut`.
 * Store a key combination under the given action name. Nothing matches key presses against stored shortcuts. It is listed by `getRegisteredHotkeys` with `id` `0` and removed by `unregisterHotkey` with the key.
 * @deprecated Has no effect and will be removed in 3.0; listen for `keydown` in the page instead.
 */
export interface KeyboardRegisterShortcutParams {
    /** The combination to store. */
    key: string;
    /** Action name stored with the shortcut. */
    action: string;
}

/**
 * Parameters for `keyboard.setReservedKeys`.
 * Replace the calling page's reserved keys. While the page has the focus, the keys selected in the component preferences run the foobar2000 shortcuts bound to them; a reserved combination stays with the page even when foobar2000 has a shortcut for it. The list is cleared when the page navigates or reloads and when its window closes. A key string that does not parse fails with `INVALID_PARAMS` and leaves the list unchanged; passing an empty list releases all reserved keys. With `all`, every key stays with the page, for example while the page records a shortcut; F12 in development server mode and system-wide hotkeys are excluded, and F5 reloads the page unless a `keydown` listener calls `preventDefault()`.
 */
export interface KeyboardSetReservedKeysParams {
    /** Combinations to keep for the page, written like `registerHotkey` keys; duplicates are fine. */
    keys: string[];
    /**
     * Keep every key for the page, not only `keys`. A later call without it keeps only `keys` again.
     * @default false
     */
    all?: boolean;
}

/**
 * Parameters for `keyboard.unregisterHotkey`.
 * Remove a hotkey by its id, or a hotkey or shortcut by its key string; exactly one of the two must be given. Removing a shortcut goes away with `registerShortcut` in 3.0.
 */
export interface KeyboardUnregisterHotkeyParams {
    /** Id from `registerHotkey`. */
    id?: number;
    /** The key string the hotkey or shortcut was registered with. */
    key?: string;
}

/**
 * Parameters for `library.addListToPlaylist`.
 * Append tracks of a list from `library.createList` to a playlist. The target, the lock check and the undo point follow `library.addToPlaylist`. The tracks are not checked against the library again. An `indices` entry that is not a position in the list fails with `INVALID_PARAMS` and `details.param` `indices`, and nothing is added. `listId` fails as in `library.getListTracks`.
 * @experimental
 */
export interface LibraryAddListToPlaylistParams {
    /** The list, as returned by `library.createList`. */
    listId: string;
    /** Positions in the list to add, in this order; a position may repeat. Omitted, every track in list order. */
    indices?: number[];
    /** Index of the target playlist, as for `library.addToPlaylist`; omitted, the active playlist. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /**
     * Clear the playlist's previous selection once the tracks are inserted.
     * @default false
     */
    clearSelection?: boolean;
    /**
     * Select the inserted rows.
     * @default false
     */
    selectInserted?: boolean;
    /**
     * Focus the first inserted row, without activating the playlist or starting playback.
     * @default false
     */
    focusInserted?: boolean;
    /**
     * Remove the tracks the playlist held before, as for `library.addToPlaylist`. An empty list empties the playlist.
     * @default false
     */
    replace?: boolean;
}

/**
 * Parameters for `library.addToPlaylist`.
 * Append tracks to a playlist by path. A path does not have to be in the library, and a file that does not exist is added all the same. Fails with `LOCKED` when the playlist blocks adding tracks, as `playlist.getLockInfo` reports, or its lock refuses the change; nothing is added then.
 */
export interface LibraryAddToPlaylistParams {
    /** Paths to add, in this order; a `|subsong:N` suffix selects a subsong. */
    paths: string[];
    /** Index of the target playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /**
     * Clear the playlist's previous selection once the tracks are inserted.
     * @default false
     */
    clearSelection?: boolean;
    /**
     * Select the inserted rows.
     * @default false
     */
    selectInserted?: boolean;
    /**
     * Focus the first inserted row, without activating the playlist or starting playback.
     * @default false
     */
    focusInserted?: boolean;
    /**
     * Remove the tracks the playlist held before, once the new ones are inserted. Both changes share one undo point. The lock must allow removing as well as adding; otherwise the call fails with `LOCKED` before any change. When the insertion fails, the old tracks stay.
     * @default false
     */
    replace?: boolean;
}

/**
 * Parameters for `library.browseDirectory`.
 * List the library by path prefix: the folders one level below `path` and, with `includeFiles`, every track under it at any depth. The prefix is matched against the paths as foobar2000 stores them, so a local folder has to be written as `file://` followed by its path; a plain absolute path matches nothing and succeeds with empty lists. `library.browseTree` walks the real library roots instead. Fails with `LIBRARY_DISABLED` when the library is disabled.
 */
export interface LibraryBrowseDirectoryParams {
    /**
     * Path prefix, compared with ASCII letters case-insensitive; empty matches every track.
     * @default ""
     */
    path?: string;
    /**
     * Add every track under `path` as `files`. On by default, so an empty `path` returns the whole library.
     * @default true
     */
    includeFiles?: boolean;
}

/**
 * Parameters for `library.browseTree`.
 * One folder under a library root: its subfolders and, with `includeFiles`, its tracks. Reads the directory tree index `library.getRoots` uses, building it first when needed. An unknown `rootId` or `pathId` fails with `NOT_FOUND`; a failed index build fails with `OPERATION_FAILED`.
 */
export interface LibraryBrowseTreeParams {
    /** `id` of a root from `library.getRoots`, compared case-insensitively. */
    rootId: string;
    /**
     * `pathId` of the folder to open, as a `directories` entry reports it; empty opens the root. Folder names are separated by `/`, so a path written with `\` is not found.
     * @default ""
     */
    pathId?: string;
    /**
     * Add the folder's tracks as `files`.
     * @default false
     */
    includeFiles?: boolean;
    /**
     * With `includeFiles`, add the tracks of every folder below as well.
     * @default false
     */
    recursiveFiles?: boolean;
}

/**
 * Parameters for `library.createList`.
 * Keep tracks from a query or a library folder in the host and return the list's `listId`. Supply exactly one of `query` and `directory`. Supplying both or neither fails with `INVALID_PARAMS`. Read the list with `library.getListTracks` and add it to a playlist with `library.addListToPlaylist`, so paths never travel back to the host. The list is a snapshot: later library changes do not alter it. It belongs to the calling document, which loses all its lists when it starts navigating, even if that navigation is then cancelled. A document holds at most 16 lists; creating another releases the one used least recently. Fails with `LIBRARY_DISABLED` when the library is disabled.
 * @experimental
 */
export interface LibraryCreateListParams {
    /** foobar2000 query expression, as for `library.query`. */
    query?: string;
    /** Without sorting, the list matches `files` from `library.browseTree` in order, with a separate row for each CUE subsong. An unknown root or folder fails with `NOT_FOUND`. If the host cannot build the tree, the call fails with `OPERATION_FAILED`. */
    directory?: LibraryListDirectory;
    /**
     * Title Formatting expression for ascending order with either source, as in `library.query`.
     * @default ""
     */
    sort?: string;
    /** One to four sort keys, in priority order. Tracks equal on every key keep their source order. Cannot be combined with a non-empty `sort`. At most 4 items. */
    sortKeys?: LibrarySortKey[];
}

/**
 * Parameters for `library.getAlbums`.
 * Albums of the whole library, grouped by album name plus album artist; tracks without an `album` tag are skipped. A complete list (`offset` 0, no `includeTracks`, every album within `limit`) is kept until the library changes, and a later call with the same `query`, `sort` and `includeCover` from `offset` 0 without `includeTracks` is answered from it. The grouping behind the list is kept the same way and shared with `library.getAlbumTracks`, so other calls do not read the library again either until it changes. With the library disabled it succeeds with no albums.
 */
export interface LibraryGetAlbumsParams {
    /**
     * `name`, `artist` (the album artist), `year` or `trackCount`; any other value sorts by name.
     * @default "name"
     */
    sort?: string;
    /**
     * Keep only albums whose name or artist contains this text, compared case-insensitively for ASCII letters; empty keeps every album.
     * @default ""
     */
    query?: string;
    /**
     * Albums to skip.
     * @default 0
     */
    offset?: number;
    /**
     * Most albums to return.
     * @default 100
     */
    limit?: number;
    /**
     * Add each album's tracks as `tracks`.
     * @default false
     */
    includeTracks?: boolean;
    /**
     * Add each album's front cover as `coverDataUrl`, read from its first track.
     * @default false
     */
    includeCover?: boolean;
    /**
     * Largest cover to inline, in KiB; a larger cover is left out. `0` or less inlines any size.
     * @default 500
     */
    coverMaxSize?: number;
    /**
     * Answer from the kept list when there is one; `false` always scans the library, and the result is still kept.
     * @default true
     */
    useCache?: boolean;
}

/**
 * Parameters for `library.getAlbumTracks`.
 * The tracks of one `library.getAlbums` row, named by the row's `name` and `albumArtist`. Tracks are grouped exactly as `library.getAlbums` groups them, so `total` equals the row's `trackCount`. They are sorted by disc number, then track number, then library order. The grouping is kept until the library changes and `library.getAlbums` builds and reads the same one, so a call after it, or after an earlier call, does not read the library again. A name and album artist that no row has, and a disabled library, succeed with no tracks and no `row`. Pass the row's `albumId` as well when present; it takes precedence over the names. A malformed ID fails with `INVALID_PARAMS` and `details.param` `albumId`.
 */
export interface LibraryGetAlbumTracksParams {
    /** The row's opaque album identity. When provided, it takes precedence over both names; empty or malformed strings fail rather than falling back to a name lookup. As for other optional parameters, JSON null is treated as omitted. */
    albumId?: string;
    /** The row's `name`: the first `album` value of its tracks, compared byte for byte. */
    album: string;
    /** The row's `albumArtist`: the first `album artist` value of its tracks, or their first `artist` value when they have no `album artist`, or `""` when they have neither. Compared byte for byte, so the row's `artist` is not a substitute. */
    albumArtist: string;
}

/**
 * Parameters for `library.getAll`.
 * Tracks of the whole library in library order, one page at a time. A request from `offset` 0 that covers every track is kept until the library changes, and a later call from `offset` 0 with `useCache` is answered from it. With `asyncResult`, such a request, when it is not answered from the kept list, is built off the main thread: the call answers `{ pending: true, requestId }` at once and the page arrives as the `library:getAllResult` event on the calling window.
 */
export interface LibraryGetAllParams {
    /**
     * Tracks to skip.
     * @default 0
     */
    offset?: number;
    /**
     * Most tracks to return.
     * @default 100
     */
    limit?: number;
    /**
     * From `offset` 0, answer from the kept list when there is one. A request from `offset` 0 that covers every track is kept either way.
     * @default true
     */
    useCache?: boolean;
    /**
     * Build a request from `offset` 0 that covers every track off the main thread and deliver it as the `library:getAllResult` event; takes effect only with `useCache`, and not when the kept list answers.
     * @default false
     */
    asyncResult?: boolean;
}

/**
 * Parameters for `library.getArtistAlbums`.
 * The albums an artist appears on. `trackCount`, `duration` and `discCount` count only the tracks of this artist, so an album the artist appears on only partly reports smaller figures than in `library.getAlbums`. Rows are grouped by album name alone; tracks without an `album` tag fall under `(Unknown Album)`. Fails with `LIBRARY_DISABLED` when the library is disabled.
 */
export interface LibraryGetArtistAlbumsParams {
    /** Artist name, compared byte for byte against each value of the `artist` tag, so a name from `library.getArtists` matches even when it is not the first of several credited artists. */
    artist: string;
    /**
     * Most albums to return, applied after grouping; there is no offset.
     * @default 100
     */
    limit?: number;
    /**
     * `name`, `artist`, `year` or `trackCount`, as in `library.getAlbums`; any other value sorts by name.
     * @default "name"
     */
    sort?: string;
    /**
     * `exact` needs a whole tag value to equal `artist`; `substring` matches a tag value that contains it, and then a lowercase letter in `artist` matches either case while an uppercase one matches only uppercase.
     * @default "exact"
     */
    match?: "exact" | "substring";
}

/**
 * Parameters for `library.getArtists`.
 * Every credited artist with participation counts: each value of a multi-value `artist` gets its own row. The scan is kept until the library changes. Fails with `LIBRARY_DISABLED` when the library is disabled.
 */
export interface LibraryGetArtistsParams {
    /**
     * `name`, `trackCount` or `albumCount` (both largest first); any other value keeps name order.
     * @default "name"
     */
    sort?: string;
    /**
     * Most artists to return.
     * @default 1000
     */
    limit?: number;
    /**
     * Add each artist's albums as `albums`.
     * @default false
     */
    includeAlbums?: boolean;
}

/**
 * Parameters for `library.getArtistTracks`.
 * Tracks an artist is credited on, in library order. `artist` is matched as `library.getArtistAlbums` matches it under `match: 'exact'`. An empty `artist` and a disabled library both succeed with no tracks.
 */
export interface LibraryGetArtistTracksParams {
    /**
     * Artist name, compared byte for byte against each value of the `artist` tag; empty, the call succeeds with no tracks.
     * @default ""
     */
    artist?: string;
    /**
     * Most tracks to return; the first ones in library order are kept.
     * @default 500
     */
    limit?: number;
}

/**
 * Parameters for `library.getByPath`.
 * Look up one file in the library and return its main fields as a flat object. A file that is not in the library succeeds with `found: false`.
 */
export interface LibraryGetByPathParams {
    /** File path. It is looked up as the file's first subsong; a `|subsong:N` suffix is not recognized. */
    path: string;
}

/**
 * Parameters for `library.getCacheStats`.
 * Counters of the host's library caches and of the directory tree index, for diagnostics.
 */
export type LibraryGetCacheStatsParams = Record<string, never>;

/**
 * Parameters for `library.getChanges`.
 * The library revision and tracks changed after revision `since`, for local incremental sync. The revision persists across restarts. When `epoch` matches and `since` is within the recorded range, returns `changed` and `removed`. Otherwise sets `resync: true` with full `handles` for the page to rebuild its copy. Changes reported after startup loading advance the revision, including play statistics from components like foo_playcount. Fails with `OPERATION_PENDING` (`details.reason: 'libraryLoading'`) while the library is still loading. When disabled, returns `resync: true` with empty `handles`.
 */
export interface LibraryGetChangesParams {
    /** The `epoch` the page's copy was built under; omitted, the answer is a `resync`. */
    epoch?: string;
    /** The `revision` the page's copy is at; omitted, the answer is a `resync`. */
    since?: number;
}

/**
 * Parameters for `library.getCount`.
 * Number of tracks in the library.
 */
export type LibraryGetCountParams = Record<string, never>;

/**
 * Parameters for `library.getFieldValues`.
 * Every distinct value of one tag across the library with its track count, most used first. Fails with `LIBRARY_DISABLED` when the library is disabled.
 */
export interface LibraryGetFieldValuesParams {
    /** Tag name, such as `genre`. */
    field: string;
    /**
     * Splits each tag value into several values at this string, trimming spaces and tabs around each; empty, values are taken whole.
     * @default ""
     */
    separator?: string;
    /**
     * Most values to return.
     * @default 5000
     */
    limit?: number;
}

/**
 * Parameters for `library.getGenres`.
 * Every genre in the library with its track count, ordered by name. Every value of a multi-value `genre` gets its own entry, and a track tagged with several genres is counted under each. Fails with `LIBRARY_DISABLED` when the library is disabled.
 */
export type LibraryGetGenresParams = Record<string, never>;

/**
 * Parameters for `library.getListTracks`.
 * One page of a list from `library.createList`, in list order. The result has the shape of `library.search`, and `fields` follows `library.query`. A track removed from the library after the list was created keeps its row. A `listId` that the calling document does not hold, because it never existed, was released or belongs to another document, fails with `NOT_FOUND` and `details.param` `listId`.
 * @experimental
 */
export interface LibraryGetListTracksParams {
    /** The list, as returned by `library.createList`. */
    listId: string;
    /**
     * Tracks to skip.
     * @default 0
     */
    offset?: number;
    /**
     * Most rows to return.
     * @default 100
     */
    limit?: number;
    /** Keys each row carries, as for `library.query`. */
    fields?: string[];
}

/**
 * Parameters for `library.getRandomTracks`.
 * Tracks drawn at random from the whole library without repeats, a new draw on every call. A disabled or empty library succeeds with no tracks.
 */
export interface LibraryGetRandomTracksParams {
    /**
     * Tracks to draw; at most the library size is returned.
     * @default 10
     */
    count?: number;
}

/**
 * Parameters for `library.getRecentlyAdded`.
 * The newest tracks of the library. `added` orders by the `%added%` field of foo_playcount; when no track has it, the call orders by file modification time instead and says so in `fallback`. The library is walked on every call.
 */
export interface LibraryGetRecentlyAddedParams {
    /**
     * Most tracks to return.
     * @default 50
     */
    limit?: number;
    /**
     * `added` orders by `%added%`, newest first, with tracks that lack it last; `modified` orders by file modification time, newest first.
     * @default "added"
     */
    sortBy?: "added" | "modified";
}

/**
 * Parameters for `library.getRoots`.
 * The library's root folders. Only tracks that resolve to a stable local path count toward the roots; `http://`, `file-relative://`, `unpack://`, `archive://` and similar ones are counted in `skippedTracks`. The first call builds the index synchronously and later calls reuse it until the library changes or `library.invalidateCache` is called. With the library disabled it succeeds with `enabled: false` and no roots; a failed build fails with `OPERATION_FAILED`.
 */
export type LibraryGetRootsParams = Record<string, never>;

/**
 * Parameters for `library.getStats`.
 * Aggregate counts over the whole library. With the library disabled every count is `0`. The library is walked on every call.
 */
export type LibraryGetStatsParams = Record<string, never>;

/**
 * Parameters for `library.getStatus`.
 * Whether the library is enabled and how many tracks it holds. The answer is kept until the library changes; with the library disabled nothing is kept.
 */
export type LibraryGetStatusParams = Record<string, never>;

/**
 * Parameters for `library.getTracks`.
 * Fetch library rows in the given handle order without reading media files. Missing handles (or all handles when disabled) are reported in `missing`. After validating `fields`, the host rejects too many handles with `INVALID_PARAMS`, `details.param` set to `"handles"` and the maximum count in `details.limit`. Rows are serialized off the main thread.
 */
export interface LibraryGetTracksParams {
    /** Track handles to look up, as given by a track row's `handle`. At most 5000 items. */
    handles: string[];
    /** Keys to include in each row, as in `library.query`. */
    fields?: string[];
}

/**
 * Parameters for `library.invalidateCache`.
 * Drop the host's cached library results and the directory tree index; the next call to an endpoint that uses them rebuilds them. They are also dropped whenever the library changes.
 */
export type LibraryInvalidateCacheParams = Record<string, never>;

/**
 * Parameters for `library.isEnabled`.
 * Whether the foobar2000 media library is enabled, that is, whether any library folder is configured.
 */
export type LibraryIsEnabledParams = Record<string, never>;

/**
 * Parameters for `library.query`.
 * Return up to `limit` tracks matching a foobar2000 query. Sorting by `sort` or `sortKeys` precedes the limit. A query the parser rejects or one containing `SORT BY` fails with `INVALID_PARAMS` and `details.param` set to `query`. Some malformed queries simply match nothing. Rows are serialized off the main thread. A disabled library returns `LIBRARY_DISABLED`.
 */
export interface LibraryQueryParams {
    /** foobar2000 query expression. */
    query: string;
    /**
     * Title Formatting expression for ascending order. An empty expression or one that fails to compile is ignored.
     * @default ""
     */
    sort?: string;
    /** One to four sort keys, in priority order. Tracks equal on every key keep their source order. Cannot be combined with a non-empty `sort`. At most 4 items. */
    sortKeys?: LibrarySortKey[];
    /**
     * Most rows to return; `total` still counts every match.
     * @default 100
     */
    limit?: number;
    /** Keys each row carries; omitted, every key of a library track row. Names are matched case-sensitively against those keys: `index`, `handle`, `title`, `artist`, `artists`, `album`, `albumId`, `albumArtist`, `albumArtists`, `genre`, `genres`, `date`, `trackNumber`, `discNumber`, `duration`, `path`, `absolutePath`, `fileSize`, `bitrate`, `sampleRate`, `channels`, `codec`, `subsong` and `rating`. An unknown name fails with `INVALID_PARAMS` and is listed in `details.unknownFields`. The optional `albumId` is omitted when the track has none, even when requested. */
    fields?: string[];
}

/**
 * Parameters for `library.refresh`.
 * Same as `library.rescan`.
 */
export type LibraryRefreshParams = Record<string, never>;

/**
 * Parameters for `library.releaseList`.
 * Release a list from `library.createList`. Succeeds without effect when the calling document holds no list with this `listId`.
 * @experimental
 */
export interface LibraryReleaseListParams {
    /** The list, as returned by `library.createList`. */
    listId: string;
}

/**
 * Parameters for `library.rescan`.
 * Ask foobar2000 to rescan the library folders by calling `library_manager::rescan()`, which the foobar2000 SDK marks as obsolete and not to be called. The library follows file changes on its own.
 */
export type LibraryRescanParams = Record<string, never>;

/**
 * Parameters for `library.search`.
 * One page of the tracks matching a foobar2000 query, in library order: a `SORT BY` clause is accepted but not applied. A query the parser rejects fails with `INVALID_PARAMS` and `details.param` `query`. An empty `query` and a disabled library both succeed with no tracks. The rows are written off the main thread.
 */
export interface LibrarySearchParams {
    /**
     * foobar2000 query expression; empty, the call succeeds with no tracks.
     * @default ""
     */
    query?: string;
    /**
     * Matches to skip.
     * @default 0
     */
    offset?: number;
    /**
     * Most rows to return.
     * @default 100
     */
    limit?: number;
    /** Keys each row carries, as for `library.query`. */
    fields?: string[];
}

/**
 * Parameters for `log.clear`.
 * Empty `webview_ui.log`.
 */
export type LogClearParams = Record<string, never>;

/**
 * Parameters for `log.read`.
 * Read the last lines of `webview_ui.log`. A file that does not exist yet reads as empty.
 */
export interface LogReadParams {
    /**
     * How many lines to return from the end of the file.
     * @default 100
     */
    lines?: number;
}

/**
 * Parameters for `log.write`.
 * Write a line to a log file in the foobar2000 profile directory: `webview_ui.log`, or the file named by `file`.
 */
export interface LogWriteParams {
    /** What to write. A string is written as it is; any other JSON value as its JSON text. Takes precedence over `args`. */
    message?: JsonValue;
    /** Values to write, separated by spaces: strings as they are, other values as their JSON text. Used only when `message` is absent. */
    args?: JsonValue[];
    /**
     * Level written in brackets before the message, upper-cased.
     * @default "info"
     */
    level?: string;
    /**
     * Append to the file; `false` replaces its content with this line.
     * @default true
     */
    append?: boolean;
    /**
     * Prefix the line with the local time, as `[YYYY-MM-DD HH:MM:SS.mmm]`.
     * @default true
     */
    timestamp?: boolean;
    /** Name of another file in the profile directory. It must be a plain file name ending in `.log` or `.txt` and not a Windows device name such as `CON`; any other value is ignored and the line goes to `webview_ui.log`. */
    file?: string;
}

/**
 * Parameters for `lyrics.exists`.
 * List the known lyrics tags and sidecar files that exist for a track. File candidates and access checks match `lyrics.get`, but contents are not read: empty tags and files still count as existing.
 */
export interface LyricsExistsParams {
    /** Track path; a `|subsong:N` suffix selects a subsong. */
    path: string;
    /** Exact file name, including any extension, next to the audio. Replaces the automatic file candidates; embedded tags are still checked. Empty means automatic lookup. The same Windows filename rules and `INVALID_PARAMS` failure as `lyrics.get` apply. */
    filename?: string;
}

/**
 * Parameters for `lyrics.get`.
 * Read non-empty lyrics from the five known lyrics tags, then files next to the audio. Automatic lookup tries the audio file's stem only for a verified single-track file, followed by `<first artist> - <title>`; subsongs use only the latter. Unknown input layouts skip the audio-stem candidate. No numbered or shared album fallback is used. Results are cached for 1200 ms per track, filename and filters. Successful file saves and metadata changes invalidate the cache. Invalid UTF-8 in the returned lyrics is replaced with U+FFFD; no encoding is guessed and the source is not rewritten.
 */
export interface LyricsGetParams {
    /** Track path; a `|subsong:N` suffix selects a subsong. Omit it for the playing track; with nothing playing the call fails with `NO_ACTIVE_ITEM`. The playing track keeps its subsong. */
    path?: string;
    /** Exact file name, including any extension, next to the audio. A non-empty value replaces all automatic file candidates and ignores `format`; `source` and `type` still apply. Empty means automatic lookup. Must be a valid single Windows filename, without path syntax, device names or trailing dots/spaces; invalid names fail with `INVALID_PARAMS`. */
    filename?: string;
    /**
     * Where to look: the embedded tags, the sidecar files, or both in that order.
     * @default "any"
     */
    source?: "embedded" | "file" | "any";
    /**
     * Keep only synced lyrics (with LRC timestamps) or only unsynced ones.
     * @default "any"
     */
    type?: "synced" | "unsynced" | "any";
    /**
     * Sidecar extension to try; `.lrc` candidates are tried before `.txt` with `any`. Applies to automatic sidecar lookup only; a non-empty `filename` takes precedence.
     * @default "any"
     */
    format?: "lrc" | "txt" | "any";
}

/**
 * Parameters for `lyrics.save`.
 * Save lyrics to a sidecar file, an embedded tag, or both. A file save invalidates the read cache; an embedded save dispatches an asynchronous write and metadata changes invalidate the cache. Without `filename`, verified single-track files use the audio stem; other tracks use `<first artist> - <title>`. Missing tags in the latter case fail that target with `INVALID_PARAMS`. Existing files are overwritten, so use distinct filenames when tracks have the same artist and title. With one target the result describes that write; with several, each outcome is under `results` and `OPERATION_FAILED` means all failed.
 */
export interface LyricsSaveParams {
    /** Track path, checked under `FileWrite`. A `|subsong:N` suffix selects a subsong. The `file` target also checks the lyrics file path under the `MediaWrite` rules for sidecars. */
    path: string;
    /** Lyrics text to save. An empty string fails with `INVALID_PARAMS`; to delete embedded lyrics, use `metadata.removeTag`. */
    lyrics: string;
    /** Where to write: `file` (a sidecar next to the audio file), `embedded` (a tag in the file), or `all` for both; several entries write to each. Any other value fails with `INVALID_PARAMS`. Omitted means `file`. */
    target?: string[];
    /** Exact file name, including any extension, for the `file` target. A non-empty value replaces the derived name and ignores `format`; empty means the default name. The same Windows filename rules and `INVALID_PARAMS` failure as `lyrics.get` apply. */
    filename?: string;
    /**
     * Tag the `embedded` target writes.
     * @default "LYRICS"
     */
    tagName?: string;
    /**
     * Extension for the default sidecar name; ignored when `filename` is non-empty.
     * @default "lrc"
     */
    format?: "lrc" | "txt";
}

/**
 * Parameters for `media.getContainerInfo`.
 * Inspect MP4/QuickTime or Matroska/WebM container metadata without decoding. Unknown fields are omitted; an unrecognized format returns recognized:false. Malformed recognized containers and parser resource limits fail with OPERATION_FAILED, not an empty successful track list. Paths follow getStreamUrl. The result describes the whole container, whatever subsong suffix the path has. foobar2000 plays each chapter of an MP4 or Matroska file as its own subsong, timed from the chapter start; a chapter's subsong field names that subsong. Malformed chapter structures only omit chapters. Requires a trusted HTTP(S) document, but not the media routing runtime interface. QuickTime compressed movie headers (cmov) and reference movies (rmra) are recognized but unsupported and fail with OPERATION_FAILED.
 * @experimental
 */
export interface MediaGetContainerInfoParams {
    /** Local container path; a subsong suffix is stripped before file access. */
    path: string;
}

/**
 * Parameters for `media.getKeyframes`.
 * List the keyframes of a video track in a local MP4 or Matroska file, with what a WebCodecs VideoDecoder needs to decode each one on its own. Read a keyframe's bytes through a getStreamUrl URL with a closed Range; a frame over 2 MiB takes several requests. MP4 times include composition offsets and the edit list's start shift. A Matroska track is located through Cues; a file without Cues is scanned whole, which can take seconds for large files. Over 20000 keyframes are thinned to one per equal share of the duration. The index is cached per file. Paths follow getStreamUrl; requires a trusted HTTP(S) document. A missing track, or one that is not video, fails with NOT_FOUND. Unrecognized containers, fragmented MP4, tracks with several sample descriptions or without a codecs value, and Matroska tracks with content encoding or laced blocks fail with NOT_SUPPORTED. Malformed containers and IO errors fail with OPERATION_FAILED.
 * @experimental
 */
export interface MediaGetKeyframesParams {
    /** Local container path; a subsong suffix is stripped before file access. */
    path: string;
    /** Track id from getContainerInfo; the first video track when omitted. */
    trackId?: string;
}

/**
 * Parameters for `media.getStreamUrl`.
 * Issue a URL for a local media file, usable by the calling document until navigation, file modification or eviction. Use crossorigin="anonymous" on media elements. Requires a trusted HTTP(S) document and WebView2 ICoreWebView2_22; older runtimes return NOT_SUPPORTED. GET supports one byte range. A range with an end returns at most 2 MiB; one without an end can return up to 8 MiB when it continues a slow previous response. GET without Range rejects files larger than 2 MiB with HTTP 416. HEAD returns metadata without a body. Only native local paths, UNC, foobar2000 file:// paths and file-relative:// are accepted. A subsong suffix selects the container, not a chapter timeline. Network and archive protocols fail with INVALID_PARAMS; denied files with PERMISSION_DENIED; missing files with NOT_FOUND. File IO or resource limits fail with OPERATION_FAILED.
 * @experimental
 */
export interface MediaGetStreamUrlParams {
    /** Local container path; a subsong suffix is stripped before file access. */
    path: string;
}

/**
 * Parameters for `media.readSubtitleTrack`.
 * Read one text subtitle track of a local MP4 or Matroska file as a complete subtitle file in its own format, timed on the container timeline like chapter starts. Matroska S_TEXT/UTF8 yields srt; S_TEXT/ASS, S_TEXT/SSA and the older S_ASS and S_SSA yield ass; WebVTT tracks yield vtt with cue text and timing only. MP4 tx3g (mov_text) yields srt. A Matroska track is read by scanning the whole file, which can take seconds for large files; the scan keeps every text track of the file for later calls. Entries that are not valid UTF-8 are skipped. Paths follow getStreamUrl; requires a trusted HTTP(S) document. A missing track, or one that is not a subtitle, fails with NOT_FOUND. Bitmap subtitles, other codecs, and zlib-compressed or encrypted Matroska tracks fail with NOT_SUPPORTED. Malformed containers, text over 16 MiB and IO errors fail with OPERATION_FAILED.
 * @experimental
 */
export interface MediaReadSubtitleTrackParams {
    /** Local container path; a subsong suffix is stripped before file access. */
    path: string;
    /** Track id from getContainerInfo. */
    trackId: string;
}

/**
 * Parameters for `menu.close`.
 * Close the self-drawn menu if one is open; its `menu:dismiss` carries `reason`.
 */
export interface MenuCloseParams {
    /**
     * Reason reported in `menu:dismiss`.
     * @default "api"
     */
    reason?: string;
}

/**
 * Parameters for `menu.getContextMenu`.
 * Get the context menu for the tracks `mode` selects, as a tree.
 */
export interface MenuGetContextMenuParams {
    /**
     * Tracks to build the menu for: `handles` uses `handles`, `playlist` the active playlist, `nowPlaying` the playing track and `selection` the active playlist selection. Any other value, `auto` included, takes the first of `handles`, the playing track, the selection and the active playlist that is available. Given `handles` of which none is usable fail with `INVALID_PARAMS` in every mode, `auto` included, rather than falling back to other tracks; `nowPlaying` with nothing playing and `selection` with nothing selected fail with `NO_ACTIVE_ITEM`.
     * @default "auto"
     */
    mode?: string;
    /**
     * Locale for `displayLabel`: `auto` keeps the host's labels; a `zh` or `en` tag translates common labels.
     * @default "auto"
     */
    locale?: string;
    /**
     * `false` turns the label translation off.
     * @default true
     */
    i18n?: boolean;
    /**
     * Add command counts to submenus.
     * @default true
     */
    withAvailability?: boolean;
    /** Tracks for `mode: "handles"` and `auto`: each a path, optionally ending in `|subsong:N`, or an object `{ path, subsong }`. Paths the security policy refuses and entries of other types are skipped. Each path is checked on disk, so prefer `selection`, `playlist` or `nowPlaying` for tracks the host already lists. */
    handles?: JsonValue[];
}

/**
 * Parameters for `menu.getMainMenu`.
 * Get the main menu as a tree. The host builds it from its menu tree, falls back to the Win32 menus (`source: "v1-hmenu"`), and as a last resort returns a flat command list (`fallback: "flat-mainmenu-commands"`). A source that cannot build a tree permits fallback; unreadable state in a built tree fails with `OPERATION_FAILED` instead of returning guessed availability. Root filtering keeps full command paths. Addressability is independent of enabled.
 */
export interface MenuGetMainMenuParams {
    /**
     * Label or slash-separated path of a submenu to return instead of the whole menu. When nothing matches, the whole menu is returned with `rootMatched: false`.
     * @default ""
     */
    root?: string;
    /**
     * Locale for `displayLabel`: `auto` keeps the host's labels; a `zh` or `en` tag translates common labels.
     * @default "auto"
     */
    locale?: string;
    /**
     * `false` turns the label translation off.
     * @default true
     */
    i18n?: boolean;
    /**
     * Add command counts to submenus.
     * @default true
     */
    withAvailability?: boolean;
}

/**
 * Parameters for `menu.runContextCommand`.
 * Run a context-menu command on the playing track, or on the active playlist selection when nothing is playing; fails with `NO_ACTIVE_ITEM` when there is neither. A name that matches no command fails with `MENU_COMMAND_NOT_FOUND`, a GUID that no command owns with `NOT_FOUND`. The call answers when the command returns: one that shows a modal dialog answers only after the dialog closes.
 */
export interface MenuRunContextCommandParams {
    /** The command: a GUID or a command name. */
    command: string;
    /** GUID of a dynamic child such as a rating value or a converter preset; without it the owning container is targeted, which does nothing. Empty is the same as absent. */
    subGuid?: string;
}

/**
 * Parameters for `menu.runContextCommandById`.
 * Run the context-menu item whose `commandId` a `menu.getContextMenu` call reported. The menu is rebuilt from `mode` and `handles`, so pass the `handles` that call used and the `mode` it reported, not `auto` again. An id is a position in the rebuilt menu, not a name: an id past its end fails with `NOT_FOUND`, but when the tracks, the selection, the playing track or the installed components changed since, the same id can run another item without failing. Pass `expectPath` and `expectTarget` together to rule that out: the host then runs the item only when the rebuilt menu matches what that call reported, and otherwise fails without running anything, with `details.reason` set: `NOT_FOUND` (`targetChanged`, `commandChanged`), `MENU_MATCH_AMBIGUOUS` (`ambiguousPath`), `MENU_ITEM_DISABLED` (`disabled`), or `NOT_SUPPORTED` (`unsupportedTargetMode`) for `mode: "playlist"`. Reopen the menu after such a failure. The call answers when the command returns: one that shows a modal dialog answers only after the dialog closes.
 */
export interface MenuRunContextCommandByIdParams {
    /** The `commandId` of a context-menu node. */
    id: number;
    /**
     * The `mode` the menu was built with; see `menu.getContextMenu`.
     * @default "auto"
     */
    mode?: string;
    /** The `handles` the menu was built with; see `menu.getContextMenu`. */
    handles?: JsonValue[];
    /** The node's `path` as `menu.getContextMenu` reported it. Give it with `expectTarget`: the item at `id` must have this path, and no other node may share it. */
    expectPath?: string;
    /** The `targetKey` that `menu.getContextMenu` reported. Give it with `expectPath`: the tracks resolved now must give the same key. */
    expectTarget?: string;
}

/**
 * Parameters for `menu.runMainMenuCommand`.
 * Run a main-menu command addressed by GUID, leaf name or slash-separated path. A disabled command fails with `MENU_ITEM_DISABLED`. Paths match every ancestor; a wrong prefix never falls back to a leaf name. Ambiguous identities fail with `MENU_MATCH_AMBIGUOUS` and `details.candidates`; a missing name/path is `MENU_COMMAND_NOT_FOUND`, a missing GUID is `NOT_FOUND`. Addressing a dynamic leaf by GUID requires both GUIDs. Unreadable state fails with `OPERATION_FAILED`. The call answers when the command returns: one that shows a modal dialog, such as renaming a playlist, answers only after the dialog closes.
 */
export interface MenuRunMainMenuCommandParams {
    /** The command: a GUID such as `{11213A01-...}`, a leaf name, or a slash-separated path. Prefer the GUID, the one form that does not depend on the host's language. */
    command: string;
    /** GUID of a dynamic child of the command; only with the GUID form. Empty is the same as absent. */
    subGuid?: string;
}

/**
 * Parameters for `menu.show`.
 * Show a self-drawn menu. The choice arrives as `menu:select` and a dismissal as `menu:dismiss`; changing a rating, slider or segmented row reports `menu:valueChanged` and leaves the menu open. The tray-only `keepOpen` option does not apply to `menu.show` or the SDK's `menu.popup`. Too many rows, too deep nesting, too many segments or too much style text fail with `INVALID_PARAMS` and `details`.
 */
export interface MenuShowParams {
    /** Rows as described by the SDK's `MenuPopupItem`. On a normal row, `shortcut` displays a text hint to the right of the label without registering a key binding. A row icon over 32 KiB is dropped. */
    items?: JsonValue[];
    /** Screen x of the anchor in physical pixels; absent or negative uses the mouse pointer. */
    x?: number;
    /** Screen y of the anchor in physical pixels; absent or negative uses the mouse pointer. */
    y?: number;
    /** `contentSized` draws each panel in a window sized to its content; any other value uses one full-screen overlay window. */
    windowModel?: string;
    /**
     * Preferred side for all submenus. Each submenu opens on the other side if it does not fit. `auto` lets the host choose.
     * @default "auto"
     */
    submenuSide?: "auto" | "left" | "right";
    /** Style sheet applied to the menu on top of the built-in styles, at most 256 KiB. */
    css?: string;
    /** Replace the built-in styles with `css` instead of adding to them. */
    cssReplace?: boolean;
    /** Window backdrop: `acrylic` (the default), `mica`, `mica-alt` or `none`. Other values keep the default. */
    backdrop?: string;
    /** Dark tint for the backdrop; the default is `true`. */
    backdropDarkMode?: boolean;
    /** Length of the closing animation in milliseconds, clamped to 0–1000; the default `0` closes at once. */
    closeAnimationMs?: number;
}

/**
 * Parameters for `menu.showNativePopup`.
 * Show the host's native context menu at the mouse pointer for the tracks `mode` selects. The menu opens just after the call returns.
 */
export interface MenuShowNativePopupParams {
    /**
     * Tracks to build the menu for; see `menu.getContextMenu`.
     * @default "auto"
     */
    mode?: string;
    /** Tracks for `mode: "handles"` and `auto`; see `menu.getContextMenu`. */
    handles?: JsonValue[];
    /** Accepted for compatibility and ignored: the menu always opens at the mouse pointer. */
    x?: number;
    /** Accepted for compatibility and ignored: the menu always opens at the mouse pointer. */
    y?: number;
}

/**
 * Parameters for `metadata.cancelProbe`.
 * Stop a probe started by `metadata.probeBatchAsync`. An accepted cancellation interrupts the current read. The host reports the results already counted, then sends `metadata:probeComplete` with `cancelled: true`. Once the final path has been counted, cancellation returns `cancelled: false` even if the completion event has not arrived yet.
 */
export interface MetadataCancelProbeParams {
    /** Id from the `metadata.probeBatchAsync` receipt. */
    operationId: string;
}

/**
 * Parameters for `metadata.embedArtwork`.
 * Write a picture into a track's tags, into an image file next to it, or both. With one target the result describes that write; with both, each target's outcome is reported under `results` and the call fails with `OPERATION_FAILED` only when both failed.
 */
export interface MetadataEmbedArtworkParams {
    /** Track path; a `|subsong:N` suffix is dropped, so every track of a CUE sheet or a multi-track file shares one image. The `embedded` target writes into the file, which needs a format the album art editor supports. The track path requires `FileWrite`. The `file` target also checks the image path under the `MediaWrite` rules for sidecars. */
    path: string;
    /** The image as plain Base64, without a Data URL header or a `base64:` marker. Characters outside the Base64 alphabet are skipped and decoding stops at the first `=`; input that decodes to no bytes fails with `INVALID_PARAMS`. */
    imageData: string;
    /**
     * Picture type.
     * @default "front"
     */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
    /** Where to write: `embedded` (into the file's tags), `file` (an image next to the audio file, named after `type`, `cover` for the front picture, with the extension read from the image bytes), or `all` for both; several entries write to each. Omitted, it writes `embedded`. Any other value fails with `INVALID_PARAMS`. */
    target?: string[];
    /** File name for the `file` target, used as it is instead of the derived one (no extension is added); must be a plain name without separators, `:` or traversal. */
    filename?: string;
}

/**
 * Parameters for `metadata.probeBatchAsync`.
 * Start a cancellable probe on a worker thread and return a receipt immediately. Results arrive in batches on `metadata:probeProgress`, followed by one `metadata:probeComplete`. Each result identifies the cache or disk as its source. Failures are classified as `not-found`, `unsupported-format` or `read-error`. Values and field names use the same UTF-8 handling as `metadata.read`.
 */
export interface MetadataProbeBatchAsyncParams {
    /** Paths to probe, reported one result each, in this order. A `|subsong:N` suffix selects a subsong; the `#N` spelling is not recognized, since it would split a file name that ends in `#<digits>`. Every path is checked before anything starts; one refused path fails the whole call with `PERMISSION_DENIED` and no `operationId`. */
    paths: string[];
    /**
     * Attach the flat fields, as in `metadata.readByPath` without `path` and without the `TRACKNUMBER` taken from the file name, to each successful result; `false` reports technical info only.
     * @default true
     */
    includeTags?: boolean;
}

/**
 * Parameters for `metadata.read`.
 * Read the tags and technical info of one track. The host reads its cached info and falls back to reading the file when that info cannot be had or has no title tag; a track that cannot be opened or read fails with `OPERATION_FAILED`. Invalid UTF-8 in values is replaced with U+FFFD; fields whose names are invalid UTF-8 are omitted, without changing the file.
 */
export interface MetadataReadParams {
    /** Track path; a `|subsong:N` suffix or a trailing `#N` selects a subsong. */
    path: string;
    /**
     * Subsong index that wins over a suffix in `path`; negative values are ignored.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * Parameters for `metadata.readBatch`.
 * Read the flat fields of several tracks, one row per path. A path that cannot be read gets a row with its own error and does not fail the call. The reads run on the main thread; prefer `metadata.probeBatchAsync` for many files. UTF-8 handling is the same as `metadata.read`.
 */
export interface MetadataReadBatchParams {
    /** Track paths, each resolved on its own; a `|subsong:N` suffix or a trailing `#N` selects a subsong, and there is no batch-wide `cueIndex`. An empty list is an empty success. */
    paths: string[];
}

/**
 * Parameters for `metadata.readByPath`.
 * Read one track as a flat object: every tag and technical-info field becomes a top-level key under its upper-case name, beside `path`. The track is read the same way as by `metadata.read`, with the same failures and UTF-8 handling. Only ASCII letters in names are upper-cased.
 */
export interface MetadataReadByPathParams {
    /** Track path; a `|subsong:N` suffix or a trailing `#N` selects a subsong. */
    path: string;
    /**
     * Subsong index that wins over a suffix in `path`; negative values are ignored.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * Parameters for `metadata.readRaw`.
 * Read the tags and technical info of one track straight from the file, bypassing the host's cache; the result is that of `metadata.read` plus `source`. A file that cannot be read fails with `OPERATION_FAILED`.
 */
export interface MetadataReadRawParams {
    /** Track path; a `|subsong:N` suffix or a trailing `#N` selects a subsong. */
    path: string;
    /**
     * Subsong index that wins over a suffix in `path`; negative values are ignored.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * Parameters for `metadata.removeEmbeddedArt`.
 * Remove embedded pictures from a file: one type, or every picture when `type` is omitted or `removeAll` is set. A format the album art editor does not support fails with `NOT_SUPPORTED`.
 */
export interface MetadataRemoveEmbeddedArtParams {
    /** Track path; a `|subsong:N` suffix is dropped. The file needs a format the album art editor supports. */
    path: string;
    /** Picture type to remove; omitted, every picture is removed. */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
    /**
     * Remove every picture whatever `type` says.
     * @default false
     */
    removeAll?: boolean;
}

/**
 * Parameters for `metadata.removeField`.
 * Same as `metadata.removeTag`, under the name older callers use; its completion event says `removeTag` as well.
 */
export interface MetadataRemoveFieldParams {
    /** Track path; a `|subsong:N` suffix or a trailing `#N` selects a subsong. */
    path: string;
    /** Tag names to remove; they are upper-cased. An empty list removes nothing and succeeds without dispatching. */
    tags: string[];
    /**
     * Subsong index that wins over a suffix in `path`; negative values are ignored.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * Parameters for `metadata.removeTag`.
 * Queue the removal of tags from one track and return at once. The outcome arrives as `metadata:writeComplete` with `operation: "removeTag"`, broadcast to every window. A WAV file that would hold non-ASCII tag text after the removal is refused as in `metadata.write`.
 */
export interface MetadataRemoveTagParams {
    /** Track path; a `|subsong:N` suffix or a trailing `#N` selects a subsong. */
    path: string;
    /** Tag names to remove; they are upper-cased. An empty list removes nothing and succeeds without dispatching. */
    tags: string[];
    /**
     * Subsong index that wins over a suffix in `path`; negative values are ignored.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * Parameters for `metadata.setBrowseInfo`.
 * Set fields of tracks that do not come from their files, such as the title and artist of a stream that a web service lists. foobar2000 keeps them as browse info, apart from the files' own tags, and across restarts. Title formatting, foobar2000's views, other components and the track rows of host methods such as `queue.get` use them for fields the tags leave empty; tags read when a file is opened do not replace them. `library.*` methods and `metadata.read` report the files' own tags only. Setting a track again replaces all of its fields and its `artworkUrl`. The information belongs to the exact path, so a URL that changes has to be set again. Each call refreshes the foobar2000 views that show the tracks, so pass all tracks in one call. To show a stream's title and artist in Windows media controls, call this method before playback starts. The controls do not reflect later changes to these fields.
 */
export interface MetadataSetBrowseInfoParams {
    /** Tracks and their fields. */
    tracks: BrowseInfoEntry[];
}

/**
 * Parameters for `metadata.write`.
 * Queue a tag write to one track and return at once. foobar2000 writes the file in the background and reports the outcome as `metadata:writeComplete`, broadcast to every window. A request that leaves nothing to write succeeds without dispatching. A WAV file that would hold non-ASCII tag text after the write is refused with `NOT_SUPPORTED` (`details.reason` is `wavInfoNonAscii`) and left untouched, because foobar2000 stores WAV tag text as ASCII in the RIFF INFO chunk and turns every other character into `?`.
 */
export interface MetadataWriteParams {
    /** Track path, checked under the same `FileWrite` rules as `file.write`. A `|subsong:N` suffix or a trailing `#N` selects a subsong. */
    path: string;
    /** Tags to change, keyed by name. Names are upper-cased, so keys that differ only in case name the same tag. `null`, an empty string or an empty array removes the tag. A non-empty string array replaces all values of the tag, preserving order, duplicates and whitespace without splitting commas or semicolons. Every array element must be a non-empty string without NUL; an invalid element fails this track with `INVALID_PARAMS` before any of its tags are queued, with the tag name and zero-based element index in the error. A scalar string is written as it is; an integer or a fraction is written as its decimal text (`2.5` becomes `2.500000`). Boolean and object values are ignored. File formats and tag writers may limit multivalue support; the completion event reports the final write result. */
    tags: Record<string, JsonValue>;
    /**
     * Subsong index that wins over a suffix in `path`; negative values are ignored.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * Parameters for `metadata.writeBatch`.
 * Submit tag writes once every path passes `FileWrite`. A refused path stops the entire batch with `PERMISSION_DENIED` before any writes are queued. After validation, an entry that fails to queue does not stop other entries. The call then returns `OPERATION_FAILED` with `successCount`, `failCount` and `errors`. Entries with nothing to write count as successes. Only dispatched writes produce a `metadata:writeComplete` event, and a missing file can still count as dispatched.
 */
export interface MetadataWriteBatchParams {
    /** Writes to queue, one per entry, in this order. An entry that is not an object, holds a member other than `path`, `tags` and `cueIndex`, or has no string `path` fails the call with `INVALID_PARAMS`. Every path is checked before anything starts; one refused path, an empty string included, fails the whole call with `PERMISSION_DENIED`. An empty list is an empty success. */
    items: MetadataWriteBatchItem[];
}

/**
 * Parameters for `misc.exit`.
 * Ask foobar2000 to exit.
 */
export type MiscExitParams = Record<string, never>;

/**
 * Parameters for `misc.getComponentPath`.
 * Report the directory the component DLL was loaded from.
 */
export type MiscGetComponentPathParams = Record<string, never>;

/**
 * Parameters for `misc.getFoobarPath`.
 * Report the foobar2000 installation directory.
 */
export type MiscGetFoobarPathParams = Record<string, never>;

/**
 * Parameters for `misc.getProfilePath`.
 * Report the foobar2000 profile directory, where configuration and components live.
 */
export type MiscGetProfilePathParams = Record<string, never>;

/**
 * Parameters for `misc.restart`.
 * Ask foobar2000 to restart.
 */
export type MiscRestartParams = Record<string, never>;

/**
 * Parameters for `misc.showConsole`.
 * Open the foobar2000 console window.
 */
export type MiscShowConsoleParams = Record<string, never>;

/**
 * Parameters for `misc.showLibrarySearch`.
 * Open the media library search window, optionally with a query filled in.
 */
export interface MiscShowLibrarySearchParams {
    /**
     * Query filled into the search box; empty opens a blank search.
     * @default ""
     */
    query?: string;
}

/**
 * Parameters for `misc.showPopupMessage`.
 * Show a foobar2000 popup message dialog. The call returns when the dialog is shown, not when it is closed.
 */
export interface MiscShowPopupMessageParams {
    /** Body text of the dialog. */
    message: string;
    /**
     * Title bar text.
     * @default "Message"
     */
    title?: string;
}

/**
 * Parameters for `misc.showPreferences`.
 * Open foobar2000 Preferences, optionally at a registered page or branch.
 */
export interface MiscShowPreferencesParams {
    /** Page or branch GUID in braces, as returned by `config.getPreferencesPages`. Omit it to run the standard Preferences command. */
    guid?: string;
}

/**
 * Parameters for `output.getDevices`.
 * List the devices of every output module.
 */
export type OutputGetDevicesParams = Record<string, never>;

/**
 * Parameters for `output.getEntries`.
 * List the output modules (foobar2000's output entries) with their capability flags.
 */
export type OutputGetEntriesParams = Record<string, never>;

/**
 * Parameters for `output.getSettings`.
 * Report the display names of the output modules. Informational only: the output settings are edited in foobar2000 Preferences, and `config.setOutputDevice` switches the device.
 */
export type OutputGetSettingsParams = Record<string, never>;

/**
 * Parameters for `panel.getColours`.
 * Report the current colours of the host that holds the calling panel. On a standalone window the call fails with `NOT_FOUND`. `ui:coloursChanged` carries the same data when the colours change.
 */
export type PanelGetColoursParams = Record<string, never>;

/**
 * Parameters for `panel.getConfig`.
 * Report the configuration of the calling panel. A panel configuration exists only for a DUI element or a CUI panel; on a standalone window the call fails.
 */
export type PanelGetConfigParams = Record<string, never>;

/**
 * Parameters for `panel.setConfig`.
 * Change the calling panel's configuration. Only the keys below can be set from a page; omitted keys keep their value. The other fields change only through the panel's dialog. The change is saved with the panel's configuration, as a change made in the dialog is.
 */
export interface PanelSetConfigParams {
    /** Display name of the panel. */
    panelName?: string;
    /** Whether the panel renders with a transparent background. */
    transparentBackground?: boolean;
    /** Whether a click gives the panel keyboard focus. */
    grabFocus?: boolean;
    /** Whether files can be dropped onto the panel. */
    enableDragDrop?: boolean;
}

/**
 * Parameters for `playback.getCurrentTrack`.
 * Report the track now loaded, playing or paused. Always succeeds; `found` says whether there is one.
 */
export type PlaybackGetCurrentTrackParams = Record<string, never>;

/**
 * Parameters for `playback.getCurrentTrackIndex`.
 * Locate the playing track in its playlist. Known only when playback started from a playlist item; a track played from elsewhere has no location even while a playing playlist exists. The location is also lost once the playing row is removed from the playlist it started from, the playlist included, while the track keeps playing; and there is none while stopped.
 */
export interface PlaybackGetCurrentTrackIndexParams {
    /**
     * `true` adds the track row at that location.
     * @default false
     */
    includeTrackInfo?: boolean;
}

/**
 * Parameters for `playback.getPlaybackOrder`.
 * Report the active playback order as its index and its name.
 */
export type PlaybackGetPlaybackOrderParams = Record<string, never>;

/**
 * Parameters for `playback.getPlayingPlaylist`.
 * Report the playlist playback was last started from. foobar2000 keeps the pointer after playback stops, so a stopped instance that has played before still reports one.
 */
export type PlaybackGetPlayingPlaylistParams = Record<string, never>;

/**
 * Parameters for `playback.getPosition`.
 * Report the playback position together with the length and identity of the track it is in. Everything is zero or empty when nothing is playing.
 */
export type PlaybackGetPositionParams = Record<string, never>;

/**
 * Parameters for `playback.getState`.
 * Report the transport state and what the current track allows.
 */
export type PlaybackGetStateParams = Record<string, never>;

/**
 * Parameters for `playback.getStopAfterCurrent`.
 * Report whether playback stops after the current track.
 */
export type PlaybackGetStopAfterCurrentParams = Record<string, never>;

/**
 * Parameters for `playback.getVolume`.
 * Report the output volume on both scales the host uses, and whether it is muted.
 */
export type PlaybackGetVolumeParams = Record<string, never>;

/**
 * Parameters for `playback.mute`.
 * Mute or unmute; calls requesting the active state are ignored. Unmuting restores the volume from before muting.
 */
export interface PlaybackMuteParams {
    /**
     * `true` to mute, `false` to unmute.
     * @default true
     */
    muted?: boolean;
}

/**
 * Parameters for `playback.next`.
 * Skip to the next track under the current playback order.
 */
export type PlaybackNextParams = Record<string, never>;

/**
 * Parameters for `playback.pause`.
 * Pause playback. No-op when stopped.
 */
export type PlaybackPauseParams = Record<string, never>;

/**
 * Parameters for `playback.play`.
 * Start playback, or resume when paused.
 */
export type PlaybackPlayParams = Record<string, never>;

/**
 * Parameters for `playback.playOrPause`.
 * The same as `playPause`.
 */
export type PlaybackPlayOrPauseParams = Record<string, never>;

/**
 * Parameters for `playback.playPath`.
 * Append one file to the active playlist and play it; a playlist is created when there is none. A `|subsong:N` suffix selects a subsong of the file. When the active playlist blocks adding tracks, as `playlist.getLockInfo` reports, or its lock refuses them, the call fails with `LOCKED`, and nothing is added or played. A path the media-root check refuses fails with `PERMISSION_DENIED`; one foobar2000 resolves to nothing fails with `NOT_FOUND`, the failure carrying `path` and `subsong`.
 */
export interface PlaybackPlayPathParams {
    /** File path, optionally with a `|subsong:N` suffix. */
    path: string;
}

/**
 * Parameters for `playback.playPaths`.
 * Add several files to the active playlist and start playing one of them. Entries that are not strings or fail the media-root check are dropped and counted in `skippedPaths`, which only a successful call reports; when every entry is dropped the call fails with `INVALID_PARAMS`. Each remaining path becomes a track as written: folders and playlist files are not expanded and the file is not opened, so a missing file is added too. When no track can be made the call fails with `NOT_FOUND`. When the active playlist blocks the change, as `playlist.getLockInfo` reports (adding tracks, and with `replace` removing them too), the call fails with `LOCKED` and nothing is cleared, added or played. A lock that refuses the clear or the tracks also fails the call with `LOCKED`, and nothing is played.
 */
export interface PlaybackPlayPathsParams {
    /** File paths, each optionally with a `|subsong:N` suffix. */
    paths: string[];
    /**
     * Which of the added tracks to start with, counted among the tracks that resolved; a value past the end starts the first.
     * @default 0
     */
    startIndex?: number;
    /**
     * `true` clears the active playlist before adding; `false` appends.
     * @default false
     */
    replace?: boolean;
}

/**
 * Parameters for `playback.playPause`.
 * Toggle between playing and paused; starts playback when stopped. Reports the state that results.
 */
export type PlaybackPlayPauseParams = Record<string, never>;

/**
 * Parameters for `playback.previous`.
 * Skip to the previous track under the current playback order.
 */
export type PlaybackPreviousParams = Record<string, never>;

/**
 * Parameters for `playback.random`.
 * Start a random track of the active playlist.
 */
export type PlaybackRandomParams = Record<string, never>;

/**
 * Parameters for `playback.setPlaybackOrder`.
 * Select a playback order by index or by name; exactly one of the two must be given. Reports the order in effect afterwards.
 */
export interface PlaybackSetPlaybackOrderParams {
    /** Order by index, `0` to `6` in the order of `PlaybackOrderName`. */
    order?: number;
    /** Order by name. */
    name?: "default" | "repeat-playlist" | "repeat-track" | "random" | "shuffle-tracks" | "shuffle-albums" | "shuffle-folders";
}

/**
 * Parameters for `playback.setPosition`.
 * Seek within the current track (playing or paused). Target position is clamped to the track boundary: negative values seek to the beginning, values exceeding duration clamp just before the end to prevent track advance; tracks of unknown length have no upper clamp. Fails with `NO_ACTIVE_ITEM` with nothing playing, or `NOT_SUPPORTED` for a track that cannot seek, such as most streams.
 */
export interface PlaybackSetPositionParams {
    /** Target position in seconds. */
    position: number;
}

/**
 * Parameters for `playback.setStopAfterCurrent`.
 * Arm or disarm stopping after the current track.
 */
export interface PlaybackSetStopAfterCurrentParams {
    /** `true` to stop after the current track. */
    enabled: boolean;
}

/**
 * Parameters for `playback.setVolume`.
 * Set output volume as a percentage. Valid range is 0..100 with automatic clamping; `0` mutes.
 */
export interface PlaybackSetVolumeParams {
    /** Output volume percentage; valid range 0..100 with automatic clamping. */
    volume: number;
}

/**
 * Parameters for `playback.stop`.
 * Stop playback.
 */
export type PlaybackStopParams = Record<string, never>;

/**
 * Parameters for `playback.toggleMute`.
 * Flip the mute state and report the new one.
 */
export type PlaybackToggleMuteParams = Record<string, never>;

/**
 * Parameters for `playback.toggleStopAfterCurrent`.
 * Flip the stop-after-current flag and report the new value.
 */
export type PlaybackToggleStopAfterCurrentParams = Record<string, never>;

/**
 * Parameters for `playback.volumeDown`.
 * Lower the volume by one of the host's steps: one decibel, landing on a whole decibel.
 */
export type PlaybackVolumeDownParams = Record<string, never>;

/**
 * Parameters for `playback.volumeUp`.
 * Raise the volume by one of the host's steps: one decibel, landing on a whole decibel.
 */
export type PlaybackVolumeUpParams = Record<string, never>;

/**
 * Parameters for `playcount.get`.
 * Read the foo_playcount statistics of tracks. Without foo_playcount installed the counts read as zero and the dates are absent.
 */
export interface PlaycountGetParams {
    /** Track paths; a `|subsong:N` suffix selects a CUE subsong. A suffix whose index cannot be read, such as `|subsong:abc`, is dropped and the path means the first track. */
    paths: string[];
}

/**
 * Parameters for `playcount.getBatch`.
 * Same as `playcount.get`, under the name batch callers expect.
 */
export interface PlaycountGetBatchParams {
    /** Track paths; a `|subsong:N` suffix selects a CUE subsong. A suffix whose index cannot be read, such as `|subsong:abc`, is dropped and the path means the first track. */
    paths: string[];
}

/**
 * Parameters for `playcount.getStats`.
 * Summarise play counts and ratings over the whole media library.
 */
export type PlaycountGetStatsParams = Record<string, never>;

/**
 * Parameters for `playcount.set`.
 * Placeholder: foo_playcount offers no way to change statistics, so this always fails with `NOT_SUPPORTED`. Change ratings with `rating.set`.
 */
export interface PlaycountSetParams {
    /** Path of the track. */
    path: string;
}

/**
 * Parameters for `playlist.addHandles`.
 * Append tracks to a playlist, saving an undo point first. `handles` takes the same entries as `playlist.insertTracks`; when none is usable the call fails with `NOT_FOUND`. Fails with `LOCKED` when the playlist blocks adding tracks, as `playlist.getLockInfo` reports, or its lock refuses the change.
 */
export interface PlaylistAddHandlesParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Tracks to append: each a path with an optional `|subsong:N` suffix, or `{ path, subsong }`. */
    handles: JsonValue[];
    /**
     * Clear the playlist's previous selection once the tracks are inserted.
     * @default false
     */
    clearSelection?: boolean;
    /**
     * Select the inserted rows.
     * @default false
     */
    selectInserted?: boolean;
    /**
     * Focus the first inserted row, without activating the playlist or starting playback.
     * @default false
     */
    focusInserted?: boolean;
}

/**
 * Parameters for `playlist.addPaths`.
 * Append files, folders or URLs to a playlist, saving an undo point first. foobar2000 resolves the batch as its own Add Files does: folders and playlist files are expanded, duplicates are dropped and the rows are sorted by the user's incoming-item order, so they do not keep the given order (`playlist.addPathsSequential` does). Entries longer than 2048 characters, and entries that resolve to nothing, are counted in `invalidCount`. When nothing is added the call fails with `NOT_FOUND`. Fails with `LOCKED` when the playlist blocks adding tracks, as `playlist.getLockInfo` reports, or its lock refuses the change. foobar2000 can show a progress dialog while it resolves the paths, and the playlist is looked up again afterwards: moved meanwhile, the tracks still go into it and `playlist` in the result is its new index; removed meanwhile, the call fails with `OPERATION_FAILED`.
 */
export interface PlaylistAddPathsParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Files, folders or URLs; a `|subsong:N` suffix selects a subsong. */
    paths: string[];
}

/**
 * Parameters for `playlist.addPathsAsync`.
 * Append stream URLs and `|subsong:N` tracks first, then files and folder contents in input order, including duplicates. foobar2000 reads chapters and subsongs as in Add Files and honors “Present chapters/subsongs as separate playlist items” (foobar2000 2.26+). The call returns a receipt after insertion. Playlist files (`.pls`, `.m3u`, `.cue`, etc.) expand in the background. Match `playlist:addComplete` by `operationId`. Fails with `LOCKED` if the playlist blocks additions or `INVALID_PARAMS` if no path qualifies.
 */
export interface PlaylistAddPathsAsyncParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Files, folders, URLs or playlist files; a `|subsong:N` suffix selects a subsong. */
    paths: string[];
}

/**
 * Parameters for `playlist.addPathsSequential`.
 * Append paths to a playlist in the given order, saving an undo point first; a path that expands to several tracks (a folder, a cue sheet) keeps its place. Entries longer than 2048 characters, and entries that resolve to nothing, are skipped. Fails with `LOCKED` when the playlist blocks adding tracks, as `playlist.getLockInfo` reports, or its lock refuses the change. A playlist moved or removed while the paths are resolved is handled as in `playlist.addPaths`.
 */
export interface PlaylistAddPathsSequentialParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Files, folders or URLs, in the order to add them; a `|subsong:N` suffix selects a subsong. */
    paths: string[];
}

/**
 * Parameters for `playlist.clear`.
 * Remove every track from a playlist, saving an undo point first. Fails with `LOCKED` when the playlist blocks removing tracks, as `playlist.getLockInfo` reports, or its lock refuses the change; tracks left behind for another reason fail with `OPERATION_FAILED`, the failure carrying the same fields as a success.
 */
export interface PlaylistClearParams {
    /** Index of the playlist to empty; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.convertToAutoplaylist`.
 * Turn an existing playlist into an autoplaylist; its tracks are replaced by the query results. Fails with `OPERATION_FAILED` when foobar2000 refuses, for instance because the playlist is already an autoplaylist. A query that foobar2000 cannot parse empties the playlist, and the call still succeeds.
 */
export interface PlaylistConvertToAutoplaylistParams {
    /** Index of the playlist to convert; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Library query that selects the tracks, in foobar2000's query syntax. */
    query: string;
    /**
     * Title Formatting pattern to sort the results by. When set, it overrides a `SORT BY` clause in `query`. When empty, the results follow that clause, or library order if there is none. For descending order, write `SORT DESCENDING BY <pattern>` in `query` and leave this empty.
     * @default ""
     */
    sort?: string;
    /**
     * Keep the playlist sorted by `sort`: when set, the user cannot reorder its tracks.
     * @default false
     */
    keepSorted?: boolean;
}

/**
 * Parameters for `playlist.create`.
 * Create an empty playlist. Fails with `OPERATION_FAILED` when foobar2000 refuses to create one.
 */
export interface PlaylistCreateParams {
    /** If omitted, the host tries `New Playlist`, `New Playlist (2)`, `New Playlist (3)` and so on until it finds an unused name, ignoring case. You can pass an empty string or reuse a name. */
    name?: string;
    /** Where to insert it in the playlist list; omitted, at the end. */
    position?: number;
}

/**
 * Parameters for `playlist.createAutoplaylist`.
 * Create a playlist that foobar2000 fills from a library query and keeps up to date. An autoplaylist foobar2000 refuses to set up fails with `OPERATION_FAILED`, and the new playlist is removed again. A query that foobar2000 cannot parse gives an empty playlist, and the call still succeeds.
 */
export interface PlaylistCreateAutoplaylistParams {
    /** If omitted, the host tries `New Autoplaylist`, `New Autoplaylist (2)`, `New Autoplaylist (3)` and so on until it finds an unused name, ignoring case. You can pass an empty string or reuse a name. */
    name?: string;
    /** Library query that selects the tracks, in foobar2000's query syntax. */
    query: string;
    /**
     * Title Formatting pattern to sort the results by. When set, it overrides a `SORT BY` clause in `query`. When empty, the results follow that clause, or library order if there is none. For descending order, write `SORT DESCENDING BY <pattern>` in `query` and leave this empty.
     * @default ""
     */
    sort?: string;
    /**
     * Keep the playlist sorted by `sort`: when set, the user cannot reorder its tracks.
     * @default false
     */
    keepSorted?: boolean;
}

/**
 * Parameters for `playlist.createManagedAutoplaylist`.
 * Create an autoplaylist whose query and sorting are managed by this component. Requires foo_ui_webview2 to remain installed. Invalid configuration is rejected before creating the playlist. Success reports the configuration snapshot, not completed track rebuilding or disk persistence.
 */
export interface PlaylistCreateManagedAutoplaylistParams {
    /** If omitted, the host tries `New Autoplaylist`, `New Autoplaylist (2)`, `New Autoplaylist (3)` and so on until it finds an unused name, ignoring case. You can pass an empty string or reuse a name. Names are limited to 65536 UTF-8 bytes and cannot contain NUL. */
    name?: string;
    /** foobar2000 library query, at most 65536 UTF-8 bytes. Blank text and NUL are rejected. */
    query: string;
    /**
     * Independent Title Formatting sort. Empty uses the query's sorting or the host default. A nonempty value conflicts with explicit SORT BY in the query. At most 65536 UTF-8 bytes, without NUL.
     * @default ""
     */
    sort?: string;
    /**
     * Keep tracks sorted and prevent manual reordering.
     * @default false
     */
    keepSorted?: boolean;
}

/**
 * Parameters for `playlist.deselectAll`.
 * Clear the selection of a playlist.
 */
export interface PlaylistDeselectAllParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.duplicate`.
 * Copy a playlist, tracks included, into a new playlist placed right after it.
 */
export interface PlaylistDuplicateParams {
    /** Index of the playlist to copy; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Name of the copy; omitted or empty, the original name followed by ` (Copy)`. */
    name?: string;
}

/**
 * Parameters for `playlist.focusTrack`.
 * Move the focus of a playlist; the same operation as `playlist.setFocusedTrack` under its older name.
 */
export interface PlaylistFocusTrackParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Row to focus; omitted or negative, the playlist loses its focus. */
    index?: number;
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `playlist.getActive`.
 * Describe the active playlist, the one the user is looking at. `found` is `false` when there is none, and the other fields are then absent.
 */
export type PlaylistGetActiveParams = Record<string, never>;

/**
 * Parameters for `playlist.getAll`.
 * List every playlist in playlist order.
 */
export type PlaylistGetAllParams = Record<string, never>;

/**
 * Parameters for `playlist.getAutoplaylistConfig`.
 * Read the configuration of an autoplaylist managed by this component. Specify exactly one target. Ordinary playlists and playlists from other providers fail with `NOT_SUPPORTED` (with `details.reason`).
 */
export interface PlaylistGetAutoplaylistConfigParams {
    /** Playlist index; required unless playlistGuid is given. No active-playlist default. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getAutoplaylistInfo`.
 * Describe a playlist's autoplaylist status and native editor availability without opening UI. If the editor probe fails, the call returns `OPERATION_FAILED`. An unknown capability is a valid result.
 */
export interface PlaylistGetAutoplaylistInfoParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getAutoplaylistQuery`.
 * Describe a playlist's autoplaylist status without editor capability fields, and read the query and sort of a list driven by foobar2000's built-in query/sort client. The read does not open UI or change the list; it reflects the client's current state on every call. Lists of any other provider (third-party, managed by this component, lock-only) and lists whose configuration cannot be decoded return `null` for both, with `note` saying which; `getAutoplaylistConfig` reads the managed ones.
 */
export interface PlaylistGetAutoplaylistQueryParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getAvailableColumns`.
 * List the playlist columns that foobar2000 and the installed components define for the Default UI playlist view.
 */
export type PlaylistGetAvailableColumnsParams = Record<string, never>;

/**
 * Parameters for `playlist.getCount`.
 * Report how many playlists there are.
 */
export type PlaylistGetCountParams = Record<string, never>;

/**
 * Parameters for `playlist.getFocusedTrack`.
 * Report the focused row of a playlist. An index past the last playlist, a `playlistGuid` no playlist has, or no active playlist when both are omitted, reports `index` `-1` without `playlist` and `playlistGuid` rather than failing.
 */
export interface PlaylistGetFocusedTrackParams {
    /** Index of the playlist; omitted, the active playlist. */
    playlist?: number;
    /** Persistent unique identifier of a playlist, used in place of an index. For read queries where a missing target returns an empty result instead of failing. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getFocusTrack`.
 * Report the focused row of a playlist; the same as `playlist.getFocusedTrack` under its older name, except that a missing playlist fails instead of answering `index` `-1`: an index past the last playlist with `INVALID_INDEX`, a `playlistGuid` no playlist has with `NOT_FOUND`, and no active playlist when both are omitted with `NO_ACTIVE_ITEM`. On success `playlist` and `playlistGuid` are always present.
 */
export interface PlaylistGetFocusTrackParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getGroupRuns`.
 * Split a whole playlist into runs of adjacent rows whose group key is equal, with ASCII letters compared case-insensitively; a second pattern sub-groups each run. Rows are never reordered and only the run boundaries come back, so the answer grows with the number of runs, not of rows. Keys are evaluated off the main thread. More than two patterns, an empty pattern or one that fails to compile fails with `INVALID_PARAMS`, the last two with `details.pattern` giving its position. An index past the last playlist fails with `INVALID_INDEX` and `details.playlist` giving the index asked for, a `playlistGuid` no playlist has with `NOT_FOUND` and `details.playlistGuid`; with both omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. An error while the keys are evaluated fails with `OPERATION_FAILED`, the failure carrying an empty `runs` and `total` `0`.
 */
export interface PlaylistGetGroupRunsParams {
    /** Title Formatting patterns. The second pattern groups tracks within each run. At most 2 items. */
    patterns: string[];
    /** Playlist index; omitted, the active playlist. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getLockInfo`.
 * Report whether a playlist carries a lock, such as an autoplaylist's, and which operations the lock blocks.
 */
export interface PlaylistGetLockInfoParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getMatchingRows`.
 * The rows of a playlist whose tracks match a foobar2000 query, in playlist order, in one call however long the playlist is; read the rows themselves with `playlist.getTracksAt`. The query takes the Media Library search syntax without `SORT BY`. A query the parser rejects fails with `INVALID_PARAMS` and `details.param` `query`, and so does one carrying `SORT BY`; many malformed queries are not rejected but simply match nothing. An index past the last playlist fails with `INVALID_INDEX`, a `playlistGuid` no playlist has with `NOT_FOUND`, and with both omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. The answer is a snapshot taken on the main thread: editing the playlist or a track's tags can change it, and so can the passing of time for a query such as `%added% DURING LAST 2 WEEKS`, which no event announces.
 */
export interface PlaylistGetMatchingRowsParams {
    /** foobar2000 query, as in the Media Library search; `SORT BY` is refused. */
    query: string;
    /** Playlist index; omitted, the active playlist. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getPlaying`.
 * Describe the playing playlist, the one playback takes its next track from. `found` is `false` when there is none, and the other fields are then absent.
 */
export type PlaylistGetPlayingParams = Record<string, never>;

/**
 * Parameters for `playlist.getSelectedTracks`.
 * The selected rows of a playlist in playlist order, without the play statistics. An index past the last playlist fails with `INVALID_INDEX`, a `playlistGuid` no playlist has with `NOT_FOUND`; with both omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. Each of these failures, and giving both keys or a malformed GUID, carries an empty `tracks`.
 */
export interface PlaylistGetSelectedTracksParams {
    /** Playlist index; omitted, the active playlist. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getSelection`.
 * List the selected rows of a playlist.
 */
export interface PlaylistGetSelectionParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getTrackCount`.
 * Report how many tracks a playlist holds. An index past the last playlist, a `playlistGuid` no playlist has, or no active playlist when both are omitted, reports `0` rather than failing.
 */
export interface PlaylistGetTrackCountParams {
    /** Index of the playlist; omitted, the active playlist. */
    playlist?: number;
    /** Persistent unique identifier of a playlist, used in place of an index. For read queries where a missing target returns an empty result instead of failing. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.getTracks`.
 * A page of a playlist's rows. Without `fields` each row is a whole playlist row with the play statistics foo_playcount provides; `fields` narrows every row to the named keys, from the list `library.query` takes, and always keeps `index`. A playlist index past the last one, a `playlistGuid` no playlist has, and no active playlist when both are omitted, answer an empty page.
 */
export interface PlaylistGetTracksParams {
    /** Playlist index; omitted, the active playlist. */
    playlist?: number;
    /** Persistent unique identifier of a playlist, used in place of an index. For read queries where a missing target returns an empty result instead of failing. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. */
    playlistGuid?: string;
    /**
     * First row to return.
     * @default 0
     */
    start?: number;
    /**
     * Most rows to return.
     * @default 100
     */
    count?: number;
    /** Extra columns, each a Title Formatting pattern under a name of your choosing; every row carries their values under `formats`, in projected rows too. */
    formats?: Record<string, string>;
    /** Keys each row carries besides `index`; omitted, the whole row. The names are case-sensitive and are those `library.query` takes; an unknown name fails with `INVALID_PARAMS` and is listed in `details.unknownFields`. The optional `albumId` is omitted if no album identifier exists. */
    fields?: string[];
}

/**
 * Parameters for `playlist.getTracksAt`.
 * Rows of a playlist picked by row number, in the order given, such as the rows `playlist.getMatchingRows` answers, which need not be adjacent. Each row is shaped as in `playlist.getTracks` and carries its `index`; a row past the last one is skipped, and duplicate indices are returned multiple times. A playlist index past the last one, a `playlistGuid` that matches no playlist, or an omitted playlist with no active playlist returns an empty result set.
 */
export interface PlaylistGetTracksAtParams {
    /** Rows to read, in the order to return them. */
    rows: number[];
    /** Playlist index; omitted, the active playlist. */
    playlist?: number;
    /** Persistent unique identifier of a playlist, used in place of an index. For read queries where a missing target returns an empty result instead of failing. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. */
    playlistGuid?: string;
    /** Extra columns, as in `playlist.getTracks`. */
    formats?: Record<string, string>;
    /** Keys each row carries besides `index`, as in `playlist.getTracks`; omitted, the whole row. */
    fields?: string[];
}

/**
 * Parameters for `playlist.getUndoState`.
 * Report whether a playlist has a change to undo and a change to redo. A lock on the playlist can still refuse `playlist.undo` or `playlist.redo` while `canUndo` or `canRedo` is `true`. `playlist:undoStateChanged` reports later changes.
 */
export interface PlaylistGetUndoStateParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.insertTracks`.
 * Insert tracks at a position of a playlist, saving an undo point first. Each entry of `handles` is a path with an optional `|subsong:N` suffix, or `{ path, subsong }`; entries that are neither, or that name nothing, are counted in `invalidCount`. When none is usable the call fails with `NOT_FOUND`. Fails with `LOCKED` when the playlist blocks adding tracks, as `playlist.getLockInfo` reports, or its lock refuses the change.
 */
export interface PlaylistInsertTracksParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /**
     * Row before which the tracks go; past the last row, they are appended.
     * @default 0
     */
    position?: number;
    /** Tracks to insert: each a path with an optional `|subsong:N` suffix, or `{ path, subsong }`. */
    handles: JsonValue[];
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
    /**
     * Clear the playlist's previous selection once the tracks are inserted.
     * @default false
     */
    clearSelection?: boolean;
    /**
     * Select the inserted rows.
     * @default false
     */
    selectInserted?: boolean;
    /**
     * Focus the first inserted row, without activating the playlist or starting playback.
     * @default false
     */
    focusInserted?: boolean;
}

/**
 * Parameters for `playlist.isAutoplaylist`.
 * Report whether a playlist has an autoplaylist-manager client, including third-party clients, or is recognized by the compatible lock-name rule containing `Auto`.
 */
export interface PlaylistIsAutoplaylistParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.isLocked`.
 * Report whether a playlist carries a lock. An index past the last playlist fails with `INVALID_INDEX`, a `playlistGuid` no playlist has with `NOT_FOUND`. Every failure to find the playlist, and giving both keys or a malformed GUID, carries `isLocked` `false`.
 */
export interface PlaylistIsLockedParams {
    /** Index of the playlist; omitted, the active playlist. With this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.lock`.
 * Lock a playlist: foobar2000 refuses the given operations on it, whoever requests them, until `playlist.unlock` removes the lock or the user picks the playlist under View > WebView2 UI > Unlock Playlist. The lock is kept across restarts. On a playlist that already carries this lock, the new operations replace the old ones; a lock placed by another component fails with `LOCKED`.
 */
export interface PlaylistLockParams {
    /** Index of the playlist to lock. An index past the last playlist fails with `INVALID_INDEX`. Give this or `playlistGuid`; with neither the call fails with `INVALID_PARAMS`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Operations to refuse, among `add`, `remove`, `reorder`, `replace`, `rename` and `removePlaylist`, named as in `blockedOperations` of `playlist.getLockInfo`; omitted, all six. Any other value fails with `INVALID_PARAMS`. */
    operations?: string[];
}

/**
 * Parameters for `playlist.moveTracks`.
 * Move the selected rows of a playlist by `delta` positions, saving an undo point first. When `items` is specified, it replaces the current selection before moving, and the caller's own selection is lost. Fails with `LOCKED` when the playlist blocks reordering, as `playlist.getLockInfo` reports, or its lock refuses the change.
 */
export interface PlaylistMoveTracksParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Target row indices to move; specified indices replace the current playlist selection before moving. When omitted or empty, moves the currently selected rows. */
    items?: number[];
    /** How many positions to move: negative towards the top, positive towards the bottom. */
    delta: number;
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `playlist.playTrack`.
 * Play a row of a playlist, as double-clicking it does. A row past the last one fails with `INVALID_INDEX`. With `deferred`, `expectedVersion` is verified again before starting playback; if rows changed in between, playback is skipped.
 */
export interface PlaylistPlayTrackParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /**
     * Row to play.
     * @default 0
     */
    index?: number;
    /**
     * Start the playback after the current message has been handled instead of before the call returns. The playlist is looked up again by its GUID when the playback starts: moved meanwhile, the same playlist plays; removed meanwhile, or shorter than `index` by then, nothing plays.
     * @default false
     */
    deferred?: boolean;
    /**
     * Mute before starting, so a page that sets the volume right afterwards leaves no audible gap. The mute is not undone by this call.
     * @default false
     */
    muted?: boolean;
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `playlist.redo`.
 * Reapply the change the last `playlist.undo` reverted. Fails with `NOT_FOUND` when there is nothing to redo, and with `LOCKED` when a lock on the playlist refuses the change.
 */
export interface PlaylistRedoParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.remove`.
 * Delete a playlist. Fails with `LOCKED` when a lock on the playlist refuses the removal, and with `OPERATION_FAILED` when foobar2000 refuses it otherwise.
 */
export interface PlaylistRemoveParams {
    /** Index of the playlist to delete; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.removeAutoplaylist`.
 * Release an autoplaylist-manager client, including a third-party client, keeping the current tracks. A compatible automatic-playlist lock without a manager client cannot be released this way: the call succeeds with `source` `dui` and changes nothing; `playlist.remove` deletes that playlist. A playlist that is not an autoplaylist fails with `NOT_FOUND`.
 */
export interface PlaylistRemoveAutoplaylistParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.removeSelectedTracks`.
 * Remove the selected rows from a playlist, saving an undo point first. Fails with `LOCKED` when the playlist blocks removing tracks, as `playlist.getLockInfo` reports, or its lock refuses the change.
 */
export interface PlaylistRemoveSelectedTracksParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.removeTracks`.
 * Remove rows from a playlist, saving an undo point first. Rows past the last one are ignored; a negative row fails with `INVALID_PARAMS`. Fails with `LOCKED` when the playlist blocks removing tracks, as `playlist.getLockInfo` reports, or its lock refuses the change.
 */
export interface PlaylistRemoveTracksParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Rows to remove. */
    items: number[];
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `playlist.rename`.
 * Rename a playlist. Fails with `LOCKED` when a lock on the playlist refuses the new name, and with `OPERATION_FAILED` when foobar2000 refuses it otherwise.
 */
export interface PlaylistRenameParams {
    /** Index of the playlist to rename. An index past the last playlist fails with `INVALID_INDEX`. Give this or `playlistGuid`; with neither the call fails with `INVALID_PARAMS`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** New name. */
    name: string;
}

/**
 * Parameters for `playlist.reorder`.
 * Reorder a playlist's tracks, saving an undo point first: `newOrder[i]` is the current row of the track that moves to row `i`. Fails with `LOCKED` when the playlist blocks reordering, as `playlist.getLockInfo` reports, or its lock refuses the change, with `INVALID_PARAMS` for a list whose length is not the track count or that names a row twice, and with `INVALID_INDEX` for an entry past the last row.
 */
export interface PlaylistReorderParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** For each new row, the current row of the track that goes there; every row exactly once. */
    newOrder: number[];
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `playlist.reorderPlaylists`.
 * Reorder the playlist list, giving for each new position either the current index of the playlist that goes there (`newOrder`) or its GUID (`newOrderGuids`); give exactly one of the two, or the call fails with `INVALID_PARAMS`. Indices are read as the call arrives, so indices taken from `playlist.getAll` before another change reorder the wrong playlists without an error as long as the count still matches; GUIDs keep naming the playlists they were read from. A list whose length is not the playlist count fails with `INVALID_PARAMS`, and so does one naming a playlist twice or a malformed GUID; an index past the last playlist fails with `INVALID_INDEX`, a GUID no playlist has with `NOT_FOUND`.
 */
export interface PlaylistReorderPlaylistsParams {
    /** For each new position, the current index of the playlist that goes there; every playlist exactly once. */
    newOrder?: number[];
    /** For each new position, the `guid` of the playlist that goes there, as `playlist.getAll` reports it; every playlist exactly once. */
    newOrderGuids?: string[];
}

/**
 * Parameters for `playlist.replaceAllAndPlay`.
 * Replace the playlist in the order of `paths`, activate it and play or focus `playIndex`. Duplicates are kept, as in `playlist.addPathsSequential`. By default the host stops playback first. Set `stopFirst` to `false` to skip that step. If the lock blocks removal or insertion, the call fails with `LOCKED` before any change. If clearing fails with `LOCKED`, the tracks remain but playback may have stopped. The host saves an undo point and clears the playlist before resolving paths. It skips entries over 2048 characters and paths that yield no tracks. If no tracks resolve, the call fails with `NOT_FOUND` and the playlist stays empty. If the playlist moves during resolution, it remains the target. Removing it causes `OPERATION_FAILED`. If a lock refuses insertion after the clear, the call fails with `LOCKED` and the playlist stays empty.
 */
export interface PlaylistReplaceAllAndPlayParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** The new content: files, folders or URLs. */
    paths: string[];
    /**
     * Row to play, or to focus with `autoPlay` `false`; past the last row, the first one. The rows follow the order of `paths`: when every path is one track, this is the index of the path to play. A path that expands to several tracks (a folder, a cue sheet) takes that many rows, and a skipped path takes none.
     * @default 0
     */
    playIndex?: number;
    /**
     * Stop playback first, when something is playing.
     * @default true
     */
    stopFirst?: boolean;
    /**
     * Play `playIndex`; `false` only focuses it.
     * @default true
     */
    autoPlay?: boolean;
}

/**
 * Parameters for `playlist.reverse`.
 * Reverse the order of a playlist's tracks, saving an undo point first. Fails with `LOCKED` when the playlist blocks reordering, as `playlist.getLockInfo` reports, or its lock refuses the change.
 */
export interface PlaylistReverseParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.selectAll`.
 * Select every row of a playlist.
 */
export interface PlaylistSelectAllParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.setActive`.
 * Make a playlist the active one. An index past the last playlist fails with `INVALID_INDEX`.
 */
export interface PlaylistSetActiveParams {
    /** Index of the playlist to activate. Give this or `playlistGuid`; with neither the call fails with `INVALID_PARAMS`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.setAutoplaylistConfig`.
 * Edit configuration of a managed autoplaylist against its expected revision. Omitted fields keep existing values; provide at least one modification. Unchanged values do not advance revision or trigger rebuilds. Stale revisions fail with `OPERATION_FAILED` (`details.reason: 'revisionConflict'`). Configuration is validated before write. Host failures may leave changes partially applied: `details.state` (`unchanged`, `changed`, or `unknown`) covers the configuration only, and `details.current` is included only when the current state is known. Neither success nor failure indicates disk persistence or finished track rebuilds.
 */
export interface PlaylistSetAutoplaylistConfigParams {
    /** Playlist index; required unless playlistGuid is given. No active-playlist default. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Opaque revision from the most recent configuration snapshot. Invalid after restart or provider replacement. */
    expectedRevision: string;
    /** New query, at most 65536 UTF-8 bytes. Blank text and NUL are rejected; omitted keeps the query. */
    query?: string;
    /** New independent sort; empty clears it, omitted keeps it. Conflicts with query SORT BY when nonempty. At most 65536 UTF-8 bytes, without NUL. */
    sort?: string;
    /** New keep-sorted setting; omitted keeps the current manager flag. */
    keepSorted?: boolean;
}

/**
 * Parameters for `playlist.setAutoplaylistQuery`.
 * Update a built-in autoplaylist. Specify one target and at least one of `query`, `sort` and `keepSorted`. Omitted fields retain their values. Other providers and ordinary playlists fail with `NOT_SUPPORTED`. If the query or sort text differs from the expected text, `STALE_TARGET` returns the current rules in `details.current`. A change reverted to the original text goes undetected. Rules that foobar2000 rejects fail with `INVALID_PARAMS` before any change. An accepted query can still match no tracks. On `OPERATION_FAILED`, `details.state` is `unchanged` if the call left the rules as they were and `unknown` if that could not be confirmed. Success confirms the rules. Tracks rebuild asynchronously, so listen for `playlist:items*` events or read `playlist.getTracks` again.
 */
export interface PlaylistSetAutoplaylistQueryParams {
    /** Playlist index. Required unless `playlistGuid` is given. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Exact `query` text last read with `getAutoplaylistQuery`, including any sort clause. */
    expectedQuery: string;
    /** Exact `sort` text from the same read. Use an empty string if no independent sort was set. */
    expectedSort: string;
    /** New library query, up to 65536 UTF-8 bytes. Blank text and NUL are invalid. For descending order, include `SORT DESCENDING BY <pattern>` and set `sort` to an empty string. */
    query?: string;
    /** Independent Title Formatting expression, up to 65536 UTF-8 bytes without NUL. An empty string clears it. A nonempty value conflicts with an explicit sort clause in `query`. */
    sort?: string;
    /** Keep tracks sorted and prevent manual reordering. */
    keepSorted?: boolean;
}

/**
 * Parameters for `playlist.setFocusedTrack`.
 * Move the focus of a playlist to a row, or remove it. A row past the last one fails with `INVALID_INDEX`.
 */
export interface PlaylistSetFocusedTrackParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Row to focus; omitted or negative, the playlist loses its focus. */
    index?: number;
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `playlist.setSelection`.
 * Select rows of a playlist. Rows past the last one are ignored; a negative row fails with `INVALID_PARAMS`.
 */
export interface PlaylistSetSelectionParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Rows to select; an empty list selects nothing. */
    indices: number[];
    /**
     * Deselect every other row; `false` adds `indices` to the current selection.
     * @default true
     */
    clearOthers?: boolean;
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `playlist.showAutoplaylistUI`.
 * Accept a request to open the native editor of an explicitly named autoplaylist. Give exactly one of `playlist` and `playlistGuid`. Acceptance precedes the queued native call; its normal return or failure is reported by `playlist:autoplaylistUIResult` to the same calling document. Subscribe before calling because the event can arrive before the acceptance promise resolves. The request does not activate the playlist or start playback. A normal native return does not report whether a window appeared, the user saved changes, cancelled, or closed the editor.
 */
export interface PlaylistShowAutoplaylistUIParams {
    /** Playlist index when the host first handles the request. Required unless `playlistGuid` is supplied; use the GUID to preserve identity across that initial queueing delay. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.shuffle`.
 * Put a playlist's tracks in random order, saving an undo point first. Fails with `LOCKED` when the playlist blocks reordering, as `playlist.getLockInfo` reports, or its lock refuses the change.
 */
export interface PlaylistShuffleParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.sort`.
 * Sort a playlist by a Title Formatting pattern, saving an undo point first. Fails with `LOCKED` when the playlist blocks reordering, as `playlist.getLockInfo` reports, or its lock refuses the change.
 */
export interface PlaylistSortParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /**
     * Title Formatting pattern to sort by.
     * @default "%title%"
     */
    pattern?: string;
    /**
     * Reverse the whole playlist after sorting. The reversal covers all tracks, even when `selectedOnly` is set.
     * @default false
     */
    descending?: boolean;
    /**
     * Sort only the selected tracks among themselves, keeping the others in place.
     * @default false
     */
    selectedOnly?: boolean;
}

/**
 * Parameters for `playlist.undo`.
 * Revert a playlist to its last undo point. Fails with `NOT_FOUND` when there is none, and with `LOCKED` when a lock on the playlist refuses the change.
 */
export interface PlaylistUndoParams {
    /** Index of the playlist; omitted, the active playlist. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `playlist.unlock`.
 * Remove the lock that `playlist.lock` placed on a playlist. A playlist without a lock is left as it is; a lock placed by another component fails with `LOCKED`.
 */
export interface PlaylistUnlockParams {
    /** Index of the playlist to unlock. An index past the last playlist fails with `INVALID_INDEX`. Give this or `playlistGuid`; with neither the call fails with `INVALID_PARAMS`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
}

/**
 * Parameters for `port.connect`.
 * Open a port on a named channel for the calling window and announce it with `port:connected`. Any number of ports, from one window or several, can share a channel. A port belongs to the page that opened it and stays open until `port.disconnect`, until another page replaces it (a reload counts; a hash change, or a navigation that leaves the page in place such as a download, does not), or until its WebView goes away: the popup closes, the panel is removed, or the WebView is rebuilt or crashes beyond recovery. Each of these closes the port with `port:disconnected` before the next page can open ports.
 */
export interface PortConnectParams {
    /** Channel name; ports with the same name exchange messages. */
    name: string;
}

/**
 * Parameters for `port.disconnect`.
 * Close a port and announce it with `port:disconnected`. Only the window that opened the port may close it; another window fails with `PERMISSION_DENIED`, and an id no open port has with `PORT_NOT_FOUND`.
 */
export interface PortDisconnectParams {
    /** Id of the port to close. */
    portId: string;
}

/**
 * Parameters for `port.getPorts`.
 * List the open ports, of every channel or of one.
 */
export interface PortGetPortsParams {
    /** List only the ports of this channel. */
    name?: string;
}

/**
 * Parameters for `port.postMessage`.
 * Send a message to every other port on the sender's channel, as a `port:message` event to each port's window. The sending port must belong to the calling window, otherwise the call fails with `PERMISSION_DENIED`; an unknown sending port fails with `PORT_NOT_FOUND`.
 */
export interface PortPostMessageParams {
    /** Id of the sending port. */
    portId: string;
    /** The message, delivered as `message` of the event. `null` counts as missing. */
    message: JsonValue;
}

/**
 * Parameters for `port.postMessageTo`.
 * Send a message to one port, as a `port:message` event to that port's window. An unknown sending port fails with `PORT_NOT_FOUND`, a sending port of another window with `PERMISSION_DENIED`, an unknown target port with `TARGET_NOT_FOUND`, and a target window that did not take the event with `OPERATION_FAILED`.
 */
export interface PortPostMessageToParams {
    /** Id of the sending port. */
    portId: string;
    /** Id of the port to deliver to. */
    targetPortId: string;
    /** The message, delivered as `message` of the event. `null` counts as missing. */
    message: JsonValue;
}

/**
 * Parameters for `prefs.get`.
 * Read the saved component preferences shared by all windows and panels. Temporary overrides are excluded.
 */
export type PrefsGetParams = Record<string, never>;

/**
 * Parameters for `prefs.set`.
 * Save only the supplied preferences. The host validates the entire request before writing and skips unchanged values.
 */
export interface PrefsSetParams {
    /** Apply the default backdrop immediately to windows that inherit it. Available effects depend on Windows. */
    backdrop?: "none" | "mica" | "mica-alt" | "acrylic" | "tabbed";
    /** Use this language in new component dialogs. `auto` follows the Windows display language. Restart to update cached labels. */
    language?: "auto" | "en" | "zh";
    /** Save and restore the main window position and size. Applies immediately. */
    rememberPosition?: boolean;
    /** Keep WebView2 running when another user interface is active. Takes effect after a restart. */
    backgroundMode?: boolean;
    /** In background mode, restore the previous window visibility at the next startup. This setting alone requires no restart prompt. */
    restoreVisibility?: boolean;
    /** Hide the main window in the tray on minimize. Applies immediately if the theme has created a tray icon. */
    minimizeToTray?: boolean;
    /** Hide the main window in the tray on close. Applies immediately if the theme has created a tray icon. */
    closeToTray?: boolean;
    /** Show the built-in playback controls on the taskbar thumbnail after a restart. Custom theme buttons are unaffected. */
    taskbarButtons?: boolean;
    /** Show playback progress on the taskbar immediately when the track length is known. */
    taskbarProgress?: boolean;
    /** Forward Ctrl combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. */
    relayCtrl?: boolean;
    /** Forward Alt combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. */
    relayAlt?: boolean;
    /** Forward Windows key combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. */
    relayWin?: boolean;
    /** Forward F1–F24 and their combinations to foobar2000 from the next keypress while the page has focus. Reserved keys stay with the component. */
    relayFKeys?: boolean;
    /** Forward media keys to foobar2000 from the next keypress while the page has focus. Windows may also deliver the same command. */
    relayMedia?: boolean;
    /** Forward other keys such as Space and the arrow keys to foobar2000 from the next keypress, outside text fields. */
    relayBare?: boolean;
    /** Prepare the WebView2 environment at startup to shorten the wait for the first page. Takes effect after a restart. */
    preheat?: boolean;
    /** Suspend scripts while the main window is hidden unless a keep-alive policy applies. Checked when the window is next hidden or restored. */
    deepSuspend?: boolean;
    /** Set the default content zoom from 50% to 200% in steps of 25 percentage points. Applies immediately except in WebViews where the theme set the zoom. */
    zoomPercent?: number;
}

/**
 * Parameters for `queue.add`.
 * Queue one or more tracks by their position in a playlist. Positions past the last row are skipped; when none is in range the call fails with `INVALID_INDEX`. A negative position fails with `INVALID_PARAMS`.
 */
export interface QueueAddParams {
    /** Playlist the positions refer to; the active playlist when omitted. An index past the last playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** Persistent unique identifier of a playlist (bracketed GUID, case-insensitive), used in place of a mutable index. Mutually exclusive with `playlist`; passing both or an invalid format fails with `INVALID_PARAMS`. Fails with `NOT_FOUND` if the playlist does not exist, never falling back. Invalid-format and not-found failures return the given GUID in `details.playlistGuid`. */
    playlistGuid?: string;
    /** Rows to queue, in order. Takes precedence over `track`. */
    tracks?: number[];
    /** A single row to queue; read only when `tracks` is absent. */
    track?: number;
    /** Act only while the playlist that the rows belong to still has this `contentVersion`, as its reads report it. A different version changes nothing and fails with `STALE_TARGET`, the current version carried as `details.current`. Omitted, no check is made. */
    expectedPlaylistVersion?: string;
}

/**
 * Parameters for `queue.addPaths`.
 * Queue tracks by path. Queueing needs playlist membership, so the paths are appended to a playlist first: by default a dedicated `[WebView Queue]` playlist, created when missing. A target playlist that blocks adding tracks, as `playlist.getLockInfo` reports, or whose lock refuses them fails with `LOCKED`, and nothing is added or queued. The target is looked up again after the paths are resolved, as in `playlist.addPaths`: moved meanwhile, it still gets the tracks and `playlist` in the result is its new index; removed meanwhile, the call fails with `OPERATION_FAILED` and nothing is queued. A path the media-root check refuses fails the whole call with `PERMISSION_DENIED`. Paths that resolve to nothing are dropped; when none resolves the call fails with `NOT_FOUND`, the failure carrying `invalidCount`.
 */
export interface QueueAddPathsParams {
    /** File paths or URLs, each optionally with a `|subsong:N` suffix. Entries longer than 2048 characters are dropped and counted in `invalidCount`. A path with the suffix is added as that track without being opened; foobar2000 opens a path without it to resolve it, which for a URL sends a request to its server. */
    paths: string[];
    /**
     * Append to the dedicated `[WebView Queue]` playlist, creating it when missing. `false` uses `playlist`, or the active playlist when that is omitted too.
     * @default true
     */
    useQueuePlaylist?: boolean;
    /** Target playlist; read only when `useQueuePlaylist` is `false`. An index past the last playlist fails with `INVALID_INDEX`; with this and `playlistGuid` omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. */
    playlist?: number;
    /** The target playlist's `guid`, instead of `playlist`; like `playlist` it is read only when `useQueuePlaylist` is `false`, and not checked at all otherwise. */
    playlistGuid?: string;
}

/**
 * Parameters for `queue.clear`.
 * Empty the queue.
 */
export type QueueClearParams = Record<string, never>;

/**
 * Parameters for `queue.flush`.
 * Empty the queue; the same operation as `queue.clear` under its older name.
 */
export type QueueFlushParams = Record<string, never>;

/**
 * Parameters for `queue.get`.
 * Read the whole playback queue, in play order. No paging: every entry comes back.
 */
export type QueueGetParams = Record<string, never>;

/**
 * Parameters for `queue.getCount`.
 * Report how many entries the queue holds.
 */
export type QueueGetCountParams = Record<string, never>;

/**
 * Parameters for `queue.insertNext`.
 * Insert tracks so they play next, ahead of everything already queued. A track that is already queued is moved instead of queued twice. `items` land first, then `list`, then `paths`; each block keeps its own order. A call with none of `paths`, `items` and `list` fails with `INVALID_PARAMS`. Every entry of `items` and `list` is checked before any path is resolved, and one bad entry fails the whole call with nothing written: an entry naming its playlist by neither or both of `playlist` and `playlistGuid`, or by a malformed GUID, fails with `INVALID_PARAMS`, a GUID no playlist has with `NOT_FOUND`, a playlist index or row out of range with `INVALID_INDEX`. A path the media-root check refuses fails the whole call with `PERMISSION_DENIED`; a path that resolves to nothing is dropped and counted in `invalidCount`, and when nothing at all is left to insert the call fails with `NOT_FOUND`. A call that would make the queue longer than `max(256, current queue length)` fails with `INVALID_PARAMS` before anything is written. A playlist row that changed while the paths were resolved fails the call with `OPERATION_FAILED`, and so does a queue that cannot be rebuilt. `expectedVersion` is compared when the queue is written, after the paths are resolved.
 */
export interface QueueInsertNextParams {
    /** File paths or URLs, each optionally with a `|subsong:N` suffix. The entries they produce carry no playlist position. A path with the suffix is queued as that track without being opened; foobar2000 opens a path without it to resolve it, which for a URL sends a request to its server. */
    paths?: string[];
    /** Playlist rows; the entries they produce carry that position, so the playback cursor follows them. At most `max(256, current queue length)` entries; more fail with `INVALID_PARAMS`. */
    items?: QueueListRef[];
    /** Tracks of a list from `library.createList`. The entries they produce carry no playlist position. The tracks are not checked against the library again. */
    list?: QueueHostList;
    /**
     * Where to insert, counted after any moved entries are taken out; `0` is the front.
     * @default 0
     */
    position?: number;
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `queue.moveToTop`.
 * Move a queued entry to the front so it plays next. Only queue order changes; the relative order of the other entries is kept. An `index` of `0`, one past the end, and any index while the queue is empty fail with `INVALID_INDEX`. When the queue cannot be rebuilt the call fails with `OPERATION_FAILED`, the failure carrying `queueCount`.
 */
export interface QueueMoveToTopParams {
    /** Position of the entry to promote; `0` is already the front and is refused. */
    index: number;
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `queue.playNow`.
 * Play the queue entry at `index` now, moving it to the front first when it is not already there. An empty queue fails with `NOT_FOUND`, an `index` past the end with `INVALID_INDEX`. When the entry has to be moved and the queue cannot be rebuilt, the call fails with `OPERATION_FAILED` and playback is not started.
 */
export interface QueuePlayNowParams {
    /**
     * Queue position to play.
     * @default 0
     */
    index?: number;
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `queue.remove`.
 * Remove one entry by `index`, or several by `indices`. An empty queue fails with `NOT_FOUND` whatever is given. An `index` past the end fails with `INVALID_INDEX`. In a batch, duplicate indices and those past the end of the queue are skipped; when none is in range the call fails with `INVALID_INDEX`, the failure carrying `removedCount` `0` and `queueCount`. Giving neither key, or a negative index, fails with `INVALID_PARAMS`.
 */
export interface QueueRemoveParams {
    /** One queue position to remove. Takes precedence over `indices`. */
    index?: number;
    /** Queue positions to remove; read only when `index` is absent. */
    indices?: number[];
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `queue.setContents`.
 * Replace the whole queue with an ordered list of references. One unusable reference fails the whole call before anything is written. An empty list clears the queue. A playlist index is read as the call arrives, so one taken before the playlist list changed queues a row of another playlist; `playlistGuid` keeps naming the playlist it was read from. An entry giving both `playlist` and `playlistGuid`, or a malformed GUID, fails with `INVALID_PARAMS`, a GUID no playlist has with `NOT_FOUND`.
 */
export interface QueueSetContentsParams {
    /** The new queue, in order. At most `max(256, current queue length)` entries; more fail with `INVALID_PARAMS`. */
    items: QueueContentRef[];
    /** Expected content version for optimistic concurrency control. When mismatched, mutations are aborted with `STALE_TARGET` (`details.current` carries current version). Omitted, no check is made. */
    expectedVersion?: string;
}

/**
 * Parameters for `rating.get`.
 * Read a track's rating from 0 to 5: a foo_playcount `%rating%` between 1 and 5 wins, otherwise the file's `RATING` tag clamped to 0..5. `0` means unrated. A file whose tags cannot be read, a missing file included, is not an error: it reads as having no `RATING` tag.
 */
export interface RatingGetParams {
    /** Track path; a `|subsong:N` suffix or a trailing `#N` selects a subsong. */
    path: string;
    /**
     * Subsong index that wins over a suffix in `path`; negative values are ignored.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * Parameters for `rating.set`.
 * Set a track's rating through foo_playcount's context menu, or write the file's `RATING` tag when that menu is not available. Without `path` the playing track is rated, or else the active playlist's selection; with neither the call fails with `NO_ACTIVE_ITEM`. The tag fallback fails with `NOT_SUPPORTED` for a WAV file that holds non-ASCII tag text, as in `metadata.write`.
 */
export interface RatingSetParams {
    /** Track path, checked under `FileWrite`. A `|subsong:N` suffix or a trailing `#N` selects a subsong. Omit the path for the playing track or, if stopped, the active playlist's selection. In that case the host checks the chosen file before writing its `RATING` tag. */
    path?: string;
    /** Rating from 0 to 5; `0` clears it. */
    rating: number;
    /**
     * Subsong index that wins over a suffix in `path`; negative values are ignored.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * Parameters for `replaygain.clear`.
 * Remove the ReplayGain values from files. The tags are rewritten in the background; read the files again to see the values gone. If any WAV file holds non-ASCII tag text, the call fails with `NOT_SUPPORTED` and writes nothing, as in `metadata.write`.
 */
export interface ReplaygainClearParams {
    /** Tracks whose ReplayGain values are removed. A `|subsong:N` suffix selects a subsong, such as one track of a CUE sheet; a path without it means the first track. */
    paths: string[];
}

/**
 * Parameters for `replaygain.get`.
 * Read the ReplayGain values stored in files, one row per path. A file the host cannot read is a failed row, not a failed call.
 */
export interface ReplaygainGetParams {
    /** Tracks to read. A `|subsong:N` suffix selects a subsong, such as one track of a CUE sheet; a path without it reads the first track. */
    paths: string[];
}

/**
 * Parameters for `replaygain.getMode`.
 * Read the source mode and the processing mode.
 */
export type ReplaygainGetModeParams = Record<string, never>;

/**
 * Parameters for `replaygain.getPreamp`.
 * Read the two preamps, in dB.
 */
export type ReplaygainGetPreampParams = Record<string, never>;

/**
 * Parameters for `replaygain.getSettings`.
 * Read the ReplayGain source mode, processing mode, preamps and `active` flag.
 */
export type ReplaygainGetSettingsParams = Record<string, never>;

/**
 * Parameters for `replaygain.scan`.
 * Start foobar2000's own ReplayGain scanner on the files through its context menu command. The call returns when the scan has been started; results are written to the files by the scanner.
 */
export interface ReplaygainScanParams {
    /** Tracks to scan. A `|subsong:N` suffix selects a subsong, such as one track of a CUE sheet; a path without it means the first track. */
    paths: string[];
    /**
     * `track` scans each file's own gain; `album` scans the files as one album.
     * @default "track"
     */
    mode?: "track" | "album";
}

/**
 * Parameters for `replaygain.setMode`.
 * Change the source mode, the processing mode, or both; a key left out keeps its value. The response reports the modes in effect afterwards.
 */
export interface ReplaygainSetModeParams {
    /** A source mode to set; `byPlaybackOrder` is the older spelling of `auto`. */
    sourceMode?: "none" | "track" | "album" | "auto" | "byPlaybackOrder";
    /** What is applied: `gain` the gain only, `peak` peak limiting only, `gain_and_peak` both, `none` nothing. */
    processingMode?: "none" | "gain" | "gain_and_peak" | "peak";
}

/**
 * Parameters for `replaygain.setPreamp`.
 * Change one or both preamps; a key left out keeps its value. The response reports the values in effect afterwards.
 */
export interface ReplaygainSetPreampParams {
    /** Preamp for tracks that carry ReplayGain, in dB. */
    withRg?: number;
    /** Preamp for tracks without ReplayGain, in dB. */
    withoutRg?: number;
}

/**
 * Parameters for `selection.get`.
 * Read the current global selection as a page of handles. Observes state only; nothing is modified.
 */
export interface SelectionGetParams {
    /**
     * Index of the first handle to return.
     * @default 0
     */
    offset?: number;
    /** Maximum number of handles to return; `0` means every handle from `offset` on. When omitted the page is capped at 100 and `truncated` reports whether the cap applied. */
    limit?: number;
}

/**
 * Parameters for `selection.getType`.
 * Report the type of the current global selection, as a numeric index and as a name.
 */
export type SelectionGetTypeParams = Record<string, never>;

/**
 * Parameters for `selection.getViewerMode`.
 * Report which source the user's Selection Viewer preference favours, derived from the live selection type rather than read from a stored setting.
 */
export type SelectionGetViewerModeParams = Record<string, never>;

/**
 * Parameters for `selection.getViewingTrack`.
 * Resolve the track a viewer should show: the preferred source first, the other one when it has no track. Always succeeds; `found` says whether there was anything to show.
 */
export interface SelectionGetViewingTrackParams {
    /**
     * Also return the full track row as `track`.
     * @default false
     */
    includeTrackInfo?: boolean;
}

/**
 * Parameters for `selection.set`.
 * Replace the global selection with the given tracks. Handles are minted from the strings, not looked up, so a path that does not exist is selected just the same. The host holds its selection holder only for the duration of the call; foobar2000 clears the selection once no holder is left, so it outlives the call only while another one is held, such as the calling panel's own while that panel has focus with `grabFocus` on.
 */
export interface SelectionSetParams {
    /** Tracks to select, as native paths with an optional `|subsong:N` suffix. A suffix that is not a number is read as subsong `0`. */
    handles: string[];
}

/**
 * Parameters for `selection.setPlaylistTracking`.
 * Set the selection to the whole active playlist, or to that playlist's own selected rows. foobar2000 ends tracking when the holder that started it is released, and the host releases it when the call returns, so later playlist changes are not followed; how long the selection itself lasts is as for `set`.
 */
export interface SelectionSetPlaylistTrackingParams {
    /**
     * `playlist` takes the whole active playlist; `selection` takes its selected rows.
     * @default "selection"
     */
    mode?: "selection" | "playlist";
}

/**
 * Parameters for `shell.exec`.
 * Start a process from a command line and return at once; nothing is waited for. Commands are not allow-listed: a theme is trusted like an installed component. `cwd` goes through path security.
 */
export interface ShellExecParams {
    /** Command line, run as given. */
    command: string;
    /** Arguments appended to the command line, each quoted. */
    args?: string[];
    /** Working directory; the process inherits foobar2000's when omitted or empty. */
    cwd?: string;
    /**
     * Start the process without a visible window.
     * @default true
     */
    hidden?: boolean;
}

/**
 * Parameters for `shell.openExternal`.
 * Open an `http://`, `https://` or `mailto:` URL with the default handler.
 */
export interface ShellOpenExternalParams {
    /** URL to open; any other scheme fails with `INVALID_PARAMS`. */
    url: string;
}

/**
 * Parameters for `shell.openWith`.
 * Open a file with the application Windows associates with its type. Executables, scripts, installers, shortcuts and libraries are refused with `PERMISSION_DENIED`.
 */
export interface ShellOpenWithParams {
    /** File to hand to its associated application. */
    path: string;
}

/**
 * Parameters for `shell.showInExplorer`.
 * Reveal a file or folder in Windows Explorer, selecting it.
 */
export interface ShellShowInExplorerParams {
    /** File or folder to reveal. */
    path: string;
}

/**
 * Parameters for `shell.spawn`.
 * Start a process from an executable and an argument list. With `waitForExitMs` the call waits that long for an early exit; a non-zero exit within the wait fails with `OPERATION_FAILED` and the failure carries `processId`, `exited` and `exitCode`. An absolute executable path and `cwd` go through path security.
 */
export interface ShellSpawnParams {
    /** Executable name (resolved through PATH) or path. Surrounding whitespace and quotes are removed. */
    executable: string;
    /** Arguments passed to the process, each quoted. */
    args?: string[];
    /** Working directory, which has to exist; the process inherits foobar2000's when omitted or empty. */
    cwd?: string;
    /**
     * Start the process without a visible window.
     * @default true
     */
    hidden?: boolean;
    /**
     * Milliseconds to wait for an early exit; `0` returns as soon as the process starts.
     * @default 0
     */
    waitForExitMs?: number;
}

/**
 * Parameters for `state.delete`.
 * Remove a value from the shared state; when it existed, announce it with `state:deleted` and reason `deleted`.
 */
export interface StateDeleteParams {
    /** The key. */
    key: string;
}

/**
 * Parameters for `state.get`.
 * Read a value from the state shared by all windows. Expired values are removed first, each announced with `state:deleted` and reason `expired`.
 */
export interface StateGetParams {
    /** The key. */
    key: string;
}

/**
 * Parameters for `state.keys`.
 * List the keys of the shared state. Expired values are removed first, as in `state.get`.
 */
export interface StateKeysParams {
    /**
     * `*` for every key, a prefix followed by `*` such as `lyrics:*`, or an exact key.
     * @default "*"
     */
    pattern?: string;
}

/**
 * Parameters for `state.set`.
 * Store a value in the shared state and announce it with `state:changed`, unless `silent`.
 */
export interface StateSetParams {
    /** The key. */
    key: string;
    /** The value to store. `null` counts as missing; remove a key with `state.delete`. */
    value: JsonValue;
    /**
     * Store without announcing `state:changed`.
     * @default false
     */
    silent?: boolean;
    /** Lifetime in milliseconds, after which the value is removed; `0` or less stores it without expiry. */
    ttlMs?: number;
}

/**
 * Parameters for `system.getApisByNamespace`.
 * List the registered methods of one namespace; an unknown namespace lists nothing.
 */
export interface SystemGetApisByNamespaceParams {
    /** Namespace to list, such as `playback`. */
    namespace: string;
}

/**
 * Parameters for `system.getApiStats`.
 * Count the registered methods, overall and per namespace, and the registered plugins.
 */
export type SystemGetApiStatsParams = Record<string, never>;

/**
 * Parameters for `system.getDPI`.
 * Report the DPI of the display showing the calling window; the main window's when the caller cannot be resolved.
 */
export type SystemGetDPIParams = Record<string, never>;

/**
 * Parameters for `system.getLocale`.
 * Report the Windows user locale with its localized language and country names.
 */
export type SystemGetLocaleParams = Record<string, never>;

/**
 * Parameters for `system.getRegisteredPlugins`.
 * List the external plugins that registered methods with the bridge.
 */
export type SystemGetRegisteredPluginsParams = Record<string, never>;

/**
 * Parameters for `system.getTheme`.
 * Report the Windows personalization settings: app theme, accent color and transparency.
 */
export type SystemGetThemeParams = Record<string, never>;

/**
 * Parameters for `system.isPluginRegistered`.
 * Report whether an external plugin owns the namespace.
 */
export interface SystemIsPluginRegisteredParams {
    /** Namespace to look up. */
    namespace: string;
}

/**
 * Parameters for `system.listAvailableApis`.
 * List the methods the bridge currently accepts, built-in ones and those registered by external plugins.
 */
export interface SystemListAvailableApisParams {
    /**
     * Include built-in methods.
     * @default true
     */
    includeInternal?: boolean;
    /**
     * Include methods registered by external plugins.
     * @default true
     */
    includeExternal?: boolean;
}

/**
 * Parameters for `system.searchApis`.
 * Find methods whose full name or description contains `query`, ignoring case.
 */
export interface SystemSearchApisParams {
    /** Text to look for in full names and descriptions. */
    query: string;
}

/**
 * Parameters for `taskbar.flash`.
 * Flash the taskbar button to draw attention. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TaskbarFlashParams {
    /**
     * Number of flashes.
     * @default 3
     */
    count?: number;
    /**
     * Milliseconds between flashes; `0` uses the system cursor blink rate.
     * @default 0
     */
    interval?: number;
}

/**
 * Parameters for `taskbar.setOverlayIcon`.
 * Draw a small overlay badge on the taskbar button, or clear it. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TaskbarSetOverlayIconParams {
    /** Overlay icon as raw Base64 of an `.ico` file, without a prefix. Empty, `null` or omitted clears the overlay. */
    icon?: string | null;
    /**
     * Accessibility text for the overlay.
     * @default ""
     */
    description?: string;
}

/**
 * Parameters for `taskbar.setProgress`.
 * Set the progress bar drawn on the taskbar button. Once a theme sets it, the plugin stops mirroring playback progress there until the next playback state change. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TaskbarSetProgressParams {
    /**
     * Progress bar state. `none` removes the bar.
     * @default "none"
     */
    state?: "none" | "indeterminate" | "normal" | "error" | "paused";
    /** Fill fraction, meaningful for the `normal`, `error` and `paused` states. */
    value?: number;
}

/**
 * Parameters for `taskbar.setThumbnailButtons`.
 * Set the complete list of thumbnail buttons. Call again to replace the list, or use `taskbar.updateButton` to change one button. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TaskbarSetThumbnailButtonsParams {
    /** Buttons in display order. A list over the limit fails the whole call. At most 7 items. */
    buttons: ThumbnailButton[];
}

/**
 * Parameters for `taskbar.updateButton`.
 * Update one thumbnail button by ID. To add or remove buttons, use `taskbar.setThumbnailButtons`. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TaskbarUpdateButtonParams {
    /** Id of the button, as passed to `taskbar.setThumbnailButtons`. */
    id: string;
    /** New icon as raw Base64 of an `.ico` file, without a prefix. Empty, `null` or omitted keeps the current icon. */
    icon?: string | null;
    /**
     * New hover text. Empty or omitted keeps the current text.
     * @default ""
     */
    tooltip?: string;
    /** Whether the button accepts clicks. Omitted keeps the current state. */
    enabled?: boolean;
    /** Whether the button is shown. Omitted keeps the current state. */
    visible?: boolean;
}

/**
 * Parameters for `titleformat.eval`.
 * Evaluate one title formatting pattern against one track, or against the playing track when no path is given.
 */
export interface TitleformatEvalParams {
    /** Path of the track to evaluate against; a `|subsong:N` suffix selects a subsong, such as one track of a CUE sheet. Omit it to evaluate against the playing track, which also fills dynamic fields such as `%playback_time%` and stream titles; the call then fails with `NO_ACTIVE_ITEM` when nothing is playing. */
    path?: string;
    /** Title formatting pattern, such as `%artist% - %title%`. */
    pattern: string;
}

/**
 * Parameters for `titleformat.evalBatch`.
 * Compile one pattern once and evaluate it for each track. Supply exactly one of `paths` and `list`.
 */
export interface TitleformatEvalBatchParams {
    /** Paths of the tracks to evaluate against; a `|subsong:N` suffix selects a subsong. */
    paths?: string[];
    /** Evaluate a page of a host-held list using only cached track information. */
    list?: TitleformatListPage;
    /** Title formatting pattern applied to every track. */
    pattern: string;
}

/**
 * Parameters for `titleformat.evalFields`.
 * Evaluate several named patterns against one track in a single pass. The patterns are compiled as one script, so a pattern that fails to compile does not fail the call: the result then has no field keys and no `infoAvailable`, unlike `titleformat.evalFieldsBatch`, which fails with `INVALID_PARAMS`.
 */
export interface TitleformatEvalFieldsParams {
    /** Path of the track to evaluate against; a `|subsong:N` suffix selects a subsong. */
    path: string;
    /** Map from output key to title formatting pattern, such as `{ "year": "$year(%date%)" }`. An empty pattern produces an empty string for its key. */
    fields: Record<string, string>;
}

/**
 * Parameters for `titleformat.evalFieldsBatch`.
 * Compile the named patterns together and evaluate them for each track. Supply exactly one of `paths` and `list`. An empty `fields` map returns no rows after the host checks the source.
 */
export interface TitleformatEvalFieldsBatchParams {
    /** Paths of the tracks to evaluate against; a `|subsong:N` suffix selects a subsong. */
    paths?: string[];
    /** Evaluate a page of a host-held list using only cached track information. */
    list?: TitleformatListPage;
    /** Map from output key to title formatting pattern. An empty pattern produces an empty string for its key. */
    fields: Record<string, string>;
}

/**
 * Parameters for `titleformat.getBuiltinFields`.
 * List commonly used title formatting fields, keyed by a readable name.
 */
export type TitleformatGetBuiltinFieldsParams = Record<string, never>;

/**
 * Parameters for `tray.appendMenuItems`.
 * Append items to one menu zone using the validation rules of `setContextMenu`. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TrayAppendMenuItemsParams {
    /** Rows to append. */
    items: TrayMenuItem[];
    /**
     * Zone to append to.
     * @default "top"
     */
    position?: "top" | "playback" | "bottom";
}

/**
 * Parameters for `tray.clearMenuItems`.
 * Clear custom items from one menu zone. Omit `position` to clear all three zones. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TrayClearMenuItemsParams {
    /** Zone to clear; every zone when omitted. */
    position?: "top" | "playback" | "bottom";
}

/**
 * Parameters for `tray.create`.
 * Create the tray icon to receive input or display notifications. Repeated calls preserve the actions configured with `setClickAction`. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`. The call also fails if the shell refuses to register the icon.
 */
export interface TrayCreateParams {
    /** Icon to show. */
    icon?: string;
    /**
     * Hover text.
     * @default "foobar2000"
     */
    tooltip?: string;
}

/**
 * Parameters for `tray.destroy`.
 * Remove the icon, cancel pending clicks and reset every gesture to its default action. If the main window is hidden in the tray, the host restores it. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export type TrayDestroyParams = Record<string, never>;

/**
 * Parameters for `tray.getMenuItems`.
 * List stored custom items in `top`, `playback`, `bottom` order as a single array. The list excludes items added at runtime by `showPlaybackControls` and `showSystemItems`. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export type TrayGetMenuItemsParams = Record<string, never>;

/**
 * Parameters for `tray.isVisible`.
 * Check whether the tray icon exists. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export type TrayIsVisibleParams = Record<string, never>;

/**
 * Parameters for `tray.removeMenuItems`.
 * Remove items with the given IDs from all zones, including submenus. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TrayRemoveMenuItemsParams {
    /** Ids of the rows to remove. */
    ids: string[];
}

/**
 * Parameters for `tray.setClickAction`.
 * Set the process-wide action for a tray gesture, even before `create`. The default gesture is a left click (`click`) and its default action is `event`. Native actions run without page scripts and emit no click event for that gesture. `toggleMainWindow` hides a visible, non-minimized window and otherwise shows it. `showMainWindow` only shows it. Both restore a minimized window when showing it and request focus, which Windows may decline. Playback actions match `TrayMenuItem.playbackAction`. Each call cancels pending clicks. The latest successful setting survives shell recreation until `destroy` resets all gestures. Remove conflicting window commands from page listeners before switching to native actions. Events already queued on the page still run. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TraySetClickActionParams {
    /** The action of the gesture. Every gesture accepts `toggleMainWindow`, `showMainWindow` and the playback actions. `click` also accepts `event`; `doubleClick` accepts `event` and `followClick`, its default, which runs the click action once (or sends `tray:doubleClick` while the click action is `event`); `middleClick` accepts `none`, its default. Any other combination fails with `INVALID_PARAMS`. While `doubleClick` is set to an action other than `followClick`, a native `click` action waits the system double-click interval so that a double click can replace it. Otherwise it runs at once. */
    action: "event" | "followClick" | "none" | "toggleMainWindow" | "showMainWindow" | "play-pause" | "previous" | "next" | "stop" | "toggle-mute" | "volume-up" | "volume-down";
    /**
     * The icon gesture: the left click, the left double click or the middle click.
     * @default "click"
     */
    gesture?: "click" | "doubleClick" | "middleClick";
}

/**
 * Parameters for `tray.setCloseToTray`.
 * Hide the main window in the tray when closed. Without a tray icon the window minimizes to the taskbar. Call this after `tray.create`, which restores the preference setting. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TraySetCloseToTrayParams {
    /** `true` hides to the tray. */
    enabled: boolean;
}

/**
 * Parameters for `tray.setContextMenu`.
 * Replace the custom items in one menu zone. `config.customPosition` defaults to `top`. Other zones are unchanged. An invalid item or a resource limit violation prevents the entire update. Selecting a custom item emits `tray:menuItemClicked` unless it declares `playbackAction`, `playbackOrder` or `bind`. These items and the built-in playback and system items run natively without emitting the event. Use `setMenuZones` to replace all zones at once. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TraySetContextMenuParams {
    /** The rows of the zone. */
    items: TrayMenuItem[];
    /** Menu-wide options to change. */
    config?: TrayMenuConfig;
}

/**
 * Parameters for `tray.setIcon`.
 * Replace the image of an existing tray icon. Create the icon with `tray.create` first. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TraySetIconParams {
    /** Icon to show. */
    icon?: string;
}

/**
 * Parameters for `tray.setMenuItemState`.
 * Update `checked` or `enabled` by item ID across all zones and submenus. Setting `checked`, even to `false`, makes the item checkable. Changes appear the next time the menu opens. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TraySetMenuItemStateParams {
    /** Id of the row. */
    id: string;
    /** New checkmark state. */
    checked?: boolean;
    /** New enabled state. */
    enabled?: boolean;
}

/**
 * Parameters for `tray.setMenuZones`.
 * Replace all three menu zones at once. Omitted zones are cleared. Items and `config` follow the rules of `setContextMenu`. If any item is invalid or exceeds a resource limit, the menu and its configuration stay unchanged. Use this call for a complete update to avoid displaying a partial menu or duplicating rows when separate clear and append calls overlap. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TraySetMenuZonesParams {
    /** Rows of the `top` zone; omitted clears the zone. */
    top?: TrayMenuItem[];
    /** Rows of the `playback` zone; omitted clears the zone. The rows `config.showPlaybackControls` injects are not stored in the zone, so clearing it leaves them in place. */
    playback?: TrayMenuItem[];
    /** Rows of the `bottom` zone; omitted clears the zone. The rows `config.showSystemItems` injects are not stored in the zone, so clearing it leaves them in place. */
    bottom?: TrayMenuItem[];
    /** Menu-wide options to change. `customPosition` is stored for later `setContextMenu` calls and does not affect this one. */
    config?: TrayMenuConfig;
}

/**
 * Parameters for `tray.setMinimizeToTray`.
 * Hide the main window in the tray when minimized. Without a tray icon the window minimizes normally. Call this after `tray.create`, which restores the preference setting. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TraySetMinimizeToTrayParams {
    /** `true` hides to the tray. */
    enabled: boolean;
}

/**
 * Parameters for `tray.setTooltip`.
 * Set the tooltip of an existing tray icon. Create the icon with `tray.create` first. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TraySetTooltipParams {
    /**
     * Hover text; empty clears it.
     * @default ""
     */
    tooltip?: string;
}

/**
 * Parameters for `tray.showBalloon`.
 * Show a balloon notification from an existing tray icon. Create the icon with `tray.create` first. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
 */
export interface TrayShowBalloonParams {
    /**
     * Notification title.
     * @default ""
     */
    title?: string;
    /**
     * Notification body.
     * @default ""
     */
    message?: string;
    /**
     * Icon shown in the balloon.
     * @default "info"
     */
    icon?: "info" | "warning" | "error";
}

/**
 * Parameters for `ui.getModules`.
 * List the registered user interface modules, such as the Default User Interface, Columns UI and this plugin.
 * @experimental
 */
export type UiGetModulesParams = Record<string, never>;

/**
 * Parameters for `ui.hideNotification`.
 * Hide the balloon shown by `showNotification`; nothing to do when none was shown.
 */
export type UiHideNotificationParams = Record<string, never>;

/**
 * Parameters for `ui.setModule`.
 * Make `guid` the user interface module that foobar2000 loads at startup, then restart foobar2000; the response is sent before the restart. Selecting the module that is already selected changes nothing and returns `restarting: false`. Fails without changing anything with `INVALID_PARAMS` for a malformed GUID, `NOT_FOUND` when no registered module has it, and `NOT_SUPPORTED` when the host cannot read foobar2000's module setting. Fails with `OPERATION_FAILED` when foobar2000 does not run the restart; the module then loads at the next start.
 * @experimental
 */
export interface UiSetModuleParams {
    /** GUID of a registered module, as listed by `getModules`. */
    guid: string;
}

/**
 * Parameters for `ui.showContextMenu`.
 * Open the main window's context menu. The menu opens at the pointer if either coordinate is missing, nonpositive or more than 50 physical pixels from the pointer on that axis.
 */
export interface UiShowContextMenuParams {
    /**
     * Horizontal screen coordinate in physical pixels.
     * @default -1
     */
    x?: number;
    /**
     * Vertical screen coordinate in physical pixels.
     * @default -1
     */
    y?: number;
}

/**
 * Parameters for `ui.showCustomMenu`.
 * Show a native popup menu at the system cursor position and wait for the choice. The chosen row is reported as `selectedId` and also announced to the calling window as `ui:menuItemClicked` with `{ id, label }`; dismissing the menu reports `selectedId: null`.
 */
export interface UiShowCustomMenuParams {
    /** The rows. */
    items: UiMenuItem[];
    /**
     * Accepted for compatibility; the menu opens at the system cursor.
     * @default 0
     */
    x?: number;
    /**
     * Accepted for compatibility; the menu opens at the system cursor.
     * @default 0
     */
    y?: number;
    /**
     * With `h`, the size of a rectangle below the cursor the menu must not cover; the menu then opens below it.
     * @default 0
     */
    w?: number;
    /**
     * See `w`.
     * @default 0
     */
    h?: number;
    /**
     * Accepted for compatibility; has no effect.
     * @default false
     */
    suppressDefault?: boolean;
}

/**
 * Parameters for `ui.showNotification`.
 * Show a Windows balloon notification from the plugin's notification icon, creating the icon on first use. At least one of `title` and `body` must be given.
 */
export interface UiShowNotificationParams {
    /**
     * Notification title.
     * @default ""
     */
    title?: string;
    /**
     * Notification body.
     * @default ""
     */
    body?: string;
    /**
     * `true` shows it without the notification sound.
     * @default false
     */
    silent?: boolean;
    /**
     * Display time in milliseconds, as a hint to the shell.
     * @default 5000
     */
    timeout?: number;
}

/**
 * Parameters for `ui.showToast`.
 * Ask the calling window's page to show a toast: nothing is painted natively, the payload is delivered to that window as `ui:toast` with `{ message, duration, type, position }`.
 */
export interface UiShowToastParams {
    /** Toast text. */
    message: string;
    /**
     * Display time in milliseconds.
     * @default 3000
     */
    duration?: number;
    /**
     * Toast kind, passed through to the page.
     * @default "info"
     */
    type?: "info" | "success" | "warning" | "error";
    /**
     * Screen corner, passed through to the page.
     * @default "bottom-right"
     */
    position?: string;
}

/**
 * Parameters for `webview.getSource`.
 * Report the source the host used to load this WebView. A later navigation by the page does not change this record. The call fails with `NOT_FOUND` if the caller is not a WebView of this plugin or the host has not yet loaded a page into it.
 */
export type WebviewGetSourceParams = Record<string, never>;

/**
 * Parameters for `webview.getTemplates`.
 * List the templates that `setTemplate` accepts and name the global active template.
 */
export type WebviewGetTemplatesParams = Record<string, never>;

/**
 * Parameters for `webview.setTemplate`.
 * Make `name` the global active template, then reload the main window, the background window and the panels that follow the global template. Panels and popups with their own template or URL keep their page. The reload starts after the response is sent, so the calling page receives it. A window that shows the development server's page keeps it. Fails with `NOT_FOUND` when no template folder named `name` holds a non-empty `index.html`.
 */
export interface WebviewSetTemplateParams {
    /** Template folder name, as listed in `templates`. */
    name: string;
}

/**
 * Parameters for `window.blur`.
 * Hand the foreground to the window below the calling window in the z-order. Fails when there is no window.
 */
export type WindowBlurParams = Record<string, never>;

/**
 * Parameters for `window.broadcast`.
 * Send a message to every window except the caller, delivered as `window:message` with `{ sourceWindowId, message }`.
 */
export interface WindowBroadcastParams {
    /** The message, delivered as `message` of the event. Passing `null` is treated as omitted. */
    message: JsonValue;
}

/**
 * Parameters for `window.cancelClose`.
 * Keep the calling popup open after it received `window:beforeClose`; ignored when no close is pending. Fails with `NOT_FOUND` when the caller is not a popup.
 */
export type WindowCancelCloseParams = Record<string, never>;

/**
 * Parameters for `window.center`.
 * Center the calling window on the work area of its monitor, keeping its size. Fails in panel mode and when there is no window.
 */
export type WindowCenterParams = Record<string, never>;

/**
 * Parameters for `window.clearClickThroughExcludeRegions`.
 * Remove a popup's click-through exclude rectangles. Targets as `window.setClickThrough` does.
 */
export interface WindowClearClickThroughExcludeRegionsParams {
    /** Id of the popup; omitted or empty, the calling window. */
    windowId?: string;
}

/**
 * Parameters for `window.clearDragRegions`.
 * Remove the calling window's drag rectangles. Fails in panel mode, and with `NOT_FOUND` when the caller is neither the main window nor a popup.
 */
export type WindowClearDragRegionsParams = Record<string, never>;

/**
 * Parameters for `window.clearNoDragRegions`.
 * Remove the calling window's no-drag rectangles. Fails in panel mode, and with `NOT_FOUND` when the caller is neither the main window nor a popup.
 */
export type WindowClearNoDragRegionsParams = Record<string, never>;

/**
 * Parameters for `window.close`.
 * Close the calling window as the system close command does. Succeeds with no operation when there is no window. Fails in panel mode.
 */
export type WindowCloseParams = Record<string, never>;

/**
 * Parameters for `window.closeAllPopups`.
 * Close every popup as their close buttons do.
 */
export type WindowCloseAllPopupsParams = Record<string, never>;

/**
 * Parameters for `window.closePopup`.
 * Close a popup as its close button does, so a popup created with `beforeClose` first gets `window:beforeClose`. `main` fails with `INVALID_PARAMS`, an id no popup has with `NOT_FOUND`.
 */
export interface WindowClosePopupParams {
    /** Id of the popup to close. */
    windowId: string;
}

/**
 * Parameters for `window.confirmClose`.
 * Let the calling popup close after it received `window:beforeClose`; ignored when no close is pending. Fails with `NOT_FOUND` when the caller is not a popup.
 */
export type WindowConfirmCloseParams = Record<string, never>;

/**
 * Parameters for `window.createPopup`.
 * Open a popup window with its own WebView and bridge; at most 8 popups can be open. Works from a DUI/CUI panel too. A rectangle given by `x`, `y`, `width` and `height` that is on no monitor moves into the work area of the nearest one. Fails with `OPERATION_FAILED` when 8 popups are already open or the window cannot be created.
 */
export interface WindowCreatePopupParams {
    /**
     * Page to load. An `http://`, `https://`, `file:///` or `data:` URL is loaded as it is; a path containing `.html` is loaded from the theme (or the development server); anything else, including empty, loads the theme's `index.html` with this value as the `route` query parameter. Every URL except `data:` gets a `windowId` query parameter. A page loaded from an `http://` or `https://` URL can use the bridge only when the calling page already trusts that origin; any other absolute URL loads a page that cannot. Such a page still shows, but its calls fail with `ORIGIN_DENIED` and no event reaches it.
     * @default ""
     */
    url?: string;
    /**
     * Window title.
     * @default ""
     */
    title?: string;
    /** Left edge in physical screen pixels. Fractions are dropped. Omit to center the popup horizontally on the primary monitor. */
    x?: number;
    /** Top edge in physical screen pixels. Fractions are dropped. Omit to center the popup vertically on the primary monitor. */
    y?: number;
    /**
     * Width in physical pixels; fractions are dropped.
     * @default 400
     */
    width?: number;
    /**
     * Height in physical pixels; fractions are dropped.
     * @default 300
     */
    height?: number;
    /**
     * Minimum width for resizing, in physical pixels.
     * @default 200
     */
    minWidth?: number;
    /**
     * Minimum height for resizing, in physical pixels.
     * @default 150
     */
    minHeight?: number;
    /**
     * Maximum width for resizing, in physical pixels; `0` means no bound.
     * @default 0
     */
    maxWidth?: number;
    /**
     * Maximum height for resizing, in physical pixels; `0` means no bound.
     * @default 0
     */
    maxHeight?: number;
    /**
     * Whether the user can resize the popup.
     * @default true
     */
    resizable?: boolean;
    /**
     * Whether to draw the native frame and caption; `false` creates a borderless popup.
     * @default true
     */
    frame?: boolean;
    /**
     * Whether the background is transparent.
     * @default false
     */
    transparent?: boolean;
    /**
     * Keep the popup above every other window. To keep it above the main window only, use the `standard` preset or `behavior.owner: "main"` instead.
     * @default false
     */
    alwaysOnTop?: boolean;
    /** Whether the popup shows on the taskbar and in Alt+Tab; omitted, the preset decides. */
    showInTaskbar?: boolean;
    /**
     * Let mouse input pass through the popup.
     * @default false
     */
    clickThrough?: boolean;
    /**
     * Send `window:beforeClose` and wait for `window.confirmClose` or `window.cancelClose` before closing.
     * @default false
     */
    beforeClose?: boolean;
    /** Behavior preset: `standard`, `miniPlayer` or `desktopLyrics`, case-insensitive, with `-` or `_` allowed (`mini-player`); an unknown value is `standard`. Omitted, no preset. */
    profile?: string;
    /** Behavior overrides on top of the preset, keyed like `resolvedBehavior` of `window.getPopupBehavior`. */
    behavior?: Record<string, JsonValue>;
    /** Backdrop policy overrides on top of the preset, keyed like `resolvedBackdropPolicy` of `window.getBackdropPolicy`. */
    backdropPolicy?: Record<string, JsonValue>;
}

/**
 * Parameters for `window.enterFullscreen`.
 * Enter fullscreen. A window that is already fullscreen fails with `OPERATION_FAILED`. Fails in panel mode without `windowId`.
 */
export interface WindowEnterFullscreenParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
}

/**
 * Parameters for `window.exitFullscreen`.
 * Leave fullscreen and restore the state the window had before. A window that is not fullscreen fails with `OPERATION_FAILED`. Fails in panel mode without `windowId`.
 */
export interface WindowExitFullscreenParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
}

/**
 * Parameters for `window.flash`.
 * Flash the calling window's caption and taskbar button to draw attention, or stop flashing. Fails in panel mode and when there is no window.
 */
export interface WindowFlashParams {
    /**
     * `true` to flash, `false` to stop.
     * @default true
     */
    enabled?: boolean;
    /**
     * How many times to flash.
     * @default 3
     */
    count?: number;
}

/**
 * Parameters for `window.flashTaskbar`.
 * Flash the calling window's taskbar button and caption a number of times. Fails in panel mode and when there is no window.
 */
export interface WindowFlashTaskbarParams {
    /**
     * How many times to flash.
     * @default 3
     */
    count?: number;
}

/**
 * Parameters for `window.focus`.
 * Bring a window to the foreground, restoring it first when minimized and showing it when hidden. An explicit id targets exactly that window; omission targets the caller's top-level window, including the host of a panel. Fails with `NOT_FOUND` when the target no longer exists. Supersedes older popup focus-restoration work without changing the popup's no-activate policy. Success means the request was made; Windows may refuse to grant the foreground.
 */
export interface WindowFocusParams {
    /** `main` or a popup id. Omitted or empty, focus the caller's top-level window, including the foobar2000 host in DUI/CUI panel mode. An unknown explicit id fails with `NOT_FOUND`. */
    windowId?: string;
}

/**
 * Parameters for `window.getAllWindows`.
 * List the main window and every popup with their policies, capabilities and rectangles.
 */
export type WindowGetAllWindowsParams = Record<string, never>;

/**
 * Parameters for `window.getBackdropPolicy`.
 * Report a window's backdrop policy: the overrides set on it and the policy in effect.
 */
export interface WindowGetBackdropPolicyParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
}

/**
 * Parameters for `window.getBounds`.
 * Report a window's rectangle in screen coordinates, in physical pixels, frame included. While the window is minimized this is where Windows parks it, not the geometry it restores to. Without `windowId` this is the calling window, and the rectangle is zero when there is none; an explicit `windowId` no window has fails with `NOT_FOUND`.
 */
export interface WindowGetBoundsParams {
    /** `main` or a popup id. Omitted or empty, the calling window's top-level window. */
    windowId?: string;
}

/**
 * Parameters for `window.getCaptionButtonsWidth`.
 * Report the width of the main window's caption buttons (minimize, maximize, close) in physical pixels at its DPI. Main window only; without one the call reports `138` and `46` rather than failing.
 */
export type WindowGetCaptionButtonsWidthParams = Record<string, never>;

/**
 * Parameters for `window.getCornerPreference`.
 * Report the main window's corner rounding as last set; `default` when there is no main window.
 */
export type WindowGetCornerPreferenceParams = Record<string, never>;

/**
 * Parameters for `window.getCurrentWindowId`.
 * Report the id of the calling window: `main`, a popup id or a panel's id. A caller that cannot be matched gets `main`.
 */
export type WindowGetCurrentWindowIdParams = Record<string, never>;

/**
 * Parameters for `window.getDevServerConfig`.
 * Report whether pages load from a development server instead of the installed files, and that server's address.
 */
export type WindowGetDevServerConfigParams = Record<string, never>;

/**
 * Parameters for `window.getDpiScale`.
 * Report the DPI of the calling window's device context and its ratio to 96; `96` when there is no window.
 */
export type WindowGetDpiScaleParams = Record<string, never>;

/**
 * Parameters for `window.getMaxSize`.
 * Report a window's requested maximum size; `0` means no bound.
 */
export interface WindowGetMaxSizeParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
}

/**
 * Parameters for `window.getMinSize`.
 * Report a window's requested minimum size, which is the value last set rather than the effective window size.
 */
export interface WindowGetMinSizeParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
}

/**
 * Parameters for `window.getMode`.
 * Report the calling page's hosting mode and window id. The main window and popups report `standalone` with `panelMode: false`, including popups opened from a panel. A registered window with an id reports the same id as `window.getCurrentWindowId`. Pages that adapt to panel mode read it on startup; DUI/CUI panels also announce the same fields with `panel:initialized`.
 */
export type WindowGetModeParams = Record<string, never>;

/**
 * Parameters for `window.getPopupBehavior`.
 * Report a popup's behavior preset, the overrides set on it and the behavior in effect. Popups only: `main` fails with `NOT_SUPPORTED`; without `windowId` the calling popup is used, and a caller that is not a popup fails with `NOT_FOUND`.
 */
export interface WindowGetPopupBehaviorParams {
    /** Id of the popup; omitted or empty, the calling popup. */
    windowId?: string;
}

/**
 * Parameters for `window.getState`.
 * Report the calling window's state flags and rectangle. Every flag is sent twice, bare and `is`-prefixed. When there is no window every flag is `false` and the rectangle is zero.
 */
export type WindowGetStateParams = Record<string, never>;

/**
 * Parameters for `window.getTitle`.
 * Report the calling window's title, up to 255 characters; empty when there is no window.
 */
export type WindowGetTitleParams = Record<string, never>;

/**
 * Parameters for `window.getTitlebarHeight`.
 * Report the title bar height of the calling window, the main window or a popup, in physical pixels. A caller that is neither gets the default, `32`.
 */
export type WindowGetTitlebarHeightParams = Record<string, never>;

/**
 * Parameters for `window.getTitlebarInfo`.
 * Report the main window's title bar height, caption button widths and maximized state together, in physical pixels. Main window only; without one the call reports `32`, `138`, `46` and `false`.
 */
export type WindowGetTitlebarInfoParams = Record<string, never>;

/**
 * Parameters for `window.getZoom`.
 * Report the zoom factor of the calling window's WebView, the window's DPI and the Windows text size; the page's `devicePixelRatio` is `dpiScale * textScaleFactor * zoom`. Without a WebView of its own the call reports zoom `1` and leaves out `dpi` and `dpiScale`.
 */
export type WindowGetZoomParams = Record<string, never>;

/**
 * Parameters for `window.hasSavedBounds`.
 * Report whether an earlier session saved the main window's position, which a page can use to decide whether to apply a default size on first launch.
 */
export type WindowHasSavedBoundsParams = Record<string, never>;

/**
 * Parameters for `window.isAlwaysOnTop`.
 * Report whether the calling window is kept above other windows; `false` when there is no window.
 */
export type WindowIsAlwaysOnTopParams = Record<string, never>;

/**
 * Parameters for `window.isClickThrough`.
 * Report whether mouse input passes through a popup. Targets as `window.setClickThrough` does.
 */
export interface WindowIsClickThroughParams {
    /** Id of the popup; omitted or empty, the calling window. */
    windowId?: string;
}

/**
 * Parameters for `window.isFullscreen`.
 * Report whether a window is fullscreen.
 */
export interface WindowIsFullscreenParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
}

/**
 * Parameters for `window.isMaximized`.
 * Report whether the calling window is maximized; `false` when there is no window.
 */
export type WindowIsMaximizedParams = Record<string, never>;

/**
 * Parameters for `window.isMinimized`.
 * Report whether the calling window is minimized; `false` when there is no window.
 */
export type WindowIsMinimizedParams = Record<string, never>;

/**
 * Parameters for `window.isResizable`.
 * Report whether the user can resize a window by its frame.
 */
export interface WindowIsResizableParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
}

/**
 * Parameters for `window.maximize`.
 * Maximize the calling window with the system animation, leaving fullscreen first when it is fullscreen. The request is posted. Fails in panel mode and when there is no window.
 */
export type WindowMaximizeParams = Record<string, never>;

/**
 * Parameters for `window.minimize`.
 * Minimize the calling window with the system animation. The request is posted, so the window changes state after the call returns. Fails in panel mode and when there is no window.
 */
export type WindowMinimizeParams = Record<string, never>;

/**
 * Parameters for `window.refreshWebView`.
 * Redraw the calling window's WebView, which clears rendering left behind by a backdrop change. Fails with `NOT_FOUND` when the calling window has no WebView of its own, as with a DUI/CUI panel.
 */
export type WindowRefreshWebViewParams = Record<string, never>;

/**
 * Parameters for `window.reload`.
 * Clear the browser cache, then reload the calling window's page, so that scripts, styles and images changed on disk take effect. `location.reload()` can take them from the cache. The cache is shared by all windows and panels. Fails with `NOT_FOUND` when the calling window has no WebView of its own, as with a DUI/CUI panel.
 */
export type WindowReloadParams = Record<string, never>;

/**
 * Parameters for `window.resetZoom`.
 * Set the zoom factor of the calling window's WebView back to `1`; as with `window.setZoom`, the default zoom in the preferences no longer applies to it afterwards. Fails with `NOT_FOUND` when the calling window has no WebView of its own, and with `OPERATION_FAILED` when WebView2 refuses the factor.
 */
export type WindowResetZoomParams = Record<string, never>;

/**
 * Parameters for `window.restore`.
 * Restore the calling window from minimized or maximized with the system animation. A fullscreen window leaves fullscreen instead and returns to the state it had before. Fails in panel mode and when there is no window.
 */
export type WindowRestoreParams = Record<string, never>;

/**
 * Parameters for `window.sendMessage`.
 * Send a message to one window, delivered as `window:message` with `{ sourceWindowId, message }`. Fails with `NOT_FOUND` when no window has that id.
 */
export interface WindowSendMessageParams {
    /** Id of the receiving window. */
    targetWindowId: string;
    /** The message, delivered as `message` of the event. Passing `null` is treated as omitted. */
    message: JsonValue;
}

/**
 * Parameters for `window.setAcrylic`.
 * Enable or disable the Acrylic backdrop material on a window. If the effect cannot be applied immediately, the configuration is still saved; the call fails with `OPERATION_FAILED` and includes result fields in the error response. Not supported in panel mode without `windowId`.
 */
export interface WindowSetAcrylicParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * `true` shows acrylic; `false` removes the backdrop set through `setMica` or `setAcrylic`.
     * @default true
     */
    enabled?: boolean;
    /** Dark (`true`) or light (`false`) backdrop; omitted, unchanged. */
    darkMode?: boolean;
}

/**
 * Parameters for `window.setAlwaysOnTop`.
 * Keep the calling window above other windows, or stop doing so. Fails in panel mode and when there is no window.
 */
export interface WindowSetAlwaysOnTopParams {
    /**
     * Whether to keep the window above other windows.
     * @default true
     */
    enabled?: boolean;
}

/**
 * Parameters for `window.setAspectRatio`.
 * Keep a window's client area at a width-to-height ratio while the user resizes it by the frame or through `window.startResize`; `0` removes the lock. The minimum and maximum size take precedence over the ratio. Setting the ratio leaves the current size as it is, and programmatic resizing, maximizing, snapping and fullscreen ignore it. The main window drops the lock when it switches to another template; reloading the same template keeps it. Fails in panel mode without `windowId`, and with `INVALID_PARAMS` when the ratio is negative.
 */
export interface WindowSetAspectRatioParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /** Client-area width divided by height, such as `16 / 9`; `0` removes the lock. */
    ratio: number;
}

/**
 * Parameters for `window.setBackdropPolicy`.
 * Merge per-field overrides into a window's backdrop policy; passing `null` removes that override. Overrides are saved even if the window cannot apply them immediately (such as while hidden at startup); the call then fails with `OPERATION_FAILED`.
 */
export interface WindowSetBackdropPolicyParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /** Overrides keyed like `resolvedBackdropPolicy`, merged into the current ones; a `null` value removes that override. Other keys are stored and echoed but have no effect, and an effect name outside the allowed values leaves the effect in use unchanged. */
    backdropPolicy: Record<string, JsonValue>;
}

/**
 * Parameters for `window.setBackgroundTransparency`.
 * Set the window WebView background to transparent (revealing backdrop material effects) or opaque. Not supported in panel mode without `windowId`. Fails with `OPERATION_FAILED` (carrying result fields when the window has a WebView) if neither the window nor the WebView accepted the change.
 */
export interface WindowSetBackgroundTransparencyParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * `true` for a transparent background, `false` for an opaque one.
     * @default true
     */
    transparent?: boolean;
}

/**
 * Parameters for `window.setBlur`.
 * Enable or disable the blur-behind effect on a window. If the effect cannot be applied immediately, the configuration is still saved; the call fails with `OPERATION_FAILED` and includes `enabled` in the error response. Not supported in panel mode without `windowId`.
 */
export interface WindowSetBlurParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * Whether to blur what is behind the window.
     * @default true
     */
    enabled?: boolean;
}

/**
 * Parameters for `window.setBounds`.
 * Move or resize a window in one call; omitted keys keep their current value and fractions are dropped. Without `windowId` this is the calling window, and the call fails in panel mode and when there is no window. A popup can be targeted by `windowId` from a panel too. A popup whose new rectangle is on no monitor moves into the work area of the nearest one.
 */
export interface WindowSetBoundsParams {
    /** `main` or a popup id. Omitted or empty, the calling window's top-level window. */
    windowId?: string;
    /** Left edge in screen coordinates, in physical pixels. */
    x?: number;
    /** Top edge in screen coordinates, in physical pixels. */
    y?: number;
    /** New width in physical pixels, frame included. */
    width?: number;
    /** New height in physical pixels, frame included. */
    height?: number;
}

/**
 * Parameters for `window.setClickThrough`.
 * Let mouse input pass through a popup to the windows below, except over the rectangles set with `window.setClickThroughExcludeRegions`. Popups only: without `windowId` the calling window is used, and a window that is not a popup fails with `NOT_FOUND`.
 */
export interface WindowSetClickThroughParams {
    /** Id of the popup; omitted or empty, the calling window. */
    windowId?: string;
    /**
     * Whether mouse input passes through.
     * @default true
     */
    enabled?: boolean;
}

/**
 * Parameters for `window.setClickThroughExcludeRegions`.
 * Set the rectangles of a popup that keep taking mouse input while it lets input pass through, replacing the earlier ones. Rectangles are CSS pixels of the popup's page, scaled by its `devicePixelRatio`: the popup's DPI, the Windows text size and the page zoom. Set them again when `devicePixelRatio` changes. Rectangles without a positive width and height are skipped, and at most 32 are kept. Targets as `window.setClickThrough` does.
 */
export interface WindowSetClickThroughExcludeRegionsParams {
    /** Id of the popup; omitted or empty, the calling window. */
    windowId?: string;
    /** The rectangles; omitted, none. */
    regions?: WindowRegion[];
}

/**
 * Parameters for `window.setCornerPreference`.
 * Set the main window's Windows 11 corner rounding. Main window only, whichever window calls; popups manage their corners themselves. Fails in panel mode and when there is no main window.
 */
export interface WindowSetCornerPreferenceParams {
    /**
     * `default` or `round` rounds the corners, `small` rounds them slightly and `none` keeps them square. Any other value rounds them and is reported back as given.
     * @default "default"
     */
    mode?: string;
}

/**
 * Parameters for `window.setDarkMode`.
 * Switch a window's backdrop between dark and light themes. If the change cannot be applied immediately, the configuration is still saved; the call fails with `OPERATION_FAILED` and includes `enabled` in the error response. Not supported in panel mode without `windowId`.
 */
export interface WindowSetDarkModeParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * `true` for the dark variant, `false` for the light one.
     * @default true
     */
    enabled?: boolean;
}

/**
 * Parameters for `window.setDevServerConfig`.
 * Change the development server settings; omitted keys keep their value. They are used the next time a page loads. The response reports both settings as stored. A page can only set a loopback address; the Preferences page accepts any address.
 */
export interface WindowSetDevServerConfigParams {
    /** Whether pages load from the development server. */
    useDevServer?: boolean;
    /** Address of the development server, such as `http://localhost:5173`; stored as given. Only an `http` or `https` URL on a loopback host (`localhost`, `127.x.x.x` or `[::1]`) or an empty string is accepted; any other value fails with `PERMISSION_DENIED` and changes neither setting. */
    devServerUrl?: string;
}

/**
 * Parameters for `window.setDragRegions`.
 * Set draggable rectangles for the calling window (main window or popup), replacing earlier ones. Rectangles use page CSS pixels and are scaled by `devicePixelRatio` (window DPI, text scaling, and zoom). Update these rectangles whenever `devicePixelRatio` changes. Rectangles without positive width and height are ignored. They are removed when the window loads a new page or reloads. In a popup whose page also uses CSS `app-region: drag`, only the CSS applies within the title bar height. Fails in panel mode, or with `NOT_FOUND` if the caller is neither the main window nor a popup.
 */
export interface WindowSetDragRegionsParams {
    /** The drag rectangles; omitted, none. */
    regions?: WindowRegion[];
}

/**
 * Parameters for `window.setFrameless`.
 * Remove or restore the native frame and caption of a window. Fails in panel mode without `windowId`.
 */
export interface WindowSetFramelessParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * `true` removes the frame, `false` restores it.
     * @default true
     */
    frameless?: boolean;
}

/**
 * Parameters for `window.setFullscreen`.
 * Enter or leave fullscreen. Setting the state the window already has succeeds. Leaving fullscreen restores the rectangle, the maximized state and the always-on-top state the window had before. Fails in panel mode without `windowId`.
 */
export interface WindowSetFullscreenParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * `true` to enter fullscreen, `false` to leave it.
     * @default true
     */
    enabled?: boolean;
}

/**
 * Parameters for `window.setMaximizeButtonRegion`.
 * Register the custom maximize button rectangle on the main window to enable Windows 11 Snap layouts. The rectangle uses page CSS pixels and scales with `devicePixelRatio`. It replaces any previous rectangle; omitting `region` or passing non-positive dimensions clears the registration. When the window is frameless, resizable, and not fullscreen, the host reports this area as the system maximize button while forwarding mouse events to the page (preserving CSS hover styles and click handlers). On Windows 10 or in other states, the area behaves as normal page content. Re-register whenever button layout moves or `devicePixelRatio` changes. Page reload or navigation clears this registration. Main window only: fails with `NOT_SUPPORTED` from popups, in panel mode, or with `NOT_FOUND` without a window.
 */
export interface WindowSetMaximizeButtonRegionParams {
    /** Custom maximize button bounding box in CSS pixels; omitted or zero-sized to clear. */
    region?: WindowRegion;
}

/**
 * Parameters for `window.setMaxSize`.
 * Set a window's maximum size; `0` removes the bound and fractions are dropped. The host keeps it in DIPs of the target window, so it reads back within 1 px (`0` exactly). A window larger than the new maximum shrinks at once, unless it is maximized, fullscreen or minimized. The main window drops the bound when it switches to another template; reloading the same template keeps it. Fails in panel mode without `windowId`.
 */
export interface WindowSetMaxSizeParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * Maximum width in physical pixels; `0` removes the bound.
     * @default 0
     */
    width?: number;
    /**
     * Maximum height in physical pixels; `0` removes the bound.
     * @default 0
     */
    height?: number;
}

/**
 * Parameters for `window.setMica`.
 * Enable or disable the Mica backdrop material on a window. If the effect cannot be applied immediately (such as while the window is hidden at startup), the configuration is still saved; the call fails with `OPERATION_FAILED` and includes result fields in the error response. Not supported in panel mode without `windowId`.
 */
export interface WindowSetMicaParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * `true` shows Mica; `false` removes the backdrop set through `setMica` or `setAcrylic`.
     * @default true
     */
    enabled?: boolean;
    /**
     * `mica-alt` for the tabbed variant; any other value is `mica`.
     * @default "mica"
     */
    variant?: string;
    /** Dark (`true`) or light (`false`) backdrop; omitted, unchanged. */
    darkMode?: boolean;
}

/**
 * Parameters for `window.setMicaEffect`.
 * Same as `window.setMica`.
 */
export interface WindowSetMicaEffectParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * `true` shows Mica; `false` removes the backdrop set through `setMica` or `setAcrylic`.
     * @default true
     */
    enabled?: boolean;
    /**
     * `mica-alt` for the tabbed variant; any other value is `mica`.
     * @default "mica"
     */
    variant?: string;
    /** Dark (`true`) or light (`false`) backdrop; omitted, unchanged. */
    darkMode?: boolean;
}

/**
 * Parameters for `window.setMinSize`.
 * Set a window's minimum size; fractions are dropped. The host keeps it in DIPs of the target window, so it reads back within 1 px. A window smaller than the new minimum grows at once, unless it is maximized, fullscreen or minimized (a minimized window grows when restored). The main window returns to its default minimum when it switches to another template; reloading the same template keeps the value. Fails in panel mode without `windowId`.
 */
export interface WindowSetMinSizeParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * Minimum width in physical pixels; `0` or less lowers it to 1 DIP.
     * @default 0
     */
    width?: number;
    /**
     * Minimum height in physical pixels; `0` or less lowers it to 1 DIP.
     * @default 0
     */
    height?: number;
}

/**
 * Parameters for `window.setNoDragRegions`.
 * Set non-draggable exclusion rectangles (such as buttons inside a drag area), replacing earlier ones. Rectangles use page CSS pixels and are scaled by `devicePixelRatio`. Update these rectangles whenever `devicePixelRatio` changes. Rectangles without positive width and height are ignored. They are removed when the window loads a new page or reloads. Fails in panel mode, or with `NOT_FOUND` if the caller is neither the main window nor a popup.
 */
export interface WindowSetNoDragRegionsParams {
    /** The no-drag rectangles; omitted, none. */
    regions?: WindowRegion[];
}

/**
 * Parameters for `window.setPopupBehavior`.
 * Change a popup's behavior preset or its per-field overrides at runtime, then announce the result with `window:behaviorChanged`. `profile` and `behavior` are independent: passing one leaves the other alone. Targets as `window.getPopupBehavior` does; an unknown preset fails with `INVALID_PARAMS`.
 */
export interface WindowSetPopupBehaviorParams {
    /** Id of the popup; omitted or empty, the calling popup. */
    windowId?: string;
    /** New preset: `standard`, `miniPlayer` or `desktopLyrics`, case-insensitive, with `-` or `_` allowed (`mini-player`). */
    profile?: string;
    /** Overrides merged into the current ones; a `null` value removes that override. */
    behavior?: Record<string, JsonValue>;
}

/**
 * Parameters for `window.setPosition`.
 * Move the calling window's top-left corner, keeping its size; fractions are dropped. A popup moved onto no monitor goes into the work area of the nearest one instead. Fails in panel mode and when there is no window.
 */
export interface WindowSetPositionParams {
    /**
     * Left edge in screen coordinates, in physical pixels.
     * @default 0
     */
    x?: number;
    /**
     * Top edge in screen coordinates, in physical pixels.
     * @default 0
     */
    y?: number;
}

/**
 * Parameters for `window.setResizable`.
 * Set whether the user can resize a window by its frame. Setting the value the window already has succeeds. The main window becomes resizable again when it switches to another template; reloading the same template keeps the value. Fails in panel mode without `windowId`, and with `OPERATION_FAILED` when Windows refuses the new style; that failure carries `windowId`.
 */
export interface WindowSetResizableParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
    /**
     * Whether the user can resize the window by its frame.
     * @default true
     */
    resizable?: boolean;
}

/**
 * Parameters for `window.setSize`.
 * Resize the calling window, keeping its position; fractions are dropped. The size stays within the window's minimum and maximum, and the response does not say whether it was held back. Fails in panel mode and when there is no window.
 */
export interface WindowSetSizeParams {
    /**
     * New width in physical pixels, frame included.
     * @default 800
     */
    width?: number;
    /**
     * New height in physical pixels, frame included.
     * @default 600
     */
    height?: number;
}

/**
 * Parameters for `window.setTitle`.
 * Set the calling window's title, shown in the title bar and on the taskbar. Fails in panel mode and when there is no window.
 */
export interface WindowSetTitleParams {
    /**
     * The new title.
     * @default "foobar2000"
     */
    title?: string;
}

/**
 * Parameters for `window.setTitlebarHeight`.
 * Set the title bar height of the calling window, the main window or a popup; a popup's height leaves the main window alone. The height must be 24 to 100, otherwise the call fails with `INVALID_PARAMS`. Fails in panel mode, and with `NOT_FOUND` when the caller is neither the main window nor a popup.
 */
export interface WindowSetTitlebarHeightParams {
    /**
     * Title bar height in physical pixels, 24 to 100; fractions are dropped.
     * @default 32
     */
    height?: number;
}

/**
 * Parameters for `window.setZoom`.
 * Set the zoom factor of the calling window's WebView. From then on, for the rest of the session, the default zoom in the preferences no longer applies to this WebView. Fails with `NOT_FOUND` when the calling window has no WebView of its own, and with `OPERATION_FAILED` when WebView2 refuses the factor; that failure carries the `zoom` in effect.
 */
export interface WindowSetZoomParams {
    /**
     * Zoom factor; `1` is 100 %.
     * @default 1
     */
    zoom?: number;
}

/**
 * Parameters for `window.setZoomForDpi`.
 * Set the zoom factor of the calling window's WebView to `dpi / 96`; as with `window.setZoom`, the default zoom in the preferences no longer applies to it afterwards. Fails with `NOT_FOUND` when the calling window has no WebView of its own, and with `OPERATION_FAILED` when WebView2 refuses the factor; that failure carries the result fields.
 */
export interface WindowSetZoomForDpiParams {
    /**
     * DPI to match; `0` or less uses the window's DPI, or `96` when it is unknown.
     * @default 0
     */
    dpi?: number;
}

/**
 * Parameters for `window.showSystemMenu`.
 * Open the calling window's system menu (restore, move, size, minimize, maximize, close) and run the command picked from it. The position and size are physical screen pixels; fractions are dropped. With a positive `w` and `h` the menu opens below the rectangle `x`, `y`, `w`, `h` and keeps clear of it; otherwise it opens at `x`, `y`. Fails in panel mode, when there is no window, and with `OPERATION_FAILED` when Windows provides no menu.
 */
export interface WindowShowSystemMenuParams {
    /**
     * Left edge of the rectangle to keep clear, or the menu position when `w` or `h` is not positive.
     * @default 0
     */
    x?: number;
    /**
     * Top edge of the rectangle to keep clear, or the menu position when `w` or `h` is not positive.
     * @default 0
     */
    y?: number;
    /**
     * Width of the rectangle to keep clear.
     * @default 0
     */
    w?: number;
    /**
     * Height of the rectangle to keep clear.
     * @default 0
     */
    h?: number;
}

/**
 * Parameters for `window.startDrag`.
 * Start moving the calling window with the mouse or a finger, as pressing its title bar does. Call it from a `pointerdown` handler. `mousedown` works for the mouse only: for a finger it fires after the finger is lifted, and the call then has no effect. Once the window follows the finger, the page receives `pointercancel`. Fails in panel mode and when there is no window.
 */
export type WindowStartDragParams = Record<string, never>;

/**
 * Parameters for `window.startResize`.
 * Start resizing the calling window from one edge or corner with the mouse or a finger. Call it from a `pointerdown` handler; `mousedown` works for the mouse only, as in `window.startDrag`. Fails in panel mode and when there is no window.
 */
export interface WindowStartResizeParams {
    /**
     * Edge or corner to drag: `left`, `right`, `top`, `bottom`, `topleft`, `topright`, `bottomleft` or `bottomright`. Any other value drags the bottom-right corner.
     * @default "bottomright"
     */
    edge?: string;
}

/**
 * Parameters for `window.toggleAlwaysOnTop`.
 * Flip whether the calling window is kept above other windows. Fails in panel mode, and with `enabled: false` when there is no window.
 */
export type WindowToggleAlwaysOnTopParams = Record<string, never>;

/**
 * Parameters for `window.toggleFullscreen`.
 * Enter fullscreen, or leave it when the window is fullscreen. Fails in panel mode without `windowId`.
 */
export interface WindowToggleFullscreenParams {
    /** Target window: `main` or a popup id; omitted or empty, the calling window. There is no fallback to the main window: a caller that is not one of the plugin's windows fails with `NOT_FOUND`, and a DUI/CUI panel with `PANEL_MODE_UNSUPPORTED`. */
    windowId?: string;
}

/**
 * Parameters for `window.toggleMaximize`.
 * Maximize the calling window, or restore it when it is maximized. A fullscreen window leaves fullscreen instead. Fails in panel mode, and with `maximized: false` when there is no window.
 */
export type WindowToggleMaximizeParams = Record<string, never>;
// ── API-name → Params map ────────────────────────────────────────────────
/**
 * Map from each declared method name to its `*Params` type.
 */
export interface ApiParamsMap {
    "artwork.getAvailableArtwork": ArtworkGetAvailableArtworkParams;
    "artwork.getAvailableTypes": ArtworkGetAvailableTypesParams;
    "artwork.getBatch": ArtworkGetBatchParams;
    "artwork.getByPath": ArtworkGetByPathParams;
    "artwork.getByPlaylistItem": ArtworkGetByPlaylistItemParams;
    "artwork.getCurrent": ArtworkGetCurrentParams;
    "artwork.getFb2kUrl": ArtworkGetFb2kUrlParams;
    "artwork.getFb2kUrlByPath": ArtworkGetFb2kUrlByPathParams;
    "artwork.getFb2kUrlByPathBatch": ArtworkGetFb2kUrlByPathBatchParams;
    "artwork.getFolderImages": ArtworkGetFolderImagesParams;
    "artwork.getForTrack": ArtworkGetForTrackParams;
    "artwork.getLyrics": ArtworkGetLyricsParams;
    "artwork.getMetadata": ArtworkGetMetadataParams;
    "audio.analyzeBPM": AudioAnalyzeBPMParams;
    /** @experimental */
    "audio.beginSplice": AudioBeginSpliceParams;
    /** @experimental */
    "audio.cancelDecodePcm": AudioCancelDecodePcmParams;
    "audio.cancelFullWaveform": AudioCancelFullWaveformParams;
    /** @experimental */
    "audio.cancelSplice": AudioCancelSpliceParams;
    /** @experimental */
    "audio.commitSplice": AudioCommitSpliceParams;
    /** @experimental */
    "audio.decodePcm": AudioDecodePcmParams;
    "audio.generateFullWaveform": AudioGenerateFullWaveformParams;
    /** @experimental */
    "audio.getAudioStreams": AudioGetAudioStreamsParams;
    /** @experimental */
    "audio.getAudioStreamSelection": AudioGetAudioStreamSelectionParams;
    "audio.getOutputInfo": AudioGetOutputInfoParams;
    /** @experimental */
    "audio.getPcmDebugState": AudioGetPcmDebugStateParams;
    "audio.getSpectrum": AudioGetSpectrumParams;
    "audio.getSpectrumDebugState": AudioGetSpectrumDebugStateParams;
    /** @experimental */
    "audio.getSpliceState": AudioGetSpliceStateParams;
    "audio.getStreamInfo": AudioGetStreamInfoParams;
    "audio.getWaveform": AudioGetWaveformParams;
    "audio.isVisualizationAvailable": AudioIsVisualizationAvailableParams;
    /** @experimental */
    "audio.setAudioStream": AudioSetAudioStreamParams;
    "audio.setChannelMode": AudioSetChannelModeParams;
    "audio.subscribeSpectrum": AudioSubscribeSpectrumParams;
    /** @experimental */
    "audio.subscribeStream": AudioSubscribeStreamParams;
    "audio.unsubscribeSpectrum": AudioUnsubscribeSpectrumParams;
    /** @experimental */
    "audio.unsubscribeStream": AudioUnsubscribeStreamParams;
    "clipboard.read": ClipboardReadParams;
    "clipboard.write": ClipboardWriteParams;
    "clipboard.writeFiles": ClipboardWriteFilesParams;
    "clipboard.writeHTML": ClipboardWriteHTMLParams;
    "config.export": ConfigExportParams;
    "config.get": ConfigGetParams;
    "config.getActiveDspPreset": ConfigGetActiveDspPresetParams;
    "config.getAdvancedConfig": ConfigGetAdvancedConfigParams;
    "config.getAdvancedConfigValue": ConfigGetAdvancedConfigValueParams;
    "config.getAll": ConfigGetAllParams;
    "config.getComponents": ConfigGetComponentsParams;
    "config.getCursorFollowPlayback": ConfigGetCursorFollowPlaybackParams;
    "config.getDspPresets": ConfigGetDspPresetsParams;
    "config.getLibraryFilePatterns": ConfigGetLibraryFilePatternsParams;
    "config.getLibraryStatus": ConfigGetLibraryStatusParams;
    "config.getOutputConfig": ConfigGetOutputConfigParams;
    "config.getOutputDevices": ConfigGetOutputDevicesParams;
    "config.getPlaybackFollowCursor": ConfigGetPlaybackFollowCursorParams;
    "config.getPreferencesPages": ConfigGetPreferencesPagesParams;
    "config.getPreferencesStandardGuids": ConfigGetPreferencesStandardGuidsParams;
    "config.getReplaygainMode": ConfigGetReplaygainModeParams;
    "config.getVersionInfo": ConfigGetVersionInfoParams;
    "config.remove": ConfigRemoveParams;
    "config.resetAdvancedConfig": ConfigResetAdvancedConfigParams;
    "config.set": ConfigSetParams;
    "config.setActiveDspPreset": ConfigSetActiveDspPresetParams;
    "config.setAdvancedConfigValue": ConfigSetAdvancedConfigValueParams;
    "config.setCursorFollowPlayback": ConfigSetCursorFollowPlaybackParams;
    "config.setOutputBuffer": ConfigSetOutputBufferParams;
    "config.setOutputDevice": ConfigSetOutputDeviceParams;
    "config.setPlaybackFollowCursor": ConfigSetPlaybackFollowCursorParams;
    "config.setReplaygainMode": ConfigSetReplaygainModeParams;
    "config.showLibraryPreferences": ConfigShowLibraryPreferencesParams;
    "console.error": ConsoleErrorParams;
    "console.log": ConsoleLogParams;
    "console.read": ConsoleReadParams;
    "console.warn": ConsoleWarnParams;
    "credential.create": CredentialCreateParams;
    "credential.get": CredentialGetParams;
    "credential.list": CredentialListParams;
    "credential.remove": CredentialRemoveParams;
    "credential.store": CredentialStoreParams;
    "cursor.isHidden": CursorIsHiddenParams;
    "cursor.setHidden": CursorSetHiddenParams;
    "dialog.confirm": DialogConfirmParams;
    "dialog.openFile": DialogOpenFileParams;
    "dialog.openFolder": DialogOpenFolderParams;
    "dialog.saveFile": DialogSaveFileParams;
    "discovery.executeContextMenuByPath": DiscoveryExecuteContextMenuByPathParams;
    "discovery.executeContextMenuCommand": DiscoveryExecuteContextMenuCommandParams;
    "discovery.executeMainMenuCommand": DiscoveryExecuteMainMenuCommandParams;
    "discovery.getAllServices": DiscoveryGetAllServicesParams;
    "discovery.getComponents": DiscoveryGetComponentsParams;
    "discovery.getContextMenuCommands": DiscoveryGetContextMenuCommandsParams;
    "discovery.getContextMenuTree": DiscoveryGetContextMenuTreeParams;
    "discovery.getDspEntries": DiscoveryGetDspEntriesParams;
    "discovery.getInputFormats": DiscoveryGetInputFormatsParams;
    "discovery.getMainMenuCommands": DiscoveryGetMainMenuCommandsParams;
    "discovery.getMainMenuGroups": DiscoveryGetMainMenuGroupsParams;
    "discovery.getOutputDevices": DiscoveryGetOutputDevicesParams;
    "discovery.getPreferencePages": DiscoveryGetPreferencePagesParams;
    "discovery.getUIElements": DiscoveryGetUIElementsParams;
    "discovery.searchCommands": DiscoverySearchCommandsParams;
    /** @experimental */
    "dnd.cancelCopy": DndCancelCopyParams;
    /** @experimental */
    "dnd.cancelResolve": DndCancelResolveParams;
    /** @experimental */
    "dnd.commitCopy": DndCommitCopyParams;
    "dnd.getCapabilities": DndGetCapabilitiesParams;
    /** @experimental */
    "dnd.getCopyState": DndGetCopyStateParams;
    /** @experimental */
    "dnd.getHoverSummary": DndGetHoverSummaryParams;
    "dnd.getPathsAsync": DndGetPathsAsyncParams;
    /** @experimental */
    "dnd.getPlaylistSnapshot": DndGetPlaylistSnapshotParams;
    /** @experimental */
    "dnd.getReceiveState": DndGetReceiveStateParams;
    /** @experimental */
    "dnd.getResolvedItems": DndGetResolvedItemsParams;
    /** @experimental */
    "dnd.getResolveState": DndGetResolveStateParams;
    /** @experimental */
    "dnd.prepareCopy": DndPrepareCopyParams;
    "dnd.prepareDrag": DndPrepareDragParams;
    /** @experimental */
    "dnd.prepareNewPlaylistCopy": DndPrepareNewPlaylistCopyParams;
    /** @experimental */
    "dnd.releaseCopy": DndReleaseCopyParams;
    /** @experimental */
    "dnd.releaseResolved": DndReleaseResolvedParams;
    /** @experimental */
    "dnd.resolveAsync": DndResolveAsyncParams;
    /** @experimental */
    "dnd.revokeReceiveRegion": DndRevokeReceiveRegionParams;
    /** @experimental */
    "dnd.setReceiveEnabled": DndSetReceiveEnabledParams;
    /** @experimental */
    "dnd.setReceiveRegion": DndSetReceiveRegionParams;
    "dnd.startDrag": DndStartDragParams;
    /** @experimental */
    "dnd.suggestPlaylistName": DndSuggestPlaylistNameParams;
    "dsp.addDsp": DspAddDspParams;
    "dsp.applyPreset": DspApplyPresetParams;
    "dsp.getAvailable": DspGetAvailableParams;
    "dsp.getChain": DspGetChainParams;
    "dsp.getEqualizer": DspGetEqualizerParams;
    "dsp.getPresets": DspGetPresetsParams;
    "dsp.moveDsp": DspMoveDspParams;
    "dsp.removeDsp": DspRemoveDspParams;
    "dsp.setChain": DspSetChainParams;
    "dsp.setEqualizer": DspSetEqualizerParams;
    "dsp.showConfig": DspShowConfigParams;
    "event.emit": EventEmitParams;
    "event.emitTo": EventEmitToParams;
    "file.cancelOp": FileCancelOpParams;
    "file.copy": FileCopyParams;
    "file.copyAsync": FileCopyAsyncParams;
    "file.delete": FileDeleteParams;
    "file.deleteAsync": FileDeleteAsyncParams;
    "file.exists": FileExistsParams;
    "file.getInfo": FileGetInfoParams;
    "file.list": FileListParams;
    "file.mkdir": FileMkdirParams;
    "file.move": FileMoveParams;
    "file.moveAsync": FileMoveAsyncParams;
    "file.read": FileReadParams;
    "file.rename": FileRenameParams;
    "file.write": FileWriteParams;
    "http.abort": HttpAbortParams;
    "http.delete": HttpDeleteParams;
    "http.download": HttpDownloadParams;
    "http.fetch": HttpFetchParams;
    "http.get": HttpGetParams;
    "http.head": HttpHeadParams;
    "http.patch": HttpPatchParams;
    "http.post": HttpPostParams;
    "http.put": HttpPutParams;
    "http.requestLocalAccess": HttpRequestLocalAccessParams;
    "jitQueue.clear": JitQueueClearParams;
    "jitQueue.enqueueNext": JitQueueEnqueueNextParams;
    "jitQueue.getState": JitQueueGetStateParams;
    "jitQueue.notifyEmpty": JitQueueNotifyEmptyParams;
    "jitQueue.playNow": JitQueuePlayNowParams;
    "jitQueue.preloadBatch": JitQueuePreloadBatchParams;
    "jitQueue.skip": JitQueueSkipParams;
    "jitQueue.stop": JitQueueStopParams;
    /** @experimental */
    "jitSession.adoptNative": JitSessionAdoptNativeParams;
    /** @experimental */
    "jitSession.claimControl": JitSessionClaimControlParams;
    /** @experimental */
    "jitSession.create": JitSessionCreateParams;
    /** @experimental */
    "jitSession.discover": JitSessionDiscoverParams;
    /** @experimental */
    "jitSession.getCapabilities": JitSessionGetCapabilitiesParams;
    /** @experimental */
    "jitSession.getNativeContext": JitSessionGetNativeContextParams;
    /** @experimental */
    "jitSession.getOperation": JitSessionGetOperationParams;
    /** @experimental */
    "jitSession.getState": JitSessionGetStateParams;
    /** @experimental */
    "jitSession.play": JitSessionPlayParams;
    /** @experimental */
    "jitSession.playNative": JitSessionPlayNativeParams;
    /** @experimental */
    "jitSession.prepareAdoption": JitSessionPrepareAdoptionParams;
    /** @experimental */
    "jitSession.release": JitSessionReleaseParams;
    /** @experimental */
    "jitSession.setNativeNext": JitSessionSetNativeNextParams;
    /** @experimental */
    "jitSession.setNativeQueue": JitSessionSetNativeQueueParams;
    /** @experimental */
    "jitSession.setNext": JitSessionSetNextParams;
    /** @experimental */
    "jitSession.skip": JitSessionSkipParams;
    /** @experimental */
    "jitSession.stop": JitSessionStopParams;
    "keyboard.getRegisteredHotkeys": KeyboardGetRegisteredHotkeysParams;
    "keyboard.registerHotkey": KeyboardRegisterHotkeyParams;
    /** @deprecated Has no effect and will be removed in 3.0; listen for `keydown` in the page instead. */
    "keyboard.registerShortcut": KeyboardRegisterShortcutParams;
    "keyboard.setReservedKeys": KeyboardSetReservedKeysParams;
    "keyboard.unregisterHotkey": KeyboardUnregisterHotkeyParams;
    /** @experimental */
    "library.addListToPlaylist": LibraryAddListToPlaylistParams;
    "library.addToPlaylist": LibraryAddToPlaylistParams;
    "library.browseDirectory": LibraryBrowseDirectoryParams;
    "library.browseTree": LibraryBrowseTreeParams;
    /** @experimental */
    "library.createList": LibraryCreateListParams;
    "library.getAlbums": LibraryGetAlbumsParams;
    "library.getAlbumTracks": LibraryGetAlbumTracksParams;
    "library.getAll": LibraryGetAllParams;
    "library.getArtistAlbums": LibraryGetArtistAlbumsParams;
    "library.getArtists": LibraryGetArtistsParams;
    "library.getArtistTracks": LibraryGetArtistTracksParams;
    "library.getByPath": LibraryGetByPathParams;
    "library.getCacheStats": LibraryGetCacheStatsParams;
    "library.getChanges": LibraryGetChangesParams;
    "library.getCount": LibraryGetCountParams;
    "library.getFieldValues": LibraryGetFieldValuesParams;
    "library.getGenres": LibraryGetGenresParams;
    /** @experimental */
    "library.getListTracks": LibraryGetListTracksParams;
    "library.getRandomTracks": LibraryGetRandomTracksParams;
    "library.getRecentlyAdded": LibraryGetRecentlyAddedParams;
    "library.getRoots": LibraryGetRootsParams;
    "library.getStats": LibraryGetStatsParams;
    "library.getStatus": LibraryGetStatusParams;
    "library.getTracks": LibraryGetTracksParams;
    "library.invalidateCache": LibraryInvalidateCacheParams;
    "library.isEnabled": LibraryIsEnabledParams;
    "library.query": LibraryQueryParams;
    "library.refresh": LibraryRefreshParams;
    /** @experimental */
    "library.releaseList": LibraryReleaseListParams;
    "library.rescan": LibraryRescanParams;
    "library.search": LibrarySearchParams;
    "log.clear": LogClearParams;
    "log.read": LogReadParams;
    "log.write": LogWriteParams;
    "lyrics.exists": LyricsExistsParams;
    "lyrics.get": LyricsGetParams;
    "lyrics.save": LyricsSaveParams;
    /** @experimental */
    "media.getContainerInfo": MediaGetContainerInfoParams;
    /** @experimental */
    "media.getKeyframes": MediaGetKeyframesParams;
    /** @experimental */
    "media.getStreamUrl": MediaGetStreamUrlParams;
    /** @experimental */
    "media.readSubtitleTrack": MediaReadSubtitleTrackParams;
    "menu.close": MenuCloseParams;
    "menu.getContextMenu": MenuGetContextMenuParams;
    "menu.getMainMenu": MenuGetMainMenuParams;
    "menu.runContextCommand": MenuRunContextCommandParams;
    "menu.runContextCommandById": MenuRunContextCommandByIdParams;
    "menu.runMainMenuCommand": MenuRunMainMenuCommandParams;
    "menu.show": MenuShowParams;
    "menu.showNativePopup": MenuShowNativePopupParams;
    "metadata.cancelProbe": MetadataCancelProbeParams;
    "metadata.embedArtwork": MetadataEmbedArtworkParams;
    "metadata.probeBatchAsync": MetadataProbeBatchAsyncParams;
    "metadata.read": MetadataReadParams;
    "metadata.readBatch": MetadataReadBatchParams;
    "metadata.readByPath": MetadataReadByPathParams;
    "metadata.readRaw": MetadataReadRawParams;
    "metadata.removeEmbeddedArt": MetadataRemoveEmbeddedArtParams;
    "metadata.removeField": MetadataRemoveFieldParams;
    "metadata.removeTag": MetadataRemoveTagParams;
    "metadata.setBrowseInfo": MetadataSetBrowseInfoParams;
    "metadata.write": MetadataWriteParams;
    "metadata.writeBatch": MetadataWriteBatchParams;
    "misc.exit": MiscExitParams;
    "misc.getComponentPath": MiscGetComponentPathParams;
    "misc.getFoobarPath": MiscGetFoobarPathParams;
    "misc.getProfilePath": MiscGetProfilePathParams;
    "misc.restart": MiscRestartParams;
    "misc.showConsole": MiscShowConsoleParams;
    "misc.showLibrarySearch": MiscShowLibrarySearchParams;
    "misc.showPopupMessage": MiscShowPopupMessageParams;
    "misc.showPreferences": MiscShowPreferencesParams;
    "output.getDevices": OutputGetDevicesParams;
    "output.getEntries": OutputGetEntriesParams;
    "output.getSettings": OutputGetSettingsParams;
    "panel.getColours": PanelGetColoursParams;
    "panel.getConfig": PanelGetConfigParams;
    "panel.setConfig": PanelSetConfigParams;
    "playback.getCurrentTrack": PlaybackGetCurrentTrackParams;
    "playback.getCurrentTrackIndex": PlaybackGetCurrentTrackIndexParams;
    "playback.getPlaybackOrder": PlaybackGetPlaybackOrderParams;
    "playback.getPlayingPlaylist": PlaybackGetPlayingPlaylistParams;
    "playback.getPosition": PlaybackGetPositionParams;
    "playback.getState": PlaybackGetStateParams;
    "playback.getStopAfterCurrent": PlaybackGetStopAfterCurrentParams;
    "playback.getVolume": PlaybackGetVolumeParams;
    "playback.mute": PlaybackMuteParams;
    "playback.next": PlaybackNextParams;
    "playback.pause": PlaybackPauseParams;
    "playback.play": PlaybackPlayParams;
    "playback.playOrPause": PlaybackPlayOrPauseParams;
    "playback.playPath": PlaybackPlayPathParams;
    "playback.playPaths": PlaybackPlayPathsParams;
    "playback.playPause": PlaybackPlayPauseParams;
    "playback.previous": PlaybackPreviousParams;
    "playback.random": PlaybackRandomParams;
    "playback.setPlaybackOrder": PlaybackSetPlaybackOrderParams;
    "playback.setPosition": PlaybackSetPositionParams;
    "playback.setStopAfterCurrent": PlaybackSetStopAfterCurrentParams;
    "playback.setVolume": PlaybackSetVolumeParams;
    "playback.stop": PlaybackStopParams;
    "playback.toggleMute": PlaybackToggleMuteParams;
    "playback.toggleStopAfterCurrent": PlaybackToggleStopAfterCurrentParams;
    "playback.volumeDown": PlaybackVolumeDownParams;
    "playback.volumeUp": PlaybackVolumeUpParams;
    "playcount.get": PlaycountGetParams;
    "playcount.getBatch": PlaycountGetBatchParams;
    "playcount.getStats": PlaycountGetStatsParams;
    "playcount.set": PlaycountSetParams;
    "playlist.addHandles": PlaylistAddHandlesParams;
    "playlist.addPaths": PlaylistAddPathsParams;
    "playlist.addPathsAsync": PlaylistAddPathsAsyncParams;
    "playlist.addPathsSequential": PlaylistAddPathsSequentialParams;
    "playlist.clear": PlaylistClearParams;
    "playlist.convertToAutoplaylist": PlaylistConvertToAutoplaylistParams;
    "playlist.create": PlaylistCreateParams;
    "playlist.createAutoplaylist": PlaylistCreateAutoplaylistParams;
    "playlist.createManagedAutoplaylist": PlaylistCreateManagedAutoplaylistParams;
    "playlist.deselectAll": PlaylistDeselectAllParams;
    "playlist.duplicate": PlaylistDuplicateParams;
    "playlist.focusTrack": PlaylistFocusTrackParams;
    "playlist.getActive": PlaylistGetActiveParams;
    "playlist.getAll": PlaylistGetAllParams;
    "playlist.getAutoplaylistConfig": PlaylistGetAutoplaylistConfigParams;
    "playlist.getAutoplaylistInfo": PlaylistGetAutoplaylistInfoParams;
    "playlist.getAutoplaylistQuery": PlaylistGetAutoplaylistQueryParams;
    "playlist.getAvailableColumns": PlaylistGetAvailableColumnsParams;
    "playlist.getCount": PlaylistGetCountParams;
    "playlist.getFocusedTrack": PlaylistGetFocusedTrackParams;
    "playlist.getFocusTrack": PlaylistGetFocusTrackParams;
    "playlist.getGroupRuns": PlaylistGetGroupRunsParams;
    "playlist.getLockInfo": PlaylistGetLockInfoParams;
    "playlist.getMatchingRows": PlaylistGetMatchingRowsParams;
    "playlist.getPlaying": PlaylistGetPlayingParams;
    "playlist.getSelectedTracks": PlaylistGetSelectedTracksParams;
    "playlist.getSelection": PlaylistGetSelectionParams;
    "playlist.getTrackCount": PlaylistGetTrackCountParams;
    "playlist.getTracks": PlaylistGetTracksParams;
    "playlist.getTracksAt": PlaylistGetTracksAtParams;
    "playlist.getUndoState": PlaylistGetUndoStateParams;
    "playlist.insertTracks": PlaylistInsertTracksParams;
    "playlist.isAutoplaylist": PlaylistIsAutoplaylistParams;
    "playlist.isLocked": PlaylistIsLockedParams;
    "playlist.lock": PlaylistLockParams;
    "playlist.moveTracks": PlaylistMoveTracksParams;
    "playlist.playTrack": PlaylistPlayTrackParams;
    "playlist.redo": PlaylistRedoParams;
    "playlist.remove": PlaylistRemoveParams;
    "playlist.removeAutoplaylist": PlaylistRemoveAutoplaylistParams;
    "playlist.removeSelectedTracks": PlaylistRemoveSelectedTracksParams;
    "playlist.removeTracks": PlaylistRemoveTracksParams;
    "playlist.rename": PlaylistRenameParams;
    "playlist.reorder": PlaylistReorderParams;
    "playlist.reorderPlaylists": PlaylistReorderPlaylistsParams;
    "playlist.replaceAllAndPlay": PlaylistReplaceAllAndPlayParams;
    "playlist.reverse": PlaylistReverseParams;
    "playlist.selectAll": PlaylistSelectAllParams;
    "playlist.setActive": PlaylistSetActiveParams;
    "playlist.setAutoplaylistConfig": PlaylistSetAutoplaylistConfigParams;
    "playlist.setAutoplaylistQuery": PlaylistSetAutoplaylistQueryParams;
    "playlist.setFocusedTrack": PlaylistSetFocusedTrackParams;
    "playlist.setSelection": PlaylistSetSelectionParams;
    "playlist.showAutoplaylistUI": PlaylistShowAutoplaylistUIParams;
    "playlist.shuffle": PlaylistShuffleParams;
    "playlist.sort": PlaylistSortParams;
    "playlist.undo": PlaylistUndoParams;
    "playlist.unlock": PlaylistUnlockParams;
    "port.connect": PortConnectParams;
    "port.disconnect": PortDisconnectParams;
    "port.getPorts": PortGetPortsParams;
    "port.postMessage": PortPostMessageParams;
    "port.postMessageTo": PortPostMessageToParams;
    "prefs.get": PrefsGetParams;
    "prefs.set": PrefsSetParams;
    "queue.add": QueueAddParams;
    "queue.addPaths": QueueAddPathsParams;
    "queue.clear": QueueClearParams;
    "queue.flush": QueueFlushParams;
    "queue.get": QueueGetParams;
    "queue.getCount": QueueGetCountParams;
    "queue.insertNext": QueueInsertNextParams;
    "queue.moveToTop": QueueMoveToTopParams;
    "queue.playNow": QueuePlayNowParams;
    "queue.remove": QueueRemoveParams;
    "queue.setContents": QueueSetContentsParams;
    "rating.get": RatingGetParams;
    "rating.set": RatingSetParams;
    "replaygain.clear": ReplaygainClearParams;
    "replaygain.get": ReplaygainGetParams;
    "replaygain.getMode": ReplaygainGetModeParams;
    "replaygain.getPreamp": ReplaygainGetPreampParams;
    "replaygain.getSettings": ReplaygainGetSettingsParams;
    "replaygain.scan": ReplaygainScanParams;
    "replaygain.setMode": ReplaygainSetModeParams;
    "replaygain.setPreamp": ReplaygainSetPreampParams;
    "selection.get": SelectionGetParams;
    "selection.getType": SelectionGetTypeParams;
    "selection.getViewerMode": SelectionGetViewerModeParams;
    "selection.getViewingTrack": SelectionGetViewingTrackParams;
    "selection.set": SelectionSetParams;
    "selection.setPlaylistTracking": SelectionSetPlaylistTrackingParams;
    "shell.exec": ShellExecParams;
    "shell.openExternal": ShellOpenExternalParams;
    "shell.openWith": ShellOpenWithParams;
    "shell.showInExplorer": ShellShowInExplorerParams;
    "shell.spawn": ShellSpawnParams;
    "state.delete": StateDeleteParams;
    "state.get": StateGetParams;
    "state.keys": StateKeysParams;
    "state.set": StateSetParams;
    "system.getApisByNamespace": SystemGetApisByNamespaceParams;
    "system.getApiStats": SystemGetApiStatsParams;
    "system.getDPI": SystemGetDPIParams;
    "system.getLocale": SystemGetLocaleParams;
    "system.getRegisteredPlugins": SystemGetRegisteredPluginsParams;
    "system.getTheme": SystemGetThemeParams;
    "system.isPluginRegistered": SystemIsPluginRegisteredParams;
    "system.listAvailableApis": SystemListAvailableApisParams;
    "system.searchApis": SystemSearchApisParams;
    "taskbar.flash": TaskbarFlashParams;
    "taskbar.setOverlayIcon": TaskbarSetOverlayIconParams;
    "taskbar.setProgress": TaskbarSetProgressParams;
    "taskbar.setThumbnailButtons": TaskbarSetThumbnailButtonsParams;
    "taskbar.updateButton": TaskbarUpdateButtonParams;
    "titleformat.eval": TitleformatEvalParams;
    "titleformat.evalBatch": TitleformatEvalBatchParams;
    "titleformat.evalFields": TitleformatEvalFieldsParams;
    "titleformat.evalFieldsBatch": TitleformatEvalFieldsBatchParams;
    "titleformat.getBuiltinFields": TitleformatGetBuiltinFieldsParams;
    "tray.appendMenuItems": TrayAppendMenuItemsParams;
    "tray.clearMenuItems": TrayClearMenuItemsParams;
    "tray.create": TrayCreateParams;
    "tray.destroy": TrayDestroyParams;
    "tray.getMenuItems": TrayGetMenuItemsParams;
    "tray.isVisible": TrayIsVisibleParams;
    "tray.removeMenuItems": TrayRemoveMenuItemsParams;
    "tray.setClickAction": TraySetClickActionParams;
    "tray.setCloseToTray": TraySetCloseToTrayParams;
    "tray.setContextMenu": TraySetContextMenuParams;
    "tray.setIcon": TraySetIconParams;
    "tray.setMenuItemState": TraySetMenuItemStateParams;
    "tray.setMenuZones": TraySetMenuZonesParams;
    "tray.setMinimizeToTray": TraySetMinimizeToTrayParams;
    "tray.setTooltip": TraySetTooltipParams;
    "tray.showBalloon": TrayShowBalloonParams;
    /** @experimental */
    "ui.getModules": UiGetModulesParams;
    "ui.hideNotification": UiHideNotificationParams;
    /** @experimental */
    "ui.setModule": UiSetModuleParams;
    "ui.showContextMenu": UiShowContextMenuParams;
    "ui.showCustomMenu": UiShowCustomMenuParams;
    "ui.showNotification": UiShowNotificationParams;
    "ui.showToast": UiShowToastParams;
    "webview.getSource": WebviewGetSourceParams;
    "webview.getTemplates": WebviewGetTemplatesParams;
    "webview.setTemplate": WebviewSetTemplateParams;
    "window.blur": WindowBlurParams;
    "window.broadcast": WindowBroadcastParams;
    "window.cancelClose": WindowCancelCloseParams;
    "window.center": WindowCenterParams;
    "window.clearClickThroughExcludeRegions": WindowClearClickThroughExcludeRegionsParams;
    "window.clearDragRegions": WindowClearDragRegionsParams;
    "window.clearNoDragRegions": WindowClearNoDragRegionsParams;
    "window.close": WindowCloseParams;
    "window.closeAllPopups": WindowCloseAllPopupsParams;
    "window.closePopup": WindowClosePopupParams;
    "window.confirmClose": WindowConfirmCloseParams;
    "window.createPopup": WindowCreatePopupParams;
    "window.enterFullscreen": WindowEnterFullscreenParams;
    "window.exitFullscreen": WindowExitFullscreenParams;
    "window.flash": WindowFlashParams;
    "window.flashTaskbar": WindowFlashTaskbarParams;
    "window.focus": WindowFocusParams;
    "window.getAllWindows": WindowGetAllWindowsParams;
    "window.getBackdropPolicy": WindowGetBackdropPolicyParams;
    "window.getBounds": WindowGetBoundsParams;
    "window.getCaptionButtonsWidth": WindowGetCaptionButtonsWidthParams;
    "window.getCornerPreference": WindowGetCornerPreferenceParams;
    "window.getCurrentWindowId": WindowGetCurrentWindowIdParams;
    "window.getDevServerConfig": WindowGetDevServerConfigParams;
    "window.getDpiScale": WindowGetDpiScaleParams;
    "window.getMaxSize": WindowGetMaxSizeParams;
    "window.getMinSize": WindowGetMinSizeParams;
    "window.getMode": WindowGetModeParams;
    "window.getPopupBehavior": WindowGetPopupBehaviorParams;
    "window.getState": WindowGetStateParams;
    "window.getTitle": WindowGetTitleParams;
    "window.getTitlebarHeight": WindowGetTitlebarHeightParams;
    "window.getTitlebarInfo": WindowGetTitlebarInfoParams;
    "window.getZoom": WindowGetZoomParams;
    "window.hasSavedBounds": WindowHasSavedBoundsParams;
    "window.isAlwaysOnTop": WindowIsAlwaysOnTopParams;
    "window.isClickThrough": WindowIsClickThroughParams;
    "window.isFullscreen": WindowIsFullscreenParams;
    "window.isMaximized": WindowIsMaximizedParams;
    "window.isMinimized": WindowIsMinimizedParams;
    "window.isResizable": WindowIsResizableParams;
    "window.maximize": WindowMaximizeParams;
    "window.minimize": WindowMinimizeParams;
    "window.refreshWebView": WindowRefreshWebViewParams;
    "window.reload": WindowReloadParams;
    "window.resetZoom": WindowResetZoomParams;
    "window.restore": WindowRestoreParams;
    "window.sendMessage": WindowSendMessageParams;
    "window.setAcrylic": WindowSetAcrylicParams;
    "window.setAlwaysOnTop": WindowSetAlwaysOnTopParams;
    "window.setAspectRatio": WindowSetAspectRatioParams;
    "window.setBackdropPolicy": WindowSetBackdropPolicyParams;
    "window.setBackgroundTransparency": WindowSetBackgroundTransparencyParams;
    "window.setBlur": WindowSetBlurParams;
    "window.setBounds": WindowSetBoundsParams;
    "window.setClickThrough": WindowSetClickThroughParams;
    "window.setClickThroughExcludeRegions": WindowSetClickThroughExcludeRegionsParams;
    "window.setCornerPreference": WindowSetCornerPreferenceParams;
    "window.setDarkMode": WindowSetDarkModeParams;
    "window.setDevServerConfig": WindowSetDevServerConfigParams;
    "window.setDragRegions": WindowSetDragRegionsParams;
    "window.setFrameless": WindowSetFramelessParams;
    "window.setFullscreen": WindowSetFullscreenParams;
    "window.setMaximizeButtonRegion": WindowSetMaximizeButtonRegionParams;
    "window.setMaxSize": WindowSetMaxSizeParams;
    "window.setMica": WindowSetMicaParams;
    "window.setMicaEffect": WindowSetMicaEffectParams;
    "window.setMinSize": WindowSetMinSizeParams;
    "window.setNoDragRegions": WindowSetNoDragRegionsParams;
    "window.setPopupBehavior": WindowSetPopupBehaviorParams;
    "window.setPosition": WindowSetPositionParams;
    "window.setResizable": WindowSetResizableParams;
    "window.setSize": WindowSetSizeParams;
    "window.setTitle": WindowSetTitleParams;
    "window.setTitlebarHeight": WindowSetTitlebarHeightParams;
    "window.setZoom": WindowSetZoomParams;
    "window.setZoomForDpi": WindowSetZoomForDpiParams;
    "window.showSystemMenu": WindowShowSystemMenuParams;
    "window.startDrag": WindowStartDragParams;
    "window.startResize": WindowStartResizeParams;
    "window.toggleAlwaysOnTop": WindowToggleAlwaysOnTopParams;
    "window.toggleFullscreen": WindowToggleFullscreenParams;
    "window.toggleMaximize": WindowToggleMaximizeParams;
}
