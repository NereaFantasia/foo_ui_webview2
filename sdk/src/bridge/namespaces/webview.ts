import { call } from '../call.js';

/**
 * `webview` — facts about the calling WebView itself.
 */
export const webview = {
    /**
     * Report where the host loaded this page from: the development server, a URL, a
     * template folder, or the built-in "Frontend not found" page. The answer is the record
     * the host made when it submitted the navigation; only `activeTemplateName` is read at
     * the time of the call.
     */
    getSource: () => call('webview.getSource'),
    /** List the templates that `setTemplate` accepts and name the global active template. */
    getTemplates: () => call('webview.getTemplates'),
    /**
     * Make `name` the global active template, then reload the windows and panels that follow
     * the global template. The calling page reloads after the promise settles when it follows
     * the global template.
     */
    setTemplate: (name: string) => call('webview.setTemplate', { name }),
};
