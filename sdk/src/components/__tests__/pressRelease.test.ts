// A mouse release is followed by a `click` on the same element. The sliders act on
// the release alone, so one gesture sends one request, and a dragged playlist tab
// ignores the click, so it is not activated.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetFbCacheForTests } from '../runtime.js';
import { FakeElement, guidOf } from './playlistViewHarness.js';

const mouse = (type: string, clientX: number, button = 0) =>
    Object.assign(new Event(type), { pointerId: 1, clientX, clientY: 0, button });

async function pressColumn(resize = false) {
    vi.stubGlobal('document', Object.assign(new EventTarget(), { body: { style: {} } }));
    vi.stubGlobal('ResizeObserver', class { observe() {} });
    const { FbResizableHeader } = await import('../FbResizableHeader.js');
    const header = Object.assign(new EventTarget(), {
        style: {},
        closest: (selector: string) => selector === (resize ? '[part=resize-handle]' : '[part~=cell]')
            ? { dataset: { index: '1' } } : null,
        getBoundingClientRect: () => ({ left: 0 }),
    });
    const emit = vi.fn();
    const component = new FbResizableHeader();
    Object.assign(component, {
        _domReady: true, _headerEl: header, _ghostEl: { style: {} }, _dropEl: { style: {} }, _emit: emit,
        _$$: () => component.columnIds.map((col, index) => ({
            dataset: { col }, offsetWidth: 100,
            getBoundingClientRect: () => ({ left: index * 100, right: (index + 1) * 100, width: 100 }),
            getAttribute: () => null, setAttribute() {}, removeAttribute() {}, querySelector: () => null,
        })),
    });
    const replace = (ids: string[]) => {
        component.setAttribute('columns', JSON.stringify(ids.map(id => ({ id }))));
        component.attributeChangedCallback('columns');
    };
    replace(['a', 'b', 'c']);
    (component as unknown as { _setupEvents(): void })._setupEvents();
    header.dispatchEvent(mouse('pointerdown', resize ? 198 : 140));
    return { component, replace, emit, header };
}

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

    it('reorders the pressed column against its drop target after the theme updates columns', async () => {
        const { component, replace, emit } = await pressColumn();
        document.dispatchEvent(mouse('pointermove', 280));
        replace(['d', 'a', 'b', 'c']);
        document.dispatchEvent(mouse('pointerup', 380));
        expect(component.columnIds).toEqual(['d', 'a', 'c', 'b']);
        expect(emit).toHaveBeenCalledWith('fb-column-reorder', {
            fromIndex: 2, toIndex: 3, columns: component.columnIds,
        });
    });

    it('resizes the pressed column after a new column is inserted', async () => {
        const { replace, emit } = await pressColumn(true);
        replace(['d', 'a', 'b', 'c']);
        document.dispatchEvent(mouse('pointermove', 218));
        document.dispatchEvent(mouse('pointerup', 218));
        expect(emit).toHaveBeenCalledWith('fb-column-resize', {
            column: 'b', width: 120, gridTemplate: '100px 100px 120px 100px',
        });
    });

    it.each(['resize', 'sort', 'reorder'])('cancels %s when the pressed column disappears', async action => {
        const { component, replace, emit, header } = await pressColumn(action === 'resize');
        replace(['a', 'c']);
        if (action !== 'sort') document.dispatchEvent(mouse('pointermove', 10));
        document.dispatchEvent(mouse('pointerup', 10));
        header.dispatchEvent(mouse('click', 10));
        expect(component.columnIds).toEqual(['a', 'c']);
        expect(emit).not.toHaveBeenCalled();
        expect(component.getAttribute('resizing')).toBeNull();
        expect(component.getAttribute('reordering')).toBeNull();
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
            dataset: { index: '0', guid: guidOf(0) },
            style: {},
            getBoundingClientRect: () => ({ left: 0, right: 100, width: 100 }),
            setPointerCapture: () => undefined,
        };
        const container = Object.assign(new EventTarget(), { closest: () => tab, setPointerCapture: vi.fn() });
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
