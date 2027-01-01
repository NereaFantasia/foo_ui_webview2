# Stats reference

Cross-page reference for playcount and rating surfaces. Primary owners remain:

- [Playcount API](/api/playcount)
- [Rating API](/api/rating)

## rating.set

Sets a track rating. Prefers the foo_playcount context-menu path when available; otherwise writes the `RATING` tag of the first target only. This fallback fails with `NOT_SUPPORTED` if the resulting WAV tags contain non-ASCII text.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | string | No | Audio path (supports `path\|subsong:N`); omit to rate the playing track or, if stopped, the active playlist selection. With neither, the call fails with `NO_ACTIVE_ITEM`. |
| `rating` | number | Yes | `0`–`5`; `0` clears the rating |
| `cueIndex` | number | No | CUE subsong index; takes priority over `\|subsong:N` embedded in `path` |

::: warning Dependency
Install [foo_playcount](https://www.foobar2000.org/components/view/foo_playcount) for stats-backed ratings.
:::


## rating.get

Reads a track rating. Uses a `%rating%` value from 1 to 5, otherwise the file’s `RATING` tag clamped to 0–5. Missing or unreadable tags count as absent.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | string | Yes | Audio path (supports `path\|subsong:N`) |
| `cueIndex` | number | No | CUE subsong index |

Example return:

```json
{
  "success": true,
  "path": "C:\\Music\\song.flac",
  "rating": 4,
  "storage": "stats"
}
```

| Field | Type | Description |
| --- | --- | --- |
| `rating` | number | `0`–`5`; `0` means unrated |
| `storage` | string | `"stats"` (foo_playcount) or `"file"` (file tag or no rating from either source) |


## playcount.get

Reads statistics from cached Title Formatting fields. Missing play counts read as 0. Full parameter/return contract: [Playcount API](/api/playcount#playcount-get).

## playcount.getBatch

Alias of `playcount.get` with the same parameters and return shape. See [Playcount API](/api/playcount#playcount-getbatch).

## playcount.getStats

Returns whole-library playcount aggregates. See [Playcount API](/api/playcount#playcount-getstats).

## playcount.set

Registered placeholder only. It requires `path` but always returns `success: false` and directs callers to `rating.set` for ratings. It does not mutate play counts.

## Related titleformat fields

When foo_playcount is installed, titleformat fields such as `%play_count%`, `%rating%`, and `%last_played%` may be available through the Titleformat API.
