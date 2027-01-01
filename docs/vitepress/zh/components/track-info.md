# C. 曲目信息

请先[注册组件](./index.md)，再在对应的 HTML 后运行示例。每段脚本独立使用，默认选取页面中第一个匹配的组件。

## `<fb-track-text>` {#fb-track-text}

通用曲目文本显示组件，替代旧版 `fb-title`、`fb-artist` 与 `fb-album` 元素；支持内置元数据字段或自定义 TitleFormatting 表达式。

```html
<fb-track-text field="title"></fb-track-text>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `field` | string | `'title'` | 待展示的元数据字段名称（observed） |
| `tf` | string | — | TitleFormatting 格式化表达式（observed，优先级高于 field） |
| `placeholder` | string | — | 读取失败或结果为空时的占位文本（observed）。停止播放本身不触发刷新。 |

**CSS Parts:** `text`

## `<fb-cover-art>` {#fb-cover-art}

封面图片展示组件。设置 `use-fb2k` 后先调用 `getFb2kUrl()`，但只接受 `data:` 地址。收到 `fb2k://` 地址后仍会调用 `artwork.getCurrent()`。无封面或请求被拒绝时显示占位内容。只有图片加载出错才派发 `fb-cover-error`。

```html
<fb-cover-art use-fb2k>
  <span slot="placeholder">🎵</span>
</fb-cover-art>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `type` | string | `'front'` | 封面图类型：`front`、`back`、`disc`、`icon` 或 `artist`（observed） |
| `use-fb2k` | boolean | false | 优先尝试 SDK URL 辅助接口查询（observed） |
| `loaded` | boolean | — | 只读反映图片是否加载成功 |
| `src` | string | — | 只读反映当前非 data URI 的图片地址 |

**CSS Parts:** `container`, `image`  
**Slots:** `placeholder`

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbCoverArt | null} */
const el = document.querySelector('fb-cover-art');
if (!el) throw new Error('找不到 <fb-cover-art>');

el.addEventListener('fb-cover-load', e => { /* 封面加载成功 */ });
el.addEventListener('fb-cover-error', e => { /* 封面加载失败 */ });
```

## `<fb-time-current>` {#fb-time-current}

当前播放时间展示组件，输出格式为 `m:ss` 或 `h:mm:ss`。

```html
<fb-time-current></fb-time-current>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `seconds` | string | — | 只读反映当前播放秒数整型字符串 |

**CSS Parts:** `text`

## `<fb-time-total>` {#fb-time-total}

当前曲目总时长展示组件，输出格式为 `m:ss` 或 `h:mm:ss`。

```html
<fb-time-total></fb-time-total>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `seconds` | string | — | 只读反映总时长秒数整型字符串 |

**CSS Parts:** `text`

## `<fb-time-remaining>` {#fb-time-remaining}

当前曲目剩余时间展示组件，以负号 `-` 为前缀展示。停止播放时，三个时间组件保留上次显示的值。

```html
<fb-time-remaining></fb-time-remaining>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `seconds` | string | — | 只读反映剩余秒数整型字符串 |

**CSS Parts:** `text`

## `<fb-tech-info>` {#fb-tech-info}

曲目技术规格参数展示组件。`field="all"` 时输出格式示例：`FLAC | 1411 kbps | 44.1 kHz | Stereo`。

```html
<fb-tech-info field="all"></fb-tech-info>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `field` | string | `'all'` | 待展示的技术参数：`all`、`codec`、`bitrate`、`samplerate` 或 `channels`（observed） |

**CSS Parts:** `text`
