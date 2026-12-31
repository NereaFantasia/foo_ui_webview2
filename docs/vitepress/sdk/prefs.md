# fb.prefs Component Preferences

Use `fb.prefs` to read and save 18 global WebView2 UI preferences (component and SDK v2.5.0+). Main windows, popups, Default UI panels and Columns UI panels share the saved values. To let users edit a setting in the native dialog, open its page with [`fb.misc.showPreferences({ guid })`](./misc.md#component-preference-pages).

## get()

Signature: `fb.prefs.get(): Promise<PrefsGetResponse>`

`values` contains all [saved preferences](../api/prefs.md#prefs-get). `restartRequired` lists the keys that need a foobar2000 restart to take full effect. Restoring `language`, `backgroundMode`, `taskbarButtons` or `preheat` to its startup value removes that key from the list.

## set(changes)

Signature: `fb.prefs.set(changes: PrefsSetParams): Promise<PrefsSetResponse>`

Send only the keys the user edited to avoid overwriting changes from other windows. `changed` lists the keys this call modified. `restartRequired` covers all pending changes that need a restart. An unknown key or invalid value prevents the entire write. If a write fails partway through, earlier writes are kept. See [failure handling](../api/prefs.md#prefs-set).

```js
const result = fb.unwrap(await fb.prefs.set({ zoomPercent: 125 }));
console.log(result.changed, result.restartRequired);
```

## onChanged(listener)

Signature: `fb.prefs.onChanged(listener: (data: PrefsChangedPayload) => void): () => void`

Subscribe to [`prefs:changed`](../api/events.md#prefs-changed) and get a function that unsubscribes the listener. Each save that changes values sends one event, including to the caller. Merge `changes` into the current values and replace the restart list with `restartRequired`. Saving identical values sends no event.

## Add a preheat checkbox to a settings page

Subscribe before reading the initial values. The checkbox saves only `preheat`. Edits in another window or in the native Preferences dialog also update the checkbox and restart notice.

```js
const label = document.createElement('label');
const box = document.createElement('input');
const notice = document.createElement('output');
box.type = 'checkbox';
box.disabled = true;
label.append(box, ' Preheat WebView2 at startup');
document.body.append(label, notice);

function render(values, restartRequired) {
    if (values.preheat !== undefined) box.checked = values.preheat;
    notice.textContent = restartRequired.length
        ? 'Restart foobar2000 to apply ' + restartRequired.join(', ')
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

## Saved preferences or temporary overrides

Use `fb.prefs.set` for defaults that survive a restart. The calls in the last column affect only the current session. They leave `fb.prefs.get()` unchanged and send no `prefs:changed` event.

| Goal | Save globally | Current session only |
| --- | --- | --- |
| Close to tray | `{ closeToTray: true }` | [`fb.tray.setCloseToTray(true)`](./tray.md#setclosetotray-enabled) calls `tray.setCloseToTray`. Call it after `fb.tray.create()`, which restores the saved value. |
| Zoom to 125% | `{ zoomPercent: 125 }` | [`fb.ui.setZoom(1.25)`](./ui.md) calls `window.setZoom`. This WebView stops following the default zoom for the rest of the session. |
| Window backdrop | `{ backdrop: 'mica' }` | [`fb.ui.setBackdropPolicy({ activeEffect: 'mica' })`](./ui.md#dwm-backdrop) calls `window.setBackdropPolicy`. An explicit window policy takes precedence over the default. |
