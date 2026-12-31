# fb.prefs 组件首选项

`fb.prefs` 读写 WebView2 UI 的 18 项全局首选项（组件和 SDK 均需 v2.5.0+）。主窗口、弹窗和 DUI、CUI 面板共用保存值。若要让用户在原生界面中修改设置，可用 [`fb.misc.showPreferences({ guid })`](./misc.md#component-preference-pages) 直接打开相应页面。

## get()

签名：`fb.prefs.get(): Promise<PrefsGetResponse>`

`values` 包含全部[保存值](../api/prefs.md#prefs-get)。`restartRequired` 列出仍需重启 foobar2000 才能完全生效的键。将 `language`、`backgroundMode`、`taskbarButtons` 或 `preheat` 改回启动值，相应的键就会从列表中移除。

## set(changes)

签名：`fb.prefs.set(changes: PrefsSetParams): Promise<PrefsSetResponse>`

只传入用户修改的键，避免覆盖其他窗口的改动。`changed` 只列出本次实际修改的键，`restartRequired` 则涵盖所有待重启的设置。传入未声明的键或无效值时，整批都不会写入。写入中断时，宿主保留已经保存的项，详见[错误处理](../api/prefs.md#prefs-set)。

```js
const result = fb.unwrap(await fb.prefs.set({ zoomPercent: 125 }));
console.log(result.changed, result.restartRequired);
```

## onChanged(listener)

签名：`fb.prefs.onChanged(listener: (data: PrefsChangedPayload) => void): () => void`

订阅 [`prefs:changed`](../api/events.md#prefs-changed)，返回取消订阅的函数。一次保存只通知一次，发起调用的页面也会收到。将 `changes` 合并到当前值，用 `restartRequired` 替换原来的重启提示。重复保存相同的值不会触发事件。

## 在设置页添加预热开关

下面的示例先订阅，再读取初值。用户勾选或取消勾选时只保存 `preheat`。从其他窗口或原生首选项页修改设置时，开关与重启提示也会更新。

```js
const label = document.createElement('label');
const box = document.createElement('input');
const notice = document.createElement('output');
box.type = 'checkbox';
box.disabled = true;
label.append(box, ' 启动时预热 WebView2');
document.body.append(label, notice);

function render(values, restartRequired) {
    if (values.preheat !== undefined) box.checked = values.preheat;
    notice.textContent = restartRequired.length
        ? restartRequired.join('、') + ' 将在重启 foobar2000 后生效'
        : '';
}

const off = fb.prefs.onChanged(({ changes, restartRequired }) => {
    render(changes, restartRequired);
});
window.addEventListener('pagehide', off, { once: true });

async function refresh() {
    const { values, restartRequired } = fb.unwrap(await fb.prefs.get());
    render(values, restartRequired);
}

await refresh();
box.disabled = false;
box.addEventListener('change', async () => {
    box.disabled = true;
    try {
        const { restartRequired } = fb.unwrap(await fb.prefs.set({ preheat: box.checked }));
        render({}, restartRequired);
    } catch (error) {
        console.error(error);
        await refresh();
    } finally {
        box.disabled = false;
    }
});
```

## 保存偏好还是临时调整

要在下次启动时沿用设置，请使用 `fb.prefs.set`。下表右侧的调用只影响本次运行，不改变 `fb.prefs.get()` 的结果，也不触发 `prefs:changed`。

| 用途 | 保存为全局偏好 | 仅本次运行 |
| --- | --- | --- |
| 关闭到托盘 | `{ closeToTray: true }` | [`fb.tray.setCloseToTray(true)`](./tray.md#setclosetotray-enabled) 对应 `tray.setCloseToTray`。请在 `fb.tray.create()` 创建图标后调用，因为创建图标时会重新读取保存值。 |
| 内容缩放至 125% | `{ zoomPercent: 125 }` | [`fb.ui.setZoom(1.25)`](./ui.md) 对应 `window.setZoom`。设置后，当前 WebView 在本次运行期间不再跟随默认缩放。 |
| 窗口背景 | `{ backdrop: 'mica' }` | [`fb.ui.setBackdropPolicy({ activeEffect: 'mica' })`](./ui.md#dwm-backdrop) 对应 `window.setBackdropPolicy`。指定窗口的显式策略优先于默认背景。 |
