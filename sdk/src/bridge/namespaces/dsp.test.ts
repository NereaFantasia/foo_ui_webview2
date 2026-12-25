// sdk/src/bridge/namespaces/dsp.test.ts
//
// Locks the parameter shapes of the equalizer and settings-dialog wrappers: setEqualizer
// forwards its params unchanged, and showConfig sends `guid` only when one is given.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function stubNative() {
    const native = { invoke: vi.fn().mockResolvedValue({ success: true }), on: vi.fn(), off: vi.fn() };
    vi.stubGlobal('window', { fb2k: native });
    return native;
}

describe('dsp equalizer and settings wrappers', () => {
    beforeEach(() => vi.resetModules());
    afterEach(() => vi.unstubAllGlobals());

    it('sends setEqualizer params as given', async () => {
        const native = stubNative();
        const { dsp } = await import('./dsp.js');
        const gains = Array.from({ length: 18 }, () => 0);

        await dsp.setEqualizer({ enabled: true, gains });

        expect(native.invoke).toHaveBeenCalledWith('dsp.setEqualizer', { enabled: true, gains });
    });

    it('omits guid from showConfig when it is not given', async () => {
        const native = stubNative();
        const { dsp } = await import('./dsp.js');

        await dsp.showConfig(2);
        await dsp.showConfig(0, '{82AEF845-DCC3-4DA5-9D80-E9A972B2140D}');

        expect(native.invoke).toHaveBeenNthCalledWith(1, 'dsp.showConfig', { index: 2 });
        expect(native.invoke).toHaveBeenNthCalledWith(2, 'dsp.showConfig', {
            index: 0,
            guid: '{82AEF845-DCC3-4DA5-9D80-E9A972B2140D}',
        });
    });
});
