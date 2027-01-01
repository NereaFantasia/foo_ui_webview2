# 路径权限模型参考 {#权限系统}

BridgeCore 在执行业务 handler 前校验声明了 `@security` 的路径参数。校验过程可能涉及文件位置解析、文件系统查询与媒体库成员资格判定；未通过校验的请求直接阻断且不进入业务处理函数。被安全策略拒绝的路径返回 `PERMISSION_DENIED`；参数形状或类型错误返回 `INVALID_PARAMS`。`playback.playPaths` 跳过非字符串和被拒的路径。有跳过项时，成功响应的 `skippedPaths` 给出数量。全部跳过时返回 `INVALID_PARAMS`。

计数来自 `src/api/schema/*.ts` 里的 `@security` 与 `@pathKey` 声明，各注册点的路径安全 spec 都由它们生成：

<!-- api-schema:begin permissions:counts -->
| 级别 | spec 条数 | 含义 |
| --- | ---: | --- |
| `Read` | 0 | 普通文件系统只读校验 |
| `Write` | 0 | 严格写入目标（配置/临时目录策略） |
| `MediaRead` | 68 | 媒体上下文只读校验 |
| `MediaWrite` | 1 | 媒体上下文写校验 |
| `FileWrite` | 17 | 文件写入、下载与标签编辑 |
| `FileRemove` | 5 | 删除或移走（`FileWrite`，用户文件夹本身及包含它的文件夹除外） |
| **合计** | **91** | **84 个唯一 API** |
<!-- api-schema:end -->

## 七级权限模型

| 级别 | 说明 | 校验逻辑 |
| --- | --- | --- |
| `None` | 不涉及文件路径 | 无路径校验 |
| `Read` | 只读文件系统操作 | 禁止系统保护目录、设备路径与 `..` 遍历 |
| `Write` | 严格写入目标 | 仅允许 PathSecurity 接受的配置/临时等写入目标 |
| `MediaRead` | 读取媒体元数据/内容 | 先按物理落点应用 Read 规则；媒体库、播放列表与监视目录信任作为回退，仍须通过落点检查 |
| `MediaWrite` | 受信媒体路径与伴生文件 | 保护目录以外，允许配置目录、临时目录、媒体库或播放列表中的文件、监视目录内的文件及与受信曲目同目录的伴生文件 |
| `FileWrite` | 文件写入、下载与音频标签编辑 | 保护目录以外，允许配置目录、临时目录、指定的用户文件夹、媒体库监视目录、非系统卷及媒体库或播放列表中的文件 |
| `FileRemove` | 删除或移走（`file.delete`、`file.deleteAsync`、`file.rename`，`file.move` 与 `file.moveAsync` 的源） | 即 `FileWrite`，但 Read 放行的用户文件夹本身与包含用户文件夹的文件夹除外。比较按 canonical 解析之后的落点进行，经 junction 搬到其他盘的用户文件夹同样受保护。这些文件夹里面的内容按 `FileWrite` 放行 |

::: tip 权限层级关系
- 普通文件系统通道：`None < Read < Write`
- 媒体文件通道：`None < Read < MediaRead < MediaWrite`
- 独立写通道：`Write`、`MediaWrite` 与 `FileWrite` 是三条平行的独立写入通道；`FileRemove` 在 `FileWrite` 基础上排除用户文件夹本身及其祖先目录
:::

::: warning 标签编辑可以修改媒体库以外的文件
主题可以直接修改非系统盘、远程共享和指定用户文件夹中的音频标签。曲目无需先加入媒体库或播放列表。审查第三方主题时，请同时检查文件写入、下载和标签编辑操作。
:::

## 媒体路径的解析

`MediaRead` 先从 `unpack://` 或受支持的 `archive://` 路径提取物理容器；嵌套 unpack 逐层展开。
物理位置为 `file-relative://` 时，由 foobar2000 解析便携路径，再检查实际落点的设备路径、
目录权限、映射盘与 UNC 规则。包内条目名不作为本机目录检查。解析失败仍以 `PERMISSION_DENIED` 拒绝。

物理位置只用于授权检查，读取与路径回显仍使用原曲目路径；`|subsong:N` 继续选择原曲目的子曲目。
媒体库成员查询保留该轨号。容器可读不代表每个接口都支持其内容：例如封面接口自身的
便携路径限制、外挂歌词候选和媒体流的本地文件限制仍按各接口说明处理。

上述解析只适用于 `MediaRead`，其它权限级别沿用各自规则。`MediaRead` 描述的是参数授权，
不代表整个方法没有副作用；播放、添加列表和 ReplayGain 扫描等方法也使用它。

## 错误响应

```json
{
  "success": false,
  "error": "file.read: path security denied for 'path': Access denied: protected system path",
  "code": "PERMISSION_DENIED"
}
```

被拒的路径本体不会回显。消息里只有方法名、出问题的参数（数组参数还带下标，形如 `items[2].destination`）和拒因，调用方据此能判断是哪个参数被拒，而宿主不会把文件系统位置泄漏到一个页面可能转发出去的 payload 里。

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
    console.warn('路径被安全策略拒绝:', result.error);
  } else if (result.code === 'INVALID_PARAMS') {
    console.warn('参数在进入 handler 前被拒:', result.error);
  }
}
```

## 对话框选中的路径

页面经 [`dialog.openFile`](../api/dialog.md#dialog-openfile)、[`dialog.saveFile`](../api/dialog.md#dialog-savefile) 或 [`dialog.openFolder`](../api/dialog.md#dialog-openfolder) 让用户选中的路径，即使所在级别的位置规则会拒绝，也对这个页面放行：

- `openFile` 选中的文件可以读取；
- `saveFile` 选中的文件可以读取、写入和删除；
- `openFolder` 选中的文件夹及其中的全部内容可以读取、写入、删除和重命名。

授权只属于发起调用的页面：同一窗口里其他来源的框架不能使用，页面导航、重新加载或窗口关闭后失效。系统保护目录即使被选中也照样拒绝，用户文件夹本身与包含用户文件夹的文件夹仍不能删除或移走。授权按路径的实际落点记录，经目录联接或符号链接到达同一位置的路径同样有效。授权适用于方法声明的路径参数、`file.rename` 的新路径，以及 `rating.set` 省略路径时选定的标签写入目标。外挂歌词与封面文件单独校验，不使用这项授权。

## API 权限对照表

<!-- api-schema:begin permissions:Read -->
### Read — 只读文件系统（0 条）

| API | 参数 | 数组 | 嵌套键 |
| --- | --- | --- | --- |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:Write -->
### Write — 严格写入目标（0 条）

| API | 参数 | 数组 | 嵌套键 |
| --- | --- | --- | --- |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:MediaRead -->
### MediaRead — 读取媒体文件（68 条）

| API | 参数 | 数组 | 嵌套键 |
| --- | --- | --- | --- |
| `artwork.getAvailableArtwork` | `path` | — | — |
| `artwork.getAvailableTypes` | `path` | — | — |
| `artwork.getBatch` | `paths` | 是 | — |
| `artwork.getByPath` | `path` | — | — |
| `artwork.getFb2kUrlByPath` | `path` | — | — |
| `artwork.getFb2kUrlByPathBatch` | `items` | 是 | `path` |
| `artwork.getFb2kUrlByPathBatch` | `paths` | 是 | — |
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
| `clipboard.writeFiles` | `paths` | 是 | — |
| `discovery.executeContextMenuByPath` | `trackPath` | — | — |
| `file.copy` | `source` | — | — |
| `file.copyAsync` | `items` | 是 | `source` |
| `file.exists` | `path` | — | — |
| `file.getInfo` | `path` | — | — |
| `file.list` | `path` | — | — |
| `file.read` | `path` | — | — |
| `http.fetch` | `bodyFile` | — | — |
| `jitQueue.enqueueNext` | `url` | — | — |
| `jitQueue.playNow` | `url` | — | — |
| `jitQueue.preloadBatch` | `urls` | 是 | — |
| `jitSession.play` | `location` | — | — |
| `jitSession.setNext` | `location` | — | — |
| `library.addToPlaylist` | `paths` | 是 | — |
| `library.getByPath` | `path` | — | — |
| `lyrics.exists` | `path` | — | — |
| `lyrics.get` | `path` | — | — |
| `media.getContainerInfo` | `path` | — | — |
| `media.getKeyframes` | `path` | — | — |
| `media.getStreamUrl` | `path` | — | — |
| `media.readSubtitleTrack` | `path` | — | — |
| `metadata.probeBatchAsync` | `paths` | 是 | — |
| `metadata.read` | `path` | — | — |
| `metadata.readBatch` | `paths` | 是 | — |
| `metadata.readByPath` | `path` | — | — |
| `metadata.readRaw` | `path` | — | — |
| `metadata.setBrowseInfo` | `tracks` | 是 | `path` |
| `playback.playPath` | `path` | — | — |
| `playback.playPaths` | `paths` | 是 | — |
| `playcount.get` | `paths` | 是 | — |
| `playcount.getBatch` | `paths` | 是 | — |
| `playlist.addHandles` | `handles` | 是 | `path` |
| `playlist.addPaths` | `paths` | 是 | — |
| `playlist.addPathsAsync` | `paths` | 是 | — |
| `playlist.addPathsSequential` | `paths` | 是 | — |
| `playlist.insertTracks` | `handles` | 是 | `path` |
| `playlist.replaceAllAndPlay` | `paths` | 是 | — |
| `queue.addPaths` | `paths` | 是 | — |
| `queue.insertNext` | `paths` | 是 | — |
| `rating.get` | `path` | — | — |
| `replaygain.get` | `paths` | 是 | — |
| `replaygain.scan` | `paths` | 是 | — |
| `shell.openWith` | `path` | — | — |
| `shell.showInExplorer` | `path` | — | — |
| `titleformat.eval` | `path` | — | — |
| `titleformat.evalBatch` | `paths` | 是 | — |
| `titleformat.evalFields` | `path` | — | — |
| `titleformat.evalFieldsBatch` | `paths` | 是 | — |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:MediaWrite -->
### MediaWrite — 修改媒体文件（1 条）

| API | 参数 | 数组 | 嵌套键 |
| --- | --- | --- | --- |
| `playcount.set` | `path` | — | — |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:FileWrite -->
### FileWrite — 通用文件写入（17 条）

| API | 参数 | 数组 | 嵌套键 |
| --- | --- | --- | --- |
| `file.copy` | `destination` | — | — |
| `file.copyAsync` | `items` | 是 | `destination` |
| `file.mkdir` | `path` | — | — |
| `file.move` | `destination` | — | — |
| `file.moveAsync` | `items` | 是 | `destination` |
| `file.write` | `path` | — | — |
| `http.download` | `saveTo` | — | — |
| `http.fetch` | `saveTo` | — | — |
| `lyrics.save` | `path` | — | — |
| `metadata.embedArtwork` | `path` | — | — |
| `metadata.removeEmbeddedArt` | `path` | — | — |
| `metadata.removeField` | `path` | — | — |
| `metadata.removeTag` | `path` | — | — |
| `metadata.write` | `path` | — | — |
| `metadata.writeBatch` | `items` | 是 | `path` |
| `rating.set` | `path` | — | — |
| `replaygain.clear` | `paths` | 是 | — |
<!-- api-schema:end -->

<!-- api-schema:begin permissions:FileRemove -->
### FileRemove — 删除或移走（5 条）

| API | 参数 | 数组 | 嵌套键 |
| --- | --- | --- | --- |
| `file.delete` | `path` | — | — |
| `file.deleteAsync` | `paths` | 是 | — |
| `file.move` | `source` | — | — |
| `file.moveAsync` | `items` | 是 | `source` |
| `file.rename` | `path` | — | — |
<!-- api-schema:end -->

`file.copy` 的 `source` 走 `MediaRead`、`destination` 走 `FileWrite`；`file.move` 的 `source` 走 `FileRemove`、`destination` 走 `FileWrite`。异步族沿用同一套分档：`file.copyAsync` 逐条校验 `items[].source`（`MediaRead`）与 `items[].destination`（`FileWrite`），`file.moveAsync` 逐条校验 `items[].source`（`FileRemove`）与 `items[].destination`（`FileWrite`），`file.deleteAsync` 的 `paths` 逐条走 `FileRemove`。逐条校验是 fail-fast：任一条被拒即整批失败返回 `PERMISSION_DENIED`，不派工。

## 自定义策略 API

| API | 校验方式 |
| --- | --- |
| `shell.exec` | 无命令白名单；`cwd` 未通过路径校验时返回 `INVALID_PATH` |
| `shell.spawn` | 无可执行白名单；绝对可执行路径未通过校验时返回 `PERMISSION_DENIED`，`cwd` 未通过时返回 `INVALID_PATH` |
| `log.write` | `file` 只接受配置目录下的 `.log` 或 `.txt` 文件名，排除保留设备名。名称无效时写入 `webview_ui.log`。 |

## 路径安全规则详解

### 通用拦截

- 设备路径：`\\.\...`、`\\?\...`
- 目录遍历：路径中某一级恰好是 `.` 或 `..`（文件名内部包含的连续句点，如 `Bonus Track..flac`，属于合法路径）
- 空路径 / 相对路径：必须是绝对路径

### Read

系统盘保护目录包括：

| 保护目录 | 原因 |
| --- | --- |
| `C:\\Windows\\` | 系统文件 |
| `C:\\Program Files\\` | 程序文件 |
| `C:\\Program Files (x86)\\` | 32 位程序文件 |
| `C:\\ProgramData\\` | 系统配置数据 |

foobar2000 的 profile 目录不受上表限制。便携版装在 `C:\Program Files\` 下时，仍能读写自己的 profile，包括其中的模板文件夹。

保护目录以外，系统盘在 Read 下放行 foobar2000 profile、组件所在目录的上级目录、临时目录、OneDrive、用户的音乐、视频、图片、桌面、文档和下载文件夹，以及 `C:\Users\Public\` 下公共的音乐、视频、图片、文档和下载文件夹。

非系统盘在 Read 下通常放行，以支持 NAS / 便携版场景。

### Write

仅允许严格写策略接受的目标目录；实践上为 foobar2000 配置目录与系统临时目录。

### MediaRead

先执行 Read 规则，一旦通过即放行。因此非系统盘路径（含 UNC / NAS 共享）**无需**
查询媒体库或播放列表即可通过。

媒体上下文信任只是 Read 拒绝后的回退（实际场景为白名单之外的系统盘路径）。以下
任一条件成立即放行：

- 该路径可被加入 foobar2000 媒体库，或
- 该路径能解析到媒体库中的曲目，或
- 该路径匹配某个播放列表中的曲目。该判定由完整覆盖全部播放列表的成员索引
  支撑，没有扫描上限，实际存在的匹配总能命中。

### MediaWrite

`playcount.set` 的路径使用此级别。通过校验后，该方法仍返回 `NOT_SUPPORTED`，不会修改播放统计。

`lyrics.save` 与 `metadata.embedArtwork` 先按 [FileWrite](#filewrite) 校验音频路径。
保存外挂歌词或封面时，宿主还会按 `MediaWrite` 单独校验输出文件。仅写入内嵌标签时只检查音频路径。

此处同样适用 profile 目录的例外规则。保护目录以外的路径符合以下任一条件即可写入。

- 位于 foobar2000 配置目录或临时目录。
- 文件已在媒体库或播放列表中，或位于监视目录内且允许入库。
- 输出文件与已在媒体库或播放列表中的源音频位于同一目录。

例如，非系统盘上未入库的曲目可以写入内嵌歌词。同目录的 `.lrc` 文件仍须满足上述条件。
两种目标一起保存时，请分别检查 `results.embedded` 和 `results.file`。

### FileWrite

写入或删除标签、编辑内嵌封面和歌词、写入评分标签、清除 ReplayGain 都采用与 `file.write` 相同的路径规则。
`rating.set` 省略路径且需要写入文件时，宿主会检查正在播放或选中的目标曲目。

通过通用检查且位于系统保护目录以外的路径，符合以下任一条件即可写入。

- 位于 foobar2000 配置目录或临时目录。
- 位于 [Read](#read) 列出的系统盘用户文件夹中。`foobar2000.exe` 所在文件夹及其子目录不享受这项授权。
- 文件位于监视目录内且当前媒体库设置允许入库，即使尚未扫描也可以写入。
- 位于非系统盘或远程共享。指向本机的共享按实际本地路径判断。
- 文件已在媒体库或任一播放列表中。

宿主按目录联接和符号链接解析后的实际位置判断。系统保护目录中的文件即使已加入播放列表，仍禁止写入。
路径校验通过后，文件系统权限和音频格式仍可能导致写入失败。

::: info 批量写入
`metadata.writeBatch` 在派发前逐项校验 `items[].path`，`replaygain.clear` 校验 `paths[]`。
任一路径被拒，整批返回 `PERMISSION_DENIED`，不会派发任何写入。路径全部通过后，`metadata.writeBatch` 仍会逐项处理标签错误。
:::

### FileRemove

FileRemove 的放行集合等于 FileWrite，但用户文件夹本身与包含用户文件夹的文件夹除外。
用户文件夹指音乐、视频、图片、桌面、文档、下载与 OneDrive 文件夹，以及公共的音乐、
视频、图片、文档和下载文件夹。删除或移走这些文件夹，或者包含它们的文件夹（例如盘符
根目录），以 `PERMISSION_DENIED` 失败；文件夹里面的文件与子文件夹按 FileWrite 放行。
比较按 canonical 解析之后的落点进行，经 junction 搬到其他盘的用户文件夹同样受保护。

本页的计数与各级别的表格由 `src/api/schema/*.ts` 里的 `@security` 与 `@pathKey` 声明生成。
