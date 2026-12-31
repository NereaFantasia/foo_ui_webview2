# fb.misc Host Actions

`fb.misc` provides foobar2000 host lifecycle and environment actions: querying installation, profile, and component paths, opening native console, Preferences, and Media Library Search dialogs, displaying popup messages, and restarting or exiting the host process.

## exit()

Signature: `fb.misc.exit(): Promise<MiscExitResponse>`

Requests foobar2000 to terminate the host process gracefully.

```javascript
const res = await fb.misc.exit();
if (res.success === false) throw new Error(res.error);
```

## getComponentPath()

Signature: `fb.misc.getComponentPath(): Promise<MiscGetComponentPathResponse>`

Resolves with the native absolute directory path where the component DLL is located, populated in the `path` field. The `value` field contains the identical path for backward compatibility.

```javascript
const r = await fb.misc.getComponentPath();
if (r.success === false) throw new Error(r.error);
console.log(r.path);
```

## getFoobarPath()

Signature: `fb.misc.getFoobarPath(): Promise<MiscGetFoobarPathResponse>`

Resolves with the native absolute path of the foobar2000 installation directory, returned in both `path` and `value` fields.

```javascript
const res = await fb.misc.getFoobarPath();
if (res.success === false) throw new Error(res.error);
const { path } = res;
```

## getProfilePath()

Signature: `fb.misc.getProfilePath(): Promise<MiscGetProfilePathResponse>`

Resolves with the native absolute path of the foobar2000 user profile directory (storing configurations and components), returned in both `path` and `value` fields.

```javascript
const res = await fb.misc.getProfilePath();
if (res.success === false) throw new Error(res.error);
const { path } = res;
```

## restart()

Signature: `fb.misc.restart(): Promise<MiscRestartResponse>`

Requests foobar2000 to restart the host process.

```javascript
await fb.misc.restart();
```

## showConsole()

Signature: `fb.misc.showConsole(): Promise<MiscShowConsoleResponse>`

Opens the native foobar2000 console window. To output log lines to the console, use [fb.console](./console.md).

```javascript
await fb.misc.showConsole();
```

## showLibrarySearch(query?)

Signature: `fb.misc.showLibrarySearch(query?: string): Promise<MiscShowLibrarySearchResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `query` | `string` | No | Search query pre-populated in the search input; empty or omitted opens an empty search window |

Opens the native foobar2000 Media Library Search window. The `query` field in the response reflects the query expression applied upon initialization.

```javascript
await fb.misc.showLibrarySearch('artist IS Beatles');
```

## showPopupMessage(message, title?)

Signature: `fb.misc.showPopupMessage(message: string, title?: string): Promise<MiscShowPopupMessageResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `message` | `string` | Yes | Body text for the dialog; must not be an empty string |
| `title` | `string` | No | Title bar text; defaults to `"Message"` when empty or omitted |

Displays a native foobar2000 popup message dialog. The call resolves immediately once the dialog is created and displayed, without blocking until dismissal. Passing an empty string for `message` fails with `INVALID_PARAMS`.

```javascript
await fb.misc.showPopupMessage('Operation completed', 'Notice');
```

## showPreferences(options?) {#showpreferences}

Signature: `fb.misc.showPreferences(options?: MiscShowPreferencesParams): Promise<MiscShowPreferencesResponse>`

Omit the argument to run the standard foobar2000 Preferences command. You can pass `fb.misc.showPreferences` directly as a click handler.

To open a specific page (v2.5.0+), pass a `guid` in braces. [`fb.config.getPreferencesPages()`](./config.md#getpreferencespages) lists registered pages and branches. [`fb.config.getPreferencesStandardGuids()`](./config.md#getpreferencesstandardguids) supplies identifiers for built-in pages such as Playback and Output. A malformed GUID returns `INVALID_PARAMS`. An unregistered GUID returns `NOT_FOUND`.

The call completes once the host receives the request, without waiting for the user to close the dialog. A branch groups child pages and foobar2000 may leave it hidden. To show a specific setting, choose a page where `isBranch` is absent or false.

```javascript
await fb.misc.showPreferences();
```

### Component preference page GUIDs {#component-preference-pages}

These GUIDs identify pages and stay the same across display languages.

| Page | GUID |
| --- | --- |
| Overview (WebView2 UI) | `{B7E8F3A1-4C5D-2E9F-8A1B-6C7D8E9F0A2B}` |
| Window | `{6B183CC5-7F46-49AD-A382-9D2087C5C64E}` |
| Performance | `{660F36C1-92C8-4792-9140-2B8D46E38DEF}` |
| Developer | `{4D357687-5AB8-4CEE-8942-6DCFA6669ABA}` |

```js
fb.unwrap(await fb.misc.showPreferences({
    guid: '{660F36C1-92C8-4792-9140-2B8D46E38DEF}',
}));
```
