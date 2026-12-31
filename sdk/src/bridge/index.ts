/**
 * `foo-webview-sdk/bridge` — runtime bridge entry.
 *
 * Re-exports the singleton {@link bridge} handle, the reactive
 * {@link state} mirror, every per-namespace proxy, and the aggregate
 * {@link fb} object that combines them into a single ergonomic
 * surface (`fb.player.play()`, `fb.on('playback:stateChanged', ...)`,
 * `fb.state.isPlaying`, ...).
 */

import { bridge } from './Bridge.js';
import { state } from './state.js';
import { ApiCallError, unwrap } from './unwrap.js';
import { SpliceError } from './pcm/splice.js';
import { PlaybackClock } from './media/PlaybackClock.js';
import { MediaElementFollower } from './media/MediaElementFollower.js';
import { KeyframePreview } from './media/KeyframePreview.js';
import { canPlay } from './media/canPlay.js';

import { artwork } from './namespaces/artwork.js';
import { audio } from './namespaces/audio.js';
import { clipboard } from './namespaces/clipboard.js';
import { config } from './namespaces/config.js';
import { credential } from './namespaces/credential.js';
import { consoleApi } from './namespaces/consoleApi.js';
import { cursor } from './namespaces/cursor.js';
import { dialog } from './namespaces/dialog.js';
import { discovery } from './namespaces/discovery.js';
import { dnd } from './namespaces/dnd.js';
import { dsp } from './namespaces/dsp.js';
import { event } from './namespaces/event.js';
import { file } from './namespaces/file.js';
import { http } from './namespaces/http.js';
import { jitQueue } from './namespaces/jitQueue.js';
import { jitSession } from './namespaces/jitSession.js';
import { JitSessionClient } from './jitSession/JitSessionClient.js';
import { keyboard } from './namespaces/keyboard.js';
import { library } from './namespaces/library.js';
import { log } from './namespaces/log.js';
import { lyrics } from './namespaces/lyrics.js';
import { media } from './namespaces/media.js';
import { menu } from './namespaces/menu.js';
import { metadata } from './namespaces/metadata.js';
import { misc } from './namespaces/misc.js';
import { notification } from './namespaces/notification.js';
import { output } from './namespaces/output.js';
import { panel } from './namespaces/panel.js';
import { player } from './namespaces/player.js';
import { playcount } from './namespaces/playcount.js';
import { playlist } from './namespaces/playlist.js';
import { port } from './namespaces/port.js';
import { prefs } from './namespaces/prefs.js';
import { queue } from './namespaces/queue.js';
import { rating } from './namespaces/rating.js';
import { replaygain } from './namespaces/replaygain.js';
import { selection } from './namespaces/selection.js';
import { sharedState } from './namespaces/sharedState.js';
import { shell } from './namespaces/shell.js';
import { system } from './namespaces/system.js';
import { taskbar } from './namespaces/taskbar.js';
import { titleformat } from './namespaces/titleformat.js';
import { tray } from './namespaces/tray.js';
import { ui } from './namespaces/ui.js';
import { utils } from './namespaces/utils.js';
import { webview } from './namespaces/webview.js';

export { bridge } from './Bridge.js';
export { state } from './state.js';
export { ApiCallError, unwrap } from './unwrap.js';

// Runtime constant dictionary that otherwise only lives on the type
// barrel; re-exported here so the package-root runtime target carries it
// as a real value (consumers do `import { REPLAYGAIN_SOURCE_MODE }`).
export { REPLAYGAIN_SOURCE_MODE } from '../types/responses.js';

export { artwork } from './namespaces/artwork.js';
export { audio } from './namespaces/audio.js';
export { PcmBuffer } from './pcm/PcmBuffer.js';
export { PcmDecodeError, DECODE_PCM_TIMEOUT_MS } from './pcm/decodePcm.js';
export type { DecodePcmOptions } from './pcm/decodePcm.js';
export { SpliceError } from './pcm/splice.js';
export type { Splice, SpliceOptions, SpliceResult, SpliceState } from './pcm/splice.js';
export type { SpliceReason } from '../types/responses.js';
/**
 * Describe the two track positions and the state sent by the player.
 * @experimental
 */
export type { SpliceFrom, SpliceSnapshot, SpliceTo } from '../types/generated/schema-types.js';
export { PcmHeaderError, readPcmHeader } from './pcm/PcmHeader.js';
export type { PcmHeader, PcmHeaderErrorReason } from './pcm/PcmHeader.js';
export { PcmStream, PCM_STREAM_END_GRACE_MS } from './pcm/PcmStream.js';
export type { PcmStreamFormat, PcmStreamOptions, PcmStreamOutcome } from './pcm/PcmStream.js';
export { PcmRingReader } from './pcm/PcmRingReader.js';
export type { PcmRingRead } from './pcm/PcmRingReader.js';
export type { PcmSegment, PcmSegmentReason } from './pcm/PcmSegments.js';
export { PlaybackClock } from './media/PlaybackClock.js';
export { MediaElementFollower } from './media/MediaElementFollower.js';
export type { MediaElementFollowerOptions, MediaFollowerClock, MediaSourceOptions } from './media/MediaElementFollower.js';
export { KeyframePreview } from './media/KeyframePreview.js';
export type { KeyframePreviewFrame, KeyframePreviewOptions } from './media/KeyframePreview.js';
export { canPlay } from './media/canPlay.js';
export type { MediaCapability, MediaCanPlayResult, MediaVideoDecodingLimits } from './media/canPlay.js';
export type {
    PlaybackClockChange,
    PlaybackClockChangeReason,
    PlaybackClockOptions,
    PlaybackClockResyncOptions,
    PlaybackClockState,
} from './media/PlaybackClock.js';
export { clipboard } from './namespaces/clipboard.js';
export { config } from './namespaces/config.js';
export { credential } from './namespaces/credential.js';
export { consoleApi } from './namespaces/consoleApi.js';
export { cursor } from './namespaces/cursor.js';
export { dialog } from './namespaces/dialog.js';
export { discovery } from './namespaces/discovery.js';
export { dnd } from './namespaces/dnd.js';
export type { DndResolveOptions } from './namespaces/dnd.js';
export { dsp } from './namespaces/dsp.js';
export { event } from './namespaces/event.js';
export { file } from './namespaces/file.js';
export type {
    FileBinaryWriteOptions,
    FileDeleteAsyncOptions,
    FileOpAsyncOptions,
    FileOpEntry,
} from './namespaces/file.js';
export { http } from './namespaces/http.js';
export { jitQueue } from './namespaces/jitQueue.js';
export { jitSession } from './namespaces/jitSession.js';
export { JitSessionClient } from './jitSession/JitSessionClient.js';
export type {
    JitSessionClientEvent, JitSessionWaitOptions, JitSessionPlayOptions,
    JitSessionNextOptions, JitSessionClaimOptions,
} from './jitSession/JitSessionClient.js';
export { keyboard } from './namespaces/keyboard.js';
export { library } from './namespaces/library.js';
export { log } from './namespaces/log.js';
export { lyrics } from './namespaces/lyrics.js';
export { media } from './namespaces/media.js';
export type { MediaContainerTrack, MediaContainerAttachment } from './namespaces/media.js';
export { menu } from './namespaces/menu.js';
export { metadata } from './namespaces/metadata.js';
export type { MetadataArtworkBytesOptions } from './namespaces/metadata.js';
export { misc } from './namespaces/misc.js';
export { notification } from './namespaces/notification.js';
export { output } from './namespaces/output.js';
export { panel } from './namespaces/panel.js';
export { player } from './namespaces/player.js';
export { playcount } from './namespaces/playcount.js';
export { playlist } from './namespaces/playlist.js';
export type { PlaylistRef } from './playlistRef.js';
export { port } from './namespaces/port.js';
export { prefs } from './namespaces/prefs.js';
export { queue } from './namespaces/queue.js';
export type { QueueContentRef, QueueListRef } from './namespaces/queue.js';
export { rating } from './namespaces/rating.js';
export { replaygain } from './namespaces/replaygain.js';
export { selection } from './namespaces/selection.js';
export { sharedState } from './namespaces/sharedState.js';
export { shell } from './namespaces/shell.js';
export { system } from './namespaces/system.js';
export { taskbar } from './namespaces/taskbar.js';
export { titleformat } from './namespaces/titleformat.js';
export { tray } from './namespaces/tray.js';
export type {
    TrayIconSvg, TrayMenuConfig, TrayMenuItem, TrayMenuPosition, TraySegment, TrayStateLook,
} from './namespaces/tray.js';
export { ui } from './namespaces/ui.js';
export { OPEN_CHILD_WINDOW_TIMEOUT_MS } from './namespaces/childWindow.js';
export type { ChildWindowHandle, ChildWindowOptions } from './namespaces/childWindow.js';
export { utils } from './namespaces/utils.js';
export { webview } from './namespaces/webview.js';

/**
 * Aggregate runtime SDK surface. Provides the canonical `window.fb`
 * shape used by themes and SMP-compatible scripts.
 *
 * - `fb.player`, `fb.playlist`, `fb.library`, ... — namespace proxies.
 * - `fb.on` / `fb.off` / `fb.once` — typed event subscription.
 * - `fb.invoke` — escape hatch for un-namespaced API calls.
 * - `fb.state` — synchronous playback state mirror.
 * - `fb.isAvailable()` / `fb.ready()` — availability probes.
 * - `fb.unwrap` / `fb.ApiCallError` — turn a failure envelope into an exception.
 * - `fb.PlaybackClock` — the playback position between the host's updates.
 */
export const fb = {
    // Reactive state mirror
    state,

    // Event subscription surface
    on: bridge.on.bind(bridge),
    off: bridge.off.bind(bridge),
    once: bridge.once.bind(bridge),

    // Direct invoke escape hatch
    invoke: bridge.invoke.bind(bridge),

    // Availability probes
    isAvailable: () => bridge.isAvailable,
    ready: () => bridge.ready(),

    // Failure helpers, also reachable from the `<script>` bundle, which exposes only `fb`
    unwrap,
    ApiCallError,
    /**
     * Identify transition errors in a theme loaded through a script tag.
     * @experimental
     */
    SpliceError,
    // Also a class: the `<script>` bundle creates it as `new fb.PlaybackClock()`
    PlaybackClock,
    MediaElementFollower,
    KeyframePreview,
    JitSessionClient,
    canPlay,

    // Namespaces (alphabetical)
    artwork,
    audio,
    clipboard,
    config,
    console: consoleApi,
    credential,
    cursor,
    dialog,
    discovery,
    dnd,
    dsp,
    event,
    file,
    http,
    jitQueue,
    jitSession,
    keyboard,
    library,
    log,
    lyrics,
    media,
    menu,
    metadata,
    misc,
    notification,
    output,
    panel,
    playcount,
    player,
    playlist,
    port,
    prefs,
    queue,
    rating,
    replaygain,
    selection,
    sharedState,
    shell,
    system,
    taskbar,
    titleformat,
    tray,
    ui,
    utils,
    webview,
} as const;

export default fb;
