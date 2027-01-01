// sdk/src/components/__tests__/FbPlaylistTabs-guid.test.ts
//
// `<fb-playlist-tabs>` lists playlists as they were when it last read them,
// while the host may have added or removed some since. The tabs therefore
// name playlists by GUID when they activate or reorder them, announce a
// gesture only once the host carried it out, and ignore a read of the
// playlists that a newer read overtook. A small tab strip drives the real
// pointer handlers across a rebuild without connecting the element.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeElement, guidOf, settle } from './playlistViewHarness.js';

interface TabsInternals {
    _container: EventTarget;
    _addBtn: EventTarget;
    _dropIndicator: { style: { display: string } };
    _tabWidths: Record<string, number>;
    _setupEvents(): void;
    _playlists: Array<{ guid: string; name: string }>;
    _activeIndex: number;
    _rebuildTabs(): void;
    _updateActive(): void;
    _subscribe(): void;
    _loadPlaylists(): Promise<void>;
    _activatePlaylist(index: number): Promise<void>;
    _reorderPlaylists(fromIndex: number, toIndex: number): Promise<void>;
}

type Handler = (data: unknown) => void;

/** `FakeElement` that keeps the events the element dispatches. */
class RecordingElement extends FakeElement {
    readonly addEventListener = vi.fn();
    readonly dispatched: CustomEvent[] = [];
    override dispatchEvent(event?: unknown): boolean {
        this.dispatched.push(event as CustomEvent);
        return true;
    }
}

function rows(guids: string[]) {
    return guids.map((guid, index) => ({
        index,
        guid,
        name: `list ${index}`,
        trackCount: 0,
        isActive: index === 0,
    }));
}

function makeFb() {
    const handlers = new Map<string, Handler[]>();
    const pending: Array<(guids: string[]) => void> = [];
    const listed = [guidOf(0), guidOf(1), guidOf(2)];
    let holding = false;
    let setActiveAnswer: { success: boolean; code?: string } = { success: true };
    const setActive = vi.fn(async (_ref: number | string) => setActiveAnswer);
    const reorderPlaylists = vi.fn(async (_order: readonly number[] | readonly string[]) => ({
        success: true,
    }));
    const fb = {
        on: (event: string, handler: Handler) => {
            handlers.set(event, [...(handlers.get(event) ?? []), handler]);
            return () => undefined;
        },
        playlist: {
            create: vi.fn(async () => ({ success: true, index: listed.length })),
            getAll: vi.fn(
                () =>
                    new Promise((resolve) => {
                        const answer = (guids: string[]) =>
                            resolve({ success: true, count: guids.length, playlists: rows(guids) });
                        if (holding) pending.push(answer);
                        else answer(listed);
                    }),
            ),
            setActive,
            reorderPlaylists,
        },
        // The components accept window.fb only when it has the SDK's invoke; the tabs never call it.
        invoke: vi.fn(async () => ({ success: false, code: 'NOT_SUPPORTED' })),
    };
    return {
        fb,
        setActive,
        reorderPlaylists,
        failSetActive(): void {
            setActiveAnswer = { success: false, code: 'NOT_FOUND' };
        },
        /** Hold every later read until `release` answers it. */
        holdReads(): void {
            holding = true;
        },
        /** Answer the held read number `index`, counted from `0`, with these playlists. */
        release(index: number, guids: string[]): void {
            pending[index]!(guids);
        },
        emit(event: string, data: unknown): void {
            for (const h of handlers.get(event) ?? []) h(data);
        },
    };
}

type Host = ReturnType<typeof makeFb>;

async function mountTabs(host: Host): Promise<TabsInternals & RecordingElement> {
    vi.stubGlobal('window', { fb: host.fb });
    const { FbPlaylistTabs } = await import('../FbPlaylistTabs.js');
    const tabs = new FbPlaylistTabs() as unknown as TabsInternals & RecordingElement;
    // Neither touches anything the tests read; both need the Shadow DOM.
    tabs._rebuildTabs = () => undefined;
    tabs._updateActive = () => undefined;
    tabs._subscribe();
    await settle();
    return tabs;
}

function details(tabs: RecordingElement, name: string): unknown[] {
    return tabs.dispatched.filter((e) => e.type === name).map((e) => e.detail);
}

async function pointerTabs(host: Host) {
    const tabs = await mountTabs(host);
    function makeTab({ guid }: { guid: string }, index: number) {
        const style = { width: '' };
        let captured = false;
        return {
            dataset: { guid, index: String(index) }, style,
            setPointerCapture() { captured = true; },
            hasPointerCapture() { return captured; },
            getBoundingClientRect() {
                const width = parseFloat(style.width) || 100;
                return { left: index * 100, right: index * 100 + width, width };
            },
        };
    }
    let nodes = tabs._playlists.map(makeTab);
    const container = Object.assign(new EventTarget(), {
        closest: () => nodes[1],
        setPointerCapture: vi.fn(),
        getBoundingClientRect: () => ({ left: 0 }),
        scrollLeft: 0,
    });
    tabs._container = container;
    tabs._addBtn = new EventTarget();
    tabs._dropIndicator = { style: { display: 'none' } };
    tabs.shadowRoot = { querySelectorAll: () => nodes };
    tabs._rebuildTabs = () => { nodes = tabs._playlists.map(makeTab); };
    tabs._setupEvents();
    const pointer = (type: string, clientX: number) => container.dispatchEvent(
        Object.assign(new Event(type), { clientX, clientY: 0, pointerId: 1, button: 0 }),
    );
    const refresh = async (order: number[]) => {
        host.holdReads();
        host.emit('playlist:reordered', {});
        host.release(0, order.map(guidOf));
        await settle();
    };
    return { tabs, pointer, refresh, container, nodes: () => nodes };
}

describe('FbPlaylistTabs · playlists named by GUID', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.stubGlobal('HTMLElement', RecordingElement);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('lets the host name the playlist created by the add button', async () => {
        const host = makeFb();
        const tabs = await mountTabs(host);
        tabs._container = new EventTarget();
        tabs._addBtn = new EventTarget();
        tabs._setupEvents();

        tabs._addBtn.dispatchEvent(new Event('click'));
        await settle();

        expect(host.fb.playlist.create.mock.calls).toStrictEqual([[]]);
        expect(details(tabs, 'fb-playlist-add')).toEqual([{}]);
    });

    it('activates a tab by its GUID and announces index and GUID', async () => {
        const host = makeFb();
        const tabs = await mountTabs(host);

        await tabs._activatePlaylist(2);

        expect(host.setActive).toHaveBeenCalledWith(guidOf(2));
        expect(details(tabs, 'fb-playlist-select')).toEqual([{ index: 2, guid: guidOf(2) }]);
    });

    it('announces nothing when the tab\'s playlist is gone', async () => {
        const host = makeFb();
        const tabs = await mountTabs(host);
        host.failSetActive();

        await tabs._activatePlaylist(1);

        expect(details(tabs, 'fb-playlist-select')).toEqual([]);
    });

    it('reorders by GUID and reports the order both ways', async () => {
        const host = makeFb();
        const tabs = await mountTabs(host);

        await tabs._reorderPlaylists(0, 3);

        const guids = [guidOf(1), guidOf(2), guidOf(0)];
        expect(host.reorderPlaylists).toHaveBeenCalledWith(guids);
        expect(details(tabs, 'fb-playlist-reorder')).toEqual([
            { fromIndex: 0, toIndex: 3, newOrder: [1, 2, 0], newOrderGuids: guids },
        ]);
    });

    it('moves the pressed GUID after another window inserts a playlist ahead of it', async () => {
        const host = makeFb();
        const { tabs, pointer, refresh, container } = await pointerTabs(host);
        pointer('pointerdown', 140);
        pointer('pointermove', 210);
        await refresh([3, 0, 1, 2]);
        pointer('pointerup', 380);
        await settle();

        const guids = [3, 0, 2, 1].map(guidOf);
        expect(host.reorderPlaylists).toHaveBeenCalledWith(guids);
        expect(details(tabs, 'fb-playlist-reorder')).toEqual([
            { fromIndex: 2, toIndex: 4, newOrder: [0, 1, 3, 2], newOrderGuids: guids },
        ]);
        expect(container.setPointerCapture).toHaveBeenCalledWith(1);
    });

    it('cancels a drag when the pressed playlist disappears', async () => {
        const host = makeFb();
        const { tabs, pointer, refresh } = await pointerTabs(host);
        pointer('pointerdown', 140);
        pointer('pointermove', 210);
        await refresh([0, 2]);
        pointer('pointerup', 10);
        await settle();

        expect(host.reorderPlaylists).not.toHaveBeenCalled();
        expect(details(tabs, 'fb-playlist-reorder')).toEqual([]);
        expect(tabs.getAttribute('dragging')).toBeNull();
        expect(tabs._dropIndicator.style.display).toBe('none');
    });

    it('keeps resizing the same tab when a refresh rebuilds the strip', async () => {
        const host = makeFb();
        const { tabs, pointer, refresh, nodes } = await pointerTabs(host);
        pointer('pointerdown', 198);
        pointer('pointermove', 218);
        await refresh([3, 0, 1, 2]);
        expect(nodes()[2].style.width).toBe('120px');
        pointer('pointermove', 238);
        pointer('pointerup', 238);
        expect(nodes()[2].style.width).toBe('140px');
        expect(tabs._tabWidths).toEqual({ 'list 2': 140 });
    });

    it('does not save a removed tab width under its replacement', async () => {
        const host = makeFb();
        const { tabs, pointer, refresh } = await pointerTabs(host);
        pointer('pointerdown', 198);
        pointer('pointermove', 220);
        await refresh([0, 2]);
        pointer('pointerup', 220);
        expect(tabs._tabWidths).toEqual({});
    });

    it('keeps the newer read of the playlists when an older one answers last', async () => {
        const host = makeFb();
        const tabs = await mountTabs(host);
        host.holdReads();

        void tabs._loadPlaylists();
        void tabs._loadPlaylists();
        host.release(1, [guidOf(5), guidOf(6)]);
        await settle();
        host.release(0, [guidOf(0), guidOf(1), guidOf(2)]);
        await settle();

        expect(tabs._playlists.map((p) => p.guid)).toEqual([guidOf(5), guidOf(6)]);
    });

    it('finds the newly active tab by the GUID of playlist:activated', async () => {
        const host = makeFb();
        const tabs = await mountTabs(host);

        host.emit('playlist:activated', { oldIndex: 0, newIndex: 0, newGuid: guidOf(2) });
        expect(tabs._activeIndex).toBe(2);

        host.emit('playlist:activated', { oldIndex: 2, newIndex: -1, newGuid: null });
        expect(tabs._activeIndex).toBe(-1);
    });
});
