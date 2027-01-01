# fb.dsp DSP Chain

`fb.dsp` inspects and modifies the active digital signal processing chain and applies saved DSP presets.

## getChain()

Signature: `fb.dsp.getChain(): Promise<DspGetChainResponse>`

Returns the active DSP entries (`DspChainEntry`: `index`, `guid`, `name`) in execution order. A successful result always includes `activePreset` (`null` when no preset is selected) and `activePresetIndex` (`-1` when none). An edit through `addDsp()`, `removeDsp()`, `moveDsp()`, or `setChain()` leaves the chain matching no preset, so both read as unselected afterwards.

```javascript
const res = await fb.dsp.getChain();
if (res.success === false) throw new Error(res.error);
const { dsps, activePreset } = res;
```

## setChain(dsps)

Signature: `fb.dsp.setChain(dsps: ReadonlyArray<Pick<DspChainSpec, 'guid'>>): Promise<DspSetChainResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| dsps | `{ guid: string }[]` | Yes | The new chain in processing order. An empty array clears the chain |

Replaces the active chain with the supplied entries; each entry carries only a `guid`. The SDK drops every other field before sending, so the rows `getChain()` and `getAvailable()` report can be passed as they are. The response reports the new `count`. The whole call is refused, and the chain left untouched, on the first entry that does not resolve to an installed DSP.

Every entry is rebuilt from its DSP's default settings. To reorder the chain without losing settings, use `moveDsp()`.

```javascript
const available = await fb.dsp.getAvailable();
if (available.success === false) throw new Error(available.error);
const eq = available.dsps.find((d) => d.name === 'Equalizer');
if (eq) await fb.dsp.setChain([{ guid: eq.guid }]);
```

## getPresets()

Signature: `fb.dsp.getPresets(): Promise<DspGetPresetsResponse>`

Returns `presets` (`DspPresetEntry`: `index`, `name`, `active`), `count`, and `selectedIndex` (`-1` when no preset is selected). A preset's `name` is also its file name under `dsp-presets` in the foobar2000 profile.

```javascript
const res = await fb.dsp.getPresets();
if (res.success === false) throw new Error(res.error);
const names = res.presets.map((p) => p.name);
```

## applyPreset(indexOrName)

Signature: `fb.dsp.applyPreset(indexOrName: number | string): Promise<DspApplyPresetResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| indexOrName | number \| string | Yes | Preset `index` or `name` from `getPresets()`. A number is sent as `index`, a string as `name` |

Applies a saved preset by numeric index or display name. The preset replaces the whole active chain; the preset file is not written. The response echoes `appliedPreset` and `appliedIndex`.

```javascript
await fb.dsp.applyPreset('Headphones');
await fb.dsp.applyPreset(0); // by index
```

## getAvailable()

Signature: `fb.dsp.getAvailable(): Promise<DspGetAvailableResponse>`

Returns discoverable DSP entries in `dsps`, in service enumeration order, and their `count`. Each entry (`DspAvailableEntry`) has `guid`, `name`, and `hasConfig` fields; `hasConfig` is `true` when the DSP has a configuration dialog. The `guid` is what `addDsp()` and `setChain()` take.

```javascript
const res = await fb.dsp.getAvailable();
if (res.success === false) throw new Error(res.error);
const configurable = res.dsps.filter((d) => d.hasConfig);
```

## addDsp(guid, position?)

Signature: `fb.dsp.addDsp(guid: string, position?: number): Promise<DspAddDspResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| guid | string | Yes | GUID of an installed DSP, as `getAvailable()` reports it |
| position | number | No | Chain index to insert at. Omitted, negative, or at or past the end of the chain, the DSP is appended |

Adds the DSP identified by `guid` with its default settings, optionally at a specific chain position (`-1` or omitted appends). The response carries `addedDsp` and the `position` it landed at.

```javascript
const available = await fb.dsp.getAvailable();
if (available.success === false) throw new Error(available.error);
const eq = available.dsps.find((entry) => entry.name === 'Equalizer');
if (eq) await fb.dsp.addDsp(eq.guid, 0);
```

## removeDsp(index)

Signature: `fb.dsp.removeDsp(index: number): Promise<DspRemoveDspResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| index | number | Yes | Index of the entry in the active chain, as `getChain()` reports it |

Removes the DSP at the supplied active-chain index. The response carries `removedDsp` and `removedIndex`.

```javascript
const res = await fb.dsp.removeDsp(2);
if (res.success === false) throw new Error(res.error);
console.log(`Removed ${res.removedDsp}`);
```

## moveDsp(from, to)

Signature: `fb.dsp.moveDsp(from: number, to: number): Promise<DspMoveDspResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| from | number | Yes | Current index of the entry |
| to | number | Yes | Index of the entry in the reordered chain |

Moves an active DSP from one chain index to another and keeps its settings, so prefer it over `setChain()` for reordering. The response echoes `from` and `to`, where `to` is the final landing index, and names the moved DSP in `movedDsp`. When `from === to` nothing moves: `movedDsp` is absent and `message` is present.

```javascript
await fb.dsp.moveDsp(2, 0);
```

## getEqualizer()

Signature: `fb.dsp.getEqualizer(): Promise<DspGetEqualizerResponse>`

Reads the built-in equalizer. `available` is `false` when it is not installed or its default preset has an unsupported size. `enabled` tells whether the active chain holds it. `gains` lists the 18 band gains in dB, in the order of `frequencies` (Hz); it is `null` when the equalizer is not enabled. With several equalizer entries in the chain, the first one is read.

Read again on `audio:dspPresetChanged` to follow changes made in the native equalizer panel, the DSP manager or other pages. Your own `setEqualizer()` calls send that event too, so skip the refresh while the user is dragging a slider.

```javascript
const res = await fb.dsp.getEqualizer();
if (res.success === false) throw new Error(res.error);
if (res.enabled && res.gains) {
    res.frequencies.forEach((hz, i) => console.log(`${hz} Hz: ${res.gains[i]} dB`));
}
```

## setEqualizer(params)

Signature: `fb.dsp.setEqualizer(params: DspSetEqualizerParams): Promise<DspSetEqualizerResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| params.gains | number[] | No | 18 whole-decibel gains from -20 to 20, in the order of `frequencies` |
| params.enabled | boolean | No | `true` turns the equalizer on, `false` turns it off |

Give at least one key. Combining `enabled: false` with `gains` fails with `INVALID_PARAMS`. Enabling a missing equalizer inserts it at the head of the chain with `gains` or 0 dB on every band. If already enabled, it keeps its gains when `gains` is omitted. Turning it off removes it from the chain and discards its gains, so pass `gains` again when turning it back on. `gains` alone never turns it on: when the chain has no equalizer, the call fails with `NOT_FOUND`. The response carries the state after the write, shaped like `getEqualizer()`.

While a slider is dragged, call it each time a band's whole-decibel value changes. On foobar2000 2.25 and later, the host applies these writes with reduced latency until 5 seconds pass without one. The reduction takes effect shortly after the first write, so call it with the unchanged gains when the drag starts.

```javascript
await fb.dsp.setEqualizer({
    enabled: true,
    gains: [6, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
});
```

## showConfig(index, guid?)

Signature: `fb.dsp.showConfig(index: number, guid?: string): Promise<DspShowConfigResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| index | number | Yes | Index of the entry in the active chain, as `getChain()` reports it |
| guid | string | No | The entry's `guid` from `getChain()`. If the entry at `index` has another GUID, the call fails with `STALE_TARGET` |

Offer this dialog for entries with `hasConfig: true` in `getAvailable()`. The call resolves when the dialog closes. A second call while it is open fails with `BUSY`.

Settings are applied immediately. `changed` compares the last preset accepted by the dialog session with the initial one. If a write finds that `index` is out of range or the processor GUID has changed, `targetGone` becomes `true` and the host discards that change and subsequent changes. Two instances of the same processor share a GUID.

```javascript
const chain = await fb.dsp.getChain();
if (chain.success === false) throw new Error(chain.error);
const entry = chain.dsps[0];
if (entry) await fb.dsp.showConfig(entry.index, entry.guid);
```
