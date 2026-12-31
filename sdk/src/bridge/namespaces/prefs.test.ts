import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrefsChangedPayload, PrefsSetParams } from '../../index.js';

const native = {
    invoke: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
};

beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    vi.stubGlobal('window', { fb2k: native });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('fb.prefs', () => {
    it('exposes the same namespace through the package and the aggregate', async () => {
        const { fb, prefs } = await import('../../index.js');
        expect(fb.prefs).toBe(prefs);
    });

    it('reads saved values and sends only the supplied keys at the top level', async () => {
        const { prefs } = await import('./prefs.js');
        const changes: PrefsSetParams = { backdrop: 'mica-alt', zoomPercent: 125, relayCtrl: false };
        const state = { success: true, values: changes, restartRequired: ['language'] };
        const result = { success: true, changed: ['zoomPercent'], restartRequired: ['language'] };
        native.invoke.mockResolvedValueOnce(state).mockResolvedValueOnce(result);
        expect(await prefs.get()).toBe(state);
        expect(await prefs.set(changes)).toBe(result);
        expect(native.invoke.mock.calls).toEqual([
            ['prefs.get', undefined],
            ['prefs.set', changes],
        ]);
    });

    it('preserves the keys already written on a partial failure', async () => {
        const { prefs } = await import('./prefs.js');
        const failure = {
            success: false, code: 'OPERATION_FAILED', error: 'Write failed',
            details: { key: 'preheat', written: ['language'] },
        };
        native.invoke.mockResolvedValueOnce(failure);
        expect(await prefs.set({ language: 'en', preheat: false })).toBe(failure);
    });

    it('subscribes before reading and detaches the same listener', async () => {
        const { prefs } = await import('./prefs.js');
        const listener = vi.fn<(data: PrefsChangedPayload) => void>();
        const unsubscribe = prefs.onChanged(listener);
        expect(native.invoke).not.toHaveBeenCalled();
        expect(native.on).toHaveBeenCalledWith('prefs:changed', listener);
        unsubscribe();
        expect(native.off).toHaveBeenCalledWith('prefs:changed', listener);
    });
});

describe('fb.misc.showPreferences', () => {
    it('passes a page GUID and preserves the no-argument call', async () => {
        const { misc } = await import('./misc.js');
        const guid = '{660F36C1-92C8-4792-9140-2B8D46E38DEF}';
        await misc.showPreferences();
        await misc.showPreferences({ guid });
        await misc.showPreferences({ guid: '' });
        expect(native.invoke.mock.calls).toEqual([
            ['misc.showPreferences', undefined],
            ['misc.showPreferences', { guid }],
            ['misc.showPreferences', { guid: '' }],
        ]);
    });

    it('remains assignable as a click handler and never forwards the event', async () => {
        const { misc } = await import('./misc.js');
        const click: (event: Event) => Promise<unknown> = misc.showPreferences;
        await click(Object.assign(new Event('click'), { guid: 42 }));
        expect(native.invoke).toHaveBeenCalledWith('misc.showPreferences', undefined);
    });
});
