# fb.titleformat Title Formatting

`fb.titleformat` evaluates foobar2000 Title Formatting expressions for one or more tracks, and lists commonly used fields through `getBuiltinFields()`.

## eval(pattern, path?)

Signature: `fb.titleformat.eval(pattern: string, path?: string): Promise<TitleformatEvalResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| pattern | string | Yes | Title Formatting pattern, such as `%artist% - %title%` |
| path | string | No | Track path; a `\|subsong:N` suffix selects a subsong. Omit it to evaluate the playing track |

Evaluates one pattern against one track and returns `{ path, pattern, result, infoAvailable }`, where `result` is the formatted text. Without `path` it evaluates the playing track; see "Evaluating the playing track" below. An invalid pattern fails with `INVALID_PARAMS`, and a path for which no track handle can be created fails with `INVALID_PATH`.

```javascript
const r = await fb.titleformat.eval('%artist% - %title%', 'E:\\Music\\song.flac');
if (r.success === false) throw new Error(r.error);
console.log(r.result); // 'Artist - Title'
```

## evalBatch(pattern, paths)

Signature: `fb.titleformat.evalBatch(pattern: string, paths: string[] | TitleformatListPage): Promise<TitleformatEvalBatchResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| pattern | string | Yes | Title Formatting pattern applied to each track |
| paths | string[] \| TitleformatListPage | Yes | Track paths with optional `\|subsong:N` suffixes, or a [list page](#paging-through-a-list) |

The host compiles the pattern once. The response includes `pattern`, `total`, `successCount`, `errorCount` and a `results` row for each track in order. Each row has `path` and `success`. Successful rows include `result` and `infoAvailable`. Failed rows include `error`. An invalid pattern fails the call with `INVALID_PARAMS`.

```javascript
const batch = await fb.titleformat.evalBatch('%artist% - %title%', [
	'E:\\Music\\one.flac',
	'E:\\Music\\two.flac',
]);
if (batch.success === false) throw new Error(batch.error);
for (const row of batch.results) {
	console.log(row.path, row.success ? row.result : row.error);
}
```

## evalFields(path, fields)

Signature: `fb.titleformat.evalFields(path: string, fields: TitleformatFieldMap): Promise<TitleformatEvalFieldsResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| path | string | Yes | Track path; a `\|subsong:N` suffix selects a subsong |
| fields | Record<string, string> | Yes | Map from each output key to its Title Formatting pattern |

Evaluates several named patterns against one track in a single pass. Each key of `fields` comes back as a top-level field of the response holding its formatted text, beside `path` and `infoAvailable`; there is no nested `values` object. See "What the flag does not cover" below for key names to avoid. Failure to create a track handle returns `INVALID_PATH`.

```javascript
const tags = await fb.titleformat.evalFields('E:\\Music\\song.flac', {
	artist: '%artist%',
	year: '$year(%date%)',
});
if (tags.success === false) throw new Error(tags.error);
console.log(tags.artist, tags.year);
```

## evalFieldsBatch(paths, fields)

Signature: `fb.titleformat.evalFieldsBatch(paths: string[] | TitleformatListPage, fields: TitleformatFieldMap): Promise<TitleformatEvalFieldsBatchResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| paths | string[] \| TitleformatListPage | Yes | Track paths or a [list page](#paging-through-a-list) |
| fields | Record<string, string> | Yes | Map from each output key to its Title Formatting pattern |

The host compiles the patterns together and returns counts and one row per track. Each successful row includes the named fields and `infoAvailable` alongside `path` and `success`. Failed rows include `error`. If the merged pattern fails to compile, the call fails with `INVALID_PARAMS`. With an empty `fields` map the host checks the source and returns no rows.

```javascript
const result = await fb.titleformat.evalFieldsBatch(
	['E:\\Music\\one.flac', 'E:\\Music\\two.flac'],
	{ artist: '%artist%', title: '%title%' }
);
```

## Paging through a list

Pass `{ listId, offset, limit }` in place of the paths array to either batch method. [`fb.library.createList()`](./library.md#createlist-query-sort) returns the list ID and the full track count. The batch's `total` counts only this page. The first row starts at `offset` (default 0). The page holds at most `limit` rows (0–5000, default 100). A zero limit or an offset at or beyond the end gives an empty page.

Each row's `path` is the stored path with `|subsong:N` appended for nonzero subsongs. Only the document that created the list can use it. A released list, a list from before navigation, or another document's list fails with `NOT_FOUND` and `details.param` set to `listId`.

```javascript
const libraryList = await fb.library.createList('ALL');
if (libraryList.success === false) throw new Error(libraryList.error);
const { listId, total } = libraryList;
try {
	const limit = 5000;
	const fields = { title: '%title%', plays: '$if2(%play_count%,0)' };
	for (let offset = 0; offset < total; offset += limit) {
		const page = await fb.titleformat.evalFieldsBatch({ listId, offset, limit }, fields);
		if (page.success === false) throw new Error(page.error);
		for (const row of page.results) {
			if (row.success) console.log(row.path, row.title, row.plays);
		}
	}
} finally {
	await fb.library.releaseList(listId);
}
```

## getBuiltinFields()

Signature: `fb.titleformat.getBuiltinFields(): Promise<TitleformatGetBuiltinFieldsResponse>`

Returns `fields`, a map from a readable name to a Title Formatting pattern, such as `year` → `$year(%date%)` or `displayTitle` → `$if(%title%,%title%,%filename%)`. It is a fixed list of commonly used fields, not every field foobar2000 knows. The entries for play counts, ratings, and play dates need the foo_playcount component.

```javascript
const builtin = await fb.titleformat.getBuiltinFields();
if (builtin.success === false) throw new Error(builtin.error);
const year = await fb.titleformat.eval(builtin.fields.year, 'E:\\Music\\song.flac');
```

## Evaluating the playing track

`eval()` without a path, or with an empty one, evaluates the playing track through foobar2000's playback formatter. That also fills dynamic fields such as `%playback_time%`, `%isplaying%` and live-stream titles, which stay empty when a track is evaluated by path. `path` in the reply is then the playing track's path. With nothing playing the call resolves `success: false` with `code: 'NO_ACTIVE_ITEM'`. The other three methods require an explicit track source.

```javascript
const now = await fb.titleformat.eval('%artist% - %title% [%playback_time%]');
if (now.success) {
	console.log(now.result);
}
```

## Info Availability

For list pages the host evaluates tracks on a worker thread using cached information only. Missing or incomplete information gives `infoAvailable: false`. For paths, the host reads missing or incomplete local file information in the background. It skips unreachable shares and can still evaluate from cached or browse information. With neither, it evaluates using placeholders.

| Value | Meaning |
| --- | --- |
| `true` | For paths, some file or browse information was available, possibly incomplete. For list pages, cached information was complete. Successful evaluations of the playing track always report `true` |
| `false` | The host lacks complete track information. Tag-derived output such as `%bitrate%` or `%codec%` may be unreliable |
| absent | The flag was never set. The exact cases differ per method — see "When the flag is absent" below |

```javascript
const one = await fb.titleformat.eval('%bitrate%', 'E:\\Music\\one.flac');
if (one.success === false) throw new Error(one.error);
if (one.infoAvailable === false) {
	// Unreadable, or remote with nothing cached — show the value as unknown instead of empty
}

const many = await fb.titleformat.evalFieldsBatch(
	['E:\\Music\\one.flac', 'E:\\Music\\two.flac'],
	{ bitrate: '%bitrate%', rating: '%rating%' }
);
if (many.success === false) throw new Error(many.error);
for (const row of many.results) {
	console.log(row.path, row.bitrate, row.infoAvailable);
}
```

### When the flag is absent

The two single-track methods and the two batch methods behave differently, so do not assume a missing flag means the same thing everywhere.

- `eval()` and `evalFields()` omit the flag on every failure envelope (`success: false`). `evalFields()` **also** omits it on a `success: true` envelope when `fields` was empty, or when the merged pattern failed to compile — in both cases no evaluation ran.
- `evalBatch()` and `evalFieldsBatch()` omit it only on rows with `success: false`; a successful row always carries it. Neither ever returns a successful row without the flag — a pattern that fails to compile fails the whole call with a top-level `success: false` and no `results` at all. `evalFieldsBatch()` additionally returns `results: []`, with no rows to carry a flag, when `fields` is empty. (`evalBatch()` takes a single `pattern` and has no `fields` argument, so that second case cannot arise for it.)

### What the flag does not cover

`evalFields()` and `evalFieldsBatch()` merge every requested pattern into one script and evaluate it in a single pass, so one boolean covers the entire row. It cannot separate an untrustworthy `%bitrate%` from a trustworthy `%rating%`.

foo_playcount virtual fields — `%rating%`, `%play_count%`, `%added%`, `%first_played%`, `%last_played%` — are resolved by a display-field provider instead of the track's own tags, so they remain valid even when the flag is `false`. Read `infoAvailable: false` as "tag-derived fields are untrustworthy", never as "the whole row is wrong".

Don't name a key of the `fields` map `success`, `path` or `infoAvailable`: the response fields of those names take precedence and the key is dropped. A key named `error` or `code` is kept, so check `success`, not `error`, to tell a failure.
