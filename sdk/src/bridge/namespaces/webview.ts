import { call } from '../call.js';

/**
 * `webview` — facts about the calling WebView itself.
 */
export const webview = {
    /**
     * Report the page source recorded when the host started navigation. `builtInPage` covers
     * the theme installer and the missing-template page. Only `activeTemplateName` reflects
     * the current selection at the time of the call.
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
