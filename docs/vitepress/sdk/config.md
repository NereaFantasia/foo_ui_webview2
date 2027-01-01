# `fb.config` configuration

## get(key, defaultValue?)

Signature: `fb.config.get(key: string, defaultValue?: ConfigGetParams['default']): Promise<ConfigGetResponse>`

Returns the portable configuration value as `{ success, key, value, found }`.

| Parameter | Type | Description |
| --- | --- | --- |
| `key` | `string` | Configuration key |
| `defaultValue` | `JsonValue` (optional) | Value to return when the key is not stored; passed as host parameter `default`. Omitted from the call when `undefined` |

A key that is not stored is not considered an error: `found` is `false` and `value` resolves to `defaultValue`, or `null` when no default is specified. Falsy defaults such as `0`, `false`, and `''` are sent as provided.

```javascript
const result = await fb.config.get('theme');
if (result.success === false) throw new Error(result.error);
console.log(result.value);   // 'dark'

const layout = await fb.config.get('layout', { columns: 3 });
if (layout.success === false) throw new Error(layout.error);
console.log(layout.found);   // false when the key is not stored
console.log(layout.value);   // { columns: 3 } when the key is not stored
```

## set(key, value)

Signature: `fb.config.set(key: string, value: JsonValue): Promise<ConfigSetResponse>`

Persists a configuration value in the store shared by all pages. Prefix keys with your theme name. A top-level `null` fails with `INVALID_PARAMS`. Use `remove()` to delete a key.

```javascript
await fb.config.set('theme', 'dark');
await fb.config.set('volume', 0.8);
```

## remove(key)

Signature: `fb.config.remove(key: string): Promise<ConfigRemoveResponse>`

Removes a portable configuration item. On success, `existed` tells whether the key was present.

```javascript
await fb.config.remove('theme');
```

## getAll()

Signature: `fb.config.getAll(): Promise<ConfigGetAllResponse>`

Reads the whole store. Resolves with `{ items, configs, count }`: `items` maps every key to its value, `configs` is the backward-compatible alias, and `count` is the number of keys. Fails with `OPERATION_FAILED` when the store cannot be read.

```javascript
const res = await fb.config.getAll();
if (res.success === false) throw new Error(res.error);
for (const [key, value] of Object.entries(res.items)) console.log(key, value);
```

## export()

Signature: `fb.config.export(): Promise<ConfigExportResponse>`

Reads the whole store as both a key-value map and serialized JSON text. Resolves with `{ data, json, count }`: `data` matches `items` from `getAll()`, and `json` is `data` serialized as compact JSON text. Fails with `OPERATION_FAILED` when the store cannot be read.

```javascript
const res = await fb.config.export();
if (res.success === false) throw new Error(res.error);
await navigator.clipboard.writeText(res.json);
```

## Host information

### getVersionInfo()

Signature: `fb.config.getVersionInfo(): Promise<ConfigGetVersionInfoResponse>`

Returns foobar2000 and plugin version information, architecture, portable-mode state, and profile path.

```javascript
const ver = await fb.config.getVersionInfo();
if (ver.success === false) throw new Error(ver.error);
console.log(ver.versionFull, ver.is64bit ? 'x64' : 'x86');
```

### getComponents()

Signature: `fb.config.getComponents(): Promise<ConfigGetComponentsResponse>`

Resolves with `{ components, count }`, the loaded components as `ComponentInfo[]`, or with a failure envelope. Each entry includes `name`, `version`, and optional `filename` / `fileName` aliases.

```javascript
const res = await fb.config.getComponents();
if (res.success === false) throw new Error(res.error);
console.log(res.components.length);
```

## Output devices

### getOutputDevices()

Signature: `fb.config.getOutputDevices(): Promise<ConfigGetOutputDevicesResponse>`

Resolves with `{ devices, count }`; each device carries `name`, `outputId`, `deviceId`, and `isCurrent`.

### getOutputConfig()

Signature: `fb.config.getOutputConfig(): Promise<ConfigGetOutputConfigResponse>`

Reports the active output configuration as `OutputConfig`: `outputId` and `deviceId` (GUID strings), `bufferLength` in seconds, `bitDepth` in bits, `useDither`, `useFades`, and optional `outputName` and `deviceName`. `outputName` is omitted when no installed module matches `outputId`; `deviceName` is omitted when the module does not provide a device name.

```javascript
const out = await fb.config.getOutputConfig();
if (out.success === false) throw new Error(out.error);
console.log(out.deviceName ?? out.deviceId, `${out.bufferLength * 1000} ms`);
```

### setOutputDevice(outputId, deviceId)

Signature: `fb.config.setOutputDevice(outputId: string, deviceId: string): Promise<ConfigSetOutputDeviceResponse>`

Selects an output driver/device pair.

### setOutputBuffer(ms)

Signature: `fb.config.setOutputBuffer(ms: number | ConfigSetOutputBufferParams): Promise<ConfigSetOutputBufferResponse>`

Sets the output buffer. A numeric argument is interpreted as milliseconds. The object form accepts `milliseconds` or native `bufferLength` seconds; if both are present, the host prefers `milliseconds`. Both fields are range-checked when present, even if `milliseconds` takes precedence. The ranges are 50–2000 ms and 0.05–2.0 seconds.

```javascript
const res = await fb.config.getOutputDevices();
if (res.success === false) throw new Error(res.error);
const current = res.devices.find(d => d.isCurrent);
const first = res.devices[0];
if (first) await fb.config.setOutputDevice(first.outputId, first.deviceId);
await fb.config.setOutputBuffer(1000); // milliseconds
await fb.config.setOutputBuffer({ bufferLength: 0.5 }); // seconds
```

## Advanced configuration

### getAdvancedConfig()

Signature: `fb.config.getAdvancedConfig(parentGuid?: string): Promise<ConfigGetAdvancedConfigResponse>`

On success, `entries` contains the top-level items below the requested branch and
`count` is their number. Branches contain nested `children`. Omit `parentGuid` to
start at the root.

### getAdvancedConfigValue(guid)

Signature: `fb.config.getAdvancedConfigValue(guid: string): Promise<ConfigGetAdvancedConfigValueResponse>`

Reads one entry. Both this method and the tree report two independent hints
when the entry supports them. `needsRestart` means the change requires restarting
foobar2000. `needsPlaybackRestart` means it requires restarting playback.
An explicit `false` rules out that restart. If the entry does not provide this
information, both fields are absent. The SDK leaves restarting to the user.

```ts
async function readRestartHints(guid: string) {
    const entry = await fb.config.getAdvancedConfigValue(guid);
    if (entry.success === false) throw new Error(entry.error);
    if (entry.needsRestart === undefined) return null;
    return { application: entry.needsRestart, playback: entry.needsPlaybackRestart };
}
```

### setAdvancedConfigValue(guid, value)

Signature: `fb.config.setAdvancedConfigValue(guid: string, value: JsonValue): Promise<ConfigSetAdvancedConfigValueResponse>`

Sets an Advanced preference. Protected security settings return `PERMISSION_DENIED` and must be changed in Preferences. For a radio entry (`radio`), pass `true` to select it and clear the other radio entries with the same parent. Passing `false` clears only that entry and can leave the group with no selection.

### resetAdvancedConfig(guid)

Signature: `fb.config.resetAdvancedConfig(guid: string): Promise<ConfigResetAdvancedConfigResponse>`

Resets an Advanced preference to its default. Resetting any `radio` entry restores all radio entries with the same parent to their respective defaults, leaving checkboxes unchanged.

```javascript
const all = await fb.config.getAdvancedConfig();
const val = await fb.config.getAdvancedConfigValue('{some-guid}');
await fb.config.setAdvancedConfigValue('{some-guid}', 'new-value');
await fb.config.resetAdvancedConfig('{some-guid}');
```

## Preferences

### getPreferencesPages()

Signature: `fb.config.getPreferencesPages(): Promise<ConfigGetPreferencesPagesResponse>`

Lists all preferences pages and branches in foobar2000. Resolves with `{ pages, count }`, where `pages` is a `PreferencesPage[]` array listing all regular pages first, followed by branches. Each entry includes `name`, `guid`, `parentGuid` (GUID of the parent page or branch), and `sortPriority` (lower numbers sort earlier; `0` sorts by name); branch entries include `isBranch: true`.

### getPreferencesStandardGuids()

Signature: `fb.config.getPreferencesStandardGuids(): Promise<ConfigGetPreferencesStandardGuidsResponse>`

Reports the GUIDs of standard foobar2000 preferences pages (17 predefined keys, such as `root`, `core`, `display`, `playback`, `output`, `mediaLibrary`, `advanced`, `tools`, `dsp`, and `keyboardShortcuts`). A top-level page matches one of these as its `parentGuid`.

```javascript
const [pagesRes, std] = await Promise.all([
  fb.config.getPreferencesPages(),
  fb.config.getPreferencesStandardGuids(),
]);
if (pagesRes.success === false || std.success === false) throw new Error('preferences unavailable');
const displayPages = pagesRes.pages.filter((p) => p.parentGuid === std.display);
```

## Media-library configuration

### getLibraryStatus()

Signature: `fb.config.getLibraryStatus(): Promise<ConfigGetLibraryStatusResponse>`

Reports the media library's state as `LibraryStatus`: `enabled` (at least one library folder is configured), `initialized` (loading has finished; `true` when the host cannot tell) and `itemCount`. The count walks the whole library on every call, so avoid calling it often on a large library.

### getLibraryFilePatterns()

Signature: `fb.config.getLibraryFilePatterns(): Promise<ConfigGetLibraryFilePatternsResponse>`

Reports folder organization rules for newly converted, copied, or moved tracks. Resolves with optional `tracks` and `images` rules, each structured as `{ directory, format }`: `directory` is the destination folder, and `format` is the title formatting pattern for subdirectories and filenames. Unconfigured rules are omitted; when neither is configured, the result contains only `success: true`.

### showLibraryPreferences()

Signature: `fb.config.showLibraryPreferences(): Promise<ConfigShowLibraryPreferencesResponse>`

Opens foobar2000's Media Library preferences page.

```javascript
const status = await fb.config.getLibraryStatus();
if (status.success === false) throw new Error(status.error);
if (!status.enabled) {
  await fb.config.showLibraryPreferences();
} else {
  const patterns = await fb.config.getLibraryFilePatterns();
  if (patterns.success && patterns.tracks) console.log(patterns.tracks.directory);
}
```

## DSP presets

### getDspPresets()

Signature: `fb.config.getDspPresets(): Promise<ConfigGetDspPresetsResponse>`

Resolves with `{ presets, count }`, the DSP presets as `{ index, name }[]`.

### getActiveDspPreset()

Signature: `fb.config.getActiveDspPreset(): Promise<ConfigGetActiveDspPresetResponse>`

Reports the selected DSP preset as `{ index, name, isActive }`. When none is selected or presets are unavailable, `index` and `name` are `null` and `isActive` is `false`.

### setActiveDspPreset(index)

Signature: `fb.config.setActiveDspPreset(index: number): Promise<ConfigSetActiveDspPresetResponse>`

Selects a DSP preset by index, replacing the active DSP chain with the preset's chain. Selecting a preset cannot be undone to restore an unselected state.

```javascript
const res = await fb.config.getDspPresets();
if (res.success === false) throw new Error(res.error);
console.log(res.presets.map(p => p.name));
await fb.config.setActiveDspPreset(0);

const active = await fb.config.getActiveDspPreset();
if (active.success && active.isActive) console.log(active.name);
```

### getCursorFollowPlayback() / setCursorFollowPlayback(enabled)

Signature: `fb.config.getCursorFollowPlayback(): Promise<ConfigGetCursorFollowPlaybackResponse>`

Signature: `fb.config.setCursorFollowPlayback(enabled: boolean): Promise<ConfigSetCursorFollowPlaybackResponse>`

Reads or sets foobar2000's "cursor follows playback" setting. The getter resolves with `{ enabled, value }` (`value` is the legacy alias of `enabled`); the setter resolves with the assigned `enabled`. Setting changes broadcast `playback:cursorFollowChanged` with `{ enabled }`.

### getPlaybackFollowCursor() / setPlaybackFollowCursor(enabled)

Signature: `fb.config.getPlaybackFollowCursor(): Promise<ConfigGetPlaybackFollowCursorResponse>`

Signature: `fb.config.setPlaybackFollowCursor(enabled: boolean): Promise<ConfigSetPlaybackFollowCursorResponse>`

Reads or sets foobar2000's "playback follows cursor" setting, using the same return format. Setting changes broadcast `playback:followCursorChanged` with `{ enabled }`.

### getReplaygainMode() / setReplaygainMode(mode)

Signature: `fb.config.getReplaygainMode(): Promise<ConfigGetReplaygainModeResponse>`

Signature: `fb.config.setReplaygainMode(mode: ReplaygainSourceMode | ReplaygainSourceModeName): Promise<ConfigSetReplaygainModeResponse>`

Gets or sets the ReplayGain source mode. The getter returns numeric `mode` and compatibility alias `value`. The setter accepts either `0..3` or `'none' | 'track' | 'album' | 'byPlaybackOrder' | 'auto'`; `'auto'` resolves to mode `3`.

| Value | Mode |
| --- | --- |
| 0 | None |
| 1 | Track |
| 2 | Album |
| 3 | By playback order |

```javascript
const r = await fb.config.getReplaygainMode();
if (r.success === false) throw new Error(r.error);
console.log(r.mode); // 0
await fb.config.setReplaygainMode(2); // Album mode

const cursor = await fb.config.getCursorFollowPlayback();
if (cursor.success && !cursor.enabled) await fb.config.setCursorFollowPlayback(true);
const follow = await fb.config.getPlaybackFollowCursor();
if (follow.success && follow.enabled) await fb.config.setPlaybackFollowCursor(false);
```

