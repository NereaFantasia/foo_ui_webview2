# Library API

检索与浏览媒体库曲目、专辑、艺术家，管理根目录索引、增量同步与全库缓存。

> ⚠️ 绝大多数 Library API 依赖 foobar2000 媒体库处于启用状态；未启用时返回空结果或报错 `error: "Library not enabled"`。枚举物理根目录推荐使用 `library.getRoots`；`library.browseDirectory` 仅保留为旧版路径前缀投影视图。

foobar2000 启动时，媒体库载入完成之前读取的结果可能为空或不完整。[`library.getStatus`](#library-getstatus) 的 `initialized` 为 `false` 时，等 `library:initialized` 事件触发后重新读取。

## 媒体库状态

### library.isEnabled

<!-- api-schema:begin library.isEnabled -->
查询 foobar2000 媒体库是否已启用（即是否配置了媒体库文件夹）

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 媒体库是否已配置文件夹并启用 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('library.isEnabled');
if (res.success === false) throw new Error(res.error);
const { enabled } = res;
if (!enabled) console.warn('媒体库未启用');
```

### library.getStatus

<!-- api-schema:begin library.getStatus -->
查询媒体库启用状态及当前曲目数；查询结果缓存至媒体库变更，媒体库未启用时不缓存

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 媒体库是否已配置文件夹并启用 |
| `initialized` | `boolean` | 启动初始化是否已完成媒体库载入。完成之前，`library.*` 方法只能读到已载入的曲目，结果为空不表示媒体库为空；此时收到的 `library:itemsAdded` 表示存量载入曲目而非新增 |
| `scanning` | `boolean` | 是否正在扫描媒体库；当前实现固定为 `false`（宿主不报告扫描状态） |
| `itemCount` | `integer` | 媒体库曲目总数；未启用时为 `0` |
| `count` | `integer` | 与 `itemCount` 完全一致的兼容别名 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### library.getStats

<!-- api-schema:begin library.getStats -->
获取全媒体库汇总统计计数；每次调用均实时遍历全库，媒体库未启用时各项计数均为 `0`

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `totalTracks` | `integer` | 媒体库曲目总数 |
| `totalAlbums` | `integer` | 专辑总数（按专辑名加专辑艺术家归组，口径与 `library.getAlbums` 一致） |
| `totalArtists` | `integer` | 参与艺术家总数（多值 `artist` 逐项计数，与 `library.getArtists` 条目数一致） |
| `totalDuration` | `number` | 全库曲目总时长（秒） |
| `totalSize` | `integer` | 全库媒体文件总大小（字节） |
| `cacheValid` | `boolean` | 宿主是否持有有效的媒体库内存缓存 |
| `lastModified` | `integer` | 上次清理或丢弃缓存的时间戳（自 Unix 纪元起的毫秒数） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> `totalArtists` 按参与艺术家计——一首多艺术家曲目会计进其中每一位——因此与 `library.getArtists` 的条目数一致。

```javascript
const stats = await fb2k.invoke('library.getStats');
if (stats.success === false) throw new Error(stats.error);
console.log(`${stats.totalTracks} 首曲目, ${stats.totalAlbums} 张专辑`);
```

### library.getCount

<!-- api-schema:begin library.getCount -->
获取媒体库中的曲目总数

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `count` | `integer` | 媒体库曲目总数 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('library.getCount');
if (res.success === false) throw new Error(res.error);
const { count } = res;
```

## 浏览媒体库

### library.getAll

<!-- api-schema:begin library.getAll -->
按媒体库原生顺序分页获取全库曲目；覆盖全库的起始分页请求（`offset: 0` 且容纳全部曲目）将缓存至媒体库变更，后续指定 `useCache: true` 的调用直接复用缓存；传入 `asyncResult: true` 且未命中缓存时在后台线程异步构建，立即返回 `{ pending: true, requestId }` 并通过 `library:getAllResult` 事件将该页数据推送至调用窗口

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `offset` | `integer` | 否 | 跳过的曲目偏移量。不小于 `0`。默认 `0`。 |
| `limit` | `integer` | 否 | 最多返回的曲目数量上限。不小于 `0`。默认 `100`。 |
| `useCache` | `boolean` | 否 | 从 `offset: 0` 开始时是否复用全库缓存；无论此项为何值，覆盖全库的起始请求均会被宿主缓存。默认 `true`。 |
| `asyncResult` | `boolean` | 否 | 未命中缓存时是否在后台线程异步构建并通过 `library:getAllResult` 事件投递结果；仅在 `useCache: true` 时生效。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `pending` | `boolean` | 结果是否将在后台线程异步构建并通过 `library:getAllResult` 事件投递；为 `true` 时不返回本页曲目字段 |
| `requestId` | `string` | 异步结果事件所携带的匹配请求标识符；与 `pending: true` 配套返回 |
| `tracks` | `LibraryTrack[]` | 当前分页曲目列表，按媒体库原生顺序排列；`index` 为在媒体库中的绝对位置 |
| `tracks[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `items` | `LibraryTrack[]` | 与 `tracks` 完全一致的兼容曲目列表 |
| `items[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `items[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `total` | `integer` | 媒体库曲目总数 |
| `offset` | `integer` | 实际生效的分页起始偏移量 |
| `limit` | `integer` | 实际生效的分页大小上限 |
| `fromCache` | `boolean` | 当前返回结果是否直接命中全库缓存 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> `artist` / `albumArtist` / `genre` / `composer`（仅指该 API 实际返回的字段）的多值标签按 `, ` 原序拼接，不去重。

> 完整的 [Track](../reference/types.md#track) 行用 `artists`、`albumArtists` 和 `genres` 按标签顺序保留各个原始值。将各数组的元素用 `", "` 连接，分别得到 `artist`、`albumArtist` 和 `genre`。即使流派名称中含有逗号，也能从 `genres` 读出完整名称。
>
> 媒体库、`playlist.getTracks`、`playback.getCurrentTrack`、`queue.get` 和曲目事件都返回这种曲目行。`library.getAlbums` 按 `albumArtists[0]` 确定专辑艺术家，数组为空时取 `artists[0]`。`library.getByPath` 找到曲目时，扁平结果包含 `artists` 和 `genres`。封面元数据不含这三个数组。

```javascript
// 分页获取
const page1 = await fb2k.invoke('library.getAll', { offset: 0, limit: 50 });
const page2 = await fb2k.invoke('library.getAll', { offset: 50, limit: 50 });
```

### library.getByPath

<!-- api-schema:begin library.getByPath -->
在媒体库中按路径检索单个文件并以扁平对象返回主要字段；文件未收录于媒体库时返回 `found: false`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 是 | 目标媒体文件路径；按首个子曲目检索，不支持 `\|subsong:N` 后缀。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `found` | `boolean` | 媒体库中是否收录该文件；为 `false` 时仅返回 `path` |
| `path` | `string` | 收录时返回 foobar2000 存储格式的路径，未收录时返回传入的原样路径 |
| `absolutePath` | `string` | 曲目的规范化本地物理文件路径 |
| `title` | `string` | 首个 `title` 标签值；缺失时为空字符串 |
| `artist` | `string` | 所有 `artist` 标签值按原顺序以 `, ` 连接 |
| `artists` | `string[]` | 所有 `artist` 标签值的数组列表 |
| `album` | `string` | 首个 `album` 标签值；缺失时为空字符串 |
| `duration` | `number` | 曲目时长（秒） |
| `trackNumber` | `string` | 首个 `tracknumber` 标签值（保留标签原始书写格式，如 `2` 或 `02/12`）；缺失时为空字符串 |
| `genre` | `string` | 所有 `genre` 标签值以 `, ` 连接 |
| `genres` | `string[]` | 按标签顺序保留全部 GENRE 值，包括重复值和空字符串。没有标签时为空数组，`genres.join(", ")` 等于 `genre` |
| `date` | `string` | 首个 `date` 标签值；缺失时为空字符串 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> `artist` / `albumArtist` / `genre` / `composer`（仅指该 API 实际返回的字段）的多值标签按 `, ` 原序拼接，不去重。

> 找到曲目时，扁平结果中的 `artists` 和 `genres` 分别保留 ARTIST 和 GENRE 的所有值。缺少相应标签时，数组为空。未找到曲目时，结果省略这两个字段。

```javascript
const result = await fb2k.invoke('library.getByPath', { path: 'C:\\Music\\song.flac' });
if (result.success === false) throw new Error(result.error);
if (result.found) {
    console.log(`找到: ${result.title} - ${result.artist}`);
}
```

### library.getAlbums

<!-- api-schema:begin library.getAlbums -->
获取全媒体库专辑列表，按专辑名加专辑艺术家归组并跳过缺失 `album` 标签的曲目；完整查询结果（`offset: 0`、未传 `includeTracks` 且全部专辑均在 `limit` 内）将缓存至媒体库变更，后续参数一致的调用直接复用缓存；归组缓存同时共享给 `library.getAlbumTracks`，避免重复全库遍历；媒体库未启用时返回空列表

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sort` | `string` | 否 | 排序字段，支持 `name`、`artist`（专辑艺术家）、`year` 或 `trackCount`；传入其他值时默认按名称排序。默认 `"name"`。 |
| `query` | `string` | 否 | 过滤关键词；仅保留名称或艺术家包含该文本的专辑（ASCII 字母不区分大小写），为空字符串时不过滤。默认 `""`。 |
| `offset` | `integer` | 否 | 跳过的专辑偏移量。不小于 `0`。默认 `0`。 |
| `limit` | `integer` | 否 | 本页返回的专辑数量上限。不小于 `0`。默认 `100`。 |
| `includeTracks` | `boolean` | 否 | 是否在每张专辑行中附带曲目列表 `tracks`。默认 `false`。 |
| `includeCover` | `boolean` | 否 | 是否在每张专辑行中附带首曲正面封面 `coverDataUrl`。默认 `false`。 |
| `coverMaxSize` | `integer` | 否 | 内联封面的最大尺寸上限（KiB）；超出上限的封面不附带；`0` 或负数表示不限尺寸。默认 `500`。 |
| `useCache` | `boolean` | 否 | 是否在存在有效缓存时直接复用；为 `false` 时强制重新扫描媒体库，扫描后依然写入缓存。默认 `true`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `albums` | `AlbumInfo[]` | 当前分页的专辑列表，按 `sort` 规则排序 |
| `albums[].albumId` | `string` | 原始专辑名或专辑艺术家包含非法 UTF-8 字符时的不透明身份标识；传给 `library.getAlbumTracks` 精确匹配（普通专辑或 `library.getArtistAlbums` 分组行不包含此字段） |
| `albums[].name` | `string` | 专辑名称 |
| `albums[].artist` | `string` | 专辑艺术家；未设置时回退至专辑内第一首曲目的艺术家 |
| `albums[].albumArtist` | `string` | 专辑内第一首曲目的 `album artist` 标签值，缺失时回退至首曲 `artist` 标签，两者均无时为空字符串 |
| `albums[].trackCount` | `integer` | 归入该专辑行的曲目数量 |
| `albums[].discCount` | `integer` | 该专辑内包含的不同碟号总数；曲目均无碟号时为 `1` |
| `albums[].duration` | `number` | 该专辑所有曲目的总时长（秒） |
| `albums[].year` | `string` | 专辑内曲目中首个读取到的 `date` 标签值；均无时为空字符串 |
| `albums[].genre` | `string` | 专辑内曲目中首个读取到的 `genre` 标签值；均无时为空字符串 |
| `albums[].label` | `string` | 专辑内曲目中首个读取到的 `publisher` 标签值，缺失时读取首个 `label` 标签值，均无时为空字符串 |
| `albums[].firstTrackPath` | `string` | 归入该专辑的首首曲目路径（foobar2000 内部存储格式，可能包含 `file-relative://` 等协议） |
| `albums[].firstTrackAbsolutePath` | `string` | `firstTrackPath` 对应的原生路径。`firstTrackPath` 为空时省略此字段。两个字段均可传给 `artwork.getForTrack` |
| `albums[].coverDataUrl` | `string` | 专辑正面封面 Data URL（`data:image/...`）；仅在 `library.getAlbums` 传入 `includeCover: true` 且存在有效封面时返回 |
| `albums[].tracks` | `AlbumTrackRef[]` | 按曲号排序的曲目列表；`library.getAlbums` 传入 `includeTracks: true` 时填充，`library.getArtistAlbums` 填充该艺术家参与的曲目 |
| `albums[].tracks[].subsong` | `integer` | 子曲目索引；与 `path` 配合唯一定位多子曲目文件中的单曲 |
| `albums[].tracks[].trackNumber` | `integer` | 曲号序号；未标记时为 `0` |
| `albums[].tracks[].path` | `string` | 曲目路径（foobar2000 内部存储格式） |
| `albums[].tracks[].absolutePath` | `string` | 曲目的规范化本地物理文件路径 |
| `total` | `integer` | 满足 `query` 过滤条件的专辑总数（分页前） |
| `offset` | `integer` | 实际生效的分页起始偏移量 |
| `limit` | `integer` | 实际生效的分页大小上限 |
| `hasMore` | `boolean` | 当前页之后是否仍有未返回的专辑 |
| `includeCover` | `boolean` | 实际生效的封面内联配置 |
| `fromCache` | `boolean` | 当前返回结果是否直接命中缓存 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->


> `library.getAlbums` 按「专辑名 + `album artist` 首值」分组；若 `album artist` 标签缺失则回退到 `artist` 首值。返回行中的 `artist` 与 `albumArtist` 均为分组聚合解析值：在未声明 `album artist` 标签的专辑中，两个字段均反映该专辑首见曲目的首位署名艺术家，非逐曲目独立署名；多值 `album artist` 仅首值参与分组。若需按参与艺术家完整检索关联专辑，请使用 `library.getArtistAlbums`。

> `coverDataUrl` 仅当 `includeCover: true` 且封面不超过 `coverMaxSize` KB 时返回。

::: tip 性能优化
使用 `includeCover: true` 可一次性获取所有封面，避免逐个调用 `artwork.getForTrack`。封面支持 JPEG/PNG/GIF/WebP 格式，自动检测 MIME 类型。
:::

```javascript
// 获取所有专辑（含封面）
const albums = await fb2k.invoke('library.getAlbums', {
    includeCover: true, coverMaxSize: 300
});

// 按年份排序
const recent = await fb2k.invoke('library.getAlbums', { sort: 'year', limit: 20 });

// 搜索专辑
const results = await fb2k.invoke('library.getAlbums', { query: 'Beatles' });
```

### library.createList

<!-- api-schema:begin library.createList -->
实验性 API，后续版本可能发生变化。

按查询或媒体库目录创建由宿主持有的曲目列表，返回 `listId`。`query` 和 `directory` 必须且只能传入一个，否则返回 `INVALID_PARAMS`。用 `library.getListTracks` 读取列表，用 `library.addListToPlaylist` 把它加入播放列表，路径无需再传回宿主。列表是创建时的快照，之后媒体库的变化不改变它。列表归发起调用的文档所有。文档开始导航时失去全部列表，导航随后被取消也是如此。每个文档至多持有 16 份列表，再创建时释放最久未用的一份。媒体库未启用时以 `LIBRARY_DISABLED` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `query` | `string` | 否 | foobar2000 查询表达式，规则同 `library.query`。不能为空。 |
| `directory` | `LibraryListDirectory` | 否 | 未指定排序时，曲目及其次序与 `library.browseTree` 的 `files` 一致，CUE 子曲目分别列出。根目录或文件夹不存在时返回 `NOT_FOUND`，目录树建立失败时返回 `OPERATION_FAILED` |
| `directory.rootId` | `string` | 是 | `library.getRoots` 返回的根目录 `id`，匹配时忽略大小写。不能为空。 |
| `directory.pathId` | `string` | 否 | `library.browseTree` 返回的 `pathId`，以 `/` 分隔各级目录，须精确匹配。空字符串表示根目录。默认 `""`。 |
| `directory.recursiveFiles` | `boolean` | 否 | 在直属曲目之后追加各级子目录的曲目，子目录之间的次序不固定。默认只列出直属曲目，没有直属曲目时返回空列表。默认 `false`。 |
| `sort` | `string` | 否 | 两种来源均可按此 Title Formatting 表达式升序排列，规则同 `library.query`。默认 `""`。 |
| `sortKeys` | `LibrarySortKey[]` | 否 | 1 至 4 个排序键，按优先级排列。所有键都相等的曲目保持来源次序。不能与非空的 `sort` 同时传入。不能为空。最多 4 项。 |
| `sortKeys[].pattern` | `string` | 是 | 用于比较的 Title Formatting 表达式。不能为空。 |
| `sortKeys[].descending` | `boolean` | 否 | 此键按降序排列。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `listId` | `string` | 后续调用用来指定这份列表的标识，由 32 位小写十六进制数字组成 |
| `total` | `integer` | 列表中的曲目数；没有匹配时为 0 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

把目录及其所有子目录中的曲目追加到活动播放列表时，传入 [`library.getRoots`](#library-getroots) 返回的根目录 `id` 和 [`library.browseTree`](#library-browsetree) 返回的目录 `pathId`。省略 `pathId` 可选取整个根目录。下例按专辑顺序加入整份列表，每张专辑内的曲目按评分从高到低排列。

```js
async function appendFolder(rootId, pathId = '') {
    const directory = { rootId, pathId, recursiveFiles: true };
    const sortKeys = [{ pattern: '%album%' }, { pattern: '%rating%', descending: true }];
    const made = await fb2k.invoke('library.createList', { directory, sortKeys });
    if (made.success === false) return made;
    try {
        return await fb2k.invoke('library.addListToPlaylist', { listId: made.listId });
    } finally {
        await fb2k.invoke('library.releaseList', { listId: made.listId });
    }
}
```

按查询创建列表或自定义曲目次序的示例见[大批量加入播放列表](#adding-many-tracks-to-a-playlist)。

### library.getAlbumTracks

<!-- api-schema:begin library.getAlbumTracks -->
获取指定专辑所包含的全部曲目，通过 `library.getAlbums` 返回的 `name` 与 `albumArtist` 指定（若存在 `albumId` 建议一并传入且优先级高于名称）；曲目归组逻辑与 `library.getAlbums` 完全一致，`total` 等于专辑行的 `trackCount`；曲目依次按碟号、曲号及媒体库顺序排序并共享归组缓存；未找到对应专辑或媒体库未启用时返回空曲目列表且不含 `row`，传入畸形 `albumId` 时以 `INVALID_PARAMS` 失败（`details.param` 为 `albumId`）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `albumId` | `string` | 否 | 专辑行的不透明唯一标识；提供时优先匹配且空串/畸形格式直接报错，不回退至名称查询；JSON null 视作未提供 |
| `album` | `string` | 是 | 专辑名称（对应曲目的首个 `album` 标签值，逐字节严格比对） |
| `albumArtist` | `string` | 是 | 专辑艺术家（对应曲目的首个 `album artist` 标签值，缺失时比对首个 `artist`，均无时为 `""`，逐字节严格比对） |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `album` | `string` | 请求传入的原样专辑名称 |
| `albumArtist` | `string` | 请求传入的原样专辑艺术家 |
| `row` | `AlbumInfo` | 该专辑在 `library.getAlbums` 中的完整归组行（不含 `coverDataUrl` 与 `tracks`）；未匹配到对应专辑时不出现 |
| `row.albumId` | `string` | 原始专辑名或专辑艺术家包含非法 UTF-8 字符时的不透明身份标识；传给 `library.getAlbumTracks` 精确匹配（普通专辑或 `library.getArtistAlbums` 分组行不包含此字段） |
| `row.name` | `string` | 专辑名称 |
| `row.artist` | `string` | 专辑艺术家；未设置时回退至专辑内第一首曲目的艺术家 |
| `row.albumArtist` | `string` | 专辑内第一首曲目的 `album artist` 标签值，缺失时回退至首曲 `artist` 标签，两者均无时为空字符串 |
| `row.trackCount` | `integer` | 归入该专辑行的曲目数量 |
| `row.discCount` | `integer` | 该专辑内包含的不同碟号总数；曲目均无碟号时为 `1` |
| `row.duration` | `number` | 该专辑所有曲目的总时长（秒） |
| `row.year` | `string` | 专辑内曲目中首个读取到的 `date` 标签值；均无时为空字符串 |
| `row.genre` | `string` | 专辑内曲目中首个读取到的 `genre` 标签值；均无时为空字符串 |
| `row.label` | `string` | 专辑内曲目中首个读取到的 `publisher` 标签值，缺失时读取首个 `label` 标签值，均无时为空字符串 |
| `row.firstTrackPath` | `string` | 归入该专辑的首首曲目路径（foobar2000 内部存储格式，可能包含 `file-relative://` 等协议） |
| `row.firstTrackAbsolutePath` | `string` | `firstTrackPath` 对应的原生路径。`firstTrackPath` 为空时省略此字段。两个字段均可传给 `artwork.getForTrack` |
| `row.coverDataUrl` | `string` | 专辑正面封面 Data URL（`data:image/...`）；仅在 `library.getAlbums` 传入 `includeCover: true` 且存在有效封面时返回 |
| `row.tracks` | `AlbumTrackRef[]` | 按曲号排序的曲目列表；`library.getAlbums` 传入 `includeTracks: true` 时填充，`library.getArtistAlbums` 填充该艺术家参与的曲目 |
| `row.tracks[].subsong` | `integer` | 子曲目索引；与 `path` 配合唯一定位多子曲目文件中的单曲 |
| `row.tracks[].trackNumber` | `integer` | 曲号序号；未标记时为 `0` |
| `row.tracks[].path` | `string` | 曲目路径（foobar2000 内部存储格式） |
| `row.tracks[].absolutePath` | `string` | 曲目的规范化本地物理文件路径 |
| `tracks` | `LibraryTrack[]` | 专辑曲目列表，依次按碟号、曲号及媒体库顺序排列；`index` 为在当前列表中的索引 |
| `tracks[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `items` | `LibraryTrack[]` | 与 `tracks` 完全一致的兼容曲目列表 |
| `items[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `items[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `total` | `integer` | 专辑包含的曲目总数 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
// 用 library.getAlbums 的一行指定专辑
const page = await fb2k.invoke('library.getAlbums', { query: 'Abbey Road', limit: 1 });
if (page.success === false) throw new Error(page.error);
const album = page.albums[0];
if (album) {
    const res = await fb2k.invoke('library.getAlbumTracks', {
        album: album.name,
        albumArtist: album.albumArtist
    });
    if (res.success === false) throw new Error(res.error);
    console.log(res.total === album.trackCount); // true
}
```

没有标 `album artist` 的合辑在 `library.getAlbums` 里是好几行，每个首位 `artist` 值一行，这里每一行只取回它自己的曲目。要跨专辑取某位艺术家的曲目，用 `library.getArtistTracks`。

### library.getArtists

<!-- api-schema:begin library.getArtists -->
获取全媒体库所有署名艺术家及其参与统计；多值 `artist` 的每个取值单独成行；全库扫描结果将缓存至媒体库变更；媒体库未启用时以 `LIBRARY_DISABLED` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sort` | `string` | 否 | 排序规则：`name` 按名称升序，`trackCount` 或 `albumCount` 按曲目数或专辑数降序；传入其他值时保持名称排序。默认 `"name"`。 |
| `limit` | `integer` | 否 | 返回的艺术家数量上限。不小于 `0`。默认 `1000`。 |
| `includeAlbums` | `boolean` | 否 | 是否为每位艺术家附带完整的专辑列表 `albums`。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `items` | `ArtistInfo[]` | 排序后的艺术家列表 |
| `items[].name` | `string` | 艺术家名称 |
| `items[].albumCount` | `integer` | 该艺术家曲目中包含的不同专辑名称总数 |
| `items[].trackCount` | `integer` | 该艺术家署名的曲目总数 |
| `items[].totalDuration` | `number` | 该艺术家曲目的总时长（秒） |
| `items[].albums` | `ArtistAlbumRef[]` | 该艺术家署名的专辑列表，按专辑名升序再按艺术家升序排列；仅在传入 `includeAlbums: true` 时返回且不受 `limit` 截断 |
| `items[].albums[].albumId` | `string` | 原始分组字段包含非法 UTF-8 时对应专辑行的不透明身份标识 |
| `items[].albums[].name` | `string` | 专辑名称 |
| `items[].albums[].artist` | `string` | 首个 `album artist` 标签值，缺失时为首个 `artist` 标签值 |
| `count` | `integer` | 实际返回的艺术家数量（受 `limit` 截断影响，满页表示可能仍有更多） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> 每位参与艺术家各成一个条目，一首多艺术家曲目会计进其中每一位。`trackCount` 是参与曲目数，各条目相加会大于曲目总数；`albumCount` 与 `totalDuration` 同样按每位艺术家重复计入。

> 条目的 `name` 是单个原子值，可直接传给 `library.getArtistAlbums` 或 `library.getArtistTracks`。曲目对象上拼接后的 `artist` 串不行：宿主按每个原子值比较，多值曲目上拼接串命中不了；单值曲目上它恰好等于那个原子值，看着能用，别依赖。

> `albums` 在本端点本来就要做的那一遍扫描里给出整个媒体库的「艺术家 → 专辑」映射；逐位艺术家调 `library.getArtistAlbums` 则是每位艺术家各扫一遍。每个元素的 `(name, artist)` 就是 `library.getAlbums` 分组用的身份——`artist` 取 `album artist` 首值，缺则取 `artist` 首值——没有 `albumId` 时，这对值恰好对上 `library.getAlbums` 的一行；存在标识时改按标识匹配，再由对应行的 `firstTrackAbsolutePath` 取封面。没有 `album` 标签的曲目在这里不计，与 `library.getAlbums` 一致。元素按原始 `(name, artist)` 字节去重，先按 `name`、再按 `artist` 的字节序排列。`albumCount` 保持自己的口径，只按专辑名去重：同名但专辑艺术家不同的两张专辑，`albumCount` 算 1，`albums` 里是 2 条。不传 `includeAlbums` 时响应与旧版完全相同——不会出现这个键。

```javascript
// 按曲目数量排序
const artists = await fb2k.invoke('library.getArtists', { sort: 'trackCount' });

// 一次拿到「艺术家 → 专辑」映射（limit 提到艺术家数之上）
const res = await fb2k.invoke('library.getArtists', {
    includeAlbums: true,
    limit: 100000
});
if (res.success === false) throw new Error(res.error);
const { items } = res;
for (const artist of items) {
    for (const album of artist.albums) {
        // album.name / album.artist 与 library.getAlbums 的一行一一对应
    }
}
```

### library.getArtistTracks

<!-- api-schema:begin library.getArtistTracks -->
按媒体库顺序获取指定艺术家参与的所有曲目；艺术家匹配规则与 `library.getArtistAlbums` 的 `match: 'exact'` 一致；`artist` 为空或媒体库未启用时均返回空列表

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `artist` | `string` | 否 | 目标艺术家名称，与曲目中的每个 `artist` 标签值逐字节精确比对；为空字符串时返回空列表。默认 `""`。 |
| `limit` | `integer` | 否 | 最多返回的曲目数量上限；按媒体库顺序取前若干首。不小于 `0`。默认 `500`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `artist` | `string` | 请求传入的原样艺术家名称 |
| `tracks` | `LibraryTrack[]` | 匹配的曲目列表，按媒体库顺序排列；`index` 为在当前列表中的索引 |
| `tracks[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `items` | `LibraryTrack[]` | 与 `tracks` 完全一致的兼容曲目列表 |
| `items[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `items[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `total` | `integer` | 实际返回的曲目总数（与 `count` 相同，不提供 `limit` 截断前的总数） |
| `count` | `integer` | 实际返回的曲目数量 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('library.getArtistTracks', { artist: 'The Beatles' });
if (res.success === false) throw new Error(res.error);
const { items } = res;
```

### library.getArtistAlbums

<!-- api-schema:begin library.getArtistAlbums -->
获取指定艺术家参与的所有专辑；`trackCount`、`duration` 与 `discCount` 仅统计该艺术家所属曲目（部分参与的专辑统计值会小于 `library.getAlbums`）；返回行仅按专辑名归组，缺失 `album` 标签的曲目归入 `(Unknown Album)`；媒体库未启用时以 `LIBRARY_DISABLED` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `artist` | `string` | 是 | 目标艺术家名称；与曲目中的每个 `artist` 标签值进行逐字节匹配（多位艺术家的非首位名字亦可命中）。不能为空。 |
| `limit` | `integer` | 否 | 返回的专辑数量上限（在归组完成后截断，无 offset 偏移）。不小于 `0`。默认 `100`。 |
| `sort` | `string` | 否 | 排序字段，支持 `name`、`artist`、`year` 或 `trackCount`（规则与 `library.getAlbums` 一致）；其他值默认按名称升序排列。默认 `"name"`。 |
| `match` | `"exact" \| "substring"` | 否 | 匹配规则：`exact` 精确匹配整个标签值，`substring` 包含子串匹配（小写字母忽略大小写，大写字母严格区分）。默认 `"exact"`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `artist` | `string` | 请求传入的原样艺术家名称 |
| `albums` | `AlbumInfo[]` | 排序后的专辑列表，各行的 `tracks` 仅引用该艺术家参与的曲目；不包含 `coverDataUrl` 与 `albumId` |
| `albums[].albumId` | `string` | 原始专辑名或专辑艺术家包含非法 UTF-8 字符时的不透明身份标识；传给 `library.getAlbumTracks` 精确匹配（普通专辑或 `library.getArtistAlbums` 分组行不包含此字段） |
| `albums[].name` | `string` | 专辑名称 |
| `albums[].artist` | `string` | 专辑艺术家；未设置时回退至专辑内第一首曲目的艺术家 |
| `albums[].albumArtist` | `string` | 专辑内第一首曲目的 `album artist` 标签值，缺失时回退至首曲 `artist` 标签，两者均无时为空字符串 |
| `albums[].trackCount` | `integer` | 归入该专辑行的曲目数量 |
| `albums[].discCount` | `integer` | 该专辑内包含的不同碟号总数；曲目均无碟号时为 `1` |
| `albums[].duration` | `number` | 该专辑所有曲目的总时长（秒） |
| `albums[].year` | `string` | 专辑内曲目中首个读取到的 `date` 标签值；均无时为空字符串 |
| `albums[].genre` | `string` | 专辑内曲目中首个读取到的 `genre` 标签值；均无时为空字符串 |
| `albums[].label` | `string` | 专辑内曲目中首个读取到的 `publisher` 标签值，缺失时读取首个 `label` 标签值，均无时为空字符串 |
| `albums[].firstTrackPath` | `string` | 归入该专辑的首首曲目路径（foobar2000 内部存储格式，可能包含 `file-relative://` 等协议） |
| `albums[].firstTrackAbsolutePath` | `string` | `firstTrackPath` 对应的原生路径。`firstTrackPath` 为空时省略此字段。两个字段均可传给 `artwork.getForTrack` |
| `albums[].coverDataUrl` | `string` | 专辑正面封面 Data URL（`data:image/...`）；仅在 `library.getAlbums` 传入 `includeCover: true` 且存在有效封面时返回 |
| `albums[].tracks` | `AlbumTrackRef[]` | 按曲号排序的曲目列表；`library.getAlbums` 传入 `includeTracks: true` 时填充，`library.getArtistAlbums` 填充该艺术家参与的曲目 |
| `albums[].tracks[].subsong` | `integer` | 子曲目索引；与 `path` 配合唯一定位多子曲目文件中的单曲 |
| `albums[].tracks[].trackNumber` | `integer` | 曲号序号；未标记时为 `0` |
| `albums[].tracks[].path` | `string` | 曲目路径（foobar2000 内部存储格式） |
| `albums[].tracks[].absolutePath` | `string` | 曲目的规范化本地物理文件路径 |
| `total` | `integer` | 截断前匹配到的专辑总数 |
| `hasMore` | `boolean` | 是否因达到 `limit` 上限而截断了后续专辑 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> 每行包含 `name`、`artist`、`albumArtist`、`trackCount`、`discCount`、`duration`、`year`、`genre`、`label`、`firstTrackPath`、`firstTrackAbsolutePath` 与 `tracks`，即 `library.getAlbums` 行中除 `coverDataUrl` 与 canonical 专辑 `albumId` 以外的键。`tracks` 列出该艺术家在本组中参与的曲目。读取封面时，将 `firstTrackAbsolutePath` 或 `firstTrackPath` 传给 `artwork.getForTrack`。方法自身报告的失败（媒体库未启用、查询出错）仍带有空的 `albums`；参数错误的应答里没有 `albums`。

> `trackCount`、`duration` 与 `discCount` 仅统计当前艺术家参与的曲目，而非整张专辑的总量。若该艺术家仅参与专辑部分曲目，本端点返回的统计值将小于 `library.getAlbums` 报告的整专数据。若需渲染完整的专辑信息卡片，建议直接查询 `library.getAlbums`。

> `total` 表示截断前的匹配专辑总数。本端点不支持 `offset` 分页；若 `hasMore: true`，须通过增大 `limit` 重新获取更多结果。

> `library.getArtists` 返回的艺术家名称可直接用于查询，宿主将对每个原子标签值逐个比较，因此多位艺术家中非首位的名字也能匹配。传入的查询参数须为单个艺术家名称，不可使用曲目对象中已拼接的 `artist` 字符串。在 `substring` 匹配模式下，短名称还会匹配到名称中包含它的其他艺术家；该模式的大小写规则具有非对称性：小写字母可匹配任意大小写标签，大写字母要求标签严格大写（例如 `camellia` 可匹配 `Camellia`，而 `CAMELLIA` 无法匹配）。`exact` 模式不受此非对称规则影响。

> 本端点只按专辑名分组，因此同名不同艺术家的专辑会并成一行。`album` 标签缺失的曲目归入 `(Unknown Album)`；标签存在但值为空串时自成一组、组名为空串。`library.getAlbums` 这两点都不同：它按专辑名加专辑艺术家分组，并且跳过专辑名缺失或为空的曲目。

```javascript
const res = await fb2k.invoke('library.getArtistAlbums', { artist: 'The Beatles' });
if (res.success === false) throw new Error(res.error);
const { albums } = res;

// 按年份从新到旧，最多 20 张
const recent = await fb2k.invoke('library.getArtistAlbums', {
    artist: 'The Beatles',
    sort: 'year',
    limit: 20
});
```

### library.getGenres

<!-- api-schema:begin library.getGenres -->
按名称升序列出全媒体库所有流派及其曲目数；多值 `genre` 的每个取值单独成项，包含多个流派的曲目重复计入各所属流派；媒体库未启用时以 `LIBRARY_DISABLED` 失败

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `genres` | `LibraryValueCount[]` | 全媒体库所有流派及其曲目数列表 |
| `genres[].name` | `string` | 标签取值内容 |
| `genres[].trackCount` | `integer` | 带有该取值的曲目总数 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('library.getGenres');
if (res.success === false) throw new Error(res.error);
const { genres } = res;
genres.sort((a, b) => b.trackCount - a.trackCount); // 按曲目数排序
```

### library.getListTracks

<!-- api-schema:begin library.getListTracks -->
实验性 API，后续版本可能发生变化。

分页读取 `library.createList` 创建的列表，按列表次序排列。返回形状同 `library.search`，`fields` 的规则同 `library.query`。列表创建之后移出媒体库的曲目仍照常返回。调用方文档不持有该 `listId` 时（从未创建、已释放或属于其他文档），以 `NOT_FOUND` 失败，`details.param` 为 `listId`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `listId` | `string` | 是 | `library.createList` 返回的列表标识 |
| `offset` | `integer` | 否 | 跳过的曲目数。不小于 `0`。默认 `0`。 |
| `limit` | `integer` | 否 | 本页返回的曲目行数上限。不小于 `0`。默认 `100`。 |
| `fields` | `string[]` | 否 | 每行曲目返回的字段白名单，规则同 `library.query`。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `tracks` | `LibraryTrackPartial[]` | 列表的当前一页；`index` 为曲目在列表中的位置；各行仅包含 `fields` 要求的字段，没有 `albumId` 时省略该键 |
| `tracks[].handle` | `string` | 跨端点曲目唯一标识：格式为 `absolutePath`，`subsong` 非 0 时追加 `\|subsong:N` 后缀。同一首曲目在所有方法中的 handle 相同。因包含后缀故不同于普通文件路径，各路径参数接口均单独说明是否接受此标识 |
| `tracks[].path` | `string` | foobar2000 存储的路径：本地文件是 `file://`，相对 foobar2000 目录存储的路径（便携安装）是 `file-relative://`，网络流是 URL。不带子曲目后缀。 |
| `tracks[].absolutePath` | `string` | 不带子曲目后缀的原生文件系统路径；网络流与 `path` 相同。 |
| `tracks[].subsong` | `integer` | 解码器在文件内分配的子曲目标识，不一定是连续序号；整个文件和网络流都是 `0`。 |
| `tracks[].title` | `string` | 第一个 TITLE 值；没有标签时为空。 |
| `tracks[].artist` | `string` | 全部 ARTIST 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].artists` | `string[]` | 全部 ARTIST 值，按标签顺序；没有标签时为空数组。 |
| `tracks[].album` | `string` | 第一个 ALBUM 值；没有标签时为空。 |
| `tracks[].albumId` | `string` | 原始专辑名或专辑艺术家含非法 UTF-8 时提供的不透明身份标识。出现此标识时优先据此匹配专辑行，避免依赖显示名称；标准名称不包含此字段 |
| `tracks[].albumArtist` | `string` | 全部 ALBUM ARTIST 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].albumArtists` | `string[]` | 按标签顺序排列的全部 ALBUM ARTIST 值，`albumArtists.join(", ")` 等于 `albumArtist`；无标签时为空数组。`library.getAlbums` 把有 `album` 的曲目归入名为 `album`、专辑艺术家为 `albumArtists[0]` 的专辑（本数组为空时回退至 `artists[0]`，两者都空时为 `""`）；这两个值即该专辑行的 `name` 与 `albumArtist`。存在 `albumId` 时优先按其匹配，避免替换字符导致显示名冲突 |
| `tracks[].genre` | `string` | 全部 GENRE 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].genres` | `string[]` | 按标签顺序保留全部 GENRE 值，包括重复值和空字符串。没有标签时为空数组，`genres.join(", ")` 等于 `genre` |
| `tracks[].date` | `string` | 第一个 DATE 值，按标签原样，如 `2019` 或 `2019-05-01`；没有标签时为空。 |
| `tracks[].trackNumber` | `integer` | TRACKNUMBER 按整数读取；缺失或不是数字时为 `0`。 |
| `tracks[].discNumber` | `integer` | DISCNUMBER 按整数读取；缺失或不是数字时为 `0`。 |
| `tracks[].duration` | `number` | 时长，单位秒；未知时为 `0`。 |
| `tracks[].fileSize` | `integer` | 文件大小，单位字节；未知（如网络流）时为 `-1`。 |
| `tracks[].bitrate` | `integer` | 平均码率，单位 kbit/s；未知时为 `0`。 |
| `tracks[].sampleRate` | `integer` | 采样率，单位 Hz；未知时为 `0`。 |
| `tracks[].channels` | `integer` | 声道数；未知时为 `0`。 |
| `tracks[].codec` | `string` | 解码器报告的编码名，如 `FLAC`、`MP3`；未知时为空。 |
| `tracks[].rating` | `integer` | 评分（0 到 5）。优先读取 1..5 范围内的 `%rating%` 统计字段（foo_playcount）；否则回退至 RATING 标签并钳位到 0..5；两处均未提供时为 0 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `total` | `integer` | 列表中的曲目总数 |
| `offset` | `integer` | 实际生效的起始偏移量 |
| `limit` | `integer` | 实际生效的行数上限 |
| `hasMore` | `boolean` | 当前页之后是否还有曲目 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

页面何时需要读取列表，见[大批量加入播放列表](#adding-many-tracks-to-a-playlist)。

### library.getRandomTracks

<!-- api-schema:begin library.getRandomTracks -->
从全媒体库中随机抽取互不重复的曲目列表；每次调用均重新独立抽取；媒体库未启用或为空库时返回空列表

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `count` | `integer` | 否 | 随机抽取的曲目数量上限；最多返回媒体库曲目总数。不小于 `0`。默认 `10`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `tracks` | `LibraryTrack[]` | 随机抽取的曲目列表；`index` 为在当前列表中的索引 |
| `tracks[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `count` | `integer` | 实际返回的曲目数量 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('library.getRandomTracks', { count: 20 });
if (res.success === false) throw new Error(res.error);
const { tracks } = res;
```

### library.getRecentlyAdded

<!-- api-schema:begin library.getRecentlyAdded -->
获取媒体库中最新添加的曲目；默认按 foo_playcount 的 `%added%` 字段降序排序，全库曲目均缺失该字段时降级按文件修改时间排序并在 `fallback` 中注明；每次调用均实时遍历全库

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `limit` | `integer` | 否 | 最多返回的曲目数量上限。不小于 `0`。默认 `50`。 |
| `sortBy` | `"added" \| "modified"` | 否 | 排序依据：`added` 按 `%added%` 时间降序（缺失曲目排在最后），`modified` 按文件物理修改时间降序。默认 `"added"`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `tracks` | `RecentLibraryTrack[]` | 最近添加或修改的曲目列表（新曲在前）；`index` 为在媒体库中的绝对位置 |
| `tracks[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `tracks[].added` | `string` | foo_playcount 格式化输出的 `%added%` 时间字符串（如 `2024-05-01 12:34:56`）；仅在按此字段排序且曲目存在记录时返回 |
| `tracks[].modified` | `integer` | 文件物理修改时间戳（自 Unix 纪元起的秒数）；仅在按修改时间排序且时间有效时返回 |
| `total` | `integer` | 媒体库曲目总数（非本次返回数量） |
| `limit` | `integer` | 实际生效的分页大小上限 |
| `sortBy` | `"added" \| "modified"` | 最终实际采用的排序依据；若请求 `added` 但全库曲目均无 `%added%` 记录则回退为 `modified` |
| `fallback` | `boolean` | 是否因全库缺失 `%added%` 字段而自动降级为 `modified` 排序 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
// 优先使用 foo_playcount 的 %added% 时间
const recent = await fb2k.invoke('library.getRecentlyAdded', { limit: 20 });
if (recent.success === false) throw new Error(recent.error);
if (recent.fallback) console.warn('foo_playcount 未安装，使用文件修改时间');

// 强制使用文件修改时间（无需 foo_playcount）
const recent2 = await fb2k.invoke('library.getRecentlyAdded', { limit: 20, sortBy: 'modified' });
```

### library.getRoots

<!-- api-schema:begin library.getRoots -->
获取媒体库已配置的根文件夹列表；仅解析为稳定本地路径的曲目计入根目录，`http://`、`file-relative://`、`unpack://`、`archive://` 等协议路径计入 `skippedTracks`；首次调用同步构建索引后复用，直至媒体库变更或调用 `library.invalidateCache` 为止；媒体库未启用时返回 `enabled: false` 且 roots 为空，构建失败时以 `OPERATION_FAILED` 失败

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 媒体库是否已配置文件夹并启用 |
| `roots` | `LibraryRootInfo[]` | 媒体库根文件夹列表 |
| `roots[].id` | `string` | 根目录的稳定唯一标识（当前实现为其规范化物理路径），可传给 `library.browseTree` |
| `roots[].displayName` | `string` | 目录显示名称；存在重名根目录时显示完整物理路径 |
| `roots[].rawPath` | `string` | 根目录原始物理路径（当前与 `absolutePath` 相同） |
| `roots[].absolutePath` | `string` | 根目录的规范化本地物理路径 |
| `roots[].trackCount` | `integer` | 归入该根目录下的媒体库曲目总数 |
| `total` | `integer` | 根文件夹总数 |
| `indexedTracks` | `integer` | 归入物理根目录下的有效曲目数 |
| `skippedTracks` | `integer` | 因缺少稳定本地物理路径而跳过的曲目数 |
| `fromCache` | `boolean` | 是否直接命中已构建的目录树索引缓存 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> 仅可解析为稳定本地绝对路径的条目会进入 `roots`。`http://`、`file-relative://`、`unpack://`、`archive://` 等协议型条目会计入 `skippedTracks`。 首次调用同步构建索引，后续走缓存。媒体库变化或调用 `library.invalidateCache` 时自动失效。

```javascript
const res = await fb2k.invoke('library.getRoots');
if (res.success === false) throw new Error(res.error);
const { roots, total } = res;
for (const root of roots) {
    console.log(`${root.displayName}: ${root.trackCount} 曲目`);
}
```

### library.browseTree

<!-- api-schema:begin library.browseTree -->
浏览媒体库根目录下的指定文件夹及其子目录；指定 `includeFiles: true` 时一并返回包含的曲目；读取与 `library.getRoots` 共用的目录树索引并在必要时同步构建；未知的 `rootId` 或 `pathId` 以 `NOT_FOUND` 失败，索引构建失败以 `OPERATION_FAILED` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `rootId` | `string` | 是 | 根目录唯一标识（取自 `library.getRoots` 返回的 `id`，不区分大小写比对）。不能为空。 |
| `pathId` | `string` | 否 | 待浏览的目标文件夹 `pathId`（以 `/` 分隔各级子目录，不支持 `\` 分隔符）；为空字符串时打开根目录。默认 `""`。 |
| `includeFiles` | `boolean` | 否 | 是否在返回数据中附带当前目录下的曲目列表 `files`。默认 `false`。 |
| `recursiveFiles` | `boolean` | 否 | 配合 `includeFiles` 使用，是否递归包含所有层级子目录中的全部曲目。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `root` | `LibraryRootInfo` | 所在根目录的配置信息 |
| `root.id` | `string` | 根目录的稳定唯一标识（当前实现为其规范化物理路径），可传给 `library.browseTree` |
| `root.displayName` | `string` | 目录显示名称；存在重名根目录时显示完整物理路径 |
| `root.rawPath` | `string` | 根目录原始物理路径（当前与 `absolutePath` 相同） |
| `root.absolutePath` | `string` | 根目录的规范化本地物理路径 |
| `root.trackCount` | `integer` | 归入该根目录下的媒体库曲目总数 |
| `pathId` | `string` | 当前浏览的目标文件夹 `pathId` |
| `absolutePath` | `string` | 文件夹的规范化本地物理路径 |
| `directories` | `LibraryDirectoryNodeInfo[]` | 直接下属的子文件夹列表，依次按 `displayName` 与 `absolutePath` 忽略大小写排序 |
| `directories[].id` | `string` | 文件夹节点复合标识符（格式为 `${rootId}::${pathId}`） |
| `directories[].rootId` | `string` | 文件夹所属的根目录 `id` |
| `directories[].pathId` | `string` | 相对于根目录的路径（以 `/` 分隔各级目录名），可直接传给 `library.browseTree` 打开该目录 |
| `directories[].parentPathId` | `string` | 父级目录的 `pathId`；直接位于根目录下时为空字符串 `""` |
| `directories[].name` | `string` | 文件夹名称 |
| `directories[].displayName` | `string` | 文件夹显示名称（当前与 `name` 相同） |
| `directories[].rawPath` | `string` | 根目录原始物理路径（当前与 `absolutePath` 相同） |
| `directories[].absolutePath` | `string` | 文件夹的规范化本地物理路径 |
| `directories[].relativePath` | `string` | 相对路径（当前与 `pathId` 相同） |
| `directories[].depth` | `integer` | 目录在 `pathId` 中的层级深度；直接位于根目录下时为 `1` |
| `directories[].trackCount` | `integer` | 该文件夹及其所有子目录中包含的媒体库曲目总数 |
| `directories[].childDirectoryCount` | `integer` | 直接下属的子文件夹数量 |
| `directories[].hasChildren` | `boolean` | 是否包含直接子文件夹（即 `childDirectoryCount > 0`） |
| `files` | `LibraryTrack[]` | 包含的曲目列表，按媒体库顺序排列（启用 `recursiveFiles` 时后接子目录曲目，顺序不固定）；未指定 `includeFiles` 时为空列表；`index` 为构建索引时的媒体库位置 |
| `files[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `files[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `fromCache` | `boolean` | 是否直接命中构建完毕的目录树索引缓存 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
// 先获取根列表
const res = await fb2k.invoke('library.getRoots');
if (res.success === false) throw new Error(res.error);
const { roots } = res;
// 浏览第一个根的顶层目录
const tree = await fb2k.invoke('library.browseTree', { rootId: roots[0].id });
if (tree.success === false) throw new Error(tree.error);
// 展开子目录
const sub = await fb2k.invoke('library.browseTree', {
    rootId: roots[0].id,
    pathId: tree.directories[0].pathId,
    includeFiles: true
});
```

### library.browseDirectory

<!-- api-schema:begin library.browseDirectory -->
按路径前缀列出媒体库下一层目录；指定 `includeFiles: true` 时递归返回该路径下任意深度的所有曲目；前缀直接匹配 foobar2000 内部存储路径，本地目录须使用 `file://` 协议前缀（传入纯绝对路径无法匹配任何结果）；浏览物理根目录推荐使用 `library.browseTree`；媒体库未启用时以 `LIBRARY_DISABLED` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 否 | 路径前缀（ASCII 字母不区分大小写）；为空字符串时匹配全库曲目。默认 `""`。 |
| `includeFiles` | `boolean` | 否 | 是否在返回数据中附带匹配路径下的曲目列表 `files`；默认开启，`path` 为空时将返回全库曲目。默认 `true`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `directories` | `string[]` | `path` 下一层的子文件夹路径列表（foobar2000 存储格式，按字节序排列） |
| `items` | `string[]` | 与 `directories` 完全一致的兼容目录列表 |
| `files` | `LibraryTrack[]` | 匹配路径下的曲目列表，按媒体库顺序排列；未指定 `includeFiles` 时为空列表；`index` 为在媒体库中的绝对位置 |
| `files[].…` | [Track](../reference/types.md#track) | 包含 [Track](../reference/types.md#track) 的全部字段。 |
| `files[].index` | `integer` | 当前上下文列表中的行索引序号 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const root = await fb2k.invoke('library.browseDirectory', { includeFiles: false });
```

## 搜索

### library.search

<!-- api-schema:begin library.search -->
分页检索符合 foobar2000 查询表达式的曲目，固定按媒体库原生顺序排列（支持传入 `SORT BY` 子句但不生效）；查询解析失败时以 `INVALID_PARAMS` 失败（`details.param` 为 `query`）；`query` 为空或媒体库未启用时均返回空列表；数据在后台线程序列化写出

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `query` | `string` | 否 | foobar2000 检索查询表达式；为空字符串时直接返回空列表。默认 `""`。 |
| `offset` | `integer` | 否 | 跳过的匹配曲目偏移量。不小于 `0`。默认 `0`。 |
| `limit` | `integer` | 否 | 本页返回的曲目行数上限。不小于 `0`。默认 `100`。 |
| `fields` | `string[]` | 否 | 每行曲目返回的字段白名单（用法同 `library.query`）。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `tracks` | `LibraryTrackPartial[]` | 当前分页匹配的曲目列表，按媒体库原生顺序排列；`index` 为在全部匹配曲目中的位置；各行仅包含 `fields` 要求的字段 |
| `tracks[].handle` | `string` | 跨端点曲目唯一标识：格式为 `absolutePath`，`subsong` 非 0 时追加 `\|subsong:N` 后缀。同一首曲目在所有方法中的 handle 相同。因包含后缀故不同于普通文件路径，各路径参数接口均单独说明是否接受此标识 |
| `tracks[].path` | `string` | foobar2000 存储的路径：本地文件是 `file://`，相对 foobar2000 目录存储的路径（便携安装）是 `file-relative://`，网络流是 URL。不带子曲目后缀。 |
| `tracks[].absolutePath` | `string` | 不带子曲目后缀的原生文件系统路径；网络流与 `path` 相同。 |
| `tracks[].subsong` | `integer` | 解码器在文件内分配的子曲目标识，不一定是连续序号；整个文件和网络流都是 `0`。 |
| `tracks[].title` | `string` | 第一个 TITLE 值；没有标签时为空。 |
| `tracks[].artist` | `string` | 全部 ARTIST 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].artists` | `string[]` | 全部 ARTIST 值，按标签顺序；没有标签时为空数组。 |
| `tracks[].album` | `string` | 第一个 ALBUM 值；没有标签时为空。 |
| `tracks[].albumId` | `string` | 原始专辑名或专辑艺术家含非法 UTF-8 时提供的不透明身份标识。出现此标识时优先据此匹配专辑行，避免依赖显示名称；标准名称不包含此字段 |
| `tracks[].albumArtist` | `string` | 全部 ALBUM ARTIST 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].albumArtists` | `string[]` | 按标签顺序排列的全部 ALBUM ARTIST 值，`albumArtists.join(", ")` 等于 `albumArtist`；无标签时为空数组。`library.getAlbums` 把有 `album` 的曲目归入名为 `album`、专辑艺术家为 `albumArtists[0]` 的专辑（本数组为空时回退至 `artists[0]`，两者都空时为 `""`）；这两个值即该专辑行的 `name` 与 `albumArtist`。存在 `albumId` 时优先按其匹配，避免替换字符导致显示名冲突 |
| `tracks[].genre` | `string` | 全部 GENRE 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].genres` | `string[]` | 按标签顺序保留全部 GENRE 值，包括重复值和空字符串。没有标签时为空数组，`genres.join(", ")` 等于 `genre` |
| `tracks[].date` | `string` | 第一个 DATE 值，按标签原样，如 `2019` 或 `2019-05-01`；没有标签时为空。 |
| `tracks[].trackNumber` | `integer` | TRACKNUMBER 按整数读取；缺失或不是数字时为 `0`。 |
| `tracks[].discNumber` | `integer` | DISCNUMBER 按整数读取；缺失或不是数字时为 `0`。 |
| `tracks[].duration` | `number` | 时长，单位秒；未知时为 `0`。 |
| `tracks[].fileSize` | `integer` | 文件大小，单位字节；未知（如网络流）时为 `-1`。 |
| `tracks[].bitrate` | `integer` | 平均码率，单位 kbit/s；未知时为 `0`。 |
| `tracks[].sampleRate` | `integer` | 采样率，单位 Hz；未知时为 `0`。 |
| `tracks[].channels` | `integer` | 声道数；未知时为 `0`。 |
| `tracks[].codec` | `string` | 解码器报告的编码名，如 `FLAC`、`MP3`；未知时为空。 |
| `tracks[].rating` | `integer` | 评分（0 到 5）。优先读取 1..5 范围内的 `%rating%` 统计字段（foo_playcount）；否则回退至 RATING 标签并钳位到 0..5；两处均未提供时为 0 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `total` | `integer` | 满足查询条件的匹配曲目总数（分页前） |
| `offset` | `integer` | 实际生效的分页起始偏移量 |
| `limit` | `integer` | 实际生效的分页大小上限 |
| `hasMore` | `boolean` | 当前页之后是否仍有未返回的匹配曲目 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
// 简单关键词搜索
await fb2k.invoke('library.search', { query: 'love' });

// foobar2000 查询语法
await fb2k.invoke('library.search', { query: 'artist HAS beatles' });
await fb2k.invoke('library.search', { query: 'artist HAS beatles AND year GREATER 1968' });

// 分页
const page2 = await fb2k.invoke('library.search', { query: 'rock', offset: 100, limit: 50 });

// 字段投影：tracks 中每行只含请求的两个键
const albums = await fb2k.invoke('library.search', {
    query: 'artist HAS beatles',
    limit: 500,
    fields: ['absolutePath', 'album']
});
```

### library.query

<!-- api-schema:begin library.query -->
检索符合 foobar2000 查询表达式的曲目。指定 `sort` 或 `sortKeys` 时先排序，再返回前 `limit` 行。查询解析失败或包含 `SORT BY` 子句时返回 `INVALID_PARAMS`，`details.param` 为 `query`。部分格式有误的查询只会返回空结果。曲目行在后台线程序列化。媒体库未启用时返回 `LIBRARY_DISABLED`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `query` | `string` | 是 | foobar2000 检索查询表达式（不支持附带 `SORT BY` 子句）。不能为空。 |
| `sort` | `string` | 否 | 按此 Title Formatting 表达式升序排列。表达式为空或编译失败时忽略此参数。默认 `""`。 |
| `sortKeys` | `LibrarySortKey[]` | 否 | 1 至 4 个排序键，按优先级排列。所有键都相等的曲目保持来源次序。不能与非空的 `sort` 同时传入。不能为空。最多 4 项。 |
| `sortKeys[].pattern` | `string` | 是 | 用于比较的 Title Formatting 表达式。不能为空。 |
| `sortKeys[].descending` | `boolean` | 否 | 此键按降序排列。默认 `false`。 |
| `limit` | `integer` | 否 | 最多返回的曲目行数上限；`total` 依然统计全部匹配数。不小于 `0`。默认 `100`。 |
| `fields` | `string[]` | 否 | 每行曲目返回的字段白名单（严格区分大小写）；省略时返回曲目所有字段；传入未知字段名以 `INVALID_PARAMS` 失败（列入 `details.unknownFields`）；无 `albumId` 的曲目即使请求了该键也会自动省略。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `tracks` | `LibraryTrackPartial[]` | 匹配的曲目按指定次序排列，默认采用媒体库次序。`index` 为曲目在结果列表中的位置。各行仅包含 `fields` 指定的字段，缺少 `albumId` 时省略该键 |
| `tracks[].handle` | `string` | 跨端点曲目唯一标识：格式为 `absolutePath`，`subsong` 非 0 时追加 `\|subsong:N` 后缀。同一首曲目在所有方法中的 handle 相同。因包含后缀故不同于普通文件路径，各路径参数接口均单独说明是否接受此标识 |
| `tracks[].path` | `string` | foobar2000 存储的路径：本地文件是 `file://`，相对 foobar2000 目录存储的路径（便携安装）是 `file-relative://`，网络流是 URL。不带子曲目后缀。 |
| `tracks[].absolutePath` | `string` | 不带子曲目后缀的原生文件系统路径；网络流与 `path` 相同。 |
| `tracks[].subsong` | `integer` | 解码器在文件内分配的子曲目标识，不一定是连续序号；整个文件和网络流都是 `0`。 |
| `tracks[].title` | `string` | 第一个 TITLE 值；没有标签时为空。 |
| `tracks[].artist` | `string` | 全部 ARTIST 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].artists` | `string[]` | 全部 ARTIST 值，按标签顺序；没有标签时为空数组。 |
| `tracks[].album` | `string` | 第一个 ALBUM 值；没有标签时为空。 |
| `tracks[].albumId` | `string` | 原始专辑名或专辑艺术家含非法 UTF-8 时提供的不透明身份标识。出现此标识时优先据此匹配专辑行，避免依赖显示名称；标准名称不包含此字段 |
| `tracks[].albumArtist` | `string` | 全部 ALBUM ARTIST 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].albumArtists` | `string[]` | 按标签顺序排列的全部 ALBUM ARTIST 值，`albumArtists.join(", ")` 等于 `albumArtist`；无标签时为空数组。`library.getAlbums` 把有 `album` 的曲目归入名为 `album`、专辑艺术家为 `albumArtists[0]` 的专辑（本数组为空时回退至 `artists[0]`，两者都空时为 `""`）；这两个值即该专辑行的 `name` 与 `albumArtist`。存在 `albumId` 时优先按其匹配，避免替换字符导致显示名冲突 |
| `tracks[].genre` | `string` | 全部 GENRE 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].genres` | `string[]` | 按标签顺序保留全部 GENRE 值，包括重复值和空字符串。没有标签时为空数组，`genres.join(", ")` 等于 `genre` |
| `tracks[].date` | `string` | 第一个 DATE 值，按标签原样，如 `2019` 或 `2019-05-01`；没有标签时为空。 |
| `tracks[].trackNumber` | `integer` | TRACKNUMBER 按整数读取；缺失或不是数字时为 `0`。 |
| `tracks[].discNumber` | `integer` | DISCNUMBER 按整数读取；缺失或不是数字时为 `0`。 |
| `tracks[].duration` | `number` | 时长，单位秒；未知时为 `0`。 |
| `tracks[].fileSize` | `integer` | 文件大小，单位字节；未知（如网络流）时为 `-1`。 |
| `tracks[].bitrate` | `integer` | 平均码率，单位 kbit/s；未知时为 `0`。 |
| `tracks[].sampleRate` | `integer` | 采样率，单位 Hz；未知时为 `0`。 |
| `tracks[].channels` | `integer` | 声道数；未知时为 `0`。 |
| `tracks[].codec` | `string` | 解码器报告的编码名，如 `FLAC`、`MP3`；未知时为空。 |
| `tracks[].rating` | `integer` | 评分（0 到 5）。优先读取 1..5 范围内的 `%rating%` 统计字段（foo_playcount）；否则回退至 RATING 标签并钳位到 0..5；两处均未提供时为 0 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `total` | `integer` | 满足查询条件的曲目总数（`limit` 截断前） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

`library.query` 和 `library.createList` 都按顺序比较各键，首个值不同的键决定两首曲目的先后。数字按自然顺序排列，升序时 2 在 10 之前。`sortKeys` 中的表达式含 NUL 或编译失败时，返回 `INVALID_PARAMS`，`details.param` 为 `sortKeys`，`details.index` 为该键从 0 开始的序号。超过 4 个键时返回 `INVALID_PARAMS`，`details.limit` 为 4。

```javascript
// 查询评分大于 3 的曲目，按添加时间排序
const result = await fb2k.invoke('library.query', {
    query: '%rating% GREATER 3',
    sort: '%added%',
    limit: 50
});

// 查询 FLAC 格式的曲目
const flacs = await fb2k.invoke('library.query', {
    query: '%codec% IS FLAC',
    limit: 200
});

// 保持专辑和碟号顺序，同一碟内按日期降序、曲号升序排列
const sortKeys = [
    { pattern: '%album%' },
    { pattern: '%discnumber%' },
    { pattern: '%date%', descending: true },
    { pattern: '%tracknumber%' }
];
const page = await fb2k.invoke('library.query', { query: 'ALL', sortKeys, limit: 50 });

// 字段投影：每行只含 absolutePath 一个键
const paths = await fb2k.invoke('library.query', {
    query: '%codec% IS FLAC',
    limit: 100000,
    fields: ['absolutePath']
});
```

## 本地副本的增量同步 {#keeping-a-local-copy}

页面可在本地（如 IndexedDB）以曲目 `handle` 为主键缓存媒体库副本，仅拉取增量变更。`handle` 与 `library.getChanges` 返回的修订号均跨进程重启持久有效。

### library.getChanges

<!-- api-schema:begin library.getChanges -->
获取当前媒体库修订号及指定修订号 `since` 之后的变化曲目，用于前端增量同步；修订版本号跨进程重启持久化保存；`epoch` 匹配且 `since` 落在有效历史范围内时返回 `changed` 与 `removed` 列表；超出范围时返回 `resync: true` 及全量 `handles` 由前端全量重建；媒体库初始载入完成后的所有变更（含 foo_playcount 等组件写入的统计数据）均会递增修订号；启动载入期间调用以 `OPERATION_PENDING` 失败（`details.reason: "libraryLoading"`）；媒体库未启用时返回 `resync: true` 且 `handles` 为空

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `epoch` | `string` | 否 | 前端副本建立时的服务周期标识符 `epoch`；省略时直接触发全量同步（`resync: true`） |
| `since` | `integer` | 否 | 前端副本当前所处的修订版本号 `revision`；省略时直接触发全量同步（`resync: true`）。不小于 `0`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `epoch` | `string` | 宿主当前的记录周期标识；宿主异常退出或重置记录时会变更，前端持有旧 epoch 必须全量重建副本 |
| `revision` | `integer` | 本次同步后最新达到的修订版本号；下次增量查询时作为 `since` 传入 |
| `resync` | `boolean` | 是否需要根据 `handles` 全量重建前端数据副本 |
| `changed` | `string[]` | 自 `since` 版本以来新增或修改且当前仍在库中的曲目 handle 列表（可调用 `library.getTracks` 获取详情）；全量同步（`resync: true`）时缺省 |
| `removed` | `string[]` | 自 `since` 版本以来从媒体库中移除的曲目 handle 列表；全量同步（`resync: true`）时缺省 |
| `handles` | `string[]` | 当前媒体库的全量曲目 handle 列表；增量同步（`resync: false`）时缺省 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### library.getTracks

<!-- api-schema:begin library.getTracks -->
按传入顺序从内存读取曲目行，不访问媒体文件。未收录的 handle 归入 `missing`，媒体库禁用时全部归入 `missing`。宿主先校验 `fields`，再检查 handle 数量。超出上限时返回 `INVALID_PARAMS`，`details.param` 为 `"handles"`，`details.limit` 为上限。曲目行在后台线程序列化。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `handles` | `string[]` | 是 | 要查询的曲目行的 `handle` 列表。最多 5000 项。 |
| `fields` | `string[]` | 否 | 每行曲目返回的字段白名单（用法同 `library.query`）。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `tracks` | `LibraryTrackPartial[]` | 查找到的曲目列表，保持与输入 `handles` 严格一致的顺序；`index` 为在当前返回列表中的位置；各行仅包含 `fields` 要求的字段 |
| `tracks[].handle` | `string` | 跨端点曲目唯一标识：格式为 `absolutePath`，`subsong` 非 0 时追加 `\|subsong:N` 后缀。同一首曲目在所有方法中的 handle 相同。因包含后缀故不同于普通文件路径，各路径参数接口均单独说明是否接受此标识 |
| `tracks[].path` | `string` | foobar2000 存储的路径：本地文件是 `file://`，相对 foobar2000 目录存储的路径（便携安装）是 `file-relative://`，网络流是 URL。不带子曲目后缀。 |
| `tracks[].absolutePath` | `string` | 不带子曲目后缀的原生文件系统路径；网络流与 `path` 相同。 |
| `tracks[].subsong` | `integer` | 解码器在文件内分配的子曲目标识，不一定是连续序号；整个文件和网络流都是 `0`。 |
| `tracks[].title` | `string` | 第一个 TITLE 值；没有标签时为空。 |
| `tracks[].artist` | `string` | 全部 ARTIST 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].artists` | `string[]` | 全部 ARTIST 值，按标签顺序；没有标签时为空数组。 |
| `tracks[].album` | `string` | 第一个 ALBUM 值；没有标签时为空。 |
| `tracks[].albumId` | `string` | 原始专辑名或专辑艺术家含非法 UTF-8 时提供的不透明身份标识。出现此标识时优先据此匹配专辑行，避免依赖显示名称；标准名称不包含此字段 |
| `tracks[].albumArtist` | `string` | 全部 ALBUM ARTIST 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].albumArtists` | `string[]` | 按标签顺序排列的全部 ALBUM ARTIST 值，`albumArtists.join(", ")` 等于 `albumArtist`；无标签时为空数组。`library.getAlbums` 把有 `album` 的曲目归入名为 `album`、专辑艺术家为 `albumArtists[0]` 的专辑（本数组为空时回退至 `artists[0]`，两者都空时为 `""`）；这两个值即该专辑行的 `name` 与 `albumArtist`。存在 `albumId` 时优先按其匹配，避免替换字符导致显示名冲突 |
| `tracks[].genre` | `string` | 全部 GENRE 值用 `", "` 连接；没有标签时为空。 |
| `tracks[].genres` | `string[]` | 按标签顺序保留全部 GENRE 值，包括重复值和空字符串。没有标签时为空数组，`genres.join(", ")` 等于 `genre` |
| `tracks[].date` | `string` | 第一个 DATE 值，按标签原样，如 `2019` 或 `2019-05-01`；没有标签时为空。 |
| `tracks[].trackNumber` | `integer` | TRACKNUMBER 按整数读取；缺失或不是数字时为 `0`。 |
| `tracks[].discNumber` | `integer` | DISCNUMBER 按整数读取；缺失或不是数字时为 `0`。 |
| `tracks[].duration` | `number` | 时长，单位秒；未知时为 `0`。 |
| `tracks[].fileSize` | `integer` | 文件大小，单位字节；未知（如网络流）时为 `-1`。 |
| `tracks[].bitrate` | `integer` | 平均码率，单位 kbit/s；未知时为 `0`。 |
| `tracks[].sampleRate` | `integer` | 采样率，单位 Hz；未知时为 `0`。 |
| `tracks[].channels` | `integer` | 声道数；未知时为 `0`。 |
| `tracks[].codec` | `string` | 解码器报告的编码名，如 `FLAC`、`MP3`；未知时为空。 |
| `tracks[].rating` | `integer` | 评分（0 到 5）。优先读取 1..5 范围内的 `%rating%` 统计字段（foo_playcount）；否则回退至 RATING 标签并钳位到 0..5；两处均未提供时为 0 |
| `tracks[].index` | `integer` | 当前上下文列表中的行索引序号 |
| `missing` | `string[]` | 未在媒体库中找到或媒体库禁用时的 handle 列表，保持输入顺序 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### 用法

下例用 `Map` 保存当前页面的副本。要在重启后继续同步，请将曲目行与对应的 `epoch`、`revision` 一起保存到 IndexedDB。

```js
const PAGE = 5000;
const FIELDS = ['handle', 'title', 'artist', 'album', 'duration'];
const rows = new Map();
/** @type {{ epoch?: string, revision?: number }} */
let mark = {};
const store = {
    getMark() { return mark; },
    setMark(epoch, revision) { mark = { epoch, revision }; },
    put(tracks) { for (const track of tracks) rows.set(track.handle, track); },
    delete(handles) { for (const handle of handles) rows.delete(handle); },
    clear() {
        rows.clear();
        mark = {};
    }
};

async function fetchRows(handles) {
    for (let i = 0; i < handles.length; i += PAGE) {
        const res = await fb2k.invoke('library.getTracks', { handles: handles.slice(i, i + PAGE), fields: FIELDS });
        if (res.success === false) throw new Error(res.error);
        await store.put(res.tracks);
        await store.delete(res.missing);
    }
}

async function rebuild(handles) {
    await store.clear();
    const seen = new Set();
    let hasMore = true;
    for (let offset = 0; hasMore; offset += PAGE) {
        const res = await fb2k.invoke('library.search', { query: 'ALL', offset, limit: PAGE, fields: FIELDS });
        if (res.success === false) throw new Error(res.error);
        await store.put(res.tracks);
        for (const track of res.tracks) seen.add(track.handle);
        hasMore = res.hasMore;
    }
    await fetchRows(handles.filter((handle) => !seen.has(handle)));
}

async function sync() {
    const { epoch, revision } = await store.getMark();
    const res = await fb2k.invoke('library.getChanges', { epoch, since: revision });
    if (res.success === false) throw new Error(res.error);
    if (res.resync) {
        await rebuild(res.handles);
    } else {
        await store.delete(res.removed);
        await fetchRows(res.changed);
    }
    await store.setMark(res.epoch, res.revision);
}

await sync();
console.log(rows.size);
```

- 冷启动时先读取本地副本渲染界面，随后调用 `sync()`。媒体库加载完成前调用会以 `OPERATION_PENDING` 失败；可先检查 `library.getStatus` 的 `initialized` 字段，或等待 `library:initialized` 事件触发。
- 运行期间，监听到任意 `library:items*` 事件后防抖调用 `sync()`。同步机制不依赖事件携带的 `handles`，即使批量变更事件被截断也不会遗漏。
- `library.getTracks` 在主线程逐个解析 handle，批量大时会阻塞界面，适合取少量变化的行。整库重建用 `library.search` 翻页。
- 翻页期间有曲目移出时，后面的行会前移，可能跳过几行，所以翻完要按 `handles` 补取没读到的行。
- 批量拉取曲目行期间产生的新变更，其修订号高于本次同步应答，会在下次 `sync()` 中再次返回；覆盖写入同一行数据幂等无害。
- foobar2000 启动加载期间会广播全量 `library:itemsAdded`，此阶段不推进修订号。关闭期间产生的离线变更将在 `library:initialized` 之后陆续分发。

不可感知的变更场景：

- 未加载本组件时产生的变更，以及在进程关闭时恢复备份配置（Profile）。恢复后修订号可能被重复使用，此时应重建本地副本。
- 宿主未感知的变更。网络共享或挂载的 WebDAV 盘通常缺少文件变更通知，须待 foobar2000 启动扫描或手动调用 `library.rescan`。
- 未正常退出时 `epoch` 变更，下次调用将直接返回 `resync: true`。

## 大批量加入播放列表 {#adding-many-tracks-to-a-playlist}

要把媒体库查询的结果放进播放列表，先用 `library.createList` 把结果存在宿主，再用 `library.addListToPlaylist` 加入。页面不必把路径传回宿主，宿主也不再逐条校验路径。不是由宿主查询得到的路径，例如用户选取或拖入的文件，仍用 `library.addToPlaylist`。

向 [`library.query`](#library-query) 和 `library.createList` 传入相同的 `query` 和 `sortKeys`。只要媒体库未变，且排序键的求值结果固定，查询返回的各行就与列表开头的曲目次序一致。省略 `indices` 可按该次序加入整份列表。只加入选中曲目或自行重排时，按所需次序将曲目在列表中的位置传给 `indices`。

```js
async function sendQuery(query, sortKeys, playlistGuid) {
    const made = await fb2k.invoke('library.createList', { query, sortKeys });
    if (made.success === false) return made;
    try {
        return await fb2k.invoke('library.addListToPlaylist', { listId: made.listId, playlistGuid });
    } finally {
        await fb2k.invoke('library.releaseList', { listId: made.listId });
    }
}
```

- 列表是创建时的快照，页面画出表格之后媒体库可能已经变化。按某个位置操作之前，例如从那里起播，先用 `library.getListTracks` 读出该位置的 handle 核对。
- 用完释放列表。每个文档至多持有 16 份列表，文档导航后全部失效，所以不要跨导航保存 `listId`；遇到 `NOT_FOUND` 时重新创建。
- 没有这几个方法的宿主以 `METHOD_NOT_FOUND` 拒绝调用，此时退回 `library.query` 加 `library.addToPlaylist`。

### 替换播放列表的内容 {#replacing-the-content-of-a-playlist}

要用新曲目替换播放列表原有的内容，给 `library.addListToPlaylist` 或 `library.addToPlaylist` 传入 `replace: true`。宿主先核对锁，再插入新曲目，最后移除原有的曲目，撤销一次即可恢复。

不要先调用 `playlist.clear` 再添加曲目：列表的锁可能允许删除而禁止添加，添加失败时原有的曲目已经清空。

2.4.0 之前的宿主不认识 `replace`，以 `INVALID_PARAMS` 拒绝调用，播放列表保持不变。此时可以调用 [`playlist.replaceAllAndPlay`](./playlist.md#playlist-replaceallandplay) 并传入 `autoPlay: false` 与 `stopFirst: false`，它只接受路径，并会激活目标列表。

## 字段投影 {#field-projection}

`library.query` 与 `library.search` 支持可选参数 `fields`，用来限定每行返回哪些曲目字段。省略 `fields` 或传 `null` 时，每行输出媒体库曲目行的全部键。

指定 `fields` 时，返回的曲目行仅包含所选字段。无法读取元数据的曲目以默认值填充非可选字段（空字符串、空数组或 `0`）；若曲目无关联专辑标识，则不包含可选字段 `albumId`。外层响应属性（如 `total`、`offset`、`hasMore`）保持不变。

**可用字段名**（精确匹配、大小写敏感）：

`index`、`handle`、`title`、`artist`、`artists`、`album`、`albumId`、`albumArtist`、`albumArtists`、`genre`、`genres`、`date`、`trackNumber`、`discNumber`、`duration`、`path`、`absolutePath`、`fileSize`、`bitrate`、`sampleRate`、`channels`、`codec`、`subsong`、`rating`

> `artist` / `albumArtist` / `genre` / `composer`（仅指该 API 实际返回的字段）的多值标签按 `, ` 原序拼接，不去重。

> `artists`、`albumArtists` 和 `genres` 可与各自的拼接字符串分开请求。例如，`fields: ["genres"]` 只返回流派数组，同时请求 `genre` 时，`genres.join(", ")` 等于 `genre`。缺少对应标签或无法读取元数据时，请求的数组为 `[]`。

重复字段名会去重。`rating` 仅在被请求（或省略 `fields`）时才计算——不请求 `rating` 的投影查询因此省下大部分开销。

**校验**一律 **resolve**，不会 reject Promise。列表外的名字得到：

```javascript
const bad = await fb2k.invoke('library.query', {
    query: 'artist HAS beatles',
    fields: ['absolutepath', 'Rating']   // 大小写不符
});
// {
//   success: false,
//   error: 'fields contains unknown field names',
//   code: 'INVALID_PARAMS',
//   details: { unknownFields: ['absolutepath', 'Rating'] }
// }
```

不是数组、空数组或含非字符串元素，与其他格式不对的参数一样以 `INVALID_PARAMS` 失败，不带 `details`。

**使用建议**

| 场景 | 建议的 `fields` |
| --- | --- |
| 过滤数万命中，只要路径 | `['absolutePath']` |
| 搜索结果要在界面上展示（数百行、要全部列） | 省略 `fields` |
| 过滤 + 按专辑统计 | `['absolutePath', 'album']` |

以 8 万行结果集实测：单字段投影使 wire 载荷从 45.1MB 降到 8.4MB，页面侧 `JSON.parse` 从 147ms 降到 37ms。

### 大结果集

**宿主主线程被占用的时长与响应体量成正比。** 成本不在产生这些行——那是在 worker 线程上做的——而在把成品响应交给页面，实测每 MiB 15–27ms。因此控制单次调用返回多少字节是唯一有效手段，有两个：

| 手段 | 做法 | 效果 |
| --- | --- | --- |
| 投影 | `fields: [...]` | 全字段降到 `['absolutePath']` 后载荷约缩到 1/4.6（8 万行时 44.3 → 9.6 MiB） |
| 分页 | `offset` / `limit` | 占用只与该页行数成正比，可压到任意目标以下 |

**受支持的访问模式**：分页、投影任一或并用后，每次调用约 ≤2 万行，此时单次调用的主线程占用低于 100ms。若数据规模超过此范围，请采用分页获取，避免单次全量查询。

::: warning 32 位（x86）宿主须规避大结果集
32 位进程的用户态地址空间约 2–4 GB，而一次全库全字段响应在解析期间会同时以多种形态驻留（宿主侧 UTF-8 串、宽串、渲染进程侧物化值）。估算的瞬时峰值：

| 行数 | 全字段 | 投影到 `['absolutePath']` |
| ---: | ---: | ---: |
| 80,000 | ≈ 178 MB | ≈ 39 MB |
| 165,306 | ≈ 367 MB | ≈ 80 MB |

这些数值本身未必致命，但它们叠加在宿主既有占用之上。在 32 位宿主上，查询可能命中上万行时请投影或分页，**不要**对全库发全字段请求。64 位宿主没有这个地址空间限制，但上面的主线程占用同样存在。

峰值是按解析模型推算的上界，不是实测工作集——请当作使用指引，而不是预算。
:::

## 媒体库操作

### library.addListToPlaylist

<!-- api-schema:begin library.addListToPlaylist -->
实验性 API，后续版本可能发生变化。

把 `library.createList` 创建的列表中的曲目追加到播放列表。目标列表、锁检查与撤销点的规则同 `library.addToPlaylist`。加入时不再核对曲目是否仍在媒体库中。`indices` 中有序号超出列表范围时，以 `INVALID_PARAMS` 失败，`details.param` 为 `indices`，不加入任何曲目。`listId` 的失败方式同 `library.getListTracks`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `listId` | `string` | 是 | `library.createList` 返回的列表标识 |
| `indices` | `integer[]` | 否 | 要加入的曲目在列表中的位置，按此次序加入，可以重复；省略时按列表次序加入全部曲目。不能为空。每一项不小于 `0`。 |
| `playlist` | `integer` | 否 | 目标播放列表的索引，规则同 `library.addToPlaylist`；省略时为活动播放列表。不小于 `0`。 |
| `playlistGuid` | `string` | 否 | 播放列表的持久唯一标识（带花括号 GUID，大小写均可）。用于替代易变序号。与序号互斥，同时传入或格式非法以 `INVALID_PARAMS` 失败。列表不存在时以 `NOT_FOUND` 失败，不回退至其他列表。格式非法或列表不存在时，错误详情均带回 `details.playlistGuid`。 |
| `clearSelection` | `boolean` | 否 | 插入后清除播放列表原有的选区。默认 `false`。 |
| `selectInserted` | `boolean` | 否 | 选中新插入的行。默认 `false`。 |
| `focusInserted` | `boolean` | 否 | 把焦点移到第一条新插入的行，不激活播放列表，也不开始播放。默认 `false`。 |
| `replace` | `boolean` | 否 | 移除播放列表原有的曲目，规则同 `library.addToPlaylist`。列表为空时播放列表被清空。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `added` | `integer` | 加入播放列表的曲目数；列表为空时为 0 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

`indices` 的取法见[大批量加入播放列表](#adding-many-tracks-to-a-playlist)。

### library.addToPlaylist

<!-- api-schema:begin library.addToPlaylist -->
按文件路径将曲目追加至指定播放列表；路径无需存在于媒体库中，不存在的文件亦照常添加；目标播放列表拦下添加曲目（见 `playlist.getLockInfo`）或其锁拒绝这次改动时以 `LOCKED` 失败，不添加任何曲目

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `paths` | `string[]` | 是 | 待追加的文件路径列表，按传入顺序依次添加；可附加 `\|subsong:N` 后缀指定子曲目。不能为空。 |
| `playlist` | `integer` | 否 | 目标播放列表的索引序号；省略时默认操作活动播放列表；越界索引以 `INVALID_INDEX` 失败，缺省且无活动列表时以 `NO_ACTIVE_ITEM` 失败。不小于 `0`。 |
| `playlistGuid` | `string` | 否 | 播放列表的持久唯一标识（带花括号 GUID，大小写均可）。用于替代易变序号。与序号互斥，同时传入或格式非法以 `INVALID_PARAMS` 失败。列表不存在时以 `NOT_FOUND` 失败，不回退至其他列表。格式非法或列表不存在时，错误详情均带回 `details.playlistGuid`。 |
| `clearSelection` | `boolean` | 否 | 插入后清除播放列表原有的选区。默认 `false`。 |
| `selectInserted` | `boolean` | 否 | 选中新插入的行。默认 `false`。 |
| `focusInserted` | `boolean` | 否 | 把焦点移到第一条新插入的行，不激活播放列表，也不开始播放。默认 `false`。 |
| `replace` | `boolean` | 否 | 插入新曲目后移除播放列表原有的曲目，两步共用一个撤销点。锁须同时允许添加与删除，否则在任何改动之前以 `LOCKED` 失败。插入失败时原有曲目保留。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `added` | `integer` | 成功追加到播放列表的曲目总数 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('library.search', { query: 'artist HAS Beatles' });
if (res.success === false) throw new Error(res.error);
const { tracks } = res;
const paths = tracks.map(t => t.path);
await fb2k.invoke('library.addToPlaylist', { paths, playlist: 0 });
```

### library.releaseList

<!-- api-schema:begin library.releaseList -->
实验性 API，后续版本可能发生变化。

释放 `library.createList` 创建的列表。调用方文档不持有该 `listId` 时同样成功，不产生任何效果

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `listId` | `string` | 是 | `library.createList` 返回的列表标识 |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

何时释放列表，见[大批量加入播放列表](#adding-many-tracks-to-a-playlist)。

### library.rescan

<!-- api-schema:begin library.rescan -->
调用 `library_manager::rescan()` 请求 foobar2000 重新扫描媒体库文件夹（foobar2000 SDK 已将该接口标为废弃且不建议调用，媒体库本身会自动监视跟踪文件变更）

无参数。

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
await fb2k.invoke('library.rescan');
```

### library.refresh

<!-- api-schema:begin library.refresh -->
同 `library.rescan`

无参数。

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

## 缓存控制

> 自动失效: 媒体库变化时缓存自动失效（通过 `library_callback_v2` 监听）。

### library.invalidateCache

<!-- api-schema:begin library.invalidateCache -->
丢弃宿主缓存的媒体库查询结果与目录树索引；后续调用对应端点时按需重建，媒体库内容变更时亦会自动清空

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `timestamp` | `integer` | 缓存被清空丢弃的时间戳（自 Unix 纪元起的毫秒数） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
await fb2k.invoke('library.invalidateCache');
const albums = await fb2k.invoke('library.getAlbums', { useCache: true });
```

### library.getCacheStats

<!-- api-schema:begin library.getCacheStats -->
获取宿主媒体库缓存与目录树索引的运行计数，供状态诊断使用

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `valid` | `boolean` | 自上次清空缓存以来是否存在有效的媒体库缓存结果 |
| `lastModified` | `integer` | 上次清理或丢弃缓存的时间戳（自 Unix 纪元起的毫秒数） |
| `albumsCacheEntries` | `integer` | 缓存的 `library.getAlbums` 列表数量（按不同 `query`、`sort`、`includeCover` 组合分别缓存） |
| `tracksCached` | `boolean` | 是否已缓存全量 `library.getAll` 结果 |
| `artistsCached` | `boolean` | 是否已缓存 `library.getArtists` 全库扫描结果 |
| `genresCached` | `boolean` | 是否缓存流派列表；固定为 `false`（流派不缓存） |
| `statsCached` | `boolean` | 是否已缓存 `library.getStatus` 查询结果 |
| `coversCached` | `integer` | 缓存的封面数量；固定为 `0`（封面不缓存） |
| `coverCacheBytes` | `integer` | 缓存的封面数量；固定为 `0`（封面不缓存） |
| `coverCacheMB` | `number` | 缓存的封面数量；固定为 `0`（封面不缓存） |
| `cacheHits` | `integer` | 宿主启动以来命中内存缓存的查询总次数 |
| `cacheMisses` | `integer` | 宿主启动以来未命中内存缓存的查询总次数 |
| `treeIndexValid` | `boolean` | 目录树索引是否已构建有效 |
| `rootsCached` | `integer` | 目录树索引中的根目录数量；未构建时为 `0` |
| `treeIndexedTracks` | `integer` | 目录树索引上次构建时归入的曲目总数 |
| `treeSkippedTracks` | `integer` | 目录树索引上次构建时跳过的曲目总数 |
| `treeLastBuilt` | `integer` | 目录树索引上次构建的时间戳（自 Unix 纪元起的毫秒数）；未构建时为 `0` |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

## 其他公开 API


### library.getFieldValues

<!-- api-schema:begin library.getFieldValues -->
获取指定标签在全媒体库中的所有不同取值及其曲目数，按出现频次降序排列；媒体库未启用时以 `LIBRARY_DISABLED` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `field` | `string` | 是 | 目标元数据标签名称（如 `genre`）。不能为空。 |
| `separator` | `string` | 否 | 拆分多值标签的分隔符；依此字符串拆分为多个独立取值并去除各段前后空白，为空字符串时不拆分按整值统计。默认 `""`。 |
| `limit` | `integer` | 否 | 最多返回的取值数量上限。不小于 `0`。默认 `5000`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `values` | `LibraryValueCount[]` | 标签取值列表，按包含曲目数降序排列 |
| `values[].name` | `string` | 标签取值内容 |
| `values[].trackCount` | `integer` | 带有该取值的曲目总数 |
| `total` | `integer` | 截断前匹配到的不同取值总数 |
| `field` | `string` | 请求传入的原样标签名称 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```js
// 最小调用：只传必填的 field
const res = await fb2k.invoke('library.getFieldValues', { field: 'genre' });
if (res.success === false) throw new Error(res.error);
const { values } = res;

// 多值字段可用 separator 拆分，并限制返回条数
const res2 = await fb2k.invoke('library.getFieldValues', {
    field: 'artist',
    separator: ';',
    limit: 50
});
if (res2.success === false) throw new Error(res2.error);
const { values: artists } = res2;
```

## 使用说明

- `asyncResult` 默认是 `false`。完整媒体库请求启用该项后，立即返回 `{ pending, requestId }`；完成后的 `{ requestId, tracks, items, total, offset, limit, fromCache }` 会通过 `library:getAllResult` 发送给发起调用的 WebView。
- `library.getRoots` 和 `library.browseTree` 是类型化的媒体库导航 API。`library.browseDirectory` 是旧的路径前缀投影视图，不代表真实根目录集合。
- `library.getAlbums` 仅在 `includeCover` 启用且存在封面时添加 `coverDataUrl`。该字段是 `data:image/...` URL，而不是 `fb2k://` URL。
- `library.search` 和 `library.query` 使用 foobar2000 查询语法，底层实现使用 `search_filter_v2`；客户端不应自行解析语法，并应处理表达式非法时 handler 返回的错误。
- `library.getStatus` 与 `library.getCount` 在宿主端轻量枚举，不物化全量句柄列表。底层变更通知触发时，宿主将先清除内部查询缓存，再向各 WebView 广播事件。`library:itemsModified` 事件中，由于文件物理路径未变，目录树索引（`library.getRoots` 与 `library.browseTree` 所用）保持有效；携带 `fromHook: true` 的通知仅清除缓存的全库列表。各事件载荷通过 `handles` 数组返回变动的曲目列表；若发生截断（`truncated: true`），则省略具体句柄列表。

## 事件（Library）

四个事件均广播到每个 WebView。

| 事件 | 描述 | Payload |
| --- | --- | --- |
| `library:itemsAdded` | 媒体库新增曲目 | `{ count, handles, truncated, timestamp }` |
| `library:itemsRemoved` | 媒体库删除曲目 | `{ count, handles, truncated, timestamp }` |
| `library:itemsModified` | 媒体库曲目元数据变化 | `{ count, handles, truncated, fromHook, timestamp }` |
| `library:initialized` | 媒体库初始化完成 | `{ timestamp }` |

```javascript
fb2k.on('library:itemsAdded', async (data) => {
    console.log(`新增 ${data.count} 首曲目`);
    // 缓存已自动失效，重新加载数据
    await fb2k.invoke('library.getStats');
});
```
