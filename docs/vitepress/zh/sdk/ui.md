# fb.ui 窗口控制

`fb.ui` 封装了 `window.*` 底层 API 与 `ui.showContextMenu`、`ui.getModules`、`ui.setModule`，提供窗口管理与界面模块切换。方法都返回 Promise；除非条目另有说明，都作用于调用方窗口。

`isFullscreen`、`isResizable`、`getMinSize` / `setMinSize`、`getMaxSize` / `setMaxSize`、`setAspectRatio`、`setResizable`、`setDarkMode`、`setFrameless` 以及全屏相关方法均支持可选的 `windowId` 参数，用于显式指定 `main` 或目标 popup 窗口；省略时默认作用于调用方所在窗口。

## 基本窗口控制

### minimize()

签名：`fb.ui.minimize(): Promise<WindowMinimizeResponse>`

最小化窗口。

```javascript
await fb.ui.minimize();
```

### maximize()

签名：`fb.ui.maximize(): Promise<WindowMaximizeResponse>`

最大化窗口。

```javascript
await fb.ui.maximize();
```

### restore()

签名：`fb.ui.restore(): Promise<WindowRestoreResponse>`

恢复窗口（从最小化或最大化状态）。

```javascript
await fb.ui.restore();
```

### close()

签名：`fb.ui.close(): Promise<WindowCloseResponse>`

关闭窗口。

```javascript
await fb.ui.close();
```

### toggleMaximize()

签名：`fb.ui.toggleMaximize(): Promise<WindowToggleMaximizeResponse>`

切换最大化状态：最大化窗口，已最大化时还原。返回 `maximized`：请求生效后窗口是否最大化。

```javascript
const res = await fb.ui.toggleMaximize();
if (res.success === false) throw new Error(res.error);
const { maximized } = res;
```

### setTitle(title)

签名：`fb.ui.setTitle(title: string): Promise<WindowSetTitleResponse>`

设置窗口标题。

```javascript
await fb.ui.setTitle('Now Playing: Let It Be');
```

### reload()

签名：`fb.ui.reload(): Promise<WindowReloadResponse>`

重新加载页面（开发调试用）。

```javascript
await fb.ui.reload();
```

### startDrag()

签名：`fb.ui.startDrag(): Promise<WindowStartDragResponse>`

开始拖拽窗口（用于自定义标题栏）。在 `pointerdown` 事件中调用，鼠标与触摸都适用。触摸时 `mousedown` 在手指抬起后才触发，此时调用不起作用。

```javascript
document.getElementById('titlebar').addEventListener('pointerdown', (e) => {
    if (e.button === 0) fb.ui.startDrag();
});
```

### startResize(edge)

开始调整窗口大小。`edge` 为调整方向。与 `startDrag` 一样在 `pointerdown` 事件中调用。

签名：`fb.ui.startResize(edge: string): Promise<WindowStartResizeResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| edge | string | 是 | 要拖动的边或角：`left`、`right`、`top`、`bottom`、`topleft`、`topright`、`bottomleft`、`bottomright`；其他值按右下角处理 |

```javascript
document.getElementById('resize-grip')?.addEventListener('pointerdown', (e) => {
    if (e.button === 0) fb.ui.startResize('bottomright');
});
```

## 状态查询

### getState()

签名：`fb.ui.getState(): Promise<WindowGetStateResponse>`

获取顶层窗口的状态。面板读到的是 foobar2000 主框架的状态。面板调用 `minimize`、`close`、`startDrag` 等操作会以 `PANEL_MODE_UNSUPPORTED` 失败。

```javascript
const state = await fb.ui.getState();
// {maximized, minimized, fullscreen, alwaysOnTop, focused, width, height, x, y}
```

### isMaximized()

签名：`fb.ui.isMaximized(): Promise<WindowIsMaximizedResponse>`

```javascript
const r = await fb.ui.isMaximized(); // {success: true, maximized: true, isMaximized: true}
```

### isMinimized()

签名：`fb.ui.isMinimized(): Promise<WindowIsMinimizedResponse>`

```javascript
const r = await fb.ui.isMinimized(); // {success: true, minimized: false}
```

### isFullscreen()

签名：`fb.ui.isFullscreen(windowId?: string): Promise<WindowIsFullscreenResponse>`

```javascript
const r = await fb.ui.isFullscreen(); // {success: true, fullscreen: false, isFullscreen: false, windowId: 'main'}
```

### isAlwaysOnTop()

签名：`fb.ui.isAlwaysOnTop(): Promise<WindowIsAlwaysOnTopResponse>`

```javascript
const r = await fb.ui.isAlwaysOnTop(); // {success: true, enabled: false, isAlwaysOnTop: false}
```

### isResizable()

签名：`fb.ui.isResizable(windowId?: string): Promise<WindowIsResizableResponse>`

```javascript
const r = await fb.ui.isResizable(); // {success: true, resizable: true, windowId: 'main'}
```

### getTitle()

获取当前窗口标题。

签名：`fb.ui.getTitle(): Promise<WindowGetTitleResponse>`

```javascript
const res = await fb.ui.getTitle();
if (res.success === false) throw new Error(res.error);
const { title } = res;
```

### getMode()

获取调用方页面的宿主方式：`mode` 为 `standalone`、`dui`、`cui`、`panel` 或 `unknown`，另带 `panelMode` 与 `windowId`。

签名：`fb.ui.getMode(): Promise<WindowGetModeResponse>`

```javascript
const res = await fb.ui.getMode();
if (res.success === false) throw new Error(res.error);
const { mode } = res;
```

## 位置 / 尺寸

### setPosition(x, y)

签名：`fb.ui.setPosition(x: number, y: number): Promise<WindowSetPositionResponse>`

设置窗口位置。

```javascript
await fb.ui.setPosition(100, 100);
```

### setSize(width, height)

签名：`fb.ui.setSize(width: number, height: number): Promise<WindowSetSizeResponse>`

设置窗口大小。

```javascript
await fb.ui.setSize(1280, 720);
```

### getBounds(windowId?)

获取窗口边界 `{x, y, width, height}`。`windowId` 可为 `main`、弹窗或子窗口的 ID。省略时取调用方顶层窗口的边界，面板取 foobar2000 主框架的边界。

签名：`fb.ui.getBounds(windowId?: string): Promise<WindowGetBoundsResponse>`

```javascript
const res = await fb.ui.getBounds();
if (res.success === false) throw new Error(res.error);
const { x, y, width, height } = res;
```

### setBounds(opts)

签名：`fb.ui.setBounds(opts: WindowSetBoundsParams): Promise<WindowSetBoundsResponse>`

移动窗口或调整窗口大小。省略 `windowId` 时操作调用方窗口。面板可通过 `windowId` 指定弹窗或子窗口。`getBounds(windowId)` 返回的矩形不含 ID，写回时要再次传入同一个 `windowId`。SDK 只发送 `windowId`、`x`、`y`、`width` 和 `height`。

```javascript
await fb.ui.setBounds({ x: 100, y: 100, width: 1280, height: 720 });
```

```javascript
async function movePopup(windowId) {
    const bounds = fb.unwrap(await fb.ui.getBounds(windowId));
    return fb.ui.setBounds({ ...bounds, windowId, x: bounds.x + 20 });
}
```

### center()

把窗口移到所在显示器工作区的中央，大小不变。

签名：`fb.ui.center(): Promise<WindowCenterResponse>`

```javascript
await fb.ui.center();
```

### hasSavedBounds()

检查此前的会话是否保存过主窗口的位置，页面可据此决定首次启动时是否设置默认大小。

签名：`fb.ui.hasSavedBounds(): Promise<WindowHasSavedBoundsResponse>`

```javascript
const res = await fb.ui.hasSavedBounds();
if (res.success === false) throw new Error(res.error);
const { hasSavedBounds } = res;
```

## 尺寸约束

### setMinSize(width, height) / getMinSize()

签名：`fb.ui.setMinSize(width: number, height: number, windowId?: string): Promise<WindowSetMinSizeResponse>`

签名：`fb.ui.getMinSize(windowId?: string): Promise<WindowGetMinSizeResponse>`

设置或读取请求的最小尺寸，按目标窗口的 DPI 换算为物理像素。

```javascript
await fb.ui.setMinSize(400, 300);
const min = await fb.ui.getMinSize(); // {success, width, height, windowId}
```

### setMaxSize(width, height, windowId?) / getMaxSize(windowId?)

设置/获取窗口最大尺寸，单位是物理像素，`0` 表示不设上限。

签名：`fb.ui.setMaxSize(width: number, height: number, windowId?: string): Promise<WindowSetMaxSizeResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| width | number | 是 | 最大宽度 |
| height | number | 是 | 最大高度 |
| windowId | string | 否 | 目标窗口 ID；省略时为调用方窗口 |

签名：`fb.ui.getMaxSize(windowId?: string): Promise<WindowGetMaxSizeResponse>`

```javascript
await fb.ui.setMaxSize(1920, 1080);
const max = await fb.ui.getMaxSize(); // {success, width, height, windowId}
```

### setAspectRatio(ratio, windowId?)

用户拖边调整窗口大小时，让客户区保持给定的宽高比；`0` 取消锁定。约束规则见 [`window.setAspectRatio`](../api/window.md#window-setaspectratio)。

签名：`fb.ui.setAspectRatio(ratio: number, windowId?: string): Promise<WindowSetAspectRatioResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| ratio | number | 是 | 客户区的宽除以高；`0` 取消锁定 |
| windowId | string | 否 | 目标窗口 ID；省略时为调用方窗口 |

```javascript
await fb.ui.setAspectRatio(16 / 9);
```

### setResizable(resizable, windowId?)

设置窗口是否可调整大小。

签名：`fb.ui.setResizable(resizable: boolean, windowId?: string): Promise<WindowSetResizableResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| resizable | boolean | 是 | 是否允许用户拖动边框调整窗口大小 |
| windowId | string | 否 | 目标窗口 ID；省略时为调用方窗口 |

```javascript
await fb.ui.setResizable(false);
```

## 置顶

### setAlwaysOnTop(enabled)

签名：`fb.ui.setAlwaysOnTop(enabled: boolean): Promise<WindowSetAlwaysOnTopResponse>`

设置窗口置顶。

```javascript
await fb.ui.setAlwaysOnTop(true);
```

### toggleAlwaysOnTop()

切换置顶状态。

签名：`fb.ui.toggleAlwaysOnTop(): Promise<WindowToggleAlwaysOnTopResponse>`

```javascript
await fb.ui.toggleAlwaysOnTop();
```

## 全屏

### toggleFullscreen(windowId?)

切换全屏模式。

签名：`fb.ui.toggleFullscreen(windowId?: string): Promise<WindowToggleFullscreenResponse>`

```javascript
await fb.ui.toggleFullscreen();
```

### enterFullscreen(windowId?) / exitFullscreen(windowId?)

进入/退出全屏。窗口已经全屏时 `enterFullscreen` 以 `OPERATION_FAILED` 失败，窗口不在全屏时 `exitFullscreen` 以 `OPERATION_FAILED` 失败。

签名：`fb.ui.enterFullscreen(windowId?: string): Promise<WindowEnterFullscreenResponse>`

签名：`fb.ui.exitFullscreen(windowId?: string): Promise<WindowExitFullscreenResponse>`

```javascript
await fb.ui.enterFullscreen();
await fb.ui.exitFullscreen();
```

### setFullscreen(enabled)

签名：`fb.ui.setFullscreen(enabled: boolean, windowId?: string): Promise<WindowSetFullscreenResponse>`

设置全屏状态。

```javascript
await fb.ui.setFullscreen(true);
```

## 焦点与通知

### focus(windowId?) / blur()

聚焦/失焦窗口。`focus` 把窗口带到前台，最小化的窗口先还原；`blur` 把前台交给 Z 序里位于调用方窗口之下的窗口。

显式 ID 只定位指定窗口；省略时定位调用方顶层窗口，含面板所在宿主。目标不存在时以 `NOT_FOUND` 失败。聚焦请求使旧弹窗撤销和菜单焦点归还动作失效，不永久改变弹窗的禁止激活策略。成功只表示已请求，Windows 仍可能拒绝前台激活。

签名：`fb.ui.focus(windowId?: string): Promise<WindowFocusResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| windowId | string | 否 | 目标窗口 ID：`main` 或 popup 的 ID；省略时聚焦调用方窗口 |

签名：`fb.ui.blur(): Promise<WindowBlurResponse>`

```javascript
await fb.ui.focus();
await fb.ui.blur();
```

### flash(opts)

闪烁窗口的标题栏和任务栏按钮，或停止闪烁。

签名：`fb.ui.flash(opts: WindowFlashParams): Promise<WindowFlashResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| opts | WindowFlashParams | 是 | `enabled` 为 `false` 时停止闪烁，默认 `true`；`count` 为闪烁次数，默认 `3` |

```javascript
await fb.ui.flash({ count: 3 });
await fb.ui.flash({ enabled: false }); // 停止闪烁
```

### flashTaskbar(count?)

签名：`fb.ui.flashTaskbar(count?: number): Promise<WindowFlashTaskbarResponse>`

闪烁任务栏按钮。`count` 可选，指定闪烁次数。

```javascript
await fb.ui.flashTaskbar();
await fb.ui.flashTaskbar(3); // 闪烁 3 次
```

### showSystemMenu(x, y, w?, h?)

在指定屏幕坐标显示系统菜单。若 `w` 与 `h` 均为正值，菜单将避开指定的屏幕矩形区域在下方弹出；否则直接在 `(x, y)` 坐标处弹出。指定 `w` 时，SDK 封装会同时发送 `w` 与 `h`。

签名：`fb.ui.showSystemMenu(x: number, y: number, w?: number, h?: number): Promise<WindowShowSystemMenuResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| x | number | 是 | 屏幕 X 坐标，物理像素 |
| y | number | 是 | 屏幕 Y 坐标，物理像素 |
| w | number | 否 | 要避开的区域的宽度，物理像素 |
| h | number | 否 | 要避开的区域的高度，物理像素 |

```javascript
const { x, y } = fb.unwrap(await fb.ui.getBounds());
await fb.ui.showSystemMenu(x + 100, y + 32);
```

由 CSS 像素换算的写法见 [`window.showSystemMenu`](../api/window.md#window-showsystemmenu)。

### showContextMenu(x?, y?)

显示主窗口的右键上下文菜单。不传坐标、坐标不为正或与实际光标相差超过 50 px 时，在光标位置弹出。

签名：`fb.ui.showContextMenu(x?: number, y?: number): Promise<UiShowContextMenuResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| x | number | 否 | 屏幕 X 坐标 |
| y | number | 否 | 屏幕 Y 坐标 |

```javascript
await fb.ui.showContextMenu();
```

## 界面模块

### getModules()

实验性 API，后续版本可能发生变化。

列出已注册的界面模块。`current` 标出 foobar2000 启动时加载的模块；宿主读不到这项设置时全部为 `false`。

签名：`fb.ui.getModules(): Promise<UiGetModulesResponse>`

```javascript
const res = await fb.ui.getModules();
if (res.success === false) throw new Error(res.error);
const current = res.modules.find((m) => m.current);
```

### setModule(guid)

实验性 API，后续版本可能发生变化。

将 `guid` 设为 foobar2000 启动时加载的界面模块，然后重启 foobar2000。模块已被选中时以 `restarting: false` 完成。重启会关闭页面。失败码见 [`ui.setModule`](../api/ui.md#ui-setmodule)。

签名：`fb.ui.setModule(guid: string): Promise<UiSetModuleResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| guid | string | 是 | 取自 `getModules` 的模块 GUID |

```javascript
await fb.ui.setModule('{6EBCE8DE-A55C-4E09-9EFE-A8B6A66D69FD}'); // 默认界面（Default User Interface）
```

## DPI / 缩放

### getDpiScale()

签名：`fb.ui.getDpiScale(): Promise<WindowGetDpiScaleResponse>`

获取 DPI 缩放信息。

```javascript
const res = await fb.ui.getDpiScale();
if (res.success === false) throw new Error(res.error);
const { dpi, scale } = res;
```

### setZoom(zoom) / getZoom() / resetZoom()

签名：`fb.ui.setZoom(zoom: number): Promise<WindowSetZoomResponse>`

签名：`fb.ui.getZoom(): Promise<WindowGetZoomResponse>`

签名：`fb.ui.resetZoom(): Promise<WindowResetZoomResponse>`

设置/获取/重置页面缩放级别。

```javascript
await fb.ui.setZoom(1.5); // 150%
const res = await fb.ui.getZoom();
if (res.success === false) throw new Error(res.error);
const { zoom } = res;
await fb.ui.resetZoom();
```

### setZoomForDpi(dpi?)

根据 DPI 自动设置缩放：缩放倍数设为 `dpi / 96`。

签名：`fb.ui.setZoomForDpi(dpi?: number): Promise<WindowSetZoomForDpiResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| dpi | number | 否 | 要匹配的 DPI；省略时使用当前窗口的 DPI |

```javascript
await fb.ui.setZoomForDpi();
```

### setMica(opts) / setMicaEffect(opts)

签名：`fb.ui.setMica(opts?: WindowSetMicaParams): Promise<WindowSetMicaResponse>`

签名：`fb.ui.setMicaEffect(opts?: WindowSetMicaEffectParams): Promise<WindowSetMicaEffectResponse>`

启用 Mica 材质效果。

```javascript
await fb.ui.setMica({ enabled: true });
await fb.ui.setMicaEffect({ variant: 'mica-alt' });
```

### setAcrylic(opts)

签名：`fb.ui.setAcrylic(opts: WindowSetAcrylicParams): Promise<WindowSetAcrylicResponse>`

启用 Acrylic 亚克力效果。

```javascript
await fb.ui.setAcrylic({ enabled: true, darkMode: true });
```

### setBlur(opts)

启用模糊效果。

签名：`fb.ui.setBlur(opts: WindowSetBlurParams): Promise<WindowSetBlurResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| opts | WindowSetBlurParams | 是 | Blur 效果配置：`enabled` 与可选的 `windowId` |

```javascript
await fb.ui.setBlur({ enabled: true });
```

### setDarkMode(enabled)

签名：`fb.ui.setDarkMode(enabled: boolean, windowId?: string): Promise<WindowSetDarkModeResponse>`

设置深色模式。

```javascript
await fb.ui.setDarkMode(true);
```

### setBackgroundTransparency(opts)

设置背景透明度。

签名：`fb.ui.setBackgroundTransparency(opts: WindowSetBackgroundTransparencyParams): Promise<WindowSetBackgroundTransparencyResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| opts | WindowSetBackgroundTransparencyParams | 是 | 背景透明度配置：`transparent` 与可选的 `windowId` |

```javascript
await fb.ui.setBackgroundTransparency({ transparent: true });
```

`setMica`、`setMicaEffect`、`setAcrylic`、`setBlur` 与 `setDarkMode` 在窗口暂时画不出效果时（例如启动时仍隐藏）也会把设置存下，此时调用以 `OPERATION_FAILED` 失败，失败里带与成功时相同的字段。

### refreshWebView()

刷新 WebView 渲染（DWM 特效切换后可能需要）。

签名：`fb.ui.refreshWebView(): Promise<WindowRefreshWebViewResponse>`

```javascript
await fb.ui.refreshWebView();
```

### setCornerPreference(mode) / getCornerPreference()

设置/获取窗口圆角模式（Windows 11）。不论哪个窗口调用，都只作用于主窗口。

签名：`fb.ui.setCornerPreference(mode: string): Promise<WindowSetCornerPreferenceResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| mode | string | 是 | `default` 或 `round` 为圆角，`small` 为小圆角，`none` 为直角；其他值按圆角处理 |

签名：`fb.ui.getCornerPreference(): Promise<WindowGetCornerPreferenceResponse>`

```javascript
await fb.ui.setCornerPreference('round');
const res = await fb.ui.getCornerPreference();
if (res.success === false) throw new Error(res.error);
const { mode } = res;
```

## 标题栏

### getTitlebarHeight() / setTitlebarHeight(height)

签名：`fb.ui.getTitlebarHeight(): Promise<WindowGetTitlebarHeightResponse>`

签名：`fb.ui.setTitlebarHeight(height: number): Promise<WindowSetTitlebarHeightResponse>`

获取/设置自定义标题栏高度。

```javascript
const res = await fb.ui.getTitlebarHeight();
if (res.success === false) throw new Error(res.error);
const { height } = res;
await fb.ui.setTitlebarHeight(32);
```

### getCaptionButtonsWidth()

获取主窗口标题栏按钮（最小化/最大化/关闭）的宽度：`width` 是三个按钮的总宽度，`buttonWidth` 是单个按钮的宽度。

签名：`fb.ui.getCaptionButtonsWidth(): Promise<WindowGetCaptionButtonsWidthResponse>`

```javascript
const res = await fb.ui.getCaptionButtonsWidth();
if (res.success === false) throw new Error(res.error);
const { width, buttonWidth } = res;
```

### getTitlebarInfo()

获取标题栏完整信息。

签名：`fb.ui.getTitlebarInfo(): Promise<WindowGetTitlebarInfoResponse>`

```javascript
const titlebar = await fb.ui.getTitlebarInfo();
```

### setDragRegions(regions) / clearDragRegions()

签名：`fb.ui.setDragRegions(regions: WindowRegion[]): Promise<WindowSetDragRegionsResponse>`

签名：`fb.ui.clearDragRegions(): Promise<WindowClearDragRegionsResponse>`

设置/清除可拖拽区域（用于无边框窗口的自定义标题栏）。`regions` 是 `WindowRegion[]`，每项 `{ x?, y?, width?, height? }`，页面 CSS 像素；带其他键的矩形会被拒绝。

```javascript
await fb.ui.setDragRegions([
    { x: 0, y: 0, width: 800, height: 32 }
]);
await fb.ui.clearDragRegions();
```

### setNoDragRegions(regions) / clearNoDragRegions()

设置/清除不可拖拽区域（在拖拽区域内排除某些元素）。

签名：`fb.ui.setNoDragRegions(regions: WindowRegion[]): Promise<WindowSetNoDragRegionsResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| regions | WindowRegion[] | 是 | 不可拖拽区域，格式同 `setDragRegions` |

签名：`fb.ui.clearNoDragRegions(): Promise<WindowClearNoDragRegionsResponse>`

```javascript
await fb.ui.setNoDragRegions([{ x: 720, y: 0, width: 80, height: 32 }]);
await fb.ui.clearNoDragRegions();
```

### setMaximizeButtonRegion(region?)

告诉宿主页面把主窗口的最大化键画在哪里（页面 CSS 像素），在 Windows 11 上悬停时会弹出贴靠布局。按钮上的鼠标输入由宿主转回页面，按钮照常有悬停、按下样式和自己的点击处理。布局挪动按钮后要重新设置，省略 `region` 则移除。响应里 `snapLayouts` 为 `true` 时，不要给按钮设 `title`，改用 `aria-label` 命名，否则提示会挡住浮层。

签名：`fb.ui.setMaximizeButtonRegion(region?: WindowRegion): Promise<WindowSetMaximizeButtonRegionResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| region | WindowRegion | 否 | 最大化键的矩形，页面 CSS 像素；省略则移除 |

```javascript
const button = document.getElementById('maximize');
if (button) {
    new ResizeObserver(() => {
        const r = button.getBoundingClientRect();
        void fb.ui.setMaximizeButtonRegion({ x: r.left, y: r.top, width: r.width, height: r.height });
    }).observe(button);
}
```

### setFrameless(frameless, windowId?)

设置无边框模式。

签名：`fb.ui.setFrameless(frameless: boolean, windowId?: string): Promise<WindowSetFramelessResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| frameless | boolean | 是 | `true` 去掉原生边框与标题栏，`false` 恢复 |
| windowId | string | 否 | 目标窗口 ID；省略时为调用方窗口 |

```javascript
await fb.ui.setFrameless(true);
```

## 多窗口管理

`fb.ui` 已完整封装多窗口 API，无需直接调用底层 `window.*` 方法。

### createPopup(opts)

签名：`fb.ui.createPopup(opts: WindowCreatePopupOptions): Promise<WindowCreatePopupResponse>`

创建弹出窗口。每个 popup 拥有独立的 BridgeCore 与 WebView2 实例。参数类型为 `WindowCreatePopupOptions`，为 `profile`、`behavior` 与 `backdropPolicy` 提供强类型支持；成功时返回包含 `windowId` 的 `WindowCreatePopupResponse`。

```javascript
const popup = await fb.ui.createPopup({
    url: 'settings.html',
    width: 600, height: 400,
    title: '设置',
    frame: false,
    beforeClose: true
});
// popup.windowId
```

#### 行为预设：`profile`

`profile` 字段是声明式的弹窗类型预设，自动配置 z-order / taskbar / 背景策略：

| profile | owner | taskbar / Alt-Tab | 典型场景 |
| --- | --- | --- | --- |
| 'standard' | 'main' | 显示 | 设置面板、属性编辑器、子对话框 |
| 'miniPlayer' | 'none' | 隐藏 + 抑制 Win+D | 迷你播放器、独立浮窗 |
| 'desktopLyrics' | 'none' | 隐藏 + 抑制 Win+D + noActivate | 桌面歌词、点击穿透浮层 |

```javascript
// 推荐：用 profile 一次配齐
await fb.ui.createPopup({
    url: 'settings.html',
    width: 600, height: 400,
    profile: 'standard',  // 自动 owner=main，跟随主窗口
});
```

#### z-order 策略：`profile` / `behavior.owner` vs `alwaysOnTop`

::: tip 不要混用 owner=main 与 alwaysOnTop

- **`profile: 'standard'`**（或 `behavior: { owner: 'main' }`）：popup 始终在主窗口上方（Win32 owned-window 关系），但**不会盖住其他应用**。主窗口最小化时 popup 跟随最小化。
- **`profile: 'miniPlayer'` / `'desktopLyrics'`**（默认 `owner: 'none'`）：popup 与主窗口独立。配合 `alwaysOnTop: true` 维持 z-order 时，最小化主窗口不会带走 popup。
- **`owner = 'main'` 与 `alwaysOnTop = true` 不应同时使用**：会触发激活链拽起主窗口、最小化连带隐藏的副作用。

:::

#### 局部覆盖：`behavior` / `backdropPolicy`

`behavior` 在 profile 之上做单字段覆盖，`backdropPolicy` 控制 DWM 视觉效果：

```javascript
await fb.ui.createPopup({
    url: 'lyrics.html',
    width: 800, height: 200,
    profile: 'desktopLyrics',
    behavior: {
        // 只覆盖 desktopLyrics 默认中需要调整的字段：
        // 让「显示桌面」（Win+D）也能隐藏歌词，并允许最小化
        keepVisibleOnShowDesktop: false,
        allowMinimize: true,
    },
    backdropPolicy: {
        activeEffect: 'acrylic',
        inactiveEffect: 'acrylic',
    },
});
```

字段解析优先级（高到低）：

1. `behavior.*` / `backdropPolicy.*` 显式覆盖
2. 旧顶层字段（`showInTaskbar` 等）
3. `profile` 预设默认
4. 主程序默认值

`behavior` 完整字段定义见 [`WindowPopupBehaviorPatch`](../api/window#window-setpopupbehavior)；`backdropPolicy` 见 [`WindowBackdropPolicyPatch`](../api/window#window-getbackdroppolicy)。

### openChildWindow(options?) {#open-child-window}

签名：`fb.ui.openChildWindow(options?: ChildWindowOptions): Promise<ChildWindowHandle>`

打开一个由当前页面直接渲染的原生窗口，适合设置对话框、编辑器这类依附当前页面的窗口。子窗口没有自己的页面和桥：当前页面把组件渲染进它的 `document`，状态与回调都在同一个 JS 环境里，两个窗口之间不需要消息。边框、背景材质与归属窗口由宿主控制。

| 选项 | 类型 | 说明 |
| --- | --- | --- |
| width / height | number | 外框尺寸，CSS 像素，含边框；缺省 400 × 300 |
| left / top | number | 屏幕坐标，CSS 像素；省略时放在归属窗口中央 |
| frame | boolean | 是否画原生边框与标题栏，缺省 `true`。无边框窗口用 CSS `app-region: drag` 划拖动区 |
| backdrop | `'mica'` \| `'acrylic'` \| `'none'` | 背景材质；省略时同 popup 的缺省值 |
| resizable | boolean | 用户能否调整大小，缺省 `true` |
| modal | boolean | 为 `true` 时，子窗口显示期间归属窗口不可操作 |
| title | string | 窗口标题 |

返回的 `ChildWindowHandle`：

| 字段 | 说明 |
| --- | --- |
| window | 子窗口的 `Window`，起始是与当前页面同源的空文档 |
| windowId | 子窗口的 id，可传给 `setBounds`、`getBounds`、`focus`、`closePopup` 等接受 `windowId` 的方法 |
| closed | 子窗口关闭后完成，不论由谁关闭 |

- 子窗口归属当前页面所在的顶层窗口，始终在它上方，不进任务栏。
- 当前页面导航或刷新时，子窗口随之关闭。
- 关闭子窗口可以调用 `handle.window.close()` 或 `fb.ui.closePopup(handle.windowId)`。
- 子窗口计入 8 个 popup 的上限。宿主 10 秒内没有建出窗口时以失败结束，例如已有 8 个 popup。
- 子窗口与当前页面共用一个渲染线程，当前页面的长任务会阻塞子窗口。需要持续动画、或要在主页面刷新后继续存在的窗口用 `createPopup`。

```javascript
const child = await fb.ui.openChildWindow({
    width: 560, height: 640,
    frame: false, backdrop: 'mica', modal: true,
    title: '设置',
});
child.window.document.body.textContent = '设置';
await child.closed;
```

#### 在子窗口里渲染

- **React**：用 `createPortal(content, child.window.document.body)`，组件仍在当前页面的组件树里，store 与上下文照常可用。`child.closed` 完成时卸载。
- **Fluent UI React v9**：外层包 `RendererProvider`（`createDOMRenderer(child.window.document)`）与 `FluentProvider targetDocument={child.window.document}`，组件样式会写进子窗口。
- **其他样式**：把当前文档 `<head>` 里的 `link[rel=stylesheet]` 与 `style` 克隆到子窗口，用 `MutationObserver` 跟随增删；`<html>`、`<body>` 上的 class 与 data 属性同步过去。
- **全局对象**：键盘监听、点外部关闭、`matchMedia`、`requestAnimationFrame`、`ResizeObserver` 要用元素自己的 `ownerDocument.defaultView`，不用全局 `window` 与 `document`。
- **跨环境判断**：子窗口里创建的元素属于子窗口的 JS 环境，当前页面的 `instanceof HTMLElement` 对它返回 `false`。
- **Web Components**：自定义元素注册表按窗口划分，SDK 的 Web Components 不能直接放进子窗口。

### closePopup(windowId) / closeAllPopups()

关闭指定弹出窗口或所有弹出窗口。关闭方式与点关闭按钮相同：以 `beforeClose` 创建的 popup 会先收到 `window:beforeClose`。

签名：`fb.ui.closePopup(windowId: string): Promise<WindowClosePopupResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| windowId | string | 是 | 要关闭的 popup 窗口 ID |

签名：`fb.ui.closeAllPopups(): Promise<WindowCloseAllPopupsResponse>`

```javascript
const res = await fb.ui.createPopup({ url: 'settings.html', width: 600, height: 400 });
if (res.success === false) throw new Error(res.error);
await fb.ui.closePopup(res.windowId);
await fb.ui.closeAllPopups();
```

### getAllWindows()

响应 `items` 列出弹窗和子窗口。若有独立主窗口，则排在首项。列表不含面板。每个条目均包含 `windowId`、`title`、`bounds` 与 `capabilities`，以及配置的背景覆盖策略（`backdropPolicy`）与系统当前解析策略（`resolvedBackdropPolicy`）。条目类型通过 `isMain` 进行联合区分（`MainWindowInfo | PopupWindowInfo`），其中 `url`、`profile`、`behavior` 与 `resolvedBehavior` 仅属于 `PopupWindowInfo`。

签名：`fb.ui.getAllWindows(): Promise<WindowListResponse>`

```javascript
const windows = await fb.ui.getAllWindows();
```

### getCurrentWindowId()

获取调用方窗口的 ID：`main`、popup 的 ID 或面板的 ID。

签名：`fb.ui.getCurrentWindowId(): Promise<WindowGetCurrentWindowIdResponse>`

```javascript
const res = await fb.ui.getCurrentWindowId();
if (res.success === false) throw new Error(res.error);
const { windowId } = res;
```

### getPopupBehavior(windowId?) / setPopupBehavior(opts) {#popup-behavior}

获取/设置弹出窗口行为。只适用于 popup；`getPopupBehavior` 省略 `windowId` 时取调用方 popup。`getPopupBehavior` 返回 popup 的 `windowId`、行为预设（`profile`）、设置过的覆盖项（`behavior`）与实际生效的行为（`resolvedBehavior`）；`setPopupBehavior` 返回修改之后的同样几个字段。

签名：`fb.ui.getPopupBehavior(windowId?: string): Promise<WindowGetPopupBehaviorResponse>`

签名：`fb.ui.setPopupBehavior(opts: WindowSetPopupBehaviorOptions): Promise<WindowSetPopupBehaviorResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| windowId | string | 否 | popup 窗口 ID；省略时查询调用方 popup |

```javascript
const popup = await fb.ui.createPopup({ url: 'settings.html', width: 600, height: 400, profile: 'standard' });
if (popup.success === false) throw new Error(popup.error);
const behavior = await fb.ui.getPopupBehavior(popup.windowId);
await fb.ui.setPopupBehavior({
    windowId: popup.windowId,
    behavior: { owner: 'none' },
});
```

### getBackdropPolicy(windowId?) / setBackdropPolicy(opts) {#dwm-backdrop}

获取/设置窗口背景策略。`getBackdropPolicy` 返回 `windowId`、设置过的覆盖项（`backdropPolicy`）与实际生效的策略（`resolvedBackdropPolicy`）。

签名：`fb.ui.getBackdropPolicy(windowId?: string): Promise<WindowGetBackdropPolicyResponse>`

签名：`fb.ui.setBackdropPolicy(opts: WindowBackdropPolicyPatch & { windowId?: string }): Promise<WindowSetBackdropPolicyResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| windowId | string | 否 | 目标窗口 ID；省略时查询调用方窗口 |

`setBackdropPolicy` 接受平铺字段（`activeEffect`、`inactiveEffect` 以及 `WindowBackdropPolicyPatch` 的其余字段）和可选的 `windowId`。封装以 `{ backdropPolicy }` 的形式发送给宿主，因此调用方不要自行嵌套 `backdropPolicy`。值为 `null` 的字段删除该覆盖。

`inactiveEffect` 取值：`inherit` \| `system` \| `none` \| `mica` \| `mica-alt` \| `acrylic`（`WindowInactiveBackdropEffect`）。`inherit` 为宿主默认值，表示失焦时沿用已解析的 `activeEffect`，由 DWM 负责失焦变暗；`system` 表示失焦时交还平台背景。

```javascript
const popup = await fb.ui.createPopup({ url: 'mini.html', width: 320, height: 120, profile: 'miniPlayer' });
if (popup.success === false) throw new Error(popup.error);
const policy = await fb.ui.getBackdropPolicy(popup.windowId);
await fb.ui.setBackdropPolicy({
    windowId: popup.windowId,
    activeEffect: 'none',
});
```

### setClickThrough(opts) / isClickThrough(windowId?)

设置/查询窗口点击穿透：开启后鼠标输入穿过 popup，落到下面的窗口。只适用于 popup：省略 `windowId` 时取调用方窗口，它不是 popup 时以 `NOT_FOUND` 失败。

签名：`fb.ui.setClickThrough(opts: WindowSetClickThroughParams): Promise<WindowSetClickThroughResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| opts | WindowSetClickThroughParams | 是 | 点击穿透配置：`enabled`（默认 `true`）与可选的 `windowId` |

签名：`fb.ui.isClickThrough(windowId?: string): Promise<WindowIsClickThroughResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| windowId | string | 否 | popup 窗口 ID；省略时查询调用方窗口 |

```javascript
await fb.ui.setClickThrough({ enabled: true });
const res = await fb.ui.isClickThrough();
if (res.success === false) throw new Error(res.error);
const { clickThrough } = res;
```

### setClickThroughExcludeRegions(opts) / clearClickThroughExcludeRegions(windowId?)

设置/清除点击穿透时仍接收鼠标输入的矩形。`setClickThroughExcludeRegions` 替换之前的设置；矩形是页面 CSS 像素，按 popup 的 DPI 缩放，宽或高不为正的矩形被跳过，最多保留 32 个，超出时响应带 `warning`。目标窗口的选取同 `setClickThrough`。

签名：`fb.ui.setClickThroughExcludeRegions(opts: WindowSetClickThroughExcludeRegionsParams): Promise<WindowSetClickThroughExcludeRegionsResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| opts | WindowSetClickThroughExcludeRegionsParams | 是 | 排除区域配置：`regions`（`WindowRegion[]`）与可选的 `windowId` |

签名：`fb.ui.clearClickThroughExcludeRegions(windowId?: string): Promise<WindowClearClickThroughExcludeRegionsResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| windowId | string | 否 | popup 窗口 ID；省略时作用于调用方窗口 |

```javascript
const res = await fb.ui.setClickThroughExcludeRegions({
    regions: [{ x: 0, y: 0, width: 320, height: 80 }],
});
if (res.success === false) throw new Error(res.error);
const { count, warning } = res;
await fb.ui.clearClickThroughExcludeRegions();
```

### sendMessage(targetWindowId, message)

签名：`fb.ui.sendMessage(targetWindowId: string, message: JsonValue): Promise<WindowSendMessageResponse>`

向指定窗口发送消息。`message` 可以是除顶层 `null` 以外的任意 JSON 值。

```javascript
await fb.ui.sendMessage('main', { type: 'theme-changed', dark: true });
```

### broadcast(message)

签名：`fb.ui.broadcast(message: JsonValue): Promise<WindowBroadcastResponse>`

向除调用方以外的所有窗口广播消息。

```javascript
await fb.ui.broadcast({ type: 'config-updated' });
```

定向发送或广播的消息会通过 `window:message` 到达，payload 为 `{ sourceWindowId, message }`。

### cancelClose() / confirmClose()

签名：`fb.ui.cancelClose(): Promise<WindowCancelCloseResponse>`

签名：`fb.ui.confirmClose(): Promise<WindowConfirmCloseResponse>`

异步确认或取消关闭，在 `window:beforeClose` 的处理函数里调用。只有以 `beforeClose: true` 创建的 popup 会收到这个事件；它保持打开，直到页面调用两者之一，3 秒内都没调用则照样关闭。

```javascript
// 页面自己的保存逻辑，这里仅占位
async function saveChanges() {}

fb.on('window:beforeClose', async () => {
    const save = confirm('是否保存更改？');
    if (save) {
        await saveChanges();
        await fb.ui.confirmClose();
    } else {
        await fb.ui.cancelClose();
    }
});
```

## 开发服务器

### getDevServerConfig() / setDevServerConfig(opts)

获取/设置开发服务器配置：页面是否从开发服务器加载（`useDevServer`），以及开发服务器的地址（`devServerUrl`）。`setDevServerConfig` 省略的键保持原值，新设置在下次加载页面时生效。

签名：`fb.ui.getDevServerConfig(): Promise<WindowGetDevServerConfigResponse>`

签名：`fb.ui.setDevServerConfig(opts: WindowSetDevServerConfigParams): Promise<WindowSetDevServerConfigResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| opts | WindowSetDevServerConfigParams | 是 | 开发服务器配置：`useDevServer` 与 `devServerUrl`，都可省略 |

```javascript
const res = await fb.ui.getDevServerConfig();
if (res.success === false) throw new Error(res.error);
const { useDevServer, devServerUrl } = res;
await fb.ui.setDevServerConfig({ useDevServer: true, devServerUrl: 'http://localhost:5173' });
```
