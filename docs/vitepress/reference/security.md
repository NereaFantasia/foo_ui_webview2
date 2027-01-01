# Security model and trust boundaries {#security-reference}

This component functions as a specialized foobar2000 UI host. Themes originate from the user or other trusted sources; installing a theme shares substantially the same trust model as installing a foobar2000 component.

Security goals are therefore geared toward **fail-safe protection** (preventing unintentional defects in themes from altering protected system assets), rather than full hostile **sandboxing** against untrusted code.

## Threat model

- Primary security guardrails rely on PathSecurity specifications and protocol restrictions.
- `shell.exec` and `shell.spawn` intentionally omit an executable file whitelist: interpreters such as `cmd /c` would bypass it, so it cannot serve as a security boundary.
- For paths declared with `@security`, policy violations return `PERMISSION_DENIED` and malformed inputs return `INVALID_PARAMS`. `playback.playPaths` skips rejected entries. See [path permissions](./permissions.md).

## Which pages can call the API

A page can call the host and receive its events only while the top-level page is:

- on `https://foo-ui-webview2.local`, the virtual host that serves local templates;
- a page the host wrote itself, such as the built-in page and the menu overlay;
- on an origin the host navigated this window or panel to: the development server; a panel's configured URL, when it is on this computer or that site is allowed in the panel configuration; or the `http://` or `https://` URL of a popup whose opener already trusted that origin.

On this computer means `localhost`, a `127.x.x.x` address or `[::1]`. The development server's origin is trusted in full. A trusted page can change the development server settings with `window.setDevServerConfig`, but only to an address on this computer; the change applies the next time a page loads. Any other address can only be entered in Preferences.

Addresses are compared by scheme, host and port after parsing, never as text. A URL that carries a user name or password, such as `https://foo-ui-webview2.local:1@example.com/`, is a page on `example.com` and is not trusted. `file://` pages are never trusted.

A page outside this list still shows, but each call fails at once with `ORIGIN_DENIED`, and neither events nor answers to earlier calls reach it. The same applies the moment a trusted page navigates itself somewhere else.

Real file paths in drag and drop go to fewer pages still: the virtual host above, and, while it is on, the development server at the address entered on the preferences page.

## shell.exec

- No executable command whitelist.
- If `cwd` is provided, it is path-checked and rejected when out of policy.

## shell.spawn

- No executable whitelist.
- Parameterized launch avoids string concatenation into a shell command.
- Optional `waitForExitMs` can detect early process exit.
- Absolute executable paths and `cwd` are path-checked.

## shell.openWith

Blocked extensions (29):

`.exe .com .cmd .bat .ps1 .vbs .vbe .js .jse .wsf .wsh .msc .scr .pif .hta .cpl .msi .msp .msu .dll .ocx .sys .drv .lnk .url .reg .inf .jar .application`

## file.read

Blocked system-drive directories include:

- `C:\\Windows\\`
- `C:\\Program Files\\`
- `C:\\Program Files (x86)\\`
- `C:\\ProgramData\\`

The foobar2000 profile directory is exempt: a portable installation inside `C:\Program Files\` can still read and write its own profile.

Non-system drives are generally allowed for NAS / portable layouts.

On the system drive, `file.read`, `file.exists`, `file.list`, `file.getInfo` and the source of `file.copy` also accept a path inside a media-library watch folder and a library or playlist track, the same as the methods that read media. Every place that `file.write` can write to is therefore readable as well.

## file.write

`file.write`, `file.mkdir`, the destination of `file.copy` and of `file.move`, and the `saveTo` of `http.download` are checked at the `FileWrite` level. `file.delete`, `file.rename` and the source of `file.move` are checked at the `FileRemove` level: `FileWrite`, except that a user folder itself, or a folder that contains one, cannot be deleted or moved. System directories are refused, except the foobar2000 profile directory. Past that, a path is accepted when it is in the foobar2000 profile or temporary directory, in a system-drive user folder that `file.read` allows other than the folder that contains `foobar2000.exe`, inside a media-library watch folder, anywhere on a non-system volume (including a remote share; a share on this computer follows its local target), or when it is a library or playlist track. This is the widest write channel a theme has; the permissions page lists every level.

## HTTP requests

Every `http.*` method that sends a request refuses local destinations by default: loopback addresses and `localhost`, private ranges such as `10.x.x.x`, `172.16-31.x.x` and `192.168.x.x`, link-local `169.254.x.x`, and multicast and reserved addresses. An IPv4 address embedded in an IPv6 address counts as that IPv4 address. `http.fetch` also refuses `100.64.0.0/10`.

A host name is checked against every address it resolves to. On a direct connection, the address actually connected to is checked as well, so DNS rebinding cannot reach a local address. Each redirect is checked the same way.

Local destinations can be allowed in two ways:

- The user turns on **Preferences → Advanced → Tools → WebView2 UI → Allow HTTP access to local network (127.0.0.1, 192.168.x.x)**. Every `http.*` request can then reach every local address. Pages cannot change this setting or the invalid-certificate setting: `config.setAdvancedConfigValue` fails with `PERMISSION_DENIED` for them.
- A page calls [`http.requestLocalAccess`](../api/http.md#http-requestlocalaccess) to ask the user for one endpoint on this computer, such as `http://127.0.0.1:11434`. The permission applies to `http.fetch` only and is stored by template name or, for development servers and URL pages, by origin.

## DevTools

Disabled by default in Release builds. A panel can also enable DevTools in its own settings.

Select **Preferences → Display → WebView2 UI → Developer → Enable Developer Tools (F12)** and press **Apply**. The setting applies to new WebViews. Restart foobar2000 to update existing windows.

## Related runtime tokens

- `file.read`
- `file.write`
- `http.get`
- `http.post`
- `shell.exec`
- `shell.openWith`
- `shell.spawn`
- `PERMISSION_DENIED`
- `INVALID_PARAMS`
