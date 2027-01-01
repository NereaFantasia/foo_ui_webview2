# Installation and Configuration

## Prerequisites

1. **Node.js 18+** — [download Node.js](https://nodejs.org/)
2. **foobar2000** with the `foo_ui_webview2` component installed and running
3. **CDP remote debugging enabled** on the component's `Preferences → Display → WebView2 UI → Developer` page; the port is set there too (default `9222`)

## Installation

### Option 1: run with npx (recommended)

No global installation is required. Point the MCP client at the package:

```json
{
  "foo-ui-webview2": {
    "command": "npx",
    "args": ["-y", "foo-ui-webview2-mcp"],
    "env": {
      "FB2K_CDP_PORT": "9222"
    },
    "type": "stdio"
  }
}
```

### Option 2: install globally

```bash
npm install -g foo-ui-webview2-mcp
foo-ui-webview2-mcp
```

### Option 3: local development

```bash
cd mcp/
npm install
npm run build
npm start
```

## Client configuration

### VS Code (GitHub Copilot)

Create or edit `.vscode/mcp.json` in the workspace root:

```json
{
  "servers": {
    "foo-ui-webview2": {
      "command": "npx",
      "args": ["-y", "foo-ui-webview2-mcp"],
      "env": {
        "FB2K_CDP_PORT": "9222"
      },
      "type": "stdio"
    }
  }
}
```

### Claude Desktop

Edit the client configuration file:

- **Windows**: `%APPDATA%\\Claude\\claude_desktop_config.json`
- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "foo-ui-webview2": {
      "command": "npx",
      "args": ["-y", "foo-ui-webview2-mcp"],
      "env": {
        "FB2K_CDP_PORT": "9222"
      }
    }
  }
}
```

### Cursor

Add the same server configuration under **MCP Servers** in Cursor settings.

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `FB2K_CDP_PORT` | `9222` | WebView2 CDP debugging port used by the MCP client |
| `FB2K_CDP_HOST` | `localhost` | WebView2 CDP host address |
| `FB2K_CDP_TARGET_URL` | unset | Case-sensitive URL substring that selects the first matching CDP page target when several WebViews (popups, panels, tray menu overlay) share the port, e.g. `foo-ui-webview2.local`. When set and nothing matches, connecting fails and lists the candidates instead of guessing. |
| `FB2K_READ_ONLY` | unset | Set to `1` or `true` to register only the read-only tools |
| `FB2K_ENABLE_EVAL` | unset | Set to `1` or `true` to register `fb2k_page_evaluate`; ignored in read-only mode |
| `FB2K_MAX_RESPONSE_CHARS` | `100000` | Text retained before appending a truncation notice, in characters |
| `FB2K_MAX_IMAGE_BYTES` | `3932160` | Largest cover sent as an image, in bytes (3.75 MiB); a larger one is left out and the result says so |

::: warning `FB2K_ENABLE_EVAL`
`fb2k_page_evaluate` can execute an arbitrary JavaScript expression in the WebView2 page, with every Bridge method the page can call. Keep it disabled outside a trusted development or debugging session.
:::

## CDP connection

### Enable CDP remote debugging

1. Open foobar2000.
2. Go to **Preferences → Display → WebView2 UI → Developer**.
3. Check **Enable CDP remote debugging (for MCP / AI agents)**; leave the port at `9222` or pick another one in 1024–65535, then press **Apply**.
4. Restart foobar2000. If you changed the port, set `FB2K_CDP_PORT` to the same value in the MCP client configuration.

### Connection sequence

```text
MCP server starts listening on stdio and pre-connects in the background
    │
    ├─ GET http://localhost:9222/json → list non-DevTools page targets and select one
    ├─ connect to the target over WebSocket
    ├─ enable Runtime and Page in parallel
    ├─ attempt a 1×1 PNG warm-up capture
    └─ CDP connection ready
```

### Connection failures

| Scenario | Behavior | Action |
| --- | --- | --- |
| foobar2000 is not running | CDP discovery or connection fails | Start foobar2000 |
| CDP is disabled | No page target is available | Enable CDP and restart foobar2000 |
| Host or port does not match | Discovery or connection fails | Set `FB2K_CDP_HOST` / `FB2K_CDP_PORT` to the runtime endpoint |
| Connection is lost | The next call attempts to connect immediately and retries up to three times | Let the retry sequence complete |
| A call times out | 10 seconds per connection attempt, then 15 seconds for a screenshot or 30 seconds for an invocation or evaluation. Bridge `pending` notices do not extend the MCP timeout. | Check whether foobar2000 or the WebView2 page is responsive |

### Background behavior & keep-alive

To save resources, the component normally hides the WebView page (`visibilityState=hidden`, rendering paused, timers throttled) when the window is **minimized**, **hidden to the tray**, or the **session is locked**. A hidden page breaks CDP automation: screenshots stall because no frames are produced, and calls that depend on `requestAnimationFrame` or timers can run into the 30-second invoke timeout.

When **Enable CDP remote debugging** is on, the companion option **Keep WebView active in background while CDP remote debugging is on (tray/minimize/lock)** under **Preferences → Advanced → Tools → WebView2 UI** (enabled by default) keeps the page visible in these states, so CDP tools stay responsive while the window is minimized, in the tray, or the screen is locked. Disable it if you prefer background power savings over automation stability; toggling it takes effect immediately without a restart. CDP mode additionally disables Chromium's background timer throttling.

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| A `fb2k_page_inspect` screenshot times out while the window is minimized / in the tray | The page is hidden (keep-alive disabled) | Restore the window, or enable the keep-alive option |
| Calls stall after ~5 minutes in the background | Background timer throttling on an older component version | Update the component; CDP mode now disables throttling |
| Tools act on the wrong window (for example the tray menu overlay) | Several page targets share port 9222 | Set `FB2K_CDP_TARGET_URL` (for example `foo-ui-webview2.local`) |

::: tip Target pinning
Popups, DUI/CUI panels, and the tray menu overlay are separate CDP page targets on the same port. Without a filter, the client prefers URLs other than `about:blank`. It warns on stderr when several preferred targets remain or all are blank. With `FB2K_CDP_TARGET_URL`, it takes the first case-sensitive substring match. Use a substring unique to the desired page. No match produces an error listing the candidates.
:::

## Pairing with Chrome DevTools MCP

The server can be paired with [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp):

| MCP server | Role | Typical use |
| --- | --- | --- |
| `foo-ui-webview2-mcp` | Semantic Bridge API | Playback, playlists, library, queue, and metadata |
| `chrome-devtools-mcp` | Generic browser inspection and interaction | DOM inspection, input, and visual debugging |

Configure both clients to use the same CDP endpoint, for example `localhost:9222`.

::: tip Connection ownership
If another CDP client prevents this server from attaching to the selected page target, disconnect that client and retry the MCP tool call.
:::
