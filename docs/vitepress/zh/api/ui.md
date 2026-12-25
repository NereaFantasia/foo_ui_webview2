# UI 界面 API

提供原生弹出上下文菜单、Toast 消息通知与 Windows 系统托盘气泡通知等界面交互能力。

## UI API - 界面交互 (7 个 API) {#ui-api-界面交互-5-个-api}

### ui.showCustomMenu

<!-- api-schema:begin ui.showCustomMenu -->
在系统光标位置弹出原生上下文菜单并阻塞等待用户选择；选中菜单项时返回对应 `selectedId` 并向发起窗口定向投递 `ui:menuItemClicked` 事件（载荷为 `{ id, label }`）；用户取消或点击外部关闭菜单时返回 `selectedId: null`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `items` | `UiMenuItem[]` | 是 | 待弹出的原生菜单条目树结构数组 |
| `items[].id` | `string` | 否 | 菜单项唯一标识符（选中时通过 selectedId 与 ui:menuItemClicked 上报） |
| `items[].label` | `string` | 否 | 菜单项显示文本内容 |
| `items[].type` | `string` | 否 | 条目类型：设置为 "separator" 渲染为原生菜单分隔线，其他值均为普通可点击条目。默认 `"item"`。 |
| `items[].enabled` | `boolean` | 否 | 菜单项是否处于可用状态（为 false 时呈现为置灰禁用）。默认 `true`。 |
| `items[].checked` | `boolean` | 否 | 菜单项左侧是否显示勾选标记。默认 `false`。 |
| `items[].shortcut` | `string` | 否 | 渲染在菜单项右侧的快捷键提示文本（如 "Ctrl+P"） |
| `items[].submenu` | `UiMenuItem[]` | 否 | 级联子菜单条目列表（包含子条目时该项表现为级联展开菜单，不可直接点击选中） |
| `x` | `integer` | 否 | 兼容保留参数（原生菜单固定在当前系统光标位置弹出）。默认 `0`。 |
| `y` | `integer` | 否 | 兼容保留参数（原生菜单固定在当前系统光标位置弹出）。默认 `0`。 |
| `w` | `integer` | 否 | 与 h 搭配指定光标下方菜单避让矩形区域的宽度（菜单将在避让区域下方或上方弹出）。默认 `0`。 |
| `h` | `integer` | 否 | 与 w 搭配指定光标下方菜单避让矩形区域的高度（菜单将在避让区域下方或上方弹出）。默认 `0`。 |
| `suppressDefault` | `boolean` | 否 | 兼容保留参数（已废弃无实际效果）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `selectedId` | `string \| null` | 用户选中的菜单项标识符 id；用户取消菜单或点击外部区域关闭时为 null |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

只处理本次选择时，读取 `selectedId` 即可。若还需要菜单项的文字，请在打开菜单前订阅 `ui:menuItemClicked`。
下例假设页面中有一个用于重命名的 `<dialog id="rename">` 元素。

```javascript
const off = fb2k.on('ui:menuItemClicked', ({ id, label }) => {
    console.log(id, label);
});
const result = await fb2k.invoke('ui.showCustomMenu', {
    items: [
        { id: 'play', label: '播放', shortcut: 'Enter' },
        { type: 'separator' },
        { id: 'edit', label: '编辑', submenu: [
            { id: 'rename', label: '重命名' },
            { id: 'delete', label: '删除', enabled: false }
        ]},
        { id: 'favorite', label: '收藏', checked: true }
    ]
}).finally(off);
if (result.success === false) throw new Error(result.error);
switch (result.selectedId) {
    case 'play':
        await fb2k.invoke('playback.play');
        break;
    case 'rename': {
        const dialog = document.querySelector('#rename');
        if (dialog instanceof HTMLDialogElement) dialog.showModal();
        break;
    }
}
```

### ui.showToast

<!-- api-schema:begin ui.showToast -->
向发起调用窗口投递 `ui:toast` 事件以触发前端 Toast 提示（宿主不负责原生绘制，由前端页面接收 `{ message, duration, type, position }` 自行渲染）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `message` | `string` | 是 | Toast 提示正文文本内容。不能为空。 |
| `duration` | `integer` | 否 | 提示显示时长（毫秒）。默认 `3000`。 |
| `type` | `"info" \| "success" \| "warning" \| "error"` | 否 | Toast 提示类型：info、success、warning 或 error。默认 `"info"`。 |
| `position` | `string` | 否 | 提示在屏幕中的对齐角落位置（默认 "bottom-right"）。默认 `"bottom-right"`。 |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
fb2k.on('ui:toast', ({ message, type, position, duration }) => {
    const toast = document.createElement('output');
    toast.textContent = message;
    toast.dataset.type = type;
    toast.dataset.position = position;
    document.body.append(toast);
    setTimeout(() => toast.remove(), duration);
});

await fb2k.invoke('ui.showToast', {
    message: '已添加到播放列表',
    type: 'success',
    duration: 2000
});
```

::: tip 前端渲染机制
`ui.showToast` 并不在原生 C++ 层面绘制 UI，而是向发起调用的页面定向投递 `ui:toast` 事件；前端需监听该事件并结合主题风格的 Toast 组件执行渲染，以确保视觉表现的一致性。
:::

### ui.showNotification

<!-- api-schema:begin ui.showNotification -->
通过插件托盘通知图标弹出 Windows 系统气泡通知（首次调用自动创建托盘图标；`title` 与 `body` 必须至少提供一项）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `title` | `string` | 否 | 系统气泡通知标题文本。默认 `""`。 |
| `body` | `string` | 否 | 系统气泡通知正文文本。默认 `""`。 |
| `silent` | `boolean` | 否 | 是否静音弹出通知（为 true 时不播放系统提示音）。默认 `false`。 |
| `timeout` | `integer` | 否 | 通知建议展示时长（毫秒，作为提示提供给系统 Shell）。默认 `5000`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `integer` | 系统通知自增序号标识符（从 1 开始递增） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('ui.showNotification', {
    title: '正在播放',
    body: 'Artist - Song Title',
    timeout: 5000
});
if (res.success === false) throw new Error(res.error);
const { id } = res;
```

### ui.hideNotification

<!-- api-schema:begin ui.hideNotification -->
隐藏当前由 `ui.showNotification` 弹出的系统气泡通知（当前无活动通知时不执行任何操作）

无参数。

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### ui.showContextMenu

<!-- api-schema:begin ui.showContextMenu -->
打开主窗口的上下文菜单。任一坐标缺省、不大于 0 或与对应的光标坐标相差超过 50 个物理像素时，菜单会在光标位置打开

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `x` | `integer` | 否 | 屏幕横坐标，单位为物理像素。默认 `-1`。 |
| `y` | `integer` | 否 | 屏幕纵坐标，单位为物理像素。默认 `-1`。 |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

::: tip 坐标自动纠正
当传入坐标与实际鼠标光标位置偏差超过 50 像素时，宿主会自动改用当前系统光标位置，以确保在高 DPI 缩放与多显示器环境下的弹窗定位准确性。
:::

页面没有处理的右键也会弹出这个菜单：宿主注入每个页面的脚本在 `document` 上监听 `contextmenu`，事件没有被 `preventDefault()` 时调用本方法。要让某个区域不弹菜单，在该区域的元素上或在捕获阶段调用 `preventDefault()`。`document` 和 `window` 上的冒泡阶段监听晚于宿主脚本，不起作用。

```javascript
// 播放列表区域右键时不弹原生菜单
document.getElementById('playlist')?.addEventListener('contextmenu', (e) => e.preventDefault());

// 整个页面都不弹原生菜单；页面自己的右键处理照常执行
document.addEventListener('contextmenu', (e) => e.preventDefault(), { capture: true });
```

### ui.getModules

<!-- api-schema:begin ui.getModules -->
实验性 API，后续版本可能发生变化。

列出已注册的界面模块，例如默认界面、Columns UI 与本插件

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `modules` | `UiModule[]` | 已注册的界面模块，按 foobar2000 列出的顺序 |
| `modules[].guid` | `string` | 带花括号的模块 GUID，即 `setModule` 接受的值 |
| `modules[].name` | `string` | 模块自身报告的名称 |
| `modules[].current` | `boolean` | 是否为 foobar2000 启动时加载的模块。宿主读不到 foobar2000 的界面模块设置时全部为 `false` |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('ui.getModules');
if (result.success === false) throw new Error(result.error);
const current = result.modules.find((m) => m.current);
```

### ui.setModule

<!-- api-schema:begin ui.setModule -->
实验性 API，后续版本可能发生变化。

将 `guid` 设为 foobar2000 启动时加载的界面模块，然后重启 foobar2000；应答在重启前发出。选择已选中的模块时不做改动，返回 `restarting: false`。GUID 格式错误时以 `INVALID_PARAMS` 失败，没有该 GUID 的已注册模块时以 `NOT_FOUND` 失败，宿主读不到 foobar2000 的界面模块设置时以 `NOT_SUPPORTED` 失败，这三种情况都不做改动。foobar2000 没有执行重启时以 `OPERATION_FAILED` 失败，新模块在下次启动时加载

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `guid` | `string` | 是 | 已注册模块的 GUID，取自 `getModules` |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `restarting` | `boolean` | 模块已被选中、没有改动时为 `false` |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

重启会关闭页面。要切回本插件，使用“视图 > WebView2 UI > 界面模块”菜单或 foobar2000 首选项。其他界面模块的菜单栏中同样有这个菜单。

```js
// Default User Interface
await fb2k.invoke('ui.setModule', { guid: '{6EBCE8DE-A55C-4E09-9EFE-A8B6A66D69FD}' });
```

## 交互投递与限制

`ui.showCustomMenu` 固定在当前系统光标位置弹出原生菜单，并仅向发起调用的页面定向派发 `ui:menuItemClicked` 事件；用户取消菜单或点击外部区域时返回 `selectedId: null`。`ui.showToast` 不执行原生控件绘制，而是向调用窗口派发 `ui:toast` 事件，交由前端主题自行实现渲染呈现。
