import { call } from '../call.js';
import type { PanelSetConfigParams } from '../../types/generated/params.js';

/**
 * `panel` — webview panel-level config namespace.
 */
export const panel = {
    /** Fails with `code: 'NOT_FOUND'` on a standalone window, which has no panel. */
    getConfig: () => call('panel.getConfig'),
    /** Update panel configuration properties (URL, script, transparent background, dev tools). */
    setConfig: (opts: PanelSetConfigParams) =>
        call('panel.setConfig', opts),
    /**
     * Current colours and dark mode of the Default UI or Columns UI host, each colour as `#RRGGBB`.
     * `ui:coloursChanged` carries the same data when they change. Fails with `code: 'NOT_FOUND'`
     * on a standalone window.
     */
    getColours: () => call('panel.getColours'),
};
