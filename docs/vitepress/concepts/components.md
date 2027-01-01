# How the components work

The `fb-*` custom elements from `foo-webview-sdk/components` are standard Web Components (Custom Elements) such as `<fb-play-button>` and `<fb-playlist-view>`. Each element encapsulates a player control or view model, managing native Bridge communications and state subscriptions internally. A theme simply places them in markup and applies CSS styling, without manually binding endpoint calls or event listeners.

## They bring behavior, not looks

A component's shadow DOM enforces strict style encapsulation and structural layout only. It leaves colors, backgrounds, typography, borders, shadows and transitions to the theme. Some controls use padding to enlarge the hit area (an unstyled `fb-seek-bar` renders no visible color blocks). The theme dictates all visual styling through three mechanisms:

- **CSS parts (Sub-element styling)**: Key internal DOM nodes expose explicit `part` attributes, allowing external stylesheets to target them through the standard `::part()` pseudo-element across Shadow DOM boundaries (such as styling `fb-seek-bar::part(fill)`).
- **Host attributes (State reflection)**: Real-time runtime states are mirrored as attributes directly on the host element (such as `[playing]` on `<fb-play-button>`, `[active]` on `<fb-shuffle-button>`, or `[muted]` on `<fb-volume-control>`), enabling state-driven CSS rules via attribute selectors.
- **Slots (Content projection)**: Named or default slots allow themes to project custom markup and SVG icons directly into structural placeholders within the Shadow DOM (such as swapping custom play and pause icons inside `<fb-play-button>`).

Keeping looks out of the components is what lets one set of elements fit any theme; [Style the components](/how-to/style-components) shows the hooks in use.

## They report, the theme decides

User interactions dispatch outward as `CustomEvent`s named `fb-` followed by kebab-case (for example `fb-play` or `fb-seek`). These events configure `bubbles: true` and `composed: true`, allowing them to escape shadow DOM boundaries and be caught by standard listeners on `document`.

Where view components handle a right-click, they suppress the host menu and dispatch dedicated context events containing viewport coordinates in CSS pixels and target item metadata (`fb-track-context` from `<fb-playlist-view>`, `fb-playlist-context` from `<fb-playlist-tabs>`, `fb-queue-context` from `<fb-queue-view>`, `fb-library-context` from `<fb-library-tree>`), enabling the theme to trigger custom popup menus via `fb.notification.showCustomMenu({ items })` at the current cursor position.

## They use the theme's SDK

Web Components never establish an independent Bridge connection; they reuse the SDK instance loaded by the theme:

- In bundler environments, `registerComponents()` from `foo-webview-sdk/components` binds custom elements to the SDK instance exported by `foo-webview-sdk`.
- In script-tag environments, `components.global.js` registers elements and connects them to `window.fb` initialized by `bridge.global.js`.

Components look up the SDK when they connect to the DOM. Load `bridge.global.js` before that point, preferably before `components.global.js`. If no SDK instance is available, the component raises an informative initialization error.

Failure handling varies by component. Outside foobar2000, `<fb-play-button>` shows the play icon on the initial read and `<fb-track-text>` shows its placeholder.

## Related

- [Components reference](/components/)
- [Load the SDK in a theme](/how-to/load-sdk)
