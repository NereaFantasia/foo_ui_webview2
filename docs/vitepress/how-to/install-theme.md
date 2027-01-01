# Install a theme

A theme is organized as a directory containing an `index.html` entry point, referred to as a template. All templates reside under `<profile>\webview-ui\`, with one folder per template, and the global active template powers the main window. [How a page is found](/concepts/page-loading) outlines the full resolution hierarchy.

## Install from the built-in page {#install-from-the-built-in-page}

When no template can be loaded, the main window shows a built-in page. Drag a theme's `.zip` file or folder onto the window, or pick one with `Choose .zip file…` or `Choose folder…`. The theme is copied into `<profile>\webview-ui\`, becomes the global active template and loads at once, without restarting foobar2000.

- `index.html` must be a non-empty file at the root of the `.zip` file or folder. When that root holds nothing but one folder, `index.html` may sit in that folder instead.
- The base name comes from the file or folder. Characters other than ASCII letters, digits, `-` and `_` become `-`. Repeated hyphens collapse into one, leading hyphens are removed, and the name is truncated to 48 characters and stripped of trailing hyphens. An empty result becomes `theme`. For example, `foo-webview-default-theme-0.4.0.zip` installs as `foo-webview-default-theme-0-4-0`. If the name is taken, the installer tries suffixes `-2` through `-99` and fails if all are taken.
- One item is installed at a time. A folder with `node_modules` at its root is refused, since it is usually an unbuilt project; choose its build output folder instead. Themes that contain symbolic links or junctions, and `.zip` files with entries that point outside the extraction folder, are refused as well.
- `.zip` files are extracted with the `tar.exe` that ships with Windows 10 version 1803 and later. Where it is missing, extract the file yourself and install the folder.

`Download and install` under "Get the default theme" downloads from CNB the latest default theme that is compatible with this component version. The publisher's signature and the file's SHA-256 are verified before the theme is installed by the rules above. If any step fails, the message links to the download page, so you can download the `.zip` file manually and drop it onto the window.

Themes have the same access as foobar2000 components: they can run programs and read or write local files. Install themes only from sources you trust.

## Install another theme {#install-another-theme}

The built-in page no longer appears once a theme is active. Install further themes in one of these ways, in the standalone window as well as in Default UI and Columns UI:

- **Main menu**: choose `View → WebView2 UI → Install Theme...` and pick a `.zip` file. After the installation, a dialog asks whether to use the theme now. Choosing `Later` keeps the current theme.
- **Preferences**: on `File → Preferences → Display → WebView2 UI`, drop the `.zip` file or folder on the page, or click `Choose .zip File...` or `Choose Folder...` under `Install theme`. The new template is selected in the `Template` list and takes effect after `Apply`.

The naming and file rules are those of the built-in page. A newer version of an installed theme becomes a separate template and does not replace the old one. [Credentials](../api/credential.md) and allowed local services belong to the old template and are not carried over.

When foobar2000 runs as administrator, Windows blocks files dragged from File Explorer. Use the menus instead.

## Create a template and deploy theme assets {#create-a-template-and-copy-the-theme-into-it}

1. Open `File → Preferences → Display → WebView2 UI`.
2. Click `Manage...` and choose `Create...`. Enter an identifier using letters, numbers, `-`, and `_`, then confirm. foobar2000 generates `<profile>\webview-ui\<name>\` with a starter `index.html` and selects this new entry in the `Template` dropdown.
3. Click `Open` to reveal the template folder in File Explorer.
4. Copy your theme files into the folder, replacing the placeholder `index.html`. For projects built with a bundler, copy the contents of the distribution folder (such as `dist` in Vite), not the wrapper folder itself.
5. Click `Apply`. The main window and all panels following the global template will reload with the new theme.

The preferences page rejects templates whose directory lacks an `index.html` or contains a 0-byte empty file.

## Switch between installed templates

Select another entry from the `Template` dropdown and press `Apply`. Creating, renaming, and deleting templates are immediate file operations on disk that cannot be reverted via `Cancel`. The currently active template and any template in use by an active panel cannot be renamed or deleted.

## Use a dedicated template for a single panel {#use-a-template-in-one-panel-only}

An embedded panel can load its own template independently of the global setting: see [Put a page in a panel](./panels.md#give-a-panel-its-own-template-or-url).

## Behavior when the development server is active {#when-the-development-server-is-on}

When `Use development server (HMR hot reload)` is checked under the `Developer` page, windows load from the configured server URL, and switching templates does not reload them. A window that fell back to the local template because the server could not be reached reloads with the new template. Uncheck the option and press `Apply` to return to the installed local template. See [Debug a theme with the development server](./dev-server.md).
