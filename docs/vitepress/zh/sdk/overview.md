# SDK 概述

**foo_ui_webview2 SDK** 是构建在原生 bridge 基础上的强类型高层封装：将底层的 `window.fb2k.invoke()` 调用组织为清晰的领域命名空间方法，并提供类型安全的事件订阅、响应式状态管理以及可选的 Web Components。安装与引入指引参见[在主题中加载 SDK](/zh/how-to/load-sdk)。

## 原生 bridge 与 SDK

| 原生调用方式 | SDK 调用方式 |
| --- | --- |
| `window.fb2k.invoke('playback.play', {})` | `fb.player.play()` |
| `window.fb2k.invoke('playlist.addPaths', { playlist: 0, paths })` | `fb.playlist.add(0, paths)` |
| `window.fb2k.invoke('playback.setVolume', { volume: 80 })` | `fb.player.setVolume(80)` |
| `window.fb2k.invoke('prefs.set', { zoomPercent: 125 })` | [`fb.prefs.set({ zoomPercent: 125 })`](./prefs.md) |

## 包的入口

npm 包名为 `foo-webview-sdk`，公开的导出有：

| 导入路径 | 用途 |
| --- | --- |
| `foo-webview-sdk` | 聚合的 `fb` 对象、各命名空间导出、bridge、state 与公开类型 |
| `foo-webview-sdk/bridge` | 同一套 bridge 运行时 |
| `foo-webview-sdk/components` | Web Component 类与显式注册函数 |
| `foo-webview-sdk/smp-compat` | Spider Monkey Panel 兼容层 |
| `foo-webview-sdk/schema` | 宿主为每个方法接受的参数键，以及与宿主同样拒收的检查；供测试替身使用 |
| `foo-webview-sdk/bridge.global` | 安装 `window.fb` 的 IIFE 全局包 |
| `foo-webview-sdk/components.global` | 注册全部内置 `fb-*` 元素的 IIFE 全局包 |
| `foo-webview-sdk/smp-compat.global` | 兼容层的 IIFE 全局包 |

直接导入 `foo-webview-sdk/components` 不会自动注册自定义元素。调用 `registerComponents()` 可完成注册，并将组件绑定至当前导出的 SDK 实例。作为对照，`components.global.js` 全局脚本包在加载时即自动注册全部内置元素。

## 可用性

```javascript
if (fb.isAvailable()) {
    console.log('原生 bridge 已就绪');
    await fb.player.play();
} else {
    console.log('没有 foobar2000 宿主：调用以 NOT_SUPPORTED 失败');
}
```

在浏览器中预览时，用 `fb.isAvailable()` 检查原生桥是否可用。宿主也会注入精简的 `window.fb`，仅凭该对象存在无法判断是否已加载完整 SDK。若原生桥延迟注入，SDK 会在 WebView2 中每隔 100 毫秒检查一次，最多检查 50 次。若始终未检测到原生桥，`fb.ready()` 会一直等待。宿主不可用时，通过 SDK 桥发起的调用会在 100 毫秒后返回 `{ success: false, code: 'NOT_SUPPORTED', error, details: { method } }`。

## 结果与失败

`fb.player.getState()` 等方法成功时返回 `success: true` 和请求的数据，业务失败时返回 `success: false`、`error`、`code` 以及可选的 `details`。超时等[桥接错误](../reference/errors.md#framework-level-failures)可能导致 Promise 被拒绝。

使用辅助方法时请核对返回类型。[`fb.http.request()`](./http.md#request-url-options) 收到拒绝回执或在客户端超时时抛出 `Error`。若 `http:response` 报告失败，可从 `error.response` 读取事件载荷。取消时，Promise 以 `signal.reason` 拒绝。[音频辅助方法](./audio.md)可能以任务结果或解码错误拒绝。[媒体库遍历](./library.md)可能只返回部分结果就结束。

`unwrap(res)` 返回成功分支，`unwrap(res, key)` 返回其中一个字段；失败时两者都抛出带 `code` 与 `details` 的 `ApiCallError`。`<script>` 全局包里它们是 `fb.unwrap` 与 `fb.ApiCallError`。

```ts
import { fb, unwrap, ApiCallError } from 'foo-webview-sdk';

try {
  const playlists = unwrap(await fb.playlist.getAll(), 'playlists');
  console.log(playlists.length);
} catch (e) {
  if (e instanceof ApiCallError) console.warn(e.code, e.message);
}
```

## 给测试替身用的参数键表

借助 `foo-webview-sdk/schema` 模块，替代宿主的测试替身可以按宿主的规则拒绝同样的调用，无需手动复制声明。`findParamKeyProblem(method, params)` 模拟宿主分发前的校验逻辑：检测未声明的未知参数键、缺失或为 `null` 的必填字段，并定位所在属性路径。该工具专注于键名形态检查，不验证参数类型与取值范围。`API_PARAM_SHAPES` 按方法名列出各已声明方法的参数形态，即上述检查所依据的数据。

```ts
import { findParamKeyProblem } from 'foo-webview-sdk/schema';

const problem = findParamKeyProblem('playlist.getTracks', { playlist: 0, limit: 10 });
if (problem) {
  // { path: 'limit', reason: 'unknown' }：宿主会以 INVALID_PARAMS 拒绝
  console.warn(`${problem.reason} parameter ${problem.path}`);
}
```
