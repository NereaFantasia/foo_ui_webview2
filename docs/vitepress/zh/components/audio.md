# G. 评分与音频设置

请先[注册组件](./index.md)，再在对应的 HTML 后运行示例。每段脚本独立使用，默认选取页面中第一个匹配的组件。

## `<fb-rating>` {#fb-rating}

星级曲目评分组件。点击当前已选中的星级可重置取消评分为 0。

```html
<fb-rating max="5"></fb-rating>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `max` | string | `'5'` | 显示的星数（observed）。宿主只接受 0 至 5 的评分，点击更高的星不生效。 |
| `readonly` | boolean | false | 只读模式；开启后禁用点击、键盘与悬停预览交互（observed） |
| `value` | string | — | 只读反映当前评分数值 |

**CSS Parts:** `stars`, `star`

每个 `star` 上暴露 `data-value` 与 `aria-checked` 属性，已填充或悬停预览的星级带有 `data-filled`。

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbRating | null} */
const el = document.querySelector('fb-rating');
if (!el) throw new Error('找不到 <fb-rating>');

el.addEventListener('fb-rating-change', e => {
  console.log('评分:', e.detail.value, '路径:', e.detail.path);
});
```

## `<fb-output-selector>` {#fb-output-selector}

音频输出设备下拉选择器组件。

```html
<fb-output-selector></fb-output-selector>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `device-name` | string | — | 选中的设备名称（只读）。`fb-output-change` 在宿主确认切换前派发。 |

**CSS Parts:** `select`

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbOutputSelector | null} */
const el = document.querySelector('fb-output-selector');
if (!el) throw new Error('找不到 <fb-output-selector>');

el.addEventListener('fb-output-change', e => {
  console.log('输出设备:', e.detail.index, e.detail.name);
  console.log('outputId:', e.detail.outputId, 'deviceId:', e.detail.deviceId);
});
```

## `<fb-dsp-preset-selector>` {#fb-dsp-preset-selector}

DSP 效果预设下拉选择器组件。

```html
<fb-dsp-preset-selector></fb-dsp-preset-selector>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `preset-name` | string | — | 选中的预设名称（只读）。`fb-dsp-change` 在宿主确认切换前派发。 |

**CSS Parts:** `select`

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbDspPresetSelector | null} */
const el = document.querySelector('fb-dsp-preset-selector');
if (!el) throw new Error('找不到 <fb-dsp-preset-selector>');

el.addEventListener('fb-dsp-change', e => {
  console.log('DSP 预设:', e.detail.index, e.detail.name);
});
```

## `<fb-replaygain-selector>` {#fb-replaygain-selector}

回放增益（ReplayGain）来源模式下拉选择器。`fb-replaygain-change` 在宿主确认切换前派发。

```html
<fb-replaygain-selector></fb-replaygain-selector>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `mode` | string | — | 只读反映当前模式：`none`、`track`、`album` 或 `auto` |

**CSS Parts:** `select`

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbReplaygainSelector | null} */
const el = document.querySelector('fb-replaygain-selector');
if (!el) throw new Error('找不到 <fb-replaygain-selector>');

el.addEventListener('fb-replaygain-change', e => {
  console.log('ReplayGain 模式:', e.detail.mode);
});
```
