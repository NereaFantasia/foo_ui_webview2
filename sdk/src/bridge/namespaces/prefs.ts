import { call } from '../call.js';
import { subscribe } from '../subscribe.js';
import type { PrefsChangedPayload } from '../../types/events.js';
import type { PrefsSetParams } from '../../types/generated/params.js';

/** Manage saved component preferences shared by all windows and panels. */
export const prefs = {
    /** Read saved values and pending restart keys, excluding temporary overrides. */
    get: () => call('prefs.get'),
    /**
     * Save the supplied keys after validating the entire request.
     * Unchanged values are skipped. A write failure retains earlier writes.
     */
    set: (changes: PrefsSetParams) => call('prefs.set', changes),
    /**
     * Track changes from any window or the Preferences dialog.
     * Subscribe before calling `get()` and call the returned function to unsubscribe.
     */
    onChanged: (listener: (data: PrefsChangedPayload) => void) =>
        subscribe('prefs:changed', listener),
};
