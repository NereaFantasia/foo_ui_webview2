// A mouse release is followed by a `click` on the same element. The sliders act on
// the release alone, so one gesture sends one request, and a dragged playlist tab
// ignores the click, so it is not activated.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetFbCacheForTests } from '../runtime.js';
import { FakeElement } from './playlistViewHarness.js';

const mouse = (type: string, clientX: number, button = 0) =>
    Object.assign(new Event(type), { pointerId: 1, clientX, clientY: 0, button });

describe('press release', () => {
    const seek = vi.fn(async () => ({ success: true }));
    const setVolume = vi.fn(async () => ({ success: true }));

    beforeEach(() => {
        seek.mockClear();
        setVolume.mockClear();
        vi.stubGlobal('HTMLElement', FakeElement);
        vi.stubGlobal('document', new EventTarget());
        vi.stubGlobal('CustomEvent', class {});
        vi.stubGlobal('window', { fb: { on: vi.fn(), invoke: vi.fn(), player: { seek, setVolume } } });
    });

    afterEach(() => {
        _resetFbCacheForTests();
        vi.unstubAllGlobals();
    });

    it.each([
        ['fb-seek-bar', '_track', seek, 150],
        ['fb-volume-control', '_trackEl', setVolume, 75],
    ] as const)('%s sends one request per drag, for the left button only', async (tag, trackField, request, expected) => {
        const { defaultComponents } = await import('../register.js');
        const track = Object.assign(new EventTarget(), {
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 10 }),
        });
        const slider = Object.assign(new defaultComponents[tag](), {
            [trackField]: track,
            _muteBtn: new EventTarget(),
            _duration: 200,
            hasAttribute: () => false,
            _updateVisual: () => undefined,
        }) as unknown as { _setupEvents(): void };
        slider._setupEvents();

        track.dispatchEvent(mouse('pointerdown', 20, 2));
        document.dispatchEvent(mouse('pointerup', 20, 2));
        expect(request).not.toHaveBeenCalled();

        track.dispatchEvent(mouse('pointerdown', 20));
        document.dispatchEvent(mouse('pointermove', 60));
        document.dispatchEvent(mouse('pointerup', 75));
        track.dispatchEvent(mouse('click', 75));

        expect(request.mock.calls).toEqual([[expected]]);
    });

    it.each([
        ['a click', 50, 52, true],
        ['a click on the edge', 98, 99, true],
        ['a drag to another place', 50, 250, false],
        ['a drag of the edge', 98, 140, false],
    ])('activates a playlist tab after %s: from %i to %i', async (_, from, to, activates) => {
        const { defaultComponents } = await import('../register.js');
        const tab = {
            dataset: { index: '0' },
            style: {},
            getBoundingClientRect: () => ({ left: 0, right: 100, width: 100 }),
            setPointerCapture: () => undefined,
        };
        const container = Object.assign(new EventTarget(), { closest: () => tab });
        const activate = vi.fn();
        const tabs = Object.assign(new defaultComponents['fb-playlist-tabs'](), {
            _container: container,
            _addBtn: new EventTarget(),
            _dropIndicator: { style: {} },
            _updateDropPosition: () => undefined,
            _calcDropIndex: () => -1,
            _activatePlaylist: activate,
            addEventListener: () => undefined,
        }) as unknown as { _setupEvents(): void };
        tabs._setupEvents();

        for (const [type, x] of [['pointerdown', from], ['pointermove', to], ['pointerup', to], ['click', to]] as const) {
            container.dispatchEvent(mouse(type, x));
        }

        expect(activate).toHaveBeenCalledTimes(activates ? 1 : 0);
    });
});
