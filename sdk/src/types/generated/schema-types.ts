// ─────────────────────────────────────────────────────────────
// GENERATED FILE — DO NOT EDIT
// File: sdk/src/types/generated/schema-types.ts
// Source: src/api/schema/*.ts
// Emitter: scripts/gen_sdk_types.mjs
// Regenerate: npm run gen:types (in sdk/) or `node scripts/gen_sdk_types.mjs --all`
// ─────────────────────────────────────────────────────────────

/* eslint-disable */

import type { JsonValue } from '../json.js';

// ── Named interfaces from src/api/schema ────────────────────────────────
/**
 * Metadata and playback properties of a single track, shared by playback, library, playlist, and queue endpoints. Containers extend this structure with domain-specific fields such as playlist row indices or queue positions.
 */
export interface Track {
    /** Cross-endpoint unique track identifier: formatted as `absolutePath`, appended with `|subsong:N` when `subsong` is non-zero. The same track yields the same handle from every method. Differs from standard filesystem paths; endpoints document whether handle identifiers are accepted in place of paths. */
    handle: string;
    /** Path as foobar2000 stores it: `file://` for a local file, `file-relative://` for a path stored relative to the foobar2000 folder (a portable install), or a remote URL. No subsong suffix. */
    path: string;
    /** Native filesystem path without the subsong suffix; the same as `path` for a remote URL. */
    absolutePath: string;
    /** Subsong identifier the decoder assigns inside the file, not necessarily a sequence number; `0` for a whole file and for a remote stream. */
    subsong: number;
    /** First TITLE value; empty when untagged. */
    title: string;
    /** Every ARTIST value joined with `", "`; empty when untagged. */
    artist: string;
    /** Every ARTIST value in tag order; empty when untagged. */
    artists: string[];
    /** First ALBUM value; empty when untagged. */
    album: string;
    /** Opaque album identity when its original name or album artist contains invalid UTF-8. Use this instead of the display names to match an album row; absent for ordinary names. */
    albumId?: string;
    /** Every ALBUM ARTIST value joined with `", "`; empty when untagged. */
    albumArtist: string;
    /** All ALBUM ARTIST values in tag order (`albumArtists.join(", ")` equals `albumArtist`); empty array when untagged. In `library.getAlbums`, a track that has an `album` is filed under the name `album` and the album artist `albumArtists[0]` (falling back to `artists[0]`, or `""` when both are empty); those are the `name` and `albumArtist` of that album's row. When `albumId` is present, match by `albumId` instead of display names to avoid collision from character replacement. */
    albumArtists: string[];
    /** Every GENRE value joined with `", "`; empty when untagged. */
    genre: string;
    /** All GENRE values in tag order, including duplicates and empty strings, or `[]` when untagged. `genres.join(", ")` equals `genre`. */
    genres: string[];
    /** First DATE value as tagged, such as `2019` or `2019-05-01`; empty when untagged. */
    date: string;
    /** TRACKNUMBER read as an integer; `0` when absent or not a number. */
    trackNumber: number;
    /** DISCNUMBER read as an integer; `0` when absent or not a number. */
    discNumber: number;
    /** Length in seconds; `0` when unknown. */
    duration: number;
    /** File size in bytes; `-1` when unknown, as for a remote stream. */
    fileSize: number;
    /** Average bitrate in kbit/s; `0` when unknown. */
    bitrate: number;
    /** Sample rate in Hz; `0` when unknown. */
    sampleRate: number;
    /** Channel count; `0` when unknown. */
    channels: number;
    /** Codec name as the decoder reports it, such as `FLAC` or `MP3`; empty when unknown. */
    codec: string;
    /** Rating value from 0 to 5. Prefers the `%rating%` statistic (foo_playcount) if within 1..5; otherwise falls back to the RATING tag clamped to 0..5; `0` if neither is present. */
    rating: number;
}

/**
 * Track representation containing a subset of fields requested by the caller.
 */
export interface TrackPartial {
    /** Cross-endpoint unique track identifier: formatted as `absolutePath`, appended with `|subsong:N` when `subsong` is non-zero. The same track yields the same handle from every method. Differs from standard filesystem paths; endpoints document whether handle identifiers are accepted in place of paths. */
    handle?: string;
    /** Path as foobar2000 stores it: `file://` for a local file, `file-relative://` for a path stored relative to the foobar2000 folder (a portable install), or a remote URL. No subsong suffix. */
    path?: string;
    /** Native filesystem path without the subsong suffix; the same as `path` for a remote URL. */
    absolutePath?: string;
    /** Subsong identifier the decoder assigns inside the file, not necessarily a sequence number; `0` for a whole file and for a remote stream. */
    subsong?: number;
    /** First TITLE value; empty when untagged. */
    title?: string;
    /** Every ARTIST value joined with `", "`; empty when untagged. */
    artist?: string;
    /** Every ARTIST value in tag order; empty when untagged. */
    artists?: string[];
    /** First ALBUM value; empty when untagged. */
    album?: string;
    /** Opaque album identity when its original name or album artist contains invalid UTF-8. Use this instead of the display names to match an album row; absent for ordinary names. */
    albumId?: string;
    /** Every ALBUM ARTIST value joined with `", "`; empty when untagged. */
    albumArtist?: string;
    /** All ALBUM ARTIST values in tag order (`albumArtists.join(", ")` equals `albumArtist`); empty array when untagged. In `library.getAlbums`, a track that has an `album` is filed under the name `album` and the album artist `albumArtists[0]` (falling back to `artists[0]`, or `""` when both are empty); those are the `name` and `albumArtist` of that album's row. When `albumId` is present, match by `albumId` instead of display names to avoid collision from character replacement. */
    albumArtists?: string[];
    /** Every GENRE value joined with `", "`; empty when untagged. */
    genre?: string;
    /** All GENRE values in tag order, including duplicates and empty strings, or `[]` when untagged. `genres.join(", ")` equals `genre`. */
    genres?: string[];
    /** First DATE value as tagged, such as `2019` or `2019-05-01`; empty when untagged. */
    date?: string;
    /** TRACKNUMBER read as an integer; `0` when absent or not a number. */
    trackNumber?: number;
    /** DISCNUMBER read as an integer; `0` when absent or not a number. */
    discNumber?: number;
    /** Length in seconds; `0` when unknown. */
    duration?: number;
    /** File size in bytes; `-1` when unknown, as for a remote stream. */
    fileSize?: number;
    /** Average bitrate in kbit/s; `0` when unknown. */
    bitrate?: number;
    /** Sample rate in Hz; `0` when unknown. */
    sampleRate?: number;
    /** Channel count; `0` when unknown. */
    channels?: number;
    /** Codec name as the decoder reports it, such as `FLAC` or `MP3`; empty when unknown. */
    codec?: string;
    /** Rating value from 0 to 5. Prefers the `%rating%` statistic (foo_playcount) if within 1..5; otherwise falls back to the RATING tag clamped to 0..5; `0` if neither is present. */
    rating?: number;
}

/**
 * A track counted as played by foobar2000, delivered through `playback:itemPlayed`.
 */
export interface PlayedTrack extends Track {
    /** Time foobar2000 counted this play, in whole Unix milliseconds on the same clock as `Date.now()`. This is independent of when playback started or the page received the event. */
    hostTime: number;
}

/**
 * A track row with the location of the playlist row the track started playing from.
 */
export interface LocatedTrack extends Track {
    /** Playlist index of the row the track started from, as `playback.getCurrentTrackIndex` reports it. Absent when the track has no playlist location, in the cases that `playback.getCurrentTrackIndex` describes. */
    playlist?: number;
    /** GUID of that playlist, in the format that `playlistGuid` parameters accept. Absent when `playlist` is. */
    playlistGuid?: string;
    /** Row in that playlist. Absent when `playlist` is. */
    index?: number;
}

/**
 * Colours of a panel host, each as `#RRGGBB`. Keys that only one host defines are absent on the other.
 */
export interface HostColours {
    /** Text. */
    text: string;
    /** Background. */
    background: string;
    /** Background of selected items: Default UI's selection colour, or Columns UI's selection background. */
    selectionBackground: string;
    /** Default UI's highlight colour. Default UI only. */
    highlight?: string;
    /** Text of selected items. Columns UI only. */
    selectionText?: string;
    /** Text of selected items in a window without keyboard focus. Columns UI only. */
    inactiveSelectionText?: string;
    /** Background of selected items in a window without keyboard focus. Columns UI only. */
    inactiveSelectionBackground?: string;
    /** Frame around the focused item. Columns UI only. */
    activeItemFrame?: string;
}

/**
 * Colour scheme of the host that holds a panel: foobar2000's Default UI or Columns UI.
 */
export interface HostColourScheme {
    /** `dui` for a Default UI element, `cui` for a Columns UI panel. */
    host: "dui" | "cui";
    /** Whether the host's dark mode is on. Always `false` on Columns UI before 2.0. */
    darkMode: boolean;
    /** The colours, each as `#RRGGBB`. Columns UI panels report the global colours. */
    colours: HostColours;
}

/**
 * One registered method.
 */
export interface SystemApiInfo {
    /** Full method name, `namespace.method`. */
    fullName: string;
    /** Display name of the owning plugin; `foo_ui_webview2` for built-in methods. */
    plugin: string;
    /** Namespace component of the method name. */
    namespace: string;
    /** Method name component without namespace. */
    method: string;
    /** Method description provided during registration; empty string if omitted. */
    description: string;
    /** Method API version declared during registration. */
    version: string;
    /** Whether the method was registered by an external plugin. */
    isExternal: boolean;
}

/**
 * One registered external plugin.
 */
export interface SystemPluginInfo {
    /** Plugin display name. */
    name: string;
    /** Namespace unique to this plugin. */
    namespace: string;
    /** Plugin version string. */
    version: string;
    /** Plugin author. */
    author: string;
    /** Plugin description. */
    description: string;
    /** Number of methods in `apis`. */
    apiCount: number;
    /** Full method names registered by the plugin. */
    apis: string[];
}

/**
 * One entry of `getFb2kUrlByPathBatch`'s `items`.
 */
export interface ArtworkBatchItem {
    /** Track path. */
    path: string;
    /** Picture type for this entry; the batch-wide `type` when omitted. */
    type?: "front" | "cover_front" | "back" | "cover_back" | "disc" | "icon" | "artist";
    /** Scale limit for this entry; the batch-wide `maxSize` when omitted. */
    maxSize?: number;
}

/**
 * One row of `getFb2kUrlByPathBatch`.
 */
export interface ArtworkUrlRow {
    /** The entry's path. */
    path: string;
    /** Whether a URL was built. */
    available: boolean;
    /** The type the URL carries. */
    type?: string;
    /** The `fb2k://artwork/?path=...` URL. */
    dataUrl?: string;
    /** Why no URL was built, as the URL builder's error name such as `invalid_type`. */
    error?: string;
}

/**
 * One row of `getBatch`.
 */
export interface ArtworkBatchRow {
    /** The path as given. */
    path: string;
    /** Whether the file has the picture. */
    available: boolean;
    /** MIME type detected from the bytes. */
    mimeType?: string;
    /** Picture size in bytes. */
    size?: number;
    /** `data:<mime>;base64,...` URL of the picture. */
    dataUrl?: string;
}

/**
 * One embedded picture of `getAvailableArtwork`.
 */
export interface ArtworkAvailableEntry {
    /** Picture type. */
    type: string;
    /** Where it comes from; always `embedded`, since only embedded pictures are listed. */
    source: string;
}

/**
 * One image file of `getFolderImages`.
 */
export interface ArtworkFolderImage {
    /** File name. */
    name: string;
    /** Full path. */
    path: string;
    /** File size in bytes. */
    size: number;
}

export interface SpectrumDebugSubscription {
    /** The subscription's key. */
    token: string;
    /** Window id of the subscribing page. */
    windowId: string;
    /** Handle of the window that owns the subscription, as a number. */
    ownerHwnd: number;
    /** Event name of the frames. */
    event: string;
    /** Requested FFT size. */
    fftSize: number;
    /** Frame rate after clamping. */
    fps: number;
    /** Band count after clamping. */
    bands: number;
    /** Scale in use. */
    scale: "weighted" | "db";
    /** As requested. */
    backgroundThrottle: boolean;
    /** Lower edge of the range in Hz. */
    minFrequency: number;
    /** Requested upper edge in Hz; `null` when the range follows half the stream's sample rate. */
    maxFrequency: number | null;
    /** Output in use. */
    output: "bands" | "bins";
    /** Channel layout in use. */
    channels: "mix" | "stereo";
}

export interface SpectrumDebugTarget {
    /** Window id the frames go to. */
    windowId: string;
    /** Handle of that window, as a number. */
    ownerHwnd: number;
    /** Event name of the frames. */
    event: string;
}

export interface AudioStreamInfo {
    /** Zero-based index, the value `setAudioStream` takes. */
    index: number;
    /** The input's default stream. */
    default: boolean;
    /** The stream foobar2000 decodes: the user's preference, else the default. */
    selected: boolean;
    /** Codec name from the stream's `codec` info field. */
    codec?: string;
    /** Bitrate in kbps, from the `bitrate` info field. */
    bitrate?: number;
    /** Sample rate in Hz, from the `samplerate` info field. */
    sampleRate?: number;
    /** Channel count, from the `channels` info field. */
    channels?: number;
    /** Language code from the `stream_language` info field, such as `eng`. */
    language?: string;
    /** Every info field of the stream as foobar2000 reports it. */
    info: Record<string, string>;
}

export interface SpliceFrom {
    /** The playing track. Use `track.handle` to include the subsong index for a cue sheet. */
    path: string;
    /** Position in seconds where the mix starts. The current track must last through `leaveAt + switchAt`. */
    leaveAt: number;
}

export interface SpliceTo {
    /** The next track. Use `track.handle` to include the subsong index for a cue sheet. */
    path: string;
    /** Position in seconds where the next track resumes. Allow at least the duration of the mix after `switchAt`. */
    enterAt: number;
}

export interface SpliceSnapshot {
    /** Upload id returned by `audio.beginSplice`. */
    id: string;
    /** Preparation and the wait for the first replacement frame both count as `pending`. */
    state: "pending" | "playing" | "finished" | "aborted";
    /** Non-fatal differences between the uploaded audio and either join. */
    warnings: string[];
    /** Machine-readable cause of an aborted transition. */
    reason?: "invalid-params" | "format-mismatch" | "unsupported-source" | "source-mismatch" | "next-mismatch" | "too-late" | "busy" | "jit-active" | "incompatible-chain" | "unsupported" | "prepare-failed" | "cancelled" | "next-changed" | "playback-changed" | "stopped" | "seek" | "chain-changed" | "position-unknown" | "source-ended";
    /** Explanation of the interruption, present only when aborted. */
    message?: string;
}

export interface PcmRuntimeState {
    /** Version of the WebView2 runtime installed on the machine, such as `153.0.4234.48`; empty when it cannot be read. */
    version: string;
    /** The page's environment can create shared buffers (`ICoreWebView2Environment12`). */
    environment12: boolean;
    /** The page's webview can receive shared buffers (`ICoreWebView2_17`). */
    webview17: boolean;
}

export interface PcmDecodeState {
    /** Tasks decoding, including aborted ones whose worker has not returned yet. */
    active: number;
    /** Tasks waiting for a free slot. */
    queued: number;
    /** Bytes of decode buffers the host has not closed yet. */
    openBufferBytes: number;
}

export interface PcmStreamDebugEntry {
    /** The subscription's id. */
    subscriptionId: string;
    /** Window id of the subscribing page. */
    windowId: string;
    /** Buffer generation, `0` before the first chunk of audio arrived. */
    epoch: number;
    /** Frames the current ring holds; `0` before the first chunk. */
    capacityFrames: number;
    /** Frames written into the current ring so far, wrapping at 2^32. */
    writeFrames: number;
}

export interface PcmStreamState {
    /** The component has a capture callback registered with the core; `false` when no subscription exists. */
    callbackRegistered: boolean;
    /** Interval currently requested from the core, in seconds; absent when the core's default is used. */
    interval?: number;
    /** Chunks the callback has received since the component loaded. */
    chunkCount: number;
    /** CPU cycles the callback has spent in total, from `QueryThreadCycleTime`. */
    chunkCycles: number;
    /** Every live stream subscription. */
    subscriptions: PcmStreamDebugEntry[];
}

export interface PcmSpliceState {
    /** Plans being prepared, playing, or awaiting release after the last reader exits. */
    plans: number;
    /** Writable upload buffers still open on the host. */
    uploads: number;
    /** In-flight readers that can delay plan reclamation. */
    readers: number;
    /** Whether the transition DSP is installed in the playback chain. */
    inChain: boolean;
}

/**
 * One output device as `config.getOutputDevices` lists it.
 */
export interface ConfigOutputDevice {
    /** Display name: the full name the output manager reports, or `<module>: <device>` when the device list comes from the output modules themselves. */
    name: string;
    /** The same as `deviceId`. */
    id: string;
    /** GUID of the output module, rendered as `{...}`. */
    outputId: string;
    /** Device GUID rendered as `{...}`. Not unique on its own: a module reports its default device with the all-zero GUID, so key devices by `(outputId, deviceId)`. */
    deviceId: string;
    /** Whether this module and device are the ones in effect, as `config.getOutputConfig` reports them. */
    isCurrent: boolean;
}

/**
 * One entry of foobar2000's Advanced preferences tree. Every entry carries `type`, and which of the other optional keys it carries follows from it: a `branch` has `children`, a `checkbox` or `radio` entry a boolean `value`, an `integer` or `string` entry a text `value` and the three `is*` flags.
 */
export interface AdvancedConfigItem {
    /** Display name. */
    name: string;
    /** Entry GUID rendered as `{...}`, as `config.getAdvancedConfigValue`, `config.setAdvancedConfigValue` and `config.resetAdvancedConfig` take it. */
    guid: string;
    /** Sort priority the entry reports. */
    sortPriority: number;
    /** Kind of an Advanced preferences entry: `branch` holds other entries, `checkbox` and `radio` hold a boolean, `integer` and `string` hold text, `unknown` is any other kind. */
    type?: "branch" | "checkbox" | "radio" | "integer" | "string" | "unknown";
    /** Current value: a boolean on `checkbox` and `radio`; the stored text on `integer` and `string`, so an integer entry reads as its decimal text here while `config.getAdvancedConfigValue` reports a number; absent on `branch` and `unknown`. */
    value?: JsonValue;
    /** Default value in the same form as `value`; present only when the entry reports one. */
    defaultValue?: JsonValue;
    /** Whether a change requires restarting foobar2000. Omitted together with `needsPlaybackRestart` when the entry does not supply restart information. */
    needsRestart?: boolean;
    /** Whether a change requires restarting playback. Independent of `needsRestart`. */
    needsPlaybackRestart?: boolean;
    /** Whether the entry is flagged as a signed integer; present on `integer` and `string`. */
    isSigned?: boolean;
    /** Whether the entry is flagged as holding a file path; present on `integer` and `string`. */
    isFilePath?: boolean;
    /** Whether the entry is flagged as holding a folder path; present on `integer` and `string`. */
    isFolderPath?: boolean;
    /** The entries inside a branch; present on `branch` only. The tree stops eleven levels below the requested parent: a branch on that level is listed with an empty `children`. */
    children?: AdvancedConfigItem[];
}

/**
 * One preferences page or preferences branch as `config.getPreferencesPages` lists it.
 */
export interface ConfigPreferencesPage {
    /** Display name. */
    name: string;
    /** GUID of the page or branch, rendered as `{...}`. */
    guid: string;
    /** GUID of the page or branch it sits under, rendered as `{...}`; a standard parent from `config.getPreferencesStandardGuids` for a top-level page. */
    parentGuid: string;
    /** Sort priority it reports: lower sorts first and `0` sorts by name; `0` as well when it reports none. */
    sortPriority: number;
    /** `true` on a branch; absent on a page. */
    isBranch?: boolean;
}

/**
 * One installed component as `config.getComponents` lists it.
 */
export interface ConfigComponentInfo {
    /** Name the component reports. */
    name: string;
    /** Version string the component reports. */
    version: string;
    /** File name the component reports for its module; absent when it reports none. */
    filename?: string;
    /** The same as `filename`. */
    fileName?: string;
}

/**
 * Where foobar2000 puts one kind of new file.
 */
export interface ConfigLibraryFilePattern {
    /** Target folder as configured. */
    directory: string;
    /** Title formatting pattern for the subfolders and the file name below that folder. */
    format: string;
}

/**
 * One stored DSP preset as `config.getDspPresets` lists it.
 */
export interface ConfigDspPreset {
    /** Position in the preset list, as `config.setActiveDspPreset` takes it. */
    index: number;
    /** Preset name. */
    name: string;
}

export interface ConsoleLine {
    /** Sequence number starting at 1 for each foobar2000 session. Clearing the console does not reset it. */
    seq: number;
    /** Write time in Unix milliseconds. Omitted if the console time cannot be converted. */
    timestamp?: number;
    /** Console text without the timestamp. */
    text: string;
}

/**
 * One input in the dialog of `credential.create`.
 */
export interface CredentialField {
    /** Field name under which `credential.get` returns the value; at most 64 characters, unique within the call. */
    key: string;
    /** Label shown next to the input; at most 64 characters. */
    label: string;
    /**
     * Whether the input hides what the user types, as for an API key or a password.
     * @default false
     */
    masked?: boolean;
}

/**
 * A credential saved for the page, without its values.
 */
export interface CredentialEntry {
    /** Name of the credential. */
    name: string;
    /** When the credential was last saved, in milliseconds since the Unix epoch. */
    updatedAt: number;
}

/**
 * One entry in the dialog's file type list.
 */
export interface FileFilter {
    /** Label shown in the file type list. Defaults to "Files", localized to the UI language. */
    name?: string;
    /** Extensions without the leading dot, such as `flac`; `*` matches every file. */
    extensions?: string[];
}

/**
 * How many entries each service family holds.
 */
export interface DiscoveryServiceCounts {
    /** Main-menu commands the host would show, dynamic children included. */
    mainMenuCommands: number;
    /** How many of `mainMenuCommands` were expanded from dynamic submenus. */
    mainMenuDynamicCommands: number;
    /** Main-menu groups. */
    mainMenuGroups: number;
    /** Context-menu commands the host would show. */
    contextMenuCommands: number;
    /** Playable file types. */
    inputFormats: number;
    /** Registered UI elements. */
    uiElements: number;
    /** Registered DSPs. */
    dspEntries: number;
    /** Registered output backends. */
    outputDevices: number;
    /** Preference pages. */
    preferencePages: number;
    /** Installed components. */
    components: number;
}

/**
 * Display state of a menu entry, as the host would draw it.
 */
export interface MenuNodeState {
    /** Whether the entry can be clicked. Meaningless while `stateKnown` is false. */
    enabled: boolean;
    /** Whether the entry shows a check mark (a radio mark counts too). */
    checked: boolean;
    /** Whether the check mark is a radio mark. */
    radioChecked: boolean;
    /** Whether the host would not draw the entry. */
    hidden: boolean;
    /** Whether `enabled` and `checked` were observed. False when the state could not be evaluated, such as a context-menu entry with nothing selected or playing. */
    stateKnown: boolean;
    /** The raw display flags the component reported. Main menu: `1` disabled, `2` checked, `4` radio, `8` default-hidden. Context menu: `1` checked, `2` disabled, `4` grayed, `8` radio. */
    flags: number;
}

/**
 * One main-menu command, static or expanded from a dynamic submenu.
 */
export interface DiscoveryMainMenuCommand extends MenuNodeState {
    /** Label as the host reports it (localized on a translated build). */
    name: string;
    /** Description the component provides; empty when it has none. */
    description: string;
    /** Command GUID. For an entry expanded from a dynamic submenu this is the owning command's GUID. */
    guid: string;
    /** GUID of the group the command is filed under. */
    parentGuid: string;
    /** Index of the command within its service. */
    index: number;
    /** Slash-separated label path; for a static slot just its label. */
    path: string;
    /** Whether the entry belongs to a dynamic submenu, as its parent slot or as an expanded child. */
    isDynamic: boolean;
    /** Whether the entry is the parent slot of a dynamic submenu: a container that cannot be executed on its own. */
    isDynamicParent: boolean;
    /** GUID of the child node inside a dynamic submenu; pass it with `guid` to `discovery.executeMainMenuCommand`. Absent on static entries. */
    subGuid?: string;
    /** Where the entry came from. */
    source: "mainmenu_static" | "mainmenu_dynamic" | "contextmenu_static" | "contextmenu_dynamic" | "hmenu_fallback";
    /** Whether the entry can be executed. */
    executable: boolean;
    /** Why it cannot be executed; empty when it can. */
    unaddressableReason: "" | "separator" | "dynamicParent" | "noStableIdentifier" | "emptyNode";
}

/**
 * One group of the main menu.
 */
export interface DiscoveryMainMenuGroup {
    /** Group GUID. */
    guid: string;
    /** GUID of the parent group. */
    parentGuid: string;
    /** Display name; empty for a group that is not a popup. */
    name: string;
    /** Sort priority within the parent. */
    sortPriority: number;
}

/**
 * One context-menu command.
 */
export interface DiscoveryContextMenuCommand extends MenuNodeState {
    /** Label as the host reports it. */
    name: string;
    /** Description the component provides; empty when it has none. */
    description: string;
    /** Command GUID. */
    guid: string;
    /** GUID of the parent group; the null GUID for a service without one. */
    parentGuid: string;
    /** Index of the command within its service. */
    index: number;
    /** Where the entry came from. */
    source: "mainmenu_static" | "mainmenu_dynamic" | "contextmenu_static" | "contextmenu_dynamic" | "hmenu_fallback";
    /** Whether the entry can be executed. */
    executable: boolean;
    /** Why it cannot be executed; empty when it can. */
    unaddressableReason: "" | "separator" | "dynamicParent" | "noStableIdentifier" | "emptyNode";
}

/**
 * One node of the context-menu tree. State fields are absent on a separator, which has neither state nor identity.
 */
export interface DiscoveryContextMenuTreeNode {
    /** Label as the host reports it. */
    name: string;
    /** Node kind. */
    type: "command" | "popup" | "separator" | "unknown";
    /** Depth below the root, which is `0`. */
    depth: number;
    /** Whether the entry can be clicked. Absent on a separator. */
    enabled?: boolean;
    /** Whether the entry shows a check mark. Absent on a separator. */
    checked?: boolean;
    /** Whether the check mark is a radio mark. Absent on a separator. */
    radioChecked?: boolean;
    /** Whether the host would not draw the entry; always false here, because the tree is built from what the host shows. Absent on a separator. */
    hidden?: boolean;
    /** Whether the state was observed; always true here. Absent on a separator. */
    stateKnown?: boolean;
    /** The raw display flags. Absent on a separator. */
    flags?: number;
    /** Full slash-separated name; only on a `command` node. */
    fullName?: string;
    /** The host's real number of children; only on a `popup` node. */
    childCount?: number;
    /** How many children this response holds; only on a `popup` node. */
    childrenReturned?: number;
    /** The children, in menu order; only on a `popup` node. */
    children?: DiscoveryContextMenuTreeNode[];
    /** Whether anything below this node was clipped. */
    truncated: boolean;
    /** Whether the depth limit clipped something below this node. */
    depthExceeded: boolean;
    /** Whether the per-node children limit clipped something below this node. */
    childrenExceeded: boolean;
}

/**
 * One playable file type.
 */
export interface DiscoveryInputFormatType {
    /** Display name, such as `FLAC`. */
    name: string;
    /** Filename mask, such as `*.FLAC`. */
    mask: string;
    /** Index within the service that registered it. */
    index: number;
}

/**
 * One installed component.
 */
export interface DiscoveryComponentInfo {
    /** DLL file name. */
    filename: string;
    /** Component name. */
    name: string;
    /** Version string as the component reports it. */
    version: string;
    /** About text. */
    about: string;
}

/**
 * One registered UI element.
 */
export interface DiscoveryUIElementInfo {
    /** Element GUID. */
    guid: string;
    /** Subclass GUID. */
    subclassGuid: string;
    /** Display name. */
    name: string;
    /** Description. */
    description: string;
    /** Whether a user may add it to a layout. */
    isUserAddable: boolean;
}

/**
 * One registered DSP.
 */
export interface DiscoveryDspEntryInfo {
    /** DSP GUID. */
    guid: string;
    /** Display name. */
    name: string;
}

/**
 * One registered output backend.
 */
export interface DiscoveryOutputDeviceEntry {
    /** Backend GUID. */
    guid: string;
}

/**
 * One page of the Preferences dialog.
 */
export interface DiscoveryPreferencePageInfo {
    /** Page GUID. */
    guid: string;
    /** GUID of the parent page. */
    parentGuid: string;
    /** Display name. */
    name: string;
}

/**
 * One search hit.
 */
export interface DiscoverySearchResult extends MenuNodeState {
    /** Label as the host reports it. */
    name: string;
    /** Description; empty when the component has none. */
    description: string;
    /** Command GUID; for a dynamic child, the owning command's GUID. */
    guid: string;
    /** Slash-separated label path. A context-menu entry is registered flat, so its path is just its label. */
    path: string;
    /** Whether the hit was expanded from a dynamic submenu. */
    isDynamic: boolean;
    /** Which menu family the hit belongs to. */
    type: "mainmenu" | "contextmenu";
    /** GUID of the dynamic child node; pass it with `guid` to `discovery.executeMainMenuCommand`. */
    subGuid?: string;
    /** Where the entry came from. */
    source: "mainmenu_static" | "mainmenu_dynamic" | "contextmenu_static" | "contextmenu_dynamic" | "hmenu_fallback";
    /** Whether the entry can be executed. */
    executable: boolean;
    /** Why it cannot be executed; empty when it can. */
    unaddressableReason: "" | "separator" | "dynamicParent" | "noStableIdentifier" | "emptyNode";
}

export interface DndHoverCounts {
    /** Files recognized by an installed input's path predicate, not successful decodes. */
    mediaCandidates: number;
    /** Files matching an installed playlist loader's declared extension. */
    playlists: number;
    /** Files matching extensions declared by installed archive readers. */
    archives: number;
    /** Files matching the SDK picture-picker mask, not successful image decodes. */
    imageCandidates: number;
    /** Directories identified from attributes without expansion. */
    directories: number;
    /** Entries whose type could not be classified without content access. */
    unknown: number;
}

export interface DndReceiveRect {
    /** Inclusive CSS-pixel left edge. */
    left: number;
    /** Inclusive CSS-pixel top edge. */
    top: number;
    /** Exclusive CSS-pixel right edge. */
    right: number;
    /** Exclusive CSS-pixel bottom edge. */
    bottom: number;
}

export interface DndReceiveViewport {
    /** Window innerWidth in CSS pixels. */
    width: number;
    /** Window innerHeight in CSS pixels. */
    height: number;
    /** Window devicePixelRatio at measurement. */
    devicePixelRatio: number;
    /** visualViewport.scale; must equal 1. */
    scale: number;
    /** visualViewport.offsetLeft; must equal 0. */
    offsetX: number;
    /** visualViewport.offsetTop; must equal 0. */
    offsetY: number;
    /** Window scrollX; must equal 0. */
    scrollX: number;
    /** Window scrollY; must equal 0. */
    scrollY: number;
}

export interface DndPlaylistItem {
    /** Zero-based playlist position. */
    index: number;
    /** Public handle including the subsong suffix when needed. */
    handle: string;
    /** Canonical media location. */
    path: string;
    /** Decoder-assigned subsong identifier. */
    subsong: number;
}

export interface ResolveHandle {
    /** Media location without a |subsong:N suffix. */
    path: string;
    /**
     * Decoder-assigned subsong identifier; zero for an ordinary single-track file.
     * @default 0
     */
    subsong?: number;
}

export interface DndRowSource {
    /** Source playlist GUID. */
    playlistGuid: string;
    /** contentVersion of the dnd.getPlaylistSnapshot pages the rows were read from. */
    contentVersion: string;
    /** Rows in ascending order, without duplicates. At most 2048 items. */
    indices: number[];
}

export interface ResolvedItem {
    /** Stable zero-based position in the result. */
    index: number;
    /** Public handle key, including the subsong suffix when needed. */
    handle: string;
    /** Canonical media location. */
    path: string;
    /** Decoder-assigned subsong identifier; not necessarily a consecutive index. */
    subsong: number;
    /** Metadata cache availability, not a playback or decoding guarantee. */
    metadataAvailable: boolean;
}

/**
 * One entry of the active chain.
 */
export interface DspChainEntry {
    /** Position in the chain. */
    index: number;
    /** GUID of the processor, rendered as `{...}`. */
    guid: string;
    /** Display name of the processor. */
    name: string;
}

/**
 * One stored preset.
 */
export interface DspPresetEntry {
    /** Index in the preset list, as `applyPreset` takes it. */
    index: number;
    /** Preset name, which is also its file name under `dsp-presets` in the profile. */
    name: string;
    /** Whether this is the selected preset. */
    active: boolean;
}

/**
 * One selectable processor.
 */
export interface DspAvailableEntry {
    /** GUID of the processor, rendered as `{...}`; what `addDsp` and `setChain` take. */
    guid: string;
    /** Display name of the processor. */
    name: string;
    /** Whether the processor has a configuration dialog. */
    hasConfig: boolean;
}

/**
 * One entry of a chain to apply.
 */
export interface DspChainSpec {
    /** GUID of an installed processor, as `dsp.getAvailable` reports it. */
    guid: string;
}

/**
 * One entry of a `file.copyAsync` or `file.moveAsync` batch.
 */
export interface FileOpEntry {
    /** File or directory to copy or move. Echoed back verbatim, `%variable%` placeholders unexpanded, in the `file:opProgress` results. */
    source: string;
    /** Target path; a missing parent directory is created. When it names an existing directory and `source` is a file, the file is placed inside it under its own name. Echoed back verbatim like `source`. */
    destination: string;
}

/**
 * The result of one requested entry. A directory is one entry, reported once its whole tree has been handled.
 */
export interface FileOpResultItem {
    /** The source as requested, path variables unexpanded. */
    source: string;
    /** The destination as requested; absent for `file.deleteAsync`. */
    destination?: string;
    /** `ok` when carried out; `skipped` when deliberately not carried out, because the destination existed or the run was cancelled first; `failed` otherwise. */
    status: "ok" | "skipped" | "failed";
    /** Why: `already-exists` or `cancelled` with `skipped`; `not-found`, `permission`, `path-too-long` or `io-error` with `failed`; `cross-volume` with `ok`, for a move across volumes done as a copy and a delete. `path-too-long` means a path the entry needed, inside a copied folder included, is longer than 259 characters, or a folder it had to create is longer than 247. Absent when the entry was carried out plainly. */
    reason?: "already-exists" | "not-found" | "permission" | "cross-volume" | "path-too-long" | "io-error" | "cancelled";
}

export interface JitSessionDiscovery {
    /** The session. */
    sessionId: string;
    /** `connected` while the page holding control is still loaded; `disconnected` after it navigated away or closed. */
    ownerState: "connected" | "disconnected";
    /** Current control generation, for `jitSession.claimControl`. */
    ownerEpoch: number;
    /** Whether the calling page may claim it with `mode: 'resume'`. */
    canResume: boolean;
}

export interface JitSessionAttempt {
    /** Caller-provided entry identifier. */
    entryId: string;
    /** Host's identifier of this attempt; a replay of the same entry gets a new one. */
    attemptId: string;
    /** Display title. */
    title: string;
    /** `preparing` until playback starts, then `playing`; `ended` once the attempt finished. */
    status: "preparing" | "playing" | "ended";
    /** The native reference the entry plays, for an adopted current track or a native supply; absent for a location. */
    nativeRef?: string;
}

export interface JitSessionNextEntry {
    /** Caller-provided entry identifier. */
    entryId: string;
    /** Display title. */
    title: string;
    /** Operation adding it to the buffer. */
    operationId: string;
    /** The native reference the entry plays, for a native supply; absent for a location. */
    nativeRef?: string;
}

export interface JitNativeContextSummary {
    /** The context. */
    contextId: string;
    /** Version of the occurrences, their bindings and the context status; every change raises it together with the session `revision`. */
    contextRevision: number;
    /** `prepared` while only the snapshot exists and native playback runs on its own. */
    status: "prepared" | "managed" | "restoring" | "restored" | "conflicted" | "detached";
    /** Why the context stopped applying, or null: `snapshotExpired` after 30 seconds unadopted, `nativeChanged` when playback, the queue, the settings or a captured playlist changed. */
    reason: "snapshotExpired" | "nativeChanged" | null;
    /** `playback` while the session may schedule playback; `recovery` while only release is allowed. */
    controlMode: "playback" | "recovery";
    /** Source row native playback continues from when the context is given back; equals `sourceCount` when the source is exhausted. */
    sourceNextOffset: number;
}

export interface JitSessionSnapshot {
    /** The session. */
    sessionId: string;
    /** State version; every change the session reports raises it. */
    revision: number;
    /** `eventSeq` of the last event this snapshot reflects. */
    lastEventSeq: number;
    /** Current control generation. */
    ownerEpoch: number;
    /** Whether the controlling page is still loaded. */
    ownerState: "connected" | "disconnected" | "none";
    /** `active` while the session runs playback, `stopped` after a stop, `released` after `jitSession.release` or a `jitQueue` takeover; a takeover while an adopted native context is open leaves it `stopped`. */
    phase: "active" | "stopped" | "released";
    /** Why the session last stopped or was released, or null. */
    phaseReason: "user" | "command" | "external" | "legacyTakeover" | null;
    /** The current attempt, or null. */
    current: JitSessionAttempt | null;
    /** The next entry, or null. */
    next: JitSessionNextEntry | null;
    /** `needed`: no next entry and no end declared; `preparing`: the next entry's operation is pending; `ready`: the next entry is buffered; `exhausted`: the end of queue was declared. */
    supplyState: "needed" | "preparing" | "ready" | "exhausted";
    /** The attempt an unanswered `jitSession:needNext` was sent for, or null. */
    neededAfterAttemptId: string | null;
    /** Identifier of the unanswered supply request, or null. */
    neededRequestKey: string | null;
    /** Pending operations, in the order they were accepted. */
    pendingOperations: string[];
    /** The native context captured with `jitSession.prepareAdoption`; absent when there is none. */
    nativeContext?: JitNativeContextSummary;
}

export interface JitSessionOperation {
    /** The operation. */
    operationId: string;
    /** Command that created it. */
    kind: "play" | "setNext" | "skip";
    /** Entry it adds. */
    entryId: string;
    /** Attempt started by play or skip; null while preparing a next entry. */
    attemptId: string | null;
    /** `pending`, or the final status: `completed` (added, and started for `play`), `failed`, or `superseded` by a later command. */
    status: "pending" | "completed" | "failed" | "superseded";
    /** Why it failed or was superseded, or null. */
    reason: string | null;
}

export interface JitNativeTrack {
    /** Host's reference to this occurrence or source row, valid within its context only. */
    nativeRef: string;
    /** foobar2000 path of the track. */
    path: string;
    /** Subsong index within the file. */
    subsong: number;
    /** Title tag, or the file name when there is none. */
    title: string;
    /** Playlist the track is in, or null for a queue entry without a playlist position. */
    playlistGuid: string | null;
    /** Row within that playlist, or null. */
    row: number | null;
}

export interface JitNativeContextDetail {
    /** The context. */
    contextId: string;
    /** Version of the context. */
    contextRevision: number;
    /** Status, as in the state snapshot. */
    status: "prepared" | "managed" | "restoring" | "restored" | "conflicted" | "detached";
    /** Why the context stopped applying, as in the state snapshot, or null. */
    reason: "snapshotExpired" | "nativeChanged" | null;
    /** Control mode, as in the state snapshot. */
    controlMode: "playback" | "recovery";
    /** Source row native playback continues from when the context is given back. */
    sourceNextOffset: number;
    /** The track playing when the snapshot was taken. */
    current: JitNativeTrack;
    /** Occurrences captured from the native playback queue. */
    manualCount: number;
    /** Rows of the playlist being played when the snapshot was taken. */
    sourceCount: number;
}

export interface JitNativeEntry {
    /** Host's reference, valid within this context only. */
    nativeRef: string;
    /** The caller's entry bound to this reference, or null before it is supplied. */
    entryId: string | null;
    /** foobar2000 path of the track. */
    path: string;
    /** Subsong index within the file. */
    subsong: number;
    /** Title tag, or the file name when there is none. */
    title: string;
    /** Playlist the track is in, or null for a queue entry without a playlist position. */
    playlistGuid: string | null;
    /** Row within that playlist, or null. */
    row: number | null;
    /** Occurrence identifier for `manual` items; null for source rows. */
    occurrenceId: string | null;
    /** What happened to a `manual` occurrence: `pending` not handed to playback yet, `queued` in the native queue as the next track, `submitted` taken by playback without a confirmed start, `consumed` started, `discarded` removed by the caller, `indeterminate` handed over without a known outcome, `restored` given back to the native queue. Null for source rows. */
    disposition: "pending" | "queued" | "submitted" | "consumed" | "discarded" | "indeterminate" | "restored" | null;
    /** Position among the occurrences to give back, from 0; null when it will not be given back. */
    restorationRank: number | null;
}

/**
 * One registered entry.
 */
export interface KeyboardHotkey {
    /** Hotkey id; `0` for a shortcut. */
    id: number;
    /** The combination as registered. */
    key: string;
    /** The action name. */
    action: string;
    /** The `global` flag given at registration; `false` for a shortcut. */
    global: boolean;
    /** Id of the window that registered the hotkey, the one its presses go to. Absent for a shortcut, and for a hotkey whose caller could not be matched to a window. */
    windowId?: string;
}

/**
 * One value of a tag and the number of tracks carrying it.
 */
export interface LibraryValueCount {
    /** The value. */
    name: string;
    /** Tracks carrying the value. */
    trackCount: number;
}

/**
 * One track of an album row.
 */
export interface AlbumTrackRef {
    /** Subsong index; combine with `path` when addressing a track in a multi-track file. */
    subsong?: number;
    /** Track number; `0` when the track has none. */
    trackNumber: number;
    /** Track path, as foobar2000 stores it. */
    path: string;
    /** `path` as a native file path. */
    absolutePath: string;
}

/**
 * One album row, as `library.getAlbums` and `library.getArtistAlbums` return it; the `row` of `library.getAlbumTracks` has the same shape.
 */
export interface AlbumInfo {
    /** Opaque identity for an album whose original name or album artist is not valid UTF-8. Pass it to `library.getAlbumTracks`; display text alone cannot identify such an album. Absent for ordinary names and for the differently grouped `library.getArtistAlbums` rows. */
    albumId?: string;
    /** Album name. */
    name: string;
    /** `albumArtist` when it is set, otherwise the first `artist` value found among the tracks. */
    artist: string;
    /** The first `album artist` value found among the tracks, falling back to the track's `artist`; empty when neither exists. */
    albumArtist: string;
    /** Tracks counted into the row. */
    trackCount: number;
    /** Distinct disc numbers among those tracks; `1` when none carries one. */
    discCount: number;
    /** Summed length of those tracks, in seconds. */
    duration: number;
    /** The first `date` value found among the tracks; empty when none has one. */
    year: string;
    /** The first `genre` value found among the tracks; empty when none has one. */
    genre: string;
    /** The first `publisher` value found among the tracks, or else the first `label` value; empty when none has either. */
    label: string;
    /** Path of the first track counted, as foobar2000 stores it; it can be a `file-relative://` URI. */
    firstTrackPath: string;
    /** Native form of `firstTrackPath`, omitted when `firstTrackPath` is empty. `artwork.getForTrack` accepts either field. */
    firstTrackAbsolutePath?: string;
    /** Front cover as a `data:image/...` URL; only `library.getAlbums` with `includeCover` fills it, and only when a cover exists. */
    coverDataUrl?: string;
    /** Tracks in track-number order. `library.getAlbums` fills it with `includeTracks`; `library.getArtistAlbums` fills it with the tracks credited to the requested artist in this group. Use these references to keep groups with equal display names apart. */
    tracks?: AlbumTrackRef[];
}

/**
 * One library root folder.
 */
export interface LibraryRootInfo {
    /** Stable identifier of the root, currently its `absolutePath`; `library.browseTree` takes it. */
    id: string;
    /** The folder name, or the full path when two roots share a name. */
    displayName: string;
    /** Currently the same as `absolutePath`. */
    rawPath: string;
    /** Canonical local path of the folder. */
    absolutePath: string;
    /** Library tracks under the folder. */
    trackCount: number;
}

/**
 * One album an artist is credited on. `(name, artist)` is the grouping `library.getAlbums` uses, so the pair matches exactly one of its rows when no `albumId` is present. With `albumId`, match by that opaque value instead of the display names.
 */
export interface ArtistAlbumRef {
    /** The album row's opaque identity when its original grouping fields contain invalid UTF-8. */
    albumId?: string;
    /** Album name. */
    name: string;
    /** The first `album artist` value, or the first `artist` value when there is none. */
    artist: string;
}

/**
 * One artist row of `library.getArtists`. `albumCount` counts album names, while `albums` keeps albums of the same name by different album artists apart, so the two can differ.
 */
export interface ArtistInfo {
    /** The artist. */
    name: string;
    /** Distinct album names among the artist's tracks. */
    albumCount: number;
    /** Tracks the artist is credited on. */
    trackCount: number;
    /** Summed length of those tracks, in seconds. */
    totalDuration: number;
    /** The albums the artist is credited on, sorted by name and then artist; present only with `includeAlbums`, and never cut by `limit`. */
    albums?: ArtistAlbumRef[];
}

/**
 * One track row of a library list: the shared track fields plus `index`.
 */
export interface LibraryTrack extends Track {
    /** Row number; the list the row is in says what it counts. */
    index: number;
}

/**
 * One row of `library.getRecentlyAdded`.
 */
export interface RecentLibraryTrack extends LibraryTrack {
    /** The `%added%` value as foo_playcount formats it, such as `2024-05-01 12:34:56`; present only when the list is ordered by it and the track has one. */
    added?: string;
    /** File modification time, in seconds since the Unix epoch; present only when the list is ordered by it and the time is known. */
    modified?: number;
}

/**
 * One folder of the directory tree index.
 */
export interface LibraryDirectoryNodeInfo {
    /** `rootId`, then `::`, then `pathId`. */
    id: string;
    /** The root the folder is under. */
    rootId: string;
    /** Path below the root with `/` between folder names; pass it to `library.browseTree` to open the folder. */
    pathId: string;
    /** `pathId` of the parent folder; `""` directly under the root. */
    parentPathId: string;
    /** Folder name. */
    name: string;
    /** Currently the same as `name`. */
    displayName: string;
    /** Currently the same as `absolutePath`. */
    rawPath: string;
    /** Local path of the folder. */
    absolutePath: string;
    /** Currently the same as `pathId`. */
    relativePath: string;
    /** Folder names in `pathId`: `1` directly under the root. */
    depth: number;
    /** Library tracks in the folder and every folder below it. */
    trackCount: number;
    /** Subfolders directly inside. */
    childDirectoryCount: number;
    /** Whether `childDirectoryCount` is above `0`. */
    hasChildren: boolean;
}

/**
 * Compare tracks by a Title Formatting expression, in ascending order by default.
 */
export interface LibrarySortKey {
    /** Title Formatting expression whose value is compared. */
    pattern: string;
    /**
     * Sort this key in descending order.
     * @default false
     */
    descending?: boolean;
}

/**
 * One track row of a library list: the shared track fields plus `index`.
 */
export interface LibraryTrackPartial {
    /** Cross-endpoint unique track identifier: formatted as `absolutePath`, appended with `|subsong:N` when `subsong` is non-zero. The same track yields the same handle from every method. Differs from standard filesystem paths; endpoints document whether handle identifiers are accepted in place of paths. */
    handle?: string;
    /** Path as foobar2000 stores it: `file://` for a local file, `file-relative://` for a path stored relative to the foobar2000 folder (a portable install), or a remote URL. No subsong suffix. */
    path?: string;
    /** Native filesystem path without the subsong suffix; the same as `path` for a remote URL. */
    absolutePath?: string;
    /** Subsong identifier the decoder assigns inside the file, not necessarily a sequence number; `0` for a whole file and for a remote stream. */
    subsong?: number;
    /** First TITLE value; empty when untagged. */
    title?: string;
    /** Every ARTIST value joined with `", "`; empty when untagged. */
    artist?: string;
    /** Every ARTIST value in tag order; empty when untagged. */
    artists?: string[];
    /** First ALBUM value; empty when untagged. */
    album?: string;
    /** Opaque album identity when its original name or album artist contains invalid UTF-8. Use this instead of the display names to match an album row; absent for ordinary names. */
    albumId?: string;
    /** Every ALBUM ARTIST value joined with `", "`; empty when untagged. */
    albumArtist?: string;
    /** All ALBUM ARTIST values in tag order (`albumArtists.join(", ")` equals `albumArtist`); empty array when untagged. In `library.getAlbums`, a track that has an `album` is filed under the name `album` and the album artist `albumArtists[0]` (falling back to `artists[0]`, or `""` when both are empty); those are the `name` and `albumArtist` of that album's row. When `albumId` is present, match by `albumId` instead of display names to avoid collision from character replacement. */
    albumArtists?: string[];
    /** Every GENRE value joined with `", "`; empty when untagged. */
    genre?: string;
    /** All GENRE values in tag order, including duplicates and empty strings, or `[]` when untagged. `genres.join(", ")` equals `genre`. */
    genres?: string[];
    /** First DATE value as tagged, such as `2019` or `2019-05-01`; empty when untagged. */
    date?: string;
    /** TRACKNUMBER read as an integer; `0` when absent or not a number. */
    trackNumber?: number;
    /** DISCNUMBER read as an integer; `0` when absent or not a number. */
    discNumber?: number;
    /** Length in seconds; `0` when unknown. */
    duration?: number;
    /** File size in bytes; `-1` when unknown, as for a remote stream. */
    fileSize?: number;
    /** Average bitrate in kbit/s; `0` when unknown. */
    bitrate?: number;
    /** Sample rate in Hz; `0` when unknown. */
    sampleRate?: number;
    /** Channel count; `0` when unknown. */
    channels?: number;
    /** Codec name as the decoder reports it, such as `FLAC` or `MP3`; empty when unknown. */
    codec?: string;
    /** Rating value from 0 to 5. Prefers the `%rating%` statistic (foo_playcount) if within 1..5; otherwise falls back to the RATING tag clamped to 0..5; `0` if neither is present. */
    rating?: number;
    /** Row number; the list the row is in says what it counts. */
    index?: number;
}

/**
 * A folder in the current library tree, optionally including its subfolders.
 */
export interface LibraryListDirectory {
    /** Root `id` from `library.getRoots`, matched case-insensitively. */
    rootId: string;
    /**
     * Exact `pathId` from `library.browseTree`, with folders separated by `/`. Empty selects the root.
     * @default ""
     */
    pathId?: string;
    /**
     * Append tracks from all subfolders in no fixed folder order. By default, a folder with no tracks of its own yields an empty list.
     * @default false
     */
    recursiveFiles?: boolean;
}

/**
 * Metadata of one declared container track; absence means unknown, not zero.
 */
export interface ContainerTrack {
    /** Container track identifier, preserved as a string. */
    id: string;
    /** Content category; cover images are not video tracks. */
    type: "video" | "audio" | "subtitle" | "image" | "other";
    /** Original sample entry or Matroska CodecID. */
    codec: string;
    /** RFC 6381 codecs value when fully determined. */
    codecs?: string;
    /** Container MIME applicable to this track. */
    mimeType?: string;
    /** Declared track duration in seconds. */
    duration?: number;
    /** First presentation time on the container timeline, in seconds, when determined. */
    startTime?: number;
    /** Track language as stored in the container. */
    language?: string;
    /** Track display name stored in the container. */
    name?: string;
    /** Container default-track flag, when the format defines it. */
    default?: boolean;
    /** Container forced-track flag, when the format defines it. */
    forced?: boolean;
    /** Coded width in pixels. */
    width?: number;
    /** Coded height in pixels. */
    height?: number;
    /** Display width divided by display height. */
    displayAspectRatio?: number;
    /** Clockwise display rotation in degrees when the transform is a pure rotation. */
    rotation?: number;
    /** Declared or average frame rate, in frames per second; not a VFR maximum. */
    frameRate?: number;
    /** Average bit rate in bits per second; the declared value, or for an MP4 video track without one, total sample size divided by track duration. */
    bitrate?: number;
    /** Declared sample precision in bits. */
    bitDepth?: number;
    /** Colour primaries identifier; the container's value, otherwise the codec configuration's, including the VUI of an H.264 or HEVC sequence parameter set. */
    colorPrimaries?: number;
    /** Transfer characteristic identifier, including HDR transfer functions; sourced like colorPrimaries. */
    colorTransfer?: number;
    /** Matrix coefficients identifier; sourced like colorPrimaries. */
    colorMatrix?: number;
    /** Full-range video flag when explicitly present; sourced like colorPrimaries. */
    fullRange?: boolean;
    /** Audio sampling frequency in hertz. */
    sampleRate?: number;
    /** Declared audio channel count. */
    channels?: number;
}

/**
 * One container attachment, with no content or extraction URL.
 */
export interface ContainerAttachment {
    /** Container attachment identifier. */
    id: string;
    /** Stored filename or descriptive name. */
    name: string;
    /** Declared attachment MIME. */
    mimeType?: string;
    /** Attachment content length in bytes. */
    size?: number;
}

/**
 * One chapter on the container timeline; absent fields are unknown.
 */
export interface ContainerChapter {
    /** Start on the container timeline, in seconds. */
    start: number;
    /** End in seconds: the declared end, else the next chapter's start in the same edition, else the container duration for the last chapter. */
    end?: number;
    /** Chapter title as stored in the container. */
    title?: string;
    /** Language of the title as stored in the container. */
    language?: string;
    /** Position of the chapter's Matroska edition in the container, from 0; present only when the file has more than one edition. */
    edition?: number;
    /** foobar2000 subsong that plays this chapter, for `path|subsong:N`. Present only when foobar2000 splits the file into as many subsongs as there are chapters and their durations agree. */
    subsong?: number;
}

export interface VideoKeyframe {
    /** Presentation time on the container timeline, in seconds. */
    time: number;
    /** Byte offset of the frame data in the file. */
    offset: number;
    /** Frame data length in bytes. */
    size: number;
}

/**
 * Command counts below a submenu.
 */
export interface MenuAvailability {
    /** Commands anywhere below the submenu. */
    totalCommands: number;
    /** Commands that are enabled. */
    availableCommands: number;
    /** Commands that are disabled. */
    disabledCommands: number;
    /** Whether every command is enabled; also true when there are none. */
    allAvailable: boolean;
}

/**
 * An observed command identity used to diagnose an ambiguous menu path.
 */
export interface MenuAddressCandidate {
    /** Full observed label path. */
    path: string;
    /** Owning command GUID. */
    guid: string;
    /** Dynamic leaf GUID, when present. */
    subGuid?: string;
    /** Immediate registered parent group GUID; empty when unavailable. */
    groupGuid: string;
}

/**
 * A separator, submenu with children, or command with state and address fields.
 */
export interface MenuTreeNode {
    /** Node kind. */
    type: "separator" | "submenu" | "command";
    /** Label as the host reports it (localized on a translated build). */
    label?: string;
    /** `label` translated for `locale`; the same as `label` when translation is off or has no entry for it. */
    displayLabel?: string;
    /** Slash-separated labels from the top of the menu. */
    path?: string;
    /** `path` made of display labels. */
    displayPath?: string;
    /** Raw display flags. Their bits depend on where the node came from: SDK menu flags from the menu tree and the flat list, Win32 menu state from the Win32 menus. Absent on a submenu of the Win32 menus. */
    flags?: number;
    /** The children, in menu order; only on a submenu. */
    children?: MenuTreeNode[];
    /** Command counts below this submenu; only with `withAvailability`, and not on submenus nested inside the Win32 menus. */
    availability?: MenuAvailability;
    /** Whether the command can run; only on a command. */
    enabled?: boolean;
    /** The same as `enabled`; only on a command. */
    available?: boolean;
    /** Whether the command shows a check mark (a radio mark counts too); only on a command. */
    checked?: boolean;
    /** Whether the check mark is a radio mark; only on a command. */
    radioChecked?: boolean;
    /** Whether the host would not draw the command; only on a command. */
    hidden?: boolean;
    /** Menu item id. For a context-menu command, `menu.runContextCommandById` runs it. The id is valid only for the menu it came from, so do not store it. Absent on the flat list. */
    commandId?: number;
    /** Command GUID, the stable address to pass to `menu.runMainMenuCommand` or `menu.runContextCommand`; absent when it could not be resolved. */
    guid?: string;
    /** GUID of a dynamic child command, passed together with `guid`. */
    subGuid?: string;
    /** Main-menu sources reflect the provider's node kind, even when a dynamic leaf has no usable subGuid. Context-menu sources use subGuid presence. Win32 menu commands use `hmenu_fallback`. */
    source?: "mainmenu_static" | "mainmenu_dynamic" | "contextmenu_static" | "contextmenu_dynamic" | "hmenu_fallback";
    /** For main menus, whether the command has a unique complete execution address, independently of enabled. For context menus, whether a command GUID is present. */
    executable?: boolean;
    /** Why the command cannot be run; present when `executable` is false. */
    unaddressableReason?: "noStableIdentifier" | "ambiguousMatch" | "missingDynamicIdentifier" | "dynamicParent" | "incompleteHierarchy";
    /** Diagnostic candidates for an ambiguous main-menu node; never select the first automatically. */
    addressCandidates?: MenuAddressCandidate[];
    /** `true` on a command of the flat list. */
    fallback?: boolean;
}

/**
 * Technical info of a track, as `metadata.read`, `metadata.readRaw` and the `metadata:probeProgress` results report it.
 */
export interface TrackTechnicalInfo {
    /** Length in seconds. */
    duration: number;
    /** Bitrate in kbit/s as the decoder reports it; `0` when unknown. */
    bitrate: number;
    /** Sample rate in Hz; `0` when unknown. */
    sampleRate: number;
    /** Channel count; `0` when unknown. */
    channels: number;
    /** Codec name as the decoder reports it, such as `FLAC` or `MP3`; empty when unknown. */
    codec: string;
}

/**
 * One row of `metadata.readBatch`.
 */
export interface MetadataReadBatchItem {
    /** The path of this row, as given. */
    path: string;
    /** Whether this row was read. */
    success: boolean;
    /** The flat fields of the track, as in `metadata.readByPath` but without `path` and without a `TRACKNUMBER` taken from the file name; present when `success` is `true`. */
    tags?: Record<string, JsonValue>;
    /** Why this row failed, such as `Failed to get track info`; present when `success` is `false`. */
    error?: string;
}

/**
 * One entry of `metadata.writeBatch`.
 */
export interface MetadataWriteBatchItem {
    /** Track path, as in `metadata.write`. */
    path: string;
    /** Tags to change, as in `metadata.write`. An entry whose `tags` is missing or not an object is reported in `errors` as `Missing tags` instead of refusing the call. An invalid array value also fails only this entry before any of its tags are queued; other entries still run. */
    tags?: JsonValue;
    /**
     * Subsong index for this entry, as in `metadata.write`.
     * @default -1
     */
    cueIndex?: number;
}

/**
 * One failed entry of `metadata.writeBatch`.
 */
export interface MetadataWriteBatchError {
    /** The entry's path. */
    path: string;
    /** Why it failed: `Missing tags`, or the error `metadata.write` gives for that path. */
    error: string;
}

export interface BrowseInfoEntry {
    /** Path or URL of the track; a `|subsong:N` suffix selects a subsong. */
    path: string;
    /** Field values keyed by name, such as `title`, `artist` and `album`. Names are case-insensitive; empty values are left out. A name that foobar2000 does not accept as a field name fails the call with `INVALID_PARAMS` before any track changes. */
    fields: Record<string, string>;
    /** Length in seconds, used until foobar2000 reads the file's own length. */
    duration?: number;
    /** `http://` or `https://` URL of the front cover, used when foobar2000 finds no other picture for the track. The host downloads it each time the picture is read, for foobar2000's own views and its Windows media controls as well as for `artwork.*` methods and `fb2k://artwork/` URLs. The response has to be a JPEG, PNG, GIF, WebP or BMP image of at most 20 MB. A local network address is fetched only when local network access is enabled in Advanced Settings. Any other kind of URL fails the call with `INVALID_PARAMS` before any track changes. */
    artworkUrl?: string;
}

/**
 * The result of probing one path.
 */
export interface MetadataProbeResultItem {
    /** The path as requested, `|subsong:N` included. */
    path: string;
    /** Whether the track was read. */
    success: boolean;
    /** `cached` when the host's complete cached info was used, `direct` when the file was read, `none` with a failure. */
    infoSource: "cached" | "direct" | "none";
    /** Why the path was not read; present when `success` is `false`. */
    failure?: "not-found" | "unsupported-format" | "read-error";
    /** Technical info of the track, as in `metadata.read`; present when `success` is `true`. */
    info?: TrackTechnicalInfo;
    /** The flat fields of the track, as `includeTags` describes; present when `success` is `true` and the call did not pass `includeTags: false`. */
    tags?: Record<string, JsonValue>;
}

/**
 * One changed track in `metadb:changed`.
 */
export interface MetadbChangedTrackItem {
    /** The track's key, built the way a track row's `handle` is: the native path (foobar2000's own path for a location that has none), with `|subsong:N` when `subsong` is not `0`. It equals the `handle` of the same track in rows from `library.query`, `playlist.getTracks` and the like. */
    handle: string;
    /** The file path in native form, or foobar2000's own path for a location that has none, such as a stream. It carries no subsong, so every track of a cue sheet or a multi-track file has the same `path`; `handle` tells them apart. */
    path: string;
    /** Subsong identifier inside the file, as a track row's `subsong`; `0` for a whole file. */
    subsong: number;
    /** Rating `0` to `5`, `0` for unrated, read the same way as `rating.get`. When foobar2000 holds no information for the track, only the playback statistics are read, and the key is absent unless they carry a rating. */
    rating?: number;
    /** The file's `PLAY_COUNT` tag, when it has one; not the playback statistics. */
    playCount?: number;
    /** The first `TITLE` value, when the file has one. */
    title?: string;
    /** All `ARTIST` values joined with `, `, when the file has any. */
    artist?: string;
}

/**
 * One output device.
 */
export interface OutputDevice {
    /** Device GUID rendered as `{...}`. Not unique on its own: a module reports its default device with the all-zero GUID, so key devices by `(entryGuid, guid)`. */
    guid: string;
    /** Display name of the device. */
    name: string;
    /** Display name of the output module that provides the device. */
    entry: string;
    /** GUID of that output module, rendered as `{...}`. */
    entryGuid: string;
}

/**
 * One output module and what it needs configured.
 */
export interface OutputEntry {
    /** Module GUID rendered as `{...}`. */
    guid: string;
    /** Display name of the module. Several modules may share one, and some report an empty name. */
    name: string;
    /** The module wants an output bit depth configured. */
    needsBitdepthConfig: boolean;
    /** The module wants dithering configured. */
    needsDitherConfig: boolean;
    /** The module can play several streams at once. */
    supportsMultipleStreams: boolean;
    /** The module declares itself high latency. */
    isHighLatency: boolean;
    /** The module declares itself low latency. */
    isLowLatency: boolean;
}

/**
 * A panel's configuration.
 */
export interface PanelConfig {
    /** Display name of the panel. */
    panelName: string;
    /** Name of the page template the panel loads. */
    templateName: string;
    /** Edge style of the panel frame: `0` none, `1` sunken, `2` grey. */
    edgeStyle: number;
    /** URL loaded instead of the template; empty when none. */
    urlOverride: string;
    /** Whether the panel renders with a transparent background. */
    transparentBackground: boolean;
    /** Whether a click gives the panel keyboard focus. */
    grabFocus: boolean;
    /** Whether files can be dropped onto the panel. */
    enableDragDrop: boolean;
    /** Whether the developer tools are enabled. */
    enableDevTools: boolean;
}

/**
 * Statistics of one requested track.
 */
export interface PlaycountRow {
    /** The path as requested, including any `|subsong:N` suffix, on successful and failed rows alike. */
    path: string;
    /** Whether the track could be resolved. */
    success: boolean;
    /** Why the track could not be resolved; present when `success` is `false`. */
    error?: string;
    /** Number of plays; `0` when never played. Present when `success` is `true`. */
    playCount?: number;
    /** Time of the first play, as foo_playcount formats it. Absent when unknown. */
    firstPlayed?: string;
    /** Time of the most recent play. Absent when unknown. */
    lastPlayed?: string;
    /** Time the track was added to the media library. Absent when unknown. */
    added?: string;
    /** Rating from 1 to 5. Absent when the track is unrated, never `0`. */
    rating?: number;
    /** Whether the track is in the media library. Present when `success` is `true`. */
    inLibrary?: boolean;
}

/**
 * One entry of the playlist list.
 */
export interface PlaylistInfo {
    /** Position in the playlist list, from `0`. */
    index: number;
    /** Unique identifier of the playlist, formatted as `{XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX}`. Pass as `playlistGuid` to reliably target this playlist. */
    guid: string;
    /** Playlist name. */
    name: string;
    /** Number of tracks. */
    trackCount: number;
    /** Whether this is the active playlist. */
    isActive: boolean;
    /** Whether this is the playing playlist. */
    isPlaying: boolean;
    /** Whether the playlist carries a lock. */
    isLocked: boolean;
    /** Whether the playlist allows reordering its tracks: `reorder` is absent from its `blockedOperations` in `playlist.getLockInfo`. `true` when it carries no lock. */
    canReorder: boolean;
    /** Whether the playlist is an autoplaylist, as `playlist.isAutoplaylist` reports it. */
    isAutoplaylist: boolean;
}

/**
 * A playlist column the Default UI playlist view offers.
 */
export interface PlaylistColumnDefinition {
    /** Column GUID, written as `XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX` in upper case without braces, unlike a playlist GUID. */
    id: string;
    /** Display name. */
    name: string;
    /** Title Formatting pattern of the cell text. */
    pattern: string;
    /** Alignment of the cell text. */
    alignment: "left" | "right" | "center";
    /** Whether the column holds numbers. */
    numeric: boolean;
    /** Title Formatting pattern used to sort by this column; absent when sorting uses `pattern`. */
    sortPattern?: string;
}

/**
 * One playlist row: the shared track fields plus the row number and two more tags.
 */
export interface PlaylistTrack extends Track {
    /** Row in the playlist, from `0`. */
    index: number;
    /** Every COMPOSER value joined with `", "`; empty when untagged. */
    composer: string;
    /** First COMMENT value; empty when untagged. */
    comment: string;
    /** `%play_count%` from foo_playcount; absent when it gives no number, and on rows of `playlist.getSelectedTracks` or of a `fields` request. */
    playCount?: number;
    /** `%first_played%` as foo_playcount formats it; absent when empty, on rows of `playlist.getSelectedTracks` and on rows of a `fields` request. */
    firstPlayed?: string;
    /** `%last_played%` as foo_playcount formats it; absent when empty, on rows of `playlist.getSelectedTracks` and on rows of a `fields` request. */
    lastPlayed?: string;
    /** `%added%` as foo_playcount formats it; absent when empty, on rows of `playlist.getSelectedTracks` and on rows of a `fields` request. */
    added?: string;
    /** Named Title Formatting columns; present only when `formats` was requested. */
    formats?: Record<string, string>;
}

/**
 * One playlist row: the shared track fields plus the row number and two more tags.
 */
export interface PlaylistTrackPartial {
    /** Cross-endpoint unique track identifier: formatted as `absolutePath`, appended with `|subsong:N` when `subsong` is non-zero. The same track yields the same handle from every method. Differs from standard filesystem paths; endpoints document whether handle identifiers are accepted in place of paths. */
    handle?: string;
    /** Path as foobar2000 stores it: `file://` for a local file, `file-relative://` for a path stored relative to the foobar2000 folder (a portable install), or a remote URL. No subsong suffix. */
    path?: string;
    /** Native filesystem path without the subsong suffix; the same as `path` for a remote URL. */
    absolutePath?: string;
    /** Subsong identifier the decoder assigns inside the file, not necessarily a sequence number; `0` for a whole file and for a remote stream. */
    subsong?: number;
    /** First TITLE value; empty when untagged. */
    title?: string;
    /** Every ARTIST value joined with `", "`; empty when untagged. */
    artist?: string;
    /** Every ARTIST value in tag order; empty when untagged. */
    artists?: string[];
    /** First ALBUM value; empty when untagged. */
    album?: string;
    /** Opaque album identity when its original name or album artist contains invalid UTF-8. Use this instead of the display names to match an album row; absent for ordinary names. */
    albumId?: string;
    /** Every ALBUM ARTIST value joined with `", "`; empty when untagged. */
    albumArtist?: string;
    /** All ALBUM ARTIST values in tag order (`albumArtists.join(", ")` equals `albumArtist`); empty array when untagged. In `library.getAlbums`, a track that has an `album` is filed under the name `album` and the album artist `albumArtists[0]` (falling back to `artists[0]`, or `""` when both are empty); those are the `name` and `albumArtist` of that album's row. When `albumId` is present, match by `albumId` instead of display names to avoid collision from character replacement. */
    albumArtists?: string[];
    /** Every GENRE value joined with `", "`; empty when untagged. */
    genre?: string;
    /** All GENRE values in tag order, including duplicates and empty strings, or `[]` when untagged. `genres.join(", ")` equals `genre`. */
    genres?: string[];
    /** First DATE value as tagged, such as `2019` or `2019-05-01`; empty when untagged. */
    date?: string;
    /** TRACKNUMBER read as an integer; `0` when absent or not a number. */
    trackNumber?: number;
    /** DISCNUMBER read as an integer; `0` when absent or not a number. */
    discNumber?: number;
    /** Length in seconds; `0` when unknown. */
    duration?: number;
    /** File size in bytes; `-1` when unknown, as for a remote stream. */
    fileSize?: number;
    /** Average bitrate in kbit/s; `0` when unknown. */
    bitrate?: number;
    /** Sample rate in Hz; `0` when unknown. */
    sampleRate?: number;
    /** Channel count; `0` when unknown. */
    channels?: number;
    /** Codec name as the decoder reports it, such as `FLAC` or `MP3`; empty when unknown. */
    codec?: string;
    /** Rating value from 0 to 5. Prefers the `%rating%` statistic (foo_playcount) if within 1..5; otherwise falls back to the RATING tag clamped to 0..5; `0` if neither is present. */
    rating?: number;
    /** Row in the playlist, from `0`. */
    index?: number;
    /** Every COMPOSER value joined with `", "`; empty when untagged. */
    composer?: string;
    /** First COMMENT value; empty when untagged. */
    comment?: string;
    /** `%play_count%` from foo_playcount; absent when it gives no number, and on rows of `playlist.getSelectedTracks` or of a `fields` request. */
    playCount?: number;
    /** `%first_played%` as foo_playcount formats it; absent when empty, on rows of `playlist.getSelectedTracks` and on rows of a `fields` request. */
    firstPlayed?: string;
    /** `%last_played%` as foo_playcount formats it; absent when empty, on rows of `playlist.getSelectedTracks` and on rows of a `fields` request. */
    lastPlayed?: string;
    /** `%added%` as foo_playcount formats it; absent when empty, on rows of `playlist.getSelectedTracks` and on rows of a `fields` request. */
    added?: string;
    /** Named Title Formatting columns; present only when `formats` was requested. */
    formats?: Record<string, string>;
}

/**
 * One second-level run. `start` is a row of the playlist, not an offset within the parent run.
 */
export interface PlaylistGroupSubRun {
    /** First row of the run. */
    start: number;
    /** Rows in the run. */
    count: number;
    /** The second-level key as the first row of the run spells it. */
    key: string;
}

/**
 * One run of adjacent rows sharing a group key.
 */
export interface PlaylistGroupRun {
    /** First row of the run. */
    start: number;
    /** Rows in the run. */
    count: number;
    /** The group key as the first row of the run spells it. */
    key: string;
    /** Second-level runs inside this one; present only when two patterns were provided. */
    sub?: PlaylistGroupSubRun[];
}

/**
 * An open port.
 */
export interface PortInfo {
    /** Id of the port; the other port methods take it. */
    portId: string;
    /** Id of the window the port belongs to, such as `main`. */
    windowId: string;
    /** The channel name. */
    name: string;
}

export interface PrefsValues {
    /** Apply the default backdrop immediately to windows that inherit it. Available effects depend on Windows. */
    backdrop: "none" | "mica" | "mica-alt" | "acrylic" | "tabbed";
    /** Use this language in new component dialogs. `auto` follows the Windows display language. Restart to update cached labels. */
    language: "auto" | "en" | "zh";
    /** Save and restore the main window position and size. Applies immediately. */
    rememberPosition: boolean;
    /** Keep WebView2 running when another user interface is active. Takes effect after a restart. */
    backgroundMode: boolean;
    /** In background mode, restore the previous window visibility at the next startup. This setting alone requires no restart prompt. */
    restoreVisibility: boolean;
    /** Hide the main window in the tray on minimize. Applies immediately if the theme has created a tray icon. */
    minimizeToTray: boolean;
    /** Hide the main window in the tray on close. Applies immediately if the theme has created a tray icon. */
    closeToTray: boolean;
    /** Show the built-in playback controls on the taskbar thumbnail after a restart. Custom theme buttons are unaffected. */
    taskbarButtons: boolean;
    /** Show playback progress on the taskbar immediately when the track length is known. */
    taskbarProgress: boolean;
    /** Forward Ctrl combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. */
    relayCtrl: boolean;
    /** Forward Alt combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. */
    relayAlt: boolean;
    /** Forward Windows key combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. */
    relayWin: boolean;
    /** Forward F1–F24 and their combinations to foobar2000 from the next keypress while the page has focus. Reserved keys stay with the component. */
    relayFKeys: boolean;
    /** Forward media keys to foobar2000 from the next keypress while the page has focus. Windows may also deliver the same command. */
    relayMedia: boolean;
    /** Forward other keys such as Space and the arrow keys to foobar2000 from the next keypress, outside text fields. */
    relayBare: boolean;
    /** Prepare the WebView2 environment at startup to shorten the wait for the first page. Takes effect after a restart. */
    preheat: boolean;
    /** Suspend scripts while the main window is hidden unless a keep-alive policy applies. Checked when the window is next hidden or restored. */
    deepSuspend: boolean;
    /** Set the default content zoom from 50% to 200% in steps of 25 percentage points. Applies immediately except in WebViews where the theme set the zoom. */
    zoomPercent: number;
}

export interface PrefsValuesPartial {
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
 * One queue entry: the shared track row plus its queue position and, when it has one, the playlist position it was queued from.
 */
export interface QueueItem extends Track {
    /** Position in the queue, from `0`. */
    queueIndex: number;
    /** Playlist the entry was queued from; `null` when it carries no playlist position: queued by path, or the position foobar2000 keeps for it no longer holds this track (the row or the playlist was removed, or the rows moved). */
    playlist: number | null;
    /** GUID of that playlist, as `playlistGuid` takes it; `null` exactly when `playlist` is `null`. */
    playlistGuid: string | null;
    /** Row in that playlist; `null` exactly when `playlist` is `null`. */
    playlistItem: number | null;
}

/**
 * A reference `queue.setContents` accepts: `{ queueIndex }` keeps a slot the queue already holds, `{ playlist, item }` or `{ playlistGuid, item }` adds a playlist row. Exactly one of the forms per entry.
 */
export interface QueueContentRef {
    /** Position of an entry already in the queue. */
    queueIndex?: number;
    /** Playlist of the row to add; needs `item` as well. */
    playlist?: number;
    /** The playlist of the row to add by its `guid`, instead of `playlist`; needs `item` as well. */
    playlistGuid?: string;
    /** Row in that playlist; needs `playlist` or `playlistGuid` as well. */
    item?: number;
    /** Only with a playlist row; given with `queueIndex`, the call fails with `INVALID_PARAMS`. */
    expectedPlaylistVersion?: string;
}

/**
 * A playlist row, addressed by the playlist's index or `guid` and the row.
 */
export interface QueueListRef {
    /** Playlist index; give this or `playlistGuid`. */
    playlist?: number;
    /** The playlist's `guid`, instead of `playlist`. */
    playlistGuid?: string;
    /** Row in that playlist. */
    item: number;
    /** Act only while the playlist that the rows belong to still has this `contentVersion`, as its reads report it. A different version changes nothing and fails with `STALE_TARGET`, the current version carried as `details.current`. Omitted, no check is made. */
    expectedPlaylistVersion?: string;
}

export interface QueueHostList {
    /** `listId` from `library.createList`. A list the calling document does not hold fails with `NOT_FOUND` and `details.param` `listId`. */
    listId: string;
    /** Positions in the list, in the order to queue; omitted, the whole list. A position outside the list fails with `INVALID_PARAMS` and `details.param` `indices`. More than `max(256, current queue length)` tracks fail with `INVALID_PARAMS`. */
    indices?: number[];
}

/**
 * The ReplayGain values of one file. Each value appears only when the file stores it.
 */
export interface ReplayGainTrackInfo {
    /** The path as requested, including any `|subsong:N` suffix. */
    path: string;
    /** Whether the file could be read. */
    success: boolean;
    /** Why the file could not be read; present when `success` is `false`. */
    error?: string;
    /** Whether the file stores a track gain or an album gain. Present when `success` is `true`. */
    hasReplayGain?: boolean;
    /** Track gain formatted with two decimals and a `dB` suffix, such as `-7.25 dB`. */
    trackGain?: string;
    /** Track gain in dB. */
    trackGainRaw?: number;
    /** Track peak formatted with six decimals. */
    trackPeak?: string;
    /** Track peak as a linear amplitude. */
    trackPeakRaw?: number;
    /** Album gain formatted with two decimals and a `dB` suffix. */
    albumGain?: string;
    /** Album gain in dB. */
    albumGainRaw?: number;
    /** Album peak formatted with six decimals. */
    albumPeak?: string;
    /** Album peak as a linear amplitude. */
    albumPeakRaw?: number;
}

/**
 * One button of the thumbnail toolbar.
 */
export interface ThumbnailButton {
    /** Identifier reported by `taskbar:buttonClicked` and used by `taskbar.updateButton`. */
    id: string;
    /** Button icon as raw Base64 of an `.ico` file, without a prefix. Empty, `null` or omitted uses the foobar2000 main icon. */
    icon?: string | null;
    /**
     * Hover text.
     * @default ""
     */
    tooltip?: string;
    /**
     * Whether the button accepts clicks.
     * @default true
     */
    enabled?: boolean;
    /**
     * Whether the button is shown.
     * @default true
     */
    visible?: boolean;
    /**
     * Close the thumbnail preview after a click.
     * @default false
     */
    dismissOnClick?: boolean;
}

/**
 * A page of a list created by the calling document. The host uses cached track information only.
 */
export interface TitleformatListPage {
    /** List ID returned by `library.createList`. A released list or one owned by another document fails with `NOT_FOUND` and `details.param` set to `listId`. */
    listId: string;
    /**
     * Number of tracks to skip. Starting at or past the end returns an empty page.
     * @default 0
     */
    offset?: number;
    /**
     * Maximum number of rows to return. Zero returns an empty page.
     * @default 100
     */
    limit?: number;
}

export interface EvalBatchRow {
    /** The input path, or the stored path with a `|subsong:N` suffix for nonzero subsongs in a list. */
    path: string;
    /** Whether this row evaluated. */
    success: boolean;
    /** Formatted text; present when `success` is `true`. */
    result?: string;
    /** Present on success. As in `titleformat.eval` for paths. For lists, `false` when cached information is missing or incomplete. */
    infoAvailable?: boolean;
    /** Why this row failed; present when `success` is `false`. */
    error?: string;
}

export interface EvalFieldsNamed {
    /** The path that was evaluated. */
    path: string;
    /** `false` under the same conditions as in `titleformat.eval`, so tag-derived values are untrustworthy. One flag covers the whole request. Absent when `fields` is empty. */
    infoAvailable?: boolean;
}

export interface EvalFieldsBatchRow {
    /** The input path, or the stored path with a `|subsong:N` suffix for nonzero subsongs in a list. */
    path: string;
    /** Whether this row evaluated. */
    success: boolean;
    /** Present on success. As in `titleformat.evalFields` for paths. For lists, `false` when cached information is missing or incomplete. */
    infoAvailable?: boolean;
    /** Why this row failed; present when `success` is `false`. */
    error?: string;
}

/**
 * An inline monochrome SVG icon: the `viewBox` and the inner markup (for example `<path d="..."/>`). Drawn by the `webview` backend only, through an allowlist of shape elements and attributes; an illegal or oversized (over 32 KiB) icon is dropped and the row is shown without it.
 */
export interface TrayIconSvg {
    /** The SVG `viewBox` attribute. */
    viewBox: string;
    /** The SVG inner markup. */
    content: string;
}

/**
 * One option of a `segmented` row.
 */
export interface TraySegment {
    /** Text of the segment, shown when it has no icon. */
    label?: string;
    /** Icon of the segment, preferred over the label. */
    iconSvg?: TrayIconSvg;
    /**
     * `false` greys the segment out so it cannot be picked.
     * @default true
     */
    enabled?: boolean;
}

/**
 * The appearance of a row in one host state.
 */
export interface TrayStateLook {
    /** Text shown instead of the row's `label`. */
    label?: string;
    /** Icon drawn instead of the row's `iconSvg` (`webview` only). */
    iconSvg?: TrayIconSvg;
}

/**
 * One tray menu row. The rich kinds (`nowplaying`, `rating`, `slider`, `segmented`) are fully rendered by the `webview` backend only; the native backend degrades them (a disabled header line, a 1 to `max` stars submenu, a stepped-level submenu, a plain text row).
 */
export interface TrayMenuItem {
    /** Identifier reported by `tray:menuItemClicked`; omit for separators. The exact ids `_sys_show` and `_sys_exit` are the native show-main-window and exit rows, which keep the caller's label and skip the matching built-in injection. */
    id?: string;
    /** Display text. */
    label?: string;
    /** Shortcut hint to the right of the label on a normal WebView menu row, including checkable rows and submenu parents. The text does not register a key binding. Native tray menus, separators and rich controls ignore it. */
    shortcut?: string;
    /**
     * Row kind. `checkbox` is an older spelling of a checkable `normal` row; a checkmark is otherwise driven by `checked`.
     * @default "normal"
     */
    type?: "normal" | "separator" | "checkbox" | "submenu" | "nowplaying" | "rating" | "slider" | "segmented";
    /**
     * Whether the row can be clicked.
     * @default true
     */
    enabled?: boolean;
    /**
     * Whether the row is shown.
     * @default true
     */
    visible?: boolean;
    /** Checkmark state. Giving the key, `false` included, makes the row checkable: the `webview` backend maps it to `menuitemcheckbox` and `getMenuItems` reports the key back. Omitted, the row is not checkable. */
    checked?: boolean;
    /** Keep the WebView tray menu and its open submenus visible after each activation. The action still runs each time. Defaults to `false`. Only valid on a `normal` leaf, including one with `checked`. Any other placement fails the call with `INVALID_PARAMS`. Native menus ignore this field. */
    keepOpen?: boolean;
    /** Reserved; neither backend draws it. Use `iconSvg` for a row icon. */
    icon?: string;
    /** Icon drawn before the label by the `webview` backend. When any row of a menu level has a renderable icon, every `normal` and `submenu` row of that level reserves the icon column. */
    iconSvg?: TrayIconSvg;
    /** Cover for a `nowplaying` row in a WebView menu. Accepts an image data URL, an HTTP or HTTPS URL, or a Base64-encoded JPEG. Leave empty with `config.autoNowPlaying` enabled to use the current track's front cover from the in-memory cache. A placeholder appears while loading or if no cover is available. */
    cover?: string;
    /** First line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current track title. Falls back to `label` when no title is available. */
    title?: string;
    /** Second line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current artist when available. */
    subtitle?: string;
    /** Current value: stars `0` to `max` for `rating`, a value within `min` to `max` for `slider` (clamped), the selected index for `segmented`. Reported back only for those kinds. */
    value?: number;
    /** `slider` range minimum; swapped with `max` when larger. */
    min?: number;
    /** `slider` range maximum, or the number of `rating` stars: `1` to `10`, `5` when omitted. A star count outside that range fails the whole call. */
    max?: number;
    /** `slider` step for the mouse wheel and the arrow keys; a twentieth of the range when omitted, and the whole range when larger. The native backend offers the stops `min`, `min + step`, … up to `max` when there are at most 21 of them, and five stops otherwise. Giving it on another kind fails the whole call. */
    step?: number;
    /** `slider` axis (`webview` only); horizontal when omitted. Vertical puts `min` at the bottom. */
    orientation?: "horizontal" | "vertical";
    /** `segmented` options, one row of mutually exclusive choices; `value` is the selected index. Picking one reports `{ id, value }` and keeps the menu open. */
    segments?: TraySegment[];
    /** Child rows of a `submenu` row. */
    submenu?: TrayMenuItem[];
    /** A playback command the plugin runs natively when the row is picked, so it keeps working while the page is suspended. Such a row does not fire `tray:menuItemClicked`. Allowed on a `normal` leaf only, and not together with `playbackOrder`; any other placement fails the whole call. */
    playbackAction?: "play-pause" | "previous" | "next" | "stop" | "toggle-mute" | "volume-up" | "volume-down";
    /** Select this playback order natively without firing `tray:menuItemClicked`. The active order overrides `checked` when the menu opens. WebView menus keep the check marks in sync while open. A third-party order leaves all built-in orders unchecked. Only valid on a `normal` leaf. Any other placement fails the whole call. */
    playbackOrder?: "default" | "repeat-playlist" | "repeat-track" | "random" | "shuffle-tracks" | "shuffle-albums" | "shuffle-folders";
    /** Choose the state that determines the row's appearance in `states`. The host reads it when the menu opens and updates WebView menus while open, even when the main page is suspended. Allowed on `normal`, `checkbox` and `submenu` rows. */
    hostState?: "playback" | "mute" | "playbackOrder";
    /** Appearance per state of `hostState`: `playing`, `paused` and `stopped` for `playback`; `muted` and `unmuted` for `mute`; the order names of `playbackOrder` for `playbackOrder`. A state without an entry, or a third-party playback order, keeps the row's own `label` and `iconSvg`. The `webview` backend also writes the current state name to the row's `data-state` attribute and removes it for third-party orders. A key outside the state set, or `states` without `hostState`, fails the whole call. */
    states?: Record<string, TrayStateLook>;
    /** Bind a `slider` to playback volume. The host fills `value` when the menu opens and keeps WebView sliders in sync except during a drag. Releasing the slider applies its final position. Adjustments set the volume directly without firing `tray:menuItemClicked`. Omit `min` and `max` or set them to `0` and `100`. The slider is disabled while the output device controls the volume or `enabled` is `false`. */
    bind?: "volume";
    /** How a bound volume slider maps its position `p` (0 to 100) to decibels; position `0` is always muted (−100 dB). `linear` (the default): 20·log10(p / 100), the scale of `playback.setVolume`. `db`: p − 100. `perceptual`: 50·log10(0.0099·p + 0.01). Giving it without `bind` fails the whole call. */
    volumeScale?: "linear" | "db" | "perceptual";
}

/**
 * Menu-wide options. Every key is optional and only the keys given change the stored configuration.
 */
export interface TrayMenuConfig {
    /** Inject the built-in previous, play/pause, next and stop rows into the `playback` zone. */
    showPlaybackControls?: boolean;
    /** Inject the native show-main-window and exit rows into the `bottom` zone; both keep working while the page is suspended. */
    showSystemItems?: boolean;
    /** The zone `setContextMenu` writes its rows into. */
    customPosition?: "top" | "playback" | "bottom";
    /** Menu backend: the Win32 menu, or the self-drawn WebView2 overlay that renders the rich row kinds and the styling options below. */
    render?: "native" | "webview";
    /** Fill empty `title`, `subtitle` and `cover` fields on `nowplaying` rows from the current track. WebView menus keep these fields in sync while open and clear them when playback stops. Nonempty values stay fixed. Native menus fill only the text when they open. Off by default. */
    autoNowPlaying?: boolean;
    /** Longest edge in physical pixels for covers supplied by `autoNowPlaying` in the WebView menu. Initially 64. Omit to keep the current size. Smaller images are never enlarged. */
    nowPlayingCoverSize?: number;
    /** Preferred side for all `webview` submenus. Each submenu opens on the other side if it does not fit. Initially `auto` lets the host choose. Omit to keep the current setting. Native menus ignore this option. */
    submenuSide?: "auto" | "left" | "right";
    /** Stylesheet injected into the `webview` menu on every opening, on top of the built-in styles; target the menu's stable class names (`.fb-menu`, `.fb-item`, `.fb-sep`, ...). */
    css?: string;
    /** `true` disables the built-in styles so only `css` and the protected structural layer apply (`webview` only). */
    cssReplace?: boolean;
    /** DWM backdrop of the `webview` menu, the same vocabulary as the windows. It snaps in and out with the window and cannot fade with CSS. */
    backdrop?: "acrylic" | "mica" | "mica-alt" | "none";
    /** Dark tint for the backdrop (`webview` only); `false` follows a light theme. */
    backdropDarkMode?: boolean;
    /** Milliseconds the `webview` menu plays its exit transition (`#menu.out`) before hiding on a user close; clamped to `0` to `1000`, `0` hides at once. */
    closeAnimationMs?: number;
    /** DOM layout of the `webview` menu: `flat` keeps rows as direct children of the root, `zones` wraps each non-empty zone in `.fb-zone[data-zone]`. */
    layoutMode?: "flat" | "zones";
}

/**
 * One row of a custom menu.
 */
export interface UiMenuItem {
    /** Identifier reported as `selectedId` and in `ui:menuItemClicked`. */
    id?: string;
    /** Display text. */
    label?: string;
    /**
     * `separator` draws a separator; any other value is an ordinary row.
     * @default "item"
     */
    type?: string;
    /**
     * Whether the row can be picked.
     * @default true
     */
    enabled?: boolean;
    /**
     * Whether the row shows a checkmark.
     * @default false
     */
    checked?: boolean;
    /** Shortcut hint drawn right-aligned after the label. */
    shortcut?: string;
    /** Child rows; a row with this key opens a submenu instead of being picked. */
    submenu?: UiMenuItem[];
}

export interface UiModule {
    /** Module GUID in braces, the value `setModule` takes. */
    guid: string;
    /** Name the module reports. */
    name: string;
    /** Whether foobar2000 loads this module at startup. Every entry is `false` when the host cannot read foobar2000's module setting. */
    current: boolean;
}

/**
 * A rectangle in CSS pixels, from the top-left corner of the page. Fractions are dropped before scaling.
 */
export interface WindowRegion {
    /**
     * Left edge.
     * @default 0
     */
    x?: number;
    /**
     * Top edge.
     * @default 0
     */
    y?: number;
    /**
     * Width.
     * @default 0
     */
    width?: number;
    /**
     * Height.
     * @default 0
     */
    height?: number;
}

/**
 * The behavior a popup uses after its preset and overrides are combined.
 */
export interface WindowPopupBehaviorState {
    /** Whether the popup shows on the taskbar. */
    showInTaskbar: boolean;
    /** Whether the popup shows in Alt+Tab. */
    showInAltTab: boolean;
    /** Whether the popup stays visible when the desktop is shown. */
    keepVisibleOnShowDesktop: boolean;
    /** Whether the popup can be minimized. */
    allowMinimize: boolean;
    /** `main` keeps the popup above the main window and minimizes it with the main window; `none` makes it independent. */
    owner: "none" | "main";
    /** Whether showing or clicking the popup leaves the focus where it was. */
    noActivate: boolean;
}

/**
 * The backdrop policy a window uses after defaults and overrides are combined.
 */
export interface WindowBackdropPolicyState {
    /** Backdrop while the window is active; `inherit` follows the foobar2000 preferences. */
    activeEffect: "inherit" | "none" | "mica" | "mica-alt" | "acrylic";
    /** Backdrop while the window is inactive: `inherit` keeps the active one and lets Windows dim it, `system` hands the frame back to the platform backdrop. */
    inactiveEffect: "inherit" | "system" | "none" | "mica" | "mica-alt" | "acrylic";
    /** Whether the backdrop uses its dark variant. */
    darkMode: boolean;
    /** Whether the backdrop is written again on every activation. */
    reapplyOnActivate: boolean;
}

/**
 * Features a window supports; the last three are reported for popups only.
 */
export interface WindowObservationCapabilities {
    /** Whether `window.setBackdropPolicy` applies. */
    supportsBackdropPolicy: boolean;
    /** Whether `window.setFrameless` applies. */
    supportsFrameless: boolean;
    /** Whether `window.setCornerPreference` applies. */
    supportsCornerPreference: boolean;
    /** Whether `window.setPopupBehavior` applies. */
    supportsPopupBehavior: boolean;
    /** Whether the Mica Alt backdrop can be drawn. */
    supportsMicaAlt: boolean;
    /** Whether the window can go fullscreen. */
    supportsFullscreen: boolean;
    /** Whether `behavior.owner` applies. */
    supportsOwnerPolicy?: boolean;
    /** Whether `behavior.noActivate` applies. */
    supportsNoActivate?: boolean;
    /** Whether `beforeClose` applies. */
    supportsBeforeClose?: boolean;
}

/**
 * A window rectangle in screen coordinates, physical pixels, frame included.
 */
export interface WindowBounds {
    /** Left edge. */
    x: number;
    /** Top edge. */
    y: number;
    /** Width. */
    width: number;
    /** Height. */
    height: number;
}

/**
 * One window of `window.getAllWindows`. The popup-only fields are absent for the main window.
 */
export interface WindowInfo {
    /** `main` or the popup id. */
    windowId: string;
    /** Whether this is the main window. */
    isMain: boolean;
    /** Window title. */
    title: string;
    /** Popups only: initial URL specified when the popup was created. */
    url?: string;
    /** Popups only: the behavior preset; `legacy` when the popup was created without one. */
    profile?: "legacy" | "standard" | "miniPlayer" | "desktopLyrics";
    /** Popups only: the behavior overrides set on the popup. */
    behavior?: Record<string, JsonValue>;
    /** Popups only: the behavior in effect. */
    resolvedBehavior?: WindowPopupBehaviorState;
    /** The backdrop policy overrides set on the window. */
    backdropPolicy: Record<string, JsonValue>;
    /** The backdrop policy in effect. */
    resolvedBackdropPolicy: WindowBackdropPolicyState;
    /** Features the window supports. */
    capabilities: WindowObservationCapabilities;
    /** The window rectangle. */
    bounds: WindowBounds;
    /** Diagnostic snapshot of the window shell (lifecycle and startup state); its shape can change between versions. */
    shell: JsonValue;
}
