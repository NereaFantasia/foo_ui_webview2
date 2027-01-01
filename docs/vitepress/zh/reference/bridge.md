# Bridge 协议

插件通过 WebView2 的 `window.chrome.webview.postMessage` 与 C++ 层通信，上层封装为 `window.fb2k` 对象。

## Bridge 对象

插件会自动注入 `window.fb2k` 对象，形状如下：

```ts
interface Fb2k {
    // 调用 API
    invoke(method: string, params?: object): Promise<any>;

    // 监听事件；返回一个函数，调用它即移除这个回调
    on(event: string, callback: (data: any) => void): () => void;

    // 移除传给 on() 的回调
    off(event: string, callback: (data: any) => void): void;
}
```

名字以 `_` 开头的成员是内部实现，勿直接使用。

## 请求格式

```json
{
    "type": "invoke",
    "id": 1,
    "method": "playback.play",
    "params": {}
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | string | `invoke` |
| `id` | number | 自增请求 ID，用于匹配对应响应 |
| `method` | string | API 方法全名（格式为 `namespace.action`） |
| `params` | object | 请求参数对象 |

## 响应格式

### 成功响应

```json
{
    "type": "response",
    "id": 1,
    "result": { "success": true }
}
```

handler 自己报告的失败同样放在 `result` 里，`fb2k.invoke()` 照常 resolve：

```json
{
    "type": "response",
    "id": 2,
    "result": {
        "success": false,
        "error": "Invalid playlist index",
        "code": "INVALID_INDEX"
    }
}
```

### 错误响应

宿主直接拒绝请求时（缺少 `method`、方法不存在、handler 抛出异常），响应里没有 `result`，而是 `error` 与 `code`：

```json
{
    "type": "response",
    "id": 3,
    "error": "Method not found: foo.bar",
    "code": "METHOD_NOT_FOUND"
}
```

此时 `fb2k.invoke()` 以 `Error` reject，`message` 是 `error`，`code` 属性是 `code`。错误码见[错误处理参考](./errors.md)。

## 事件格式

```json
{
    "type": "event",
    "event": "playback:trackChanged",
    "data": {
        "title": "Song Name",
        "artist": "Artist Name",
        "album": "Album Name",
        "duration": 180.5
    }
}
```

## 操作结果 {#operation-results}

展开播放列表文件、异步复制文件、后台探测标签、解析拖入内容等操作均有回执和完成事件。拖放解析的完成事件可能先于回执到达。回执和完成事件带有相同的操作 ID（`operationId`，拖放复制为 `copyId`）。

- **回执不是结果。** 回执里的 `status: 'pending'` 表示最终结果尚未确定。`playlist.addPathsAsync` 此时可能已加入部分曲目。
- **如何结束。** `playlist:addComplete` 看 `status`（`completed`、`partial`、`cancelled` 或 `failed`），`success` 恒为 `true`。取消时保留已加入的曲目。拖放解析成功时为 `ready`，拖放复制的结果还可能是 `unknown`。
- **先订阅。** `playlist:addComplete` 可能紧随回执到达。先订阅再调用，并暂存尚未匹配操作 ID 的事件。

```javascript
async function addPathsAndWait(paths) {
    const early = new Map();
    let waiter = null;
    const off = fb2k.on('playlist:addComplete', (event) => {
        if (waiter?.id === event.operationId) waiter.resolve(event);
        else early.set(event.operationId, event);
    });
    try {
        const receipt = await fb2k.invoke('playlist.addPathsAsync', { paths });
        if (!receipt.success) return receipt;
        return early.get(receipt.operationId)
            ?? await new Promise((resolve) => { waiter = { id: receipt.operationId, resolve }; });
    } finally {
        off();
    }
}
```

- **错过的事件。** `dnd.getResolveState` 和 `dnd.getCopyState` 只能在发起操作的文档中补查，重载后原 ID 失效。重载后仍可用会话 ID 和操作 ID 调用 `jitSession.getOperation` 查询尚未过期的记录。
- **命令不回报结果。** 菜单命令的应答带 `completion: 'unknown'`：foobar2000 宿主不提供菜单命令的完成状态回报，亦不报告其弹出的对话框是否被取消。
- **超时后操作结果未知。** `fb2k.invoke()` 默认等待 30 秒，超时后以 `code: 'TIMEOUT'` 拒绝并丢弃迟到的响应。宿主可能仍在执行操作。模态对话框或菜单打开期间（2.3.0 起），以及 [`playlist.addPathsAsync`](../api/playlist.md#playlist-addpathsasync) 读取文件和文件夹期间（2.5.0 起），宿主会定期通知页面重新计时。

## 重要注意事项

### 异步操作

所有 `fb2k.invoke()` 调用都返回 Promise，**用 `await` 或 `.then()` 读取结果**：

```javascript
// ✅ 正确
await fb2k.invoke('playback.play');
const current = await fb2k.invoke('playback.getCurrentTrack');

// ❌ 错误：未等待调用结果就继续执行
fb2k.invoke('playback.play');
const pending = fb2k.invoke('playback.getCurrentTrack'); // 返回 Promise 而非结果
```

### 事件名称格式

带命名空间的宿主事件使用 **冒号分隔** 的命名格式：

```javascript
// ✅ 正确格式
fb2k.on('playback:trackChanged', callback);
fb2k.on('playback:stateChanged', callback);
fb2k.on('playlist:itemsAdded', callback);
```

```javascript @ts-nocheck
// ❌ 错误格式（不支持）
fb2k.on('playback.trackChanged', callback);
fb2k.on('playbackTrackChanged', callback);
```

### 音量格式

| 场景 | 范围 | 说明 |
| --- | --- | --- |
| API 输入/输出 | 0–100 | 百分比数值，不一定是整数；0 表示静音，100 表示最大音量 |
| 滑块控件 | 0–100 | 直接双向绑定 |
| dB 换算 | — | 不高于 −100 dB 时为 0%，其余按 100 × 10^(dB/20) 换算，上限 100% |

### 路径格式

完整的曲目行包含以下路径字段：

| 字段 | 说明 |
| --- | --- |
| `path` | foobar2000 内部路径（可能是 `file-relative://` 等特殊协议格式） |
| `absolutePath` | 不带子曲目后缀的本机路径，转换失败时保留原路径 |
| `handle` | 子曲目编号非零时，在 `absolutePath` 后附加 `\|subsong:N` |

::: warning 保留子曲目编号
调用 `artwork.getForTrack` 等接受子曲目后缀的曲目接口时使用 `handle`。操作本地文件时使用实际文件路径。
:::

#### 路径类型

| 路径前缀 | 类型 | 示例 |
| --- | --- | --- |
| `C:\` `D:\` | 本地物理文件 | `D:\Music\song.flac` |
| `file://` | URI 协议格式 | `file://D:/Music/song.flac` |
| `file-relative://` | 相对路径 | `file-relative://../../song.flac` |
| `archive://` | 压缩包归档条目 | `archive://D:\Album.zip\|track01.flac` |
| `cdda://` | CD 音轨 | `cdda://E,1` |
| `http://` `https://` | 网络流媒体 | `https://stream.example.com/live` |

#### 文件类型识别

```javascript
function getFileType(absolutePath) {
    if (!absolutePath) return 'unknown';
    if (absolutePath.startsWith('http://') || 
        absolutePath.startsWith('https://')) return 'stream';
    if (absolutePath.startsWith('cdda://')) return 'cd';
    if (absolutePath.startsWith('archive://') ||
        absolutePath.startsWith('unpack://')) return 'archive';
    return 'local';
}
```
