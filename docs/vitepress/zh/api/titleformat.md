# Titleformat API

对单首曲目、路径数组或宿主列表中的一页曲目求值 Title Formatting 表达式。

## 单文件求值

### titleformat.eval

<!-- api-schema:begin titleformat.eval -->
对单首曲目求值指定 Titleformat 表达式（省略路径时默认针对正在播放的曲目求值）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 否 | 待求值的曲目路径（支持 \|subsong:N 后缀指定子曲目；省略时针对正在播放的曲目求值并填充 %playback_time% 与流媒体标题等动态字段，若当前未处于播放状态则以 NO_ACTIVE_ITEM 失败）。不能为空。 |
| `pattern` | `string` | 是 | Titleformat 格式化表达式（例如 %artist% - %title%）。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `path` | `string` | 实际参与求值的曲目路径（请求未传入路径时为当前播放曲目的路径） |
| `pattern` | `string` | 实际求值的 Titleformat 表达式 |
| `result` | `string` | 表达式格式化后的输出文本 |
| `infoAvailable` | `boolean` | 曲目元数据是否可用（为 false 表示宿主无法读取曲目信息，如无缓存的网络流或不可读文件，此时基于标签的输出不可信；未载入过 foobar2000 的本地文件会从磁盘直接读取并返回 true；该标志不涵盖 foo_playcount 维护的 %rating% 等统计字段） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const r = await fb2k.invoke('titleformat.eval', {
    path: 'C:\\Music\\song.flac',
    pattern: '%artist% - %title%'
});
if (r.success === false) throw new Error(r.error);
console.log(r.result);
```

### titleformat.evalFields

<!-- api-schema:begin titleformat.evalFields -->
对单首曲目单次求值多个具名 Titleformat 表达式（各表达式合并为单一脚本编译；若编译失败调用仍返回成功，但结果中不包含字段键与 infoAvailable，行为与 titleformat.evalFieldsBatch 报错 INVALID_PARAMS 不同）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 是 | 待求值的曲目路径（支持 \|subsong:N 后缀指定子曲目）。不能为空。 |
| `fields` | `Record<string, string>` | 是 | 各输出字段对应的 Titleformat 表达式，例如 `{ "year": "$year(%date%)" }`。空表达式对应的字段值为空字符串 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `path` | `string` | 实际参与求值的曲目路径 |
| `infoAvailable` | `boolean` | 曲目元数据是否可用（取值条件同 titleformat.eval，为 false 表示基于标签的输出不可信；单次请求内所有字段共享该标志；fields 为空时不提供） |
| `[每个键]` | `string` | fields 映射中各字段格式化求值后的文本（键名为 success、path 或 infoAvailable 时将被丢弃以避免覆盖顶层同名结果字段；error 或 code 键名将被保留，调用成功与否以顶层 success 为准） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

内部合并为单次 `format_title()` 调用，执行效率高于多次独立的 `eval` 请求。

```javascript
const r = await fb2k.invoke('titleformat.evalFields', {
    path: track.absolutePath,
    fields: {
        artist: '%artist%',
        album: '%album%',
        year: '$year(%date%)'
    }
});
```

## 批量求值

### titleformat.evalBatch

<!-- api-schema:begin titleformat.evalBatch -->
只编译一次表达式，逐曲求值。`paths` 和 `list` 必须且只能传入一个

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `paths` | `string[]` | 否 | 待求值的曲目路径列表（支持 \|subsong:N 后缀指定子曲目） |
| `list` | `TitleformatListPage` | 否 | 按宿主列表分页求值，只使用缓存的曲目信息 |
| `list.listId` | `string` | 是 | `library.createList` 返回的列表标识。列表已失效或属于其他文档时返回 `NOT_FOUND`，`details.param` 为 `listId` |
| `list.offset` | `integer` | 否 | 跳过的曲目数。起点达到或超过列表长度时返回空页。不小于 `0`。默认 `0`。 |
| `list.limit` | `integer` | 否 | 本页最多返回的行数。传入 0 时返回空页。取值 `0` 到 `5000`（含端点）。默认 `100`。 |
| `pattern` | `string` | 是 | 应用于每首曲目的 Titleformat 表达式。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `pattern` | `string` | 实际求值的 Titleformat 表达式 |
| `total` | `integer` | 返回的行数，包含失败的行。按列表求值时只计当前页 |
| `successCount` | `integer` | 成功完成格式化求值的条目数 |
| `errorCount` | `integer` | 格式化求值失败的条目数 |
| `results` | `EvalBatchRow[]` | 结果按路径或列表顺序排列。当前页第 `i` 行对应列表位置 `offset + i` |
| `results[].path` | `string` | 传入的路径。按列表求值时返回存储路径，子曲目序号非零时附加 `\|subsong:N` |
| `results[].success` | `boolean` | 当前行是否成功完成求值 |
| `results[].result` | `string` | 格式化后的输出文本（仅在 success 为 true 时提供） |
| `results[].infoAvailable` | `boolean` | 成功时提供。按路径求值时含义同 `titleformat.eval`。按列表求值时，缓存信息缺失或不完整则为 `false` |
| `results[].error` | `string` | 当前行求值失败的具体错误信息（仅在 success 为 false 时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

响应示例：

```json
{
    "success": true,
    "pattern": "%artist%",
    "total": 100,
    "successCount": 98,
    "errorCount": 2,
    "results": [
        { "path": "...", "success": true, "result": "Artist" }
    ]
}
```

### titleformat.evalFieldsBatch

<!-- api-schema:begin titleformat.evalFieldsBatch -->
将各具名表达式合并编译一次，逐曲求值。`paths` 和 `list` 必须且只能传入一个。`fields` 为空时，宿主校验曲目来源后返回零行

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `paths` | `string[]` | 否 | 待求值的曲目路径列表（支持 \|subsong:N 后缀指定子曲目） |
| `list` | `TitleformatListPage` | 否 | 按宿主列表分页求值，只使用缓存的曲目信息 |
| `list.listId` | `string` | 是 | `library.createList` 返回的列表标识。列表已失效或属于其他文档时返回 `NOT_FOUND`，`details.param` 为 `listId` |
| `list.offset` | `integer` | 否 | 跳过的曲目数。起点达到或超过列表长度时返回空页。不小于 `0`。默认 `0`。 |
| `list.limit` | `integer` | 否 | 本页最多返回的行数。传入 0 时返回空页。取值 `0` 到 `5000`（含端点）。默认 `100`。 |
| `fields` | `Record<string, string>` | 是 | 各输出字段对应的 Titleformat 表达式。空表达式对应的字段值为空字符串 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `total` | `integer` | 返回的行数，包含失败的行。按列表求值时只计当前页 |
| `successCount` | `integer` | 成功完成格式化求值的条目数 |
| `errorCount` | `integer` | 格式化求值失败的条目数 |
| `results` | `(EvalFieldsBatchRow & Record<string, string>)[]` | 结果按路径或列表顺序排列。当前页第 `i` 行对应列表位置 `offset + i` |
| `results[].path` | `string` | 传入的路径。按列表求值时返回存储路径，子曲目序号非零时附加 `\|subsong:N` |
| `results[].success` | `boolean` | 当前行是否成功完成求值 |
| `results[].infoAvailable` | `boolean` | 成功时提供。按路径求值时含义同 `titleformat.evalFields`。按列表求值时，缓存信息缺失或不完整则为 `false` |
| `results[].error` | `string` | 当前行求值失败的具体错误信息（仅在 success 为 false 时提供） |
| `results[].[每个键]` | `string` | fields 映射中各字段格式化求值后的文本（键名为 path、success 或 infoAvailable 时将被丢弃以避免覆盖当前行同名属性；error 键名将被保留，当前行成功与否以行内 success 为准） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

宿主将所有字段合并为一个表达式，每首曲目只求值一次。

响应示例：

```json
{
    "success": true,
    "total": 100,
    "successCount": 100,
    "errorCount": 0,
    "results": [
        { "path": "...", "success": true, "artist": "...", "album": "..." }
    ]
}
```

## 参考

### titleformat.getBuiltinFields

<!-- api-schema:begin titleformat.getBuiltinFields -->
获取常用 Titleformat 字段表达式字典（以易读字段名为键）

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `fields` | `Record<string, string>` | 常用字段名到对应 Titleformat 表达式的映射字典（例如 "year": "$year(%date%)"；播放统计相关字段依赖 foo_playcount 组件） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

响应示例：

```json
{
    "success": true,
    "fields": {
        "artist": "%artist%",
        "album": "%album%",
        "title": "%title%",
        "duration": "%length%",
        "playCount": "%play_count%",
        "rating": "%rating%",
        "added": "%added%"
    }
}
```

::: tip 表达式编译缓存
完整字段列表包含标准标签、技术信息、文件信息、foo_playcount 字段和常用组合模式。
:::

## 按列表分页求值

两个批量方法都可以通过 `list` 指定 [`library.createList`](./library.md#library-createlist) 创建的列表。循环以创建列表时返回的 `total` 为准，批量求值返回的 `total` 只计当前页。宿主在工作线程上求值，不打开媒体文件。

```javascript
const libraryList = await fb2k.invoke('library.createList', { query: 'ALL' });
if (libraryList.success === false) throw new Error(libraryList.error);
const { listId, total } = libraryList;
try {
    const limit = 5000;
    for (let offset = 0; offset < total; offset += limit) {
        const page = await fb2k.invoke('titleformat.evalBatch', {
            list: { listId, offset, limit },
            pattern: '%artist% - %title%'
        });
        if (page.success === false) throw new Error(page.error);
        for (const row of page.results) {
            console.log(row.path, row.success ? row.result : row.error);
        }
    }
} finally {
    await fb2k.invoke('library.releaseList', { listId });
}
```

## 求值语义

- 参数在 handler 执行前校验：必填字符串缺失或为空、类型不符、传入未声明的参数键时，均返回 `success: false` 与 `code: "INVALID_PARAMS"`。
- `titleformat.eval` 要求非空 `pattern`；未指定 `path` 时求值当前正在播放曲目，若当前无播放曲目则返回 `NO_ACTIVE_ITEM`；表达式语法错误或文件无法访问时返回带 `error` 的 `success: false`。
- 两个批量方法同时传入 `paths` 和 `list`、两者都不传或分页参数越界时，均返回 `INVALID_PARAMS`。`paths` 可以是空数组。单曲求值失败时，错误记在对应行的 `error` 中，失败行计入 `errorCount`。
- `titleformat.evalFields` 与 `titleformat.evalFieldsBatch` 要求对象 `fields`，其值须为表达式字符串，每个键映射为响应中的同名属性；出现非字符串值时整体返回 `INVALID_PARAMS`。
- `titleformat.getBuiltinFields` 为运行时生成的便捷参考映射表，播放统计等部分字段依赖可选的 foo_playcount 组件。
