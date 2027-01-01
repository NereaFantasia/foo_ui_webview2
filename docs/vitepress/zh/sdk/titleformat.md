# fb.titleformat 标题格式化

`fb.titleformat` 对一首或多首曲目求值 foobar2000 的 Title Formatting 表达式，并通过 `getBuiltinFields()` 列出常用字段。

## eval(pattern, path?)

签名：`fb.titleformat.eval(pattern: string, path?: string): Promise<TitleformatEvalResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| pattern | string | 是 | Title Formatting 表达式，如 `%artist% - %title%` |
| path | string | 否 | 曲目路径；带 `\|subsong:N` 后缀时选子曲目。省略时对正在播放的曲目求值 |

对单首曲目求值单个表达式，返回 `{ path, pattern, result, infoAvailable }`，`result` 是格式化后的文本。不传 `path` 时对正在播放的曲目求值，见下文「对正在播放的曲目求值」。表达式无效时以 `INVALID_PARAMS` 失败，无法创建曲目句柄时以 `INVALID_PATH` 失败。

```javascript
const r = await fb.titleformat.eval('%artist% - %title%', 'E:\\Music\\song.flac');
if (r.success === false) throw new Error(r.error);
console.log(r.result); // 'Artist - Title'
```

## evalBatch(pattern, paths)

签名：`fb.titleformat.evalBatch(pattern: string, paths: string[] | TitleformatListPage): Promise<TitleformatEvalBatchResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| pattern | string | 是 | 对每首曲目应用的 Title Formatting 表达式 |
| paths | string[] \| TitleformatListPage | 是 | 曲目路径数组（可加 `\|subsong:N` 后缀指定子曲目）或[列表分页参数](#按列表分页求值) |

宿主只编译一次表达式。返回值包含 `pattern`、`total`、`successCount`、`errorCount` 和按曲目顺序排列的 `results`。每行含 `path` 和 `success`，成功时另有 `result` 和 `infoAvailable`，失败时另有 `error`。表达式无效时整次调用以 `INVALID_PARAMS` 失败。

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

签名：`fb.titleformat.evalFields(path: string, fields: TitleformatFieldMap): Promise<TitleformatEvalFieldsResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| path | string | 是 | 曲目路径；带 `\|subsong:N` 后缀时选子曲目 |
| fields | Record<string, string> | 是 | 输出键到 Title Formatting 表达式的映射 |

对单首曲目一次求值多个具名表达式。`fields` 的每个键都作为响应的顶层字段返回，值是格式化后的文本，与 `path`、`infoAvailable` 并列；没有嵌套的 `values` 对象。哪些键名不要用，见下文「这个标志覆盖不到什么」。无法创建曲目句柄时以 `INVALID_PATH` 失败。

```javascript
const tags = await fb.titleformat.evalFields('E:\\Music\\song.flac', {
	artist: '%artist%',
	year: '$year(%date%)',
});
if (tags.success === false) throw new Error(tags.error);
console.log(tags.artist, tags.year);
```

## evalFieldsBatch(paths, fields)

签名：`fb.titleformat.evalFieldsBatch(paths: string[] | TitleformatListPage, fields: TitleformatFieldMap): Promise<TitleformatEvalFieldsBatchResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| paths | string[] \| TitleformatListPage | 是 | 曲目路径数组或[列表分页参数](#按列表分页求值) |
| fields | Record<string, string> | 是 | 输出键到 Title Formatting 表达式的映射 |

宿主将各表达式合并编译，返回汇总计数和每首曲目的结果。每行含 `path` 和 `success`，成功时另有各具名字段和 `infoAvailable`，失败时另有 `error`。合并后的表达式编译失败时，整次调用以 `INVALID_PARAMS` 失败。`fields` 为空时，宿主校验曲目来源后返回零行。

```javascript
const result = await fb.titleformat.evalFieldsBatch(
	['E:\\Music\\one.flac', 'E:\\Music\\two.flac'],
	{ artist: '%artist%', title: '%title%' }
);
```

## 按列表分页求值

两个批量方法都可以在路径数组的位置传入 `{ listId, offset, limit }`。[`fb.library.createList()`](./library.md#createlist-query-sort) 返回列表标识和曲目总数，批量求值返回的 `total` 只计当前页。`offset` 是起始位置，默认值为 0。`limit` 是每页行数上限，可取 0 到 5000，默认值为 100。上限为 0 或起始位置达到或超过列表长度时返回空页。

每行的 `path` 为存储路径，子曲目序号非零时附加 `|subsong:N`。只有创建列表的文档可以使用它。列表已释放、页面已导航或列表属于其他文档时，调用返回 `NOT_FOUND`，`details.param` 为 `listId`。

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

签名：`fb.titleformat.getBuiltinFields(): Promise<TitleformatGetBuiltinFieldsResponse>`

返回 `fields`：易读名称到 Title Formatting 表达式的映射，如 `year` → `$year(%date%)`、`displayTitle` → `$if(%title%,%title%,%filename%)`。这是一份固定的常用字段表，不是 foobar2000 认识的全部字段。播放次数、评分和播放日期这几项需要 foo_playcount 组件。

```javascript
const builtin = await fb.titleformat.getBuiltinFields();
if (builtin.success === false) throw new Error(builtin.error);
const year = await fb.titleformat.eval(builtin.fields.year, 'E:\\Music\\song.flac');
```

## 对正在播放的曲目求值

`eval()` 不给路径（或给空串）时，经 foobar2000 的播放格式化器对正在播放的曲目求值。`%playback_time%`、`%isplaying%`、网络流的动态标题等字段也会填上，按路径求值时它们是空的。此时应答里的 `path` 是正在播放曲目的路径；没有曲目在播放时返回 `success: false` 与 `code: 'NO_ACTIVE_ITEM'`。另外三个方法须明确指定曲目来源。

```javascript
const now = await fb.titleformat.eval('%artist% - %title% [%playback_time%]');
if (now.success) {
	console.log(now.result);
}
```

## Info 可用性信号

按列表求值时，宿主在工作线程上只使用缓存的曲目信息。缓存信息缺失或不完整时，`infoAvailable` 为 `false`。按路径求值时，宿主在后台补读缓存缺失或不完整的本地文件，跳过不可达的网络共享。读取失败时仍可用缓存或浏览信息求值，两者均无时使用占位信息。

| 取值 | 含义 |
| --- | --- |
| `true` | 按路径求值时，有文件信息或浏览信息，可能不完整。按列表求值时，缓存信息完整。对正在播放的曲目直接求值成功时恒为 `true` |
| `false` | 宿主未取得完整的曲目信息，`%bitrate%`、`%codec%` 等标签类取值可能不可靠 |
| 缺省 | 该字段未被写入。具体情形逐方法不同 —— 见下方「什么时候没有这个字段」 |

```javascript
const one = await fb.titleformat.eval('%bitrate%', 'E:\\Music\\one.flac');
if (one.success === false) throw new Error(one.error);
if (one.infoAvailable === false) {
	// 文件读不了，或是没有缓存的远程路径 —— 此时应显示「未知」而不是空值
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

### 什么时候没有这个字段

两个单曲方法与两个批量方法的行为不同，不要假设「缺字段」在各处含义一致。

- `eval()` 与 `evalFields()`：所有失败信封（`success: false`）都不带该字段。`evalFields()` **另外**在 `success: true` 的信封里也可能不带 —— 当 `fields` 为空、或合并脚本编译失败时，因为根本没有求值发生。
- `evalBatch()` 与 `evalFieldsBatch()`：只有 `success: false` 的条目不带，成功条目必然带。这两个方法**绝不会**返回「成功但没有该字段」的条目 —— 模式编译失败时整个调用以顶层 `success: false` 失败、连 `results` 都没有。`evalFieldsBatch()` 还多一种情形：`fields` 为空时返回 `results: []`，根本没有条目可以携带该字段。（`evalBatch()` 收的是单个 `pattern`、没有 `fields` 参数，所以第二种情形对它不成立。）

### 这个标志覆盖不到什么

`evalFields()` 与 `evalFieldsBatch()` 会把所有请求的模式合并成一个脚本、一次求值，所以一个布尔值覆盖整条记录，无法区分「`%bitrate%` 不可信」和「`%rating%` 可信」。

foo_playcount 虚拟字段 —— `%rating%`、`%play_count%`、`%added%`、`%first_played%`、`%last_played%` —— 由 display-field provider 解析，不来自曲目自身标签，因此该标志为 `false` 时它们依然有效。`infoAvailable: false` 只能读作「标签类字段不可信」，绝不能读作「整条记录都是错的」。

`fields` 的键不要取名 `success`、`path` 或 `infoAvailable`：响应里的同名字段优先，这样的键会被丢弃。取名 `error` 或 `code` 的键会保留，所以判断是否失败要看 `success`，不要看 `error`。
