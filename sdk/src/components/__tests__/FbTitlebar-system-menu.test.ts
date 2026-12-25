// sdk/src/components/__tests__/FbTitlebar-system-menu.test.ts
//
// window.showSystemMenu takes physical screen pixels, while MouseEvent.screenX
// is divided by the display scale and ignores the page zoom.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetFbCacheForTests } from '../runtime.js';
import { FakeElement } from './playlistViewHarness.js';

type Titlebar = { _showSystemMenu(screenX: number, screenY: number): Promise<void> };

describe('<fb-titlebar> system menu', () => {
    const showSystemMenu = vi.fn();
    const getZoom = vi.fn();

    beforeEach(() => {
        vi.stubGlobal('HTMLElement', FakeElement);
        vi.stubGlobal('window', {
            devicePixelRatio: 1.875,
            fb: { on: vi.fn(), invoke: vi.fn(), ui: { getZoom, showSystemMenu } },
        });
    });

    afterEach(() => {
        showSystemMenu.mockReset();
        getZoom.mockReset();
        _resetFbCacheForTests();
        vi.unstubAllGlobals();
    });

    async function open(screenX: number, screenY: number) {
        const { defaultComponents } = await import('../register.js');
        await (new defaultComponents['fb-titlebar']() as unknown as Titlebar)._showSystemMenu(screenX, screenY);
    }

    it('opens at the pointer in physical pixels', async () => {
        getZoom.mockResolvedValue({ success: true, zoom: 1.5, dpi: 120, dpiScale: 1.25, textScaleFactor: 1 });
        await open(560, 400);
        expect(showSystemMenu.mock.calls).toEqual([[700, 500]]);
    });

    it('opens nothing when the scale is unavailable', async () => {
        getZoom.mockResolvedValue({ success: false, code: 'NOT_FOUND', error: 'No window' });
        await open(560, 400);
        expect(showSystemMenu).not.toHaveBeenCalled();
    });
});
