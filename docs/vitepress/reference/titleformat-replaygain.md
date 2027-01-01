# Titleformat and ReplayGain Reference

Cross-topic reference for title formatting and ReplayGain helpers. Primary endpoint documentation:

- [Titleformat API](/api/titleformat)
- [ReplayGain API](/api/replaygain)

## titleformat.eval

Evaluates one expression for a track. Omitting `path` selects the playing track.

## titleformat.evalBatch

Evaluates one expression across multiple tracks. Supply exactly one of `paths` and `list`.

## titleformat.evalFields

Evaluates multiple named field expressions for one track. Recommended for structured UI components.

## titleformat.evalFieldsBatch

Evaluates multiple named field expressions across multiple tracks, suitable for custom playlist columns. Supply exactly one of `paths` and `list`.

## titleformat.getBuiltinFields

Returns a dictionary mapping common built-in titleformat field expressions.

Typical use cases:

- Custom list columns (`%play_count%`, `%rating%`, `%added%`)
- Conditional display expressions (such as `$if(%album%,%album%,Unknown)`)
- Optional `foo_playcount` statistics fields when the component is installed

## replaygain.get

Reads ReplayGain gain and peak data for one or more paths (`trackGain`, `trackPeak`, `albumGain`, and `albumPeak`, along with per-item status fields).

## replaygain.scan

Triggers a ReplayGain scan workflow for the specified paths via the host context menu. `scannedCount` counts submitted tracks when the scan starts.

## replaygain.clear

Queues a background tag rewrite to clear ReplayGain. If any WAV contains non-ASCII tag text, the entire call fails with `NOT_SUPPORTED` before writing.

## Related configuration APIs

ReplayGain mode and preamp configuration endpoints are documented in the [ReplayGain API](/api/replaygain):

- `replaygain.getMode`
- `replaygain.setMode`
- `replaygain.getPreamp`
- `replaygain.setPreamp`
- `replaygain.getSettings`
