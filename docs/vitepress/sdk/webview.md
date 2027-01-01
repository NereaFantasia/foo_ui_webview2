# fb.webview WebView

`fb.webview` reports facts about the WebView the page runs in.

## getSource()

Signature: `fb.webview.getSource(): Promise<WebviewGetSourceResponse>`

Reports where the host loaded this page from. `source` is one of `devServer`, `url`, `panelTemplate`, `activeTemplate`, `componentDirectory`, `defaultTemplate` and `builtInPage`. A page loaded from a template folder also gets the mapped `directory`, and `templateName` when the folder is a template; a page loaded from the development server or a URL gets the `url` the host navigated to. The answer is the host's record from when it submitted the navigation. `templatesDirectory` and `activeTemplateName` are read at the time of the call, so for a page loaded from the active template, a different `activeTemplateName` means the user has picked another template since. The call fails with `code: 'NOT_FOUND'` when the host has not loaded a page into this WebView.

```javascript
const res = await fb.webview.getSource();
if (res.success === false) throw new Error(res.error);
if (res.source === 'activeTemplate' && res.templateName !== res.activeTemplateName) {
	console.log(`Reload to switch from ${res.templateName} to ${res.activeTemplateName}`);
}
```

## getTemplates()

Signature: `fb.webview.getTemplates(): Promise<WebviewGetTemplatesResponse>`

Lists the template folders that hold a non-empty `index.html`, which `setTemplate` accepts, and reports the global active template as `activeTemplateName`.

```javascript
const res = await fb.webview.getTemplates();
if (res.success === false) throw new Error(res.error);
console.log(res.activeTemplateName, res.templates);
```

## setTemplate(name)

Signature: `fb.webview.setTemplate(name: string): Promise<WebviewSetTemplateResponse>`

Makes `name` the global active template, then reloads the main window, the background window and the panels that follow the global template. A calling page that follows the global template reloads after the promise settles. A window that shows the development server's page keeps it. Fails with `code: 'NOT_FOUND'` when no template folder named `name` holds a non-empty `index.html`.

```javascript
await fb.webview.setTemplate('default');
```
