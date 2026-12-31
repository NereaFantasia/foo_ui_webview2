# SDK overview

The **foo_ui_webview2 SDK** is a typed, high-level facade over the native bridge. It organizes direct `window.fb2k.invoke()` calls into clean domain-driven namespaces, providing typed event subscriptions, reactive state management, and ready-to-use Web Components. See [Load the SDK in a theme](/how-to/load-sdk) for installation and bundle usage.

## Native bridge versus SDK

| Native bridge | SDK facade |
| --- | --- |
| `window.fb2k.invoke('playback.play', {})` | `fb.player.play()` |
| `window.fb2k.invoke('playlist.addPaths', { playlist: 0, paths: [...] })` | `fb.playlist.add(0, paths)` |
| `window.fb2k.invoke('playback.setVolume', { volume: 80 })` | `fb.player.setVolume(80)` |
| `window.fb2k.invoke('prefs.set', { zoomPercent: 125 })` | [`fb.prefs.set({ zoomPercent: 125 })`](./prefs.md) |

## Package entry points

The npm package is named `foo-webview-sdk`. Its public exports are:

| Import | Purpose |
| --- | --- |
| `foo-webview-sdk` | Aggregate `fb` object, namespace exports, bridge, state, and public types |
| `foo-webview-sdk/bridge` | The same bridge runtime surface |
| `foo-webview-sdk/components` | Web Component classes and explicit registration helpers |
| `foo-webview-sdk/smp-compat` | Spider Monkey Panel compatibility layer |
| `foo-webview-sdk/schema` | The parameter keys the host accepts for each method, and a check that refuses what the host refuses; for test doubles |
| `foo-webview-sdk/bridge.global` | IIFE bundle that installs `window.fb` |
| `foo-webview-sdk/components.global` | IIFE bundle that registers all shipped `fb-*` elements |
| `foo-webview-sdk/smp-compat.global` | IIFE compatibility bundle |

Importing `foo-webview-sdk/components` does not register elements in the custom elements registry automatically. Call `registerComponents()` to register them and bind elements to the exported SDK instance. By contrast, the `components.global.js` script bundle registers all built-in elements upon loading.

## Availability

```javascript
if (fb.isAvailable()) {
    console.log('The native bridge is ready');
    await fb.player.play();
} else {
    console.log('No foobar2000 host: calls resolve with NOT_SUPPORTED');
}
```

Use `fb.isAvailable()` to check for the native bridge in a browser preview. The host can inject a limited `window.fb` without the full SDK. In WebView2, the SDK checks for late injection up to 50 times at 100 ms intervals. If it never detects the bridge, `fb.ready()` stays pending. A call through the SDK bridge without a host returns `{ success: false, code: 'NOT_SUPPORTED', error, details: { method } }` after 100 ms.

## Results and failures

Methods such as `fb.player.getState()` resolve with `success: true` and the requested data or `success: false` with `error`, `code` and optional `details`. [Bridge errors](../reference/errors.md#framework-level-failures) such as a timeout can reject the promise.

Check the return type of higher-level helpers. [`fb.http.request()`](./http.md#request-url-options) rejects with an `Error` for a refused request or a client timeout. A failed `http:response` is available as `error.response`. Cancellation rejects with `signal.reason`. [Audio helpers](./audio.md) can reject with a task result or a decoding error. [Library iterators](./library.md) can finish with partial results.

`unwrap(res)` returns the success branch and `unwrap(res, key)` one field of it; for a failure both throw an `ApiCallError` carrying `code` and `details`. In the `<script>` bundle they are `fb.unwrap` and `fb.ApiCallError`.

```ts
import { fb, unwrap, ApiCallError } from 'foo-webview-sdk';

try {
  const playlists = unwrap(await fb.playlist.getAll(), 'playlists');
  console.log(playlists.length);
} catch (e) {
  if (e instanceof ApiCallError) console.warn(e.code, e.message);
}
```

## Parameter keys for test doubles

With the `foo-webview-sdk/schema` module, a test double that stands in for the host can refuse the same calls the host refuses without copying the declarations by hand. `findParamKeyProblem(method, params)` mirrors pre-dispatch host validation: detecting undeclared parameter keys, missing or `null` required fields, and returning the offending property path. It validates property key structures without asserting runtime types or value ranges. `API_PARAM_SHAPES` exposes the parameter shapes behind these checks, keyed by declared method name.

```ts
import { findParamKeyProblem } from 'foo-webview-sdk/schema';

const problem = findParamKeyProblem('playlist.getTracks', { playlist: 0, limit: 10 });
if (problem) {
  // { path: 'limit', reason: 'unknown' }: the host answers with INVALID_PARAMS
  console.warn(`${problem.reason} parameter ${problem.path}`);
}
```
