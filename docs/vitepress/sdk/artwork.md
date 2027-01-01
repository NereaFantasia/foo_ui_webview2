# `fb.artwork` album art

Choose an API according to the representation you need:

1. **Direct display:** `getFb2kUrl()` or `getFb2kUrlByPath()` returns a response whose `dataUrl` field contains an `fb2k://` URL suitable for `<img src>`.
2. **Image content:** `getCurrent()`, `getByPath()` and `getForTrack()` return the picture as a Data URL in `dataUrl` when `available` is true.

Check `available` before reading `dataUrl`. For `getFb2kUrl()` and `getFb2kUrlByPath()`, it means the URL was built. The image request can still fail, for example with `503` for an unreachable network share.

These URI formats serve distinct purposes: an `fb2k://` URL is resolved only inside this component's WebView2 and is not persistable image content. Direct reads return standard Data URLs; saving one requires extracting the Base64 payload and adapting it to the destination API's wire contract.

## getFb2kUrl(type?, options?)

Signature: `fb.artwork.getFb2kUrl(type?: AlbumArtType, options?: Pick<ArtworkGetFb2kUrlParams, 'maxSize'>): Promise<ArtworkGetFb2kUrlResponse>`

Resolves an `fb2k://` artwork URL for the current track.

- `type?`: `'front' | 'back' | 'disc' | 'icon' | 'artist'`
- `options?`: `{ maxSize?: number }`, where `maxSize` is the maximum pixel dimension

```javascript
const res = await fb.artwork.getFb2kUrl('front', { maxSize: 300 });
if (res.success === false) throw new Error(res.error);
if (res.available && res.dataUrl) {
    document.getElementById('cover').src = res.dataUrl;
}
```

## getFb2kUrlByPath(path, type?, options?)

Signature: `fb.artwork.getFb2kUrlByPath(path: string, type?: AlbumArtType, options?: Pick<ArtworkGetFb2kUrlByPathParams, 'maxSize'>): Promise<ArtworkGetFb2kUrlByPathResponse>`

Resolves an `fb2k://` artwork URL for a file path.

```javascript
const res = await fb.artwork.getFb2kUrlByPath(
    'E:\\Music\\song.flac',
    'front',
    { maxSize: 200 },
);
```

## `fb2k://artwork` URL notes

- The URL structure is `fb2k://artwork/?path=<encoded-path>&type=front&maxSize=200`.
- The SDK asks the host to construct the URL; consume the returned `dataUrl` rather than assembling protocol URLs manually.
- `maxSize` limits the longest side to 1–2048 pixels. Omit it or pass `0` to keep the original size.
- The URL is for immediate rendering in the component WebView only. Do not pass it to `fb.file.write()` or `fb.metadata.embedArtwork()`.

## Saving returned artwork

Direct artwork reads return `data:<mime>;base64,<payload>`. `fb.file.write()`
requires `base64:<payload>` together with `{ encoding: 'binary' }`, while
`fb.metadata.embedArtwork()` requires only the raw `<payload>`.

```javascript
const cover = await fb.artwork.getCurrent('front');
if (cover.success === false) throw new Error(cover.error);
if (cover.available && cover.dataUrl) {
    const comma = cover.dataUrl.indexOf(',');
    const payload = cover.dataUrl.slice(comma + 1);
    await fb.file.write('C:\\Config\\cover.jpg', `base64:${payload}`, {
        encoding: 'binary',
    });
}
```

## getForTrack(path, type?, options?)

Signature: `fb.artwork.getForTrack(path: string, type?: AlbumArtType, options?: ArtworkOptions): Promise<ArtworkGetForTrackResponse>`

Reads embedded or folder artwork at its original size. `options.maxSize` is ignored. Use `getFb2kUrlByPath()` for a thumbnail. Both methods accept `file-relative://` paths.

```javascript
const res = await fb.artwork.getForTrack('E:\\Music\\song.flac', 'front');
```

## getCurrent(type?)

Signature: `fb.artwork.getCurrent(type?: AlbumArtType): Promise<ArtworkGetCurrentResponse>`

Returns an `ArtworkResponse` for the current track.

| Parameter | Type | Description |
| --- | --- | --- |
| `type` | `AlbumArtType?` | Artwork type |

```javascript
const res = await fb.artwork.getCurrent('front');
if (res.success === false) throw new Error(res.error);
if (res.available) img.src = res.dataUrl;
```

## getByPath(path, type?)

Signature: `fb.artwork.getByPath(path: string, type?: AlbumArtType): Promise<ArtworkGetByPathResponse>`

Reads an embedded image from a file. For a stream, a front cover set with `metadata.setBrowseInfo` is tried first. Both `getByPath()` and `getForTrack()` fail with `PERMISSION_DENIED` if foobar2000 cannot resolve a `file-relative://` path.

| Parameter | Type | Description |
| --- | --- | --- |
| `path` | `string` | Audio path |
| `type` | `AlbumArtType?` | Artwork type |

```javascript
const cover = await fb.artwork.getByPath('E:\\Music\\song.flac', 'front');
```

## withMaxSize(url, maxSize?)

Signature: `fb.artwork.withMaxSize(url: string, maxSize?: number): string`

Appends `maxSize` to an artwork URL. Use a URL without `maxSize` because the host rejects duplicate parameters. An empty URL or a missing or non-positive size leaves the input unchanged.

```javascript
const cover = await fb.artwork.getFb2kUrl();
if (cover.success && cover.dataUrl) {
    const url = fb.artwork.withMaxSize(cover.dataUrl, 300);
}
```

## getBatch(paths)

Signature: `fb.artwork.getBatch(paths: string[], type?: AlbumArtType): Promise<ArtworkGetBatchResponse>`

Fetches artwork for multiple paths. The wrapper accepts `string[]`.

```javascript
const results = await fb.artwork.getBatch([
    'E:\\Music\\a.flac',
    'E:\\Music\\b.mp3',
]);
```

## getByPlaylistItem(playlist, index, type?)

Signature: `fb.artwork.getByPlaylistItem(playlist: PlaylistRef, index: number, type?: AlbumArtType): Promise<ArtworkGetByPlaylistItemResponse>`

Fetches artwork for a playlist item.

```javascript
const artwork = await fb.artwork.getByPlaylistItem(0, 12, 'front');
```

## getFb2kUrlByPathBatch(items, opts?)

Signature: `fb.artwork.getFb2kUrlByPathBatch(items: string[] | ArtworkBatchItem[], opts?: { type?: AlbumArtType; maxSize?: number }): Promise<ArtworkGetFb2kUrlByPathBatchResponse>`

Batch variant of `getFb2kUrlByPath()`. `items` may be `string[]` or `ArtworkBatchItem[]`; `opts` may provide batch-wide `type` and `maxSize` values. It returns the full `ArtworkBatchResponse` envelope.

```javascript
const batch = await fb.artwork.getFb2kUrlByPathBatch(
    ['E:\\Music\\a.flac', 'E:\\Music\\b.flac'],
    { type: 'front', maxSize: 256 },
);
```

## getAvailableArtwork(path)

Signature: `fb.artwork.getAvailableArtwork(path: string): Promise<ArtworkGetAvailableArtworkResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | Yes | Audio path; a `\|subsong:N` suffix is dropped |

Reports embedded artwork types in the file alongside associated external cover files in the same directory. `artworks` lists embedded picture types in probe order, while `available` indicates whether the file embeds at least one picture. If embedded art is present, `sources` starts with `embedded`, followed by `folder:<filename>` for adjacent images matching cover naming rules (`cover`, `folder`, `front`, or `album` with `.jpg` or `.png` extensions).

```javascript
const available = await fb.artwork.getAvailableArtwork('E:\\Music\\song.flac');
```

## getAvailableTypes(path?)

Signature: `fb.artwork.getAvailableTypes(path?: string): Promise<ArtworkGetAvailableTypesResponse>`

Returns the embedded artwork types of the file at `path`, or of the playing track when `path` is omitted, as the `types` array of the response.

```javascript
const types = await fb.artwork.getAvailableTypes();
```

## getFolderImages(directory)

Signature: `fb.artwork.getFolderImages(directory: string): Promise<ArtworkGetFolderImagesResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `directory` | `string` | Yes | Directory path |

Returns the recognized image files in the directory as `images` rows of `{ name, path, size }`.

```javascript
const images = await fb.artwork.getFolderImages('E:\\Music\\Album');
```

## getLyrics(path?)

Signature: `fb.artwork.getLyrics(path?: string): Promise<ArtworkGetLyricsResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | No | Audio path; omitted for the playing track |

Reads embedded lyrics tags from the track. The probe searches `LYRICS`, `UNSYNCED LYRICS`, `UNSYNCEDLYRICS`, `SYNCEDLYRICS`, and `SYNCED LYRICS` in priority order, resolving the first non-empty tag: `available` indicates whether lyrics were found, `tag` reports the matched tag name, `lyrics` contains the text, and `synced` is `true` when the tag name marks the lyrics as synced. The host uses its cached track info when complete, falling back to disk reads for local files it has not read. Omitting `path` when stopped fails with `NO_ACTIVE_ITEM`; paths that cannot be resolved to tracks fail with `NOT_FOUND`; unreadable local files fail with `OPERATION_FAILED`.

```javascript
const lyrics = await fb.artwork.getLyrics('E:\\Music\\song.flac');
```

## getMetadata(path?)

Signature: `fb.artwork.getMetadata(path?: string): Promise<ArtworkGetMetadataResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `path` | `string` | No | Audio path; omitted for the playing track |

Reads album-level metadata tags: `album`, `artist`, `albumArtist`, `title`, `year`, `genre`, `trackNumber`, and `discNumber`, returning empty values when absent, with multi-value tags joined by `, `. `hasEmbedded` indicates whether the file contains embedded pictures, and `hasLyrics` indicates the presence of a lyrics tag (including empty ones). For a remote or unrecognized path, the result contains only what the host has cached, which can be empty. Failure behavior matches `getLyrics()`.

```javascript
const metadata = await fb.artwork.getMetadata('E:\\Music\\song.flac');
```
