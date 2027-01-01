# Permissions reference

BridgeCore validates path parameters declared with `@security` before the handler runs. Validation may resolve file locations and query the filesystem and media membership; rejected requests do not enter the handler. A path the policy refuses returns `PERMISSION_DENIED`; a parameter of the wrong shape or type returns `INVALID_PARAMS`. `playback.playPaths` skips non-string and denied entries. A successful response reports any skips in `skippedPaths`. If all entries are skipped the call fails with `INVALID_PARAMS`.

Counts are taken from the `@security` and `@pathKey` declarations in `src/api/schema/*.ts`, which generate the path-security specs every registration uses:

<!-- api-schema:begin permissions:counts -->
| Level | Spec count | Meaning |
| --- | ---: | --- |
| `Read` | 0 | Ordinary filesystem read checks |
| `Write` | 0 | Strict write destinations (config/temp style policy) |
| `MediaRead` | 68 | Media-context read checks |
| `MediaWrite` | 1 | Media-context write checks |
| `FileWrite` | 17 | File writes, downloads and tag edits |
| `FileRemove` | 5 | Deleting or moving away (`FileWrite`, except a user folder itself or a folder that contains one) |
| **Total** | **91** | **84 unique APIs** |
<!-- api-schema:end -->

## Seven-level model

| Level | Description | Validation summary |
| --- | --- | --- |
| `None` | No file-path parameter | No path validation |
| `Read` | Read-only filesystem operations | Blocks system protected directories, device paths, and `..` traversal |
| `Write` | Write destinations under the strict write policy | Allowed only under foobar2000 profile / temp destinations enforced by PathSecurity |
| `MediaRead` | Media metadata/content reads | Read rules apply to the physical location first; media-library, playlist and watch-folder trust provide a fallback that still checks the resolved target |
| `MediaWrite` | Trusted media paths and sidecars | Outside protected directories, allows the profile and temp directories, library and playlist entries, watched paths and sidecars next to trusted tracks |
| `FileWrite` | File writes, downloads and audio tag edits | Outside protected directories, allows the profile and temp directories, designated user folders, watch folders, non-system volumes and files in the library or a playlist |
| `FileRemove` | Deleting or moving away (`file.delete`, `file.deleteAsync`, `file.rename`, the source of `file.move` and `file.moveAsync`) | `FileWrite`, except a user folder that Read allows or a folder that contains one. The comparison uses the location after canonicalization, so a user folder that a junction places on another drive is protected too. The contents of those folders are admitted as under `FileWrite` |

::: tip Level relationships
- Standard filesystem channel: `None < Read < Write`
- Media channel: `None < Read < MediaRead < MediaWrite`
- Independent write channels: `Write`, `MediaWrite`, and `FileWrite` form three separate write channels; `FileRemove` also excludes user folders and their ancestors from `FileWrite`
:::

::: warning Tag edits can affect files outside the media library
Themes can edit audio tags on non-system drives, on remote shares and in designated user folders without first adding tracks to the library or a playlist. When reviewing a third-party theme, check its tag edits alongside its file writes and downloads.
:::

## Media path resolution

`MediaRead` extracts the physical container from `unpack://` or supported `archive://` paths,
unwrapping nested unpack paths one layer at a time. foobar2000 resolves a `file-relative://`
physical location before the host checks its device path, directory permissions, mapped drive
and UNC rules. Archive entry names are not checked as local directories. Failed resolution
still returns `PERMISSION_DENIED`.

The physical location is used only for authorization. Reading and path echoes retain the
original track path, and `|subsong:N` still selects that track's subsong. Library membership
queries retain this index. An authorized container does not imply that every endpoint supports
its contents: artwork endpoints' own portable-path restrictions, lyrics sidecar lookup and
media streaming's local-file restrictions still follow their individual contracts.

This resolution applies only to `MediaRead`; other access levels retain their own rules.
`MediaRead` describes parameter authorization, not whether the method has side effects:
playback, playlist additions and ReplayGain scanning also use it.

## Error response

```json
{
  "success": false,
  "error": "file.read: path security denied for 'path': Access denied: protected system path",
  "code": "PERMISSION_DENIED"
}
```

The rejected path is never echoed back. The message names the method, the offending parameter (plus its index for array parameters, as in `items[2].destination`) and the policy reason, so a caller can tell which argument was refused without the host leaking a filesystem location into a payload a page may forward elsewhere.

```json
{
  "success": false,
  "error": "file.read: param 'path' must be a string",
  "code": "INVALID_PARAMS"
}
```

```javascript
const result = await fb2k.invoke('file.read', { path: somePath });
if (result.success === false) {
  if (result.code === 'PERMISSION_DENIED') {
    console.warn('Path rejected by security policy:', result.error);
  } else if (result.code === 'INVALID_PARAMS') {
    console.warn('Parameter rejected before the handler ran:', result.error);
  }
}
```

## Paths chosen in a dialog

A path that the user chooses for a page in [`dialog.openFile`](../api/dialog.md#dialog-openfile), [`dialog.saveFile`](../api/dialog.md#dialog-savefile) or [`dialog.openFolder`](../api/dialog.md#dialog-openfolder) is admitted for that page even where the location rules of the level would refuse it:

- a file chosen in `openFile` can be read;
- a file chosen in `saveFile` can be read, written and deleted;
- a folder chosen in `openFolder`, and everything in it, can be read, written, deleted and renamed.

The grant belongs to the page that made the call: a frame of another origin in the same window cannot use it, and it ends when the page navigates or reloads or the window closes. System directories stay refused even when chosen, and a user folder itself, or a folder that contains one, still cannot be deleted or moved. The grant is recorded at the path's actual location, so a path that reaches the same place through a junction or symbolic link is covered too. It covers declared path parameters, the new path of `file.rename` and the file selected for a `rating.set` tag write when the caller omits the path. Lyrics and artwork sidecars have a separate check that does not use this grant.

## API permission matrix

<!-- api-schema:begin permissions:Read -->
### Read — filesystem read (0 specs)

| API | Parameter | Array | Nested key |
| --- | --- | --- | --- |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:Write -->
### Write — strict write destinations (0 specs)

| API | Parameter | Array | Nested key |
| --- | --- | --- | --- |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:MediaRead -->
### MediaRead — media reads (68 specs)

| API | Parameter | Array | Nested key |
| --- | --- | --- | --- |
| `artwork.getAvailableArtwork` | `path` | — | — |
| `artwork.getAvailableTypes` | `path` | — | — |
| `artwork.getBatch` | `paths` | yes | — |
| `artwork.getByPath` | `path` | — | — |
| `artwork.getFb2kUrlByPath` | `path` | — | — |
| `artwork.getFb2kUrlByPathBatch` | `items` | yes | `path` |
| `artwork.getFb2kUrlByPathBatch` | `paths` | yes | — |
| `artwork.getFolderImages` | `directory` | — | — |
| `artwork.getForTrack` | `path` | — | — |
| `artwork.getLyrics` | `path` | — | — |
| `artwork.getMetadata` | `path` | — | — |
| `audio.analyzeBPM` | `path` | — | — |
| `audio.commitSplice` | `from` | — | `path` |
| `audio.commitSplice` | `to` | — | `path` |
| `audio.decodePcm` | `path` | — | — |
| `audio.generateFullWaveform` | `path` | — | — |
| `audio.getAudioStreamSelection` | `path` | — | — |
| `audio.getAudioStreams` | `path` | — | — |
| `audio.setAudioStream` | `path` | — | — |
| `clipboard.writeFiles` | `paths` | yes | — |
| `discovery.executeContextMenuByPath` | `trackPath` | — | — |
| `file.copy` | `source` | — | — |
| `file.copyAsync` | `items` | yes | `source` |
| `file.exists` | `path` | — | — |
| `file.getInfo` | `path` | — | — |
| `file.list` | `path` | — | — |
| `file.read` | `path` | — | — |
| `http.fetch` | `bodyFile` | — | — |
| `jitQueue.enqueueNext` | `url` | — | — |
| `jitQueue.playNow` | `url` | — | — |
| `jitQueue.preloadBatch` | `urls` | yes | — |
| `jitSession.play` | `location` | — | — |
| `jitSession.setNext` | `location` | — | — |
| `library.addToPlaylist` | `paths` | yes | — |
| `library.getByPath` | `path` | — | — |
| `lyrics.exists` | `path` | — | — |
| `lyrics.get` | `path` | — | — |
| `media.getContainerInfo` | `path` | — | — |
| `media.getKeyframes` | `path` | — | — |
| `media.getStreamUrl` | `path` | — | — |
| `media.readSubtitleTrack` | `path` | — | — |
| `metadata.probeBatchAsync` | `paths` | yes | — |
| `metadata.read` | `path` | — | — |
| `metadata.readBatch` | `paths` | yes | — |
| `metadata.readByPath` | `path` | — | — |
| `metadata.readRaw` | `path` | — | — |
| `metadata.setBrowseInfo` | `tracks` | yes | `path` |
| `playback.playPath` | `path` | — | — |
| `playback.playPaths` | `paths` | yes | — |
| `playcount.get` | `paths` | yes | — |
| `playcount.getBatch` | `paths` | yes | — |
| `playlist.addHandles` | `handles` | yes | `path` |
| `playlist.addPaths` | `paths` | yes | — |
| `playlist.addPathsAsync` | `paths` | yes | — |
| `playlist.addPathsSequential` | `paths` | yes | — |
| `playlist.insertTracks` | `handles` | yes | `path` |
| `playlist.replaceAllAndPlay` | `paths` | yes | — |
| `queue.addPaths` | `paths` | yes | — |
| `queue.insertNext` | `paths` | yes | — |
| `rating.get` | `path` | — | — |
| `replaygain.get` | `paths` | yes | — |
| `replaygain.scan` | `paths` | yes | — |
| `shell.openWith` | `path` | — | — |
| `shell.showInExplorer` | `path` | — | — |
| `titleformat.eval` | `path` | — | — |
| `titleformat.evalBatch` | `paths` | yes | — |
| `titleformat.evalFields` | `path` | — | — |
| `titleformat.evalFieldsBatch` | `paths` | yes | — |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:MediaWrite -->
### MediaWrite — media mutation (1 spec)

| API | Parameter | Array | Nested key |
| --- | --- | --- | --- |
| `playcount.set` | `path` | — | — |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:FileWrite -->
### FileWrite — general file writes (17 specs)

| API | Parameter | Array | Nested key |
| --- | --- | --- | --- |
| `file.copy` | `destination` | — | — |
| `file.copyAsync` | `items` | yes | `destination` |
| `file.mkdir` | `path` | — | — |
| `file.move` | `destination` | — | — |
| `file.moveAsync` | `items` | yes | `destination` |
| `file.write` | `path` | — | — |
| `http.download` | `saveTo` | — | — |
| `http.fetch` | `saveTo` | — | — |
| `lyrics.save` | `path` | — | — |
| `metadata.embedArtwork` | `path` | — | — |
| `metadata.removeEmbeddedArt` | `path` | — | — |
| `metadata.removeField` | `path` | — | — |
| `metadata.removeTag` | `path` | — | — |
| `metadata.write` | `path` | — | — |
| `metadata.writeBatch` | `items` | yes | `path` |
| `rating.set` | `path` | — | — |
| `replaygain.clear` | `paths` | yes | — |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:FileRemove -->
### FileRemove — deleting or moving away (5 specs)

| API | Parameter | Array | Nested key |
| --- | --- | --- | --- |
| `file.delete` | `path` | — | — |
| `file.deleteAsync` | `paths` | yes | — |
| `file.move` | `source` | — | — |
| `file.moveAsync` | `items` | yes | `source` |
| `file.rename` | `path` | — | — |
<!-- api-schema:end -->

`file.copy` validates `source` as `MediaRead` and `destination` as `FileWrite`; `file.move` validates `source` as `FileRemove` and `destination` as `FileWrite`. The asynchronous family follows the same split: `file.copyAsync` checks every `items[].source` as `MediaRead` and every `items[].destination` as `FileWrite`, `file.moveAsync` checks every `items[].source` as `FileRemove` and every `items[].destination` as `FileWrite`, and `file.deleteAsync` checks every entry of `paths` as `FileRemove`. Validation is fail-fast per call: one rejected entry fails the whole batch with `PERMISSION_DENIED` and no operation is dispatched.

## Custom / non-decorator policy

These endpoints manage their own policy outside ordinary decorator specs:

| API | Policy notes |
| --- | --- |
| `shell.exec` | No executable whitelist; a rejected `cwd` returns `INVALID_PATH` |
| `shell.spawn` | No executable whitelist; a rejected absolute executable path returns `PERMISSION_DENIED`, a rejected `cwd` returns `INVALID_PATH` |
| `log.write` | `file` accepts a plain `.log` or `.txt` filename in the profile, excluding reserved device names. Invalid names fall back to `webview_ui.log`. |

## Path security details

### Common rejections

- Device paths: `\\.\...` and `\\?\...`
- Directory traversal: any path segment that is `.` or `..` (consecutive periods within a file name, such as `Bonus Track..flac`, are valid path characters)
- Empty or relative paths (absolute paths required)

### Read

System-drive protected directories include:

| Directory | Reason |
| --- | --- |
| `C:\\Windows\\` | OS files |
| `C:\\Program Files\\` | Installed programs |
| `C:\\Program Files (x86)\\` | 32-bit programs |
| `C:\\ProgramData\\` | System configuration data |

The foobar2000 profile directory is exempt from this list. A portable installation inside `C:\Program Files\` can still read and write its own profile, including its template folders.

Outside the protected directories, Read on the system drive allows the foobar2000 profile, the parent of the component directory, the temporary directory, OneDrive, the user's Music, Videos, Pictures, Desktop, Documents and Downloads folders, and the public Music, Videos, Pictures, Documents and Downloads folders under `C:\Users\Public\`.

Non-system drives are generally allowed for portable / NAS media workflows under Read.

### Write

Only destinations accepted by the strict write policy succeed. In practice this is the foobar2000 profile directory and the system temporary directory.

### MediaRead

The Read rules run first and the path is accepted as soon as they pass. A
non-system-drive path — including a UNC / NAS share — is therefore allowed
**without** any media-library or playlist lookup.

Media-context trust is a fallback, reached only when the Read rules reject the
path (in practice, a system-drive path outside the whitelist). Any one of these
admits the path:

- it is addable to the foobar2000 media library, or
- it resolves to a media library item, or
- it matches a playlist item. This lookup is served by a membership index that
  covers every playlist in full, so a genuine match is always found.

### MediaWrite

`playcount.set` checks its path at this level. Even when the path passes, the method returns
`NOT_SUPPORTED` and leaves playback statistics unchanged.

`lyrics.save` and `metadata.embedArtwork` first check the audio path under [FileWrite](#filewrite).
When saving a lyrics or artwork sidecar, the host also checks the output path under `MediaWrite`.
Embedding tags alone requires only the audio path check.

The profile exemption also applies here. Outside protected directories, any of the following permits a write.

- The file is in the foobar2000 profile or temporary directory.
- The file is in the media library or a playlist, or it is eligible for indexing in a watch folder.
- The output file shares a directory with a source track in the library or a playlist.

For example, you can embed lyrics in an unindexed track on a non-system drive. A sibling `.lrc`
file still has to meet one of the conditions above. When saving both targets, check
`results.embedded` and `results.file` separately.

### FileWrite

Tag writes and removals, embedded artwork and lyrics, rating tag writes and ReplayGain
removal all use the same path rules as `file.write`. If you omit the path from `rating.set` and
the rating needs to be written to a file, the host checks the playing or selected track.

A path that passes the common checks and lies outside protected system directories is allowed
if any of the following applies.

- The file is in the foobar2000 profile or temporary directory.
- The file is in a system-drive user folder listed under [Read](#read). This allowance excludes the folder containing `foobar2000.exe` and its subfolders.
- The file is eligible for indexing in a watch folder, even if the library has yet to scan it.
- The file is on a non-system drive or a remote share. Shares on this computer follow their local targets.
- The file is in the library or any playlist.

The host checks the actual location after resolving junctions and symbolic links. Playlist
membership does not grant write access to protected system directories. Filesystem permissions
and audio format support can still prevent a write after the path check succeeds.

::: info Batch writes
Before dispatch, `metadata.writeBatch` checks every `items[].path` and `replaygain.clear` checks
every entry in `paths[]`. A single refused path rejects the batch with `PERMISSION_DENIED` and
no writes are queued. Once all paths pass, `metadata.writeBatch` handles tag errors per entry.
:::

### FileRemove

FileRemove admits what FileWrite admits, except a user folder itself or a
folder that contains one. The user folders are the Music, Videos, Pictures,
Desktop, Documents, Downloads and OneDrive folders, and the public Music, Videos,
Pictures, Documents and Downloads folders. Deleting or moving such a folder, or a
folder that contains one such as a drive root, fails with `PERMISSION_DENIED`;
the files and folders inside it are admitted as under FileWrite. The comparison
uses the location after canonicalization, so a user folder that a junction places
on another drive is protected as well.

The counts and the per-level tables on this page are generated from the `@security` and `@pathKey` declarations in `src/api/schema/*.ts`.
