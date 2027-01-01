import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlbumTrackRef } from '../../types/generated/schema-types.js';
import type { FbLibrarySelectDetail } from '../types.js';
import { FakeElement, settle } from './playlistViewHarness.js';

// Minimal DOM surface for the actual tree rendering and gesture handlers.
// Child divs are parsed so two identical display names remain distinct nodes.
class TreeNode extends FakeElement {
    readonly dataset: Record<string, string> = {};
    readonly style = { display: '' };
    readonly children: TreeNode[] = [];
    readonly listeners = new Map<string, (event: object) => void>();
    readonly dispatched: CustomEvent[] = [];
    isConnected = true;
    parent: TreeNode | null = null;
    fragment = false;
    private _html = '';

    override getAttribute(name: string): string | null {
        if (name.startsWith('data-')) {
            return this.dataset[this.dataKey(name)] ?? null;
        }
        return super.getAttribute(name);
    }
    override setAttribute(name: string, value: string): void {
        if (name.startsWith('data-')) this.dataset[this.dataKey(name)] = value;
        else super.setAttribute(name, value);
    }
    private dataKey(name: string): string {
        return name.slice(5).replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
    }
    hasAttribute(name: string): boolean { return this.getAttribute(name) !== null; }
    hasChildNodes(): boolean { return this.children.length > 0 || !!this._html; }
    appendChild(node: TreeNode): TreeNode {
        if (node.fragment) {
            for (const child of [...node.children]) this.appendChild(child);
        } else {
            node.parent = this;
            this.children.push(node);
        }
        return node;
    }
    get nextElementSibling(): TreeNode | null {
        return this.parent?.children[this.parent.children.indexOf(this) + 1] ?? null;
    }
    set textContent(value: string) {
        this.children.length = 0;
        this._html = value;
    }
    get innerHTML(): string { return this._html; }
    set innerHTML(value: string) {
        this._html = value;
        this.children.length = 0;
        for (const match of value.matchAll(/<div\s+([^>]+)>([\s\S]*?)<\/div>/g)) {
            const child = new TreeNode();
            for (const attr of match[1].matchAll(/([\w-]+)="([^"]*)"/g)) {
                child.setAttribute(attr[1], attr[2].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
            }
            child.innerHTML = match[2];
            this.appendChild(child);
        }
    }
    private matches(selector: string): boolean {
        return selector.split(',').some((part) =>
            [...part.matchAll(/\[([\w-]+)(?:(~=|=)"?([^"\]]*)"?)?\]/g)].every(
                ([, key, op, value]) => {
                    const actual = this.getAttribute(key);
                    return op === '~=' ? !!actual?.split(' ').includes(value)
                        : op === '=' ? actual === value : actual !== null;
                },
            ),
        );
    }
    closest(selector: string): TreeNode | null {
        return this.matches(selector) ? this : this.parent?.closest(selector) ?? null;
    }
    querySelectorAll(selector: string): TreeNode[] {
        return this.children.flatMap((child) => [
            ...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector),
        ]);
    }
    querySelector(selector: string): TreeNode | null {
        return this.querySelectorAll(selector)[0] ?? null;
    }
    addEventListener(name: string, listener: (event: object) => void): void {
        this.listeners.set(name, listener);
    }
    gesture(name: string, target: TreeNode, ctrlKey = false): void {
        this.listeners.get(name)?.({ target, ctrlKey, preventDefault() {}, clientX: 4, clientY: 5 });
    }
    override dispatchEvent(event?: CustomEvent): boolean {
        if (event) this.dispatched.push(event);
        return true;
    }
}

interface Group {
    name: string;
    albumArtist?: string;
    albumId?: string;
    tracks?: AlbumTrackRef[];
}

interface TreeInternals {
    _container: TreeNode;
    _view: 'artist' | 'album' | 'genre';
    _items: Group[];
    _setupEvents(): void;
    _rebuildTree(): void;
    _toggleNode(key: string, node: TreeNode): Promise<void>;
    addToPlaylist(key: string, type: string, artist?: string,
        options?: { albumId?: string; tracks?: AlbumTrackRef[] }): Promise<void>;
}

const ACTIVE_GUID = '{00000000-0000-0000-0000-00000000000A}';

function makeHost() {
    return {
        on: vi.fn(),
        invoke: vi.fn(),
        playlist: {
            getActive: vi.fn().mockResolvedValue({ success: true, found: true, guid: ACTIVE_GUID }),
        },
        library: {
            getArtistAlbums: vi.fn().mockResolvedValue({ success: true, albums: [] }),
            getAlbumTracks: vi.fn().mockResolvedValue({ success: true, tracks: [] }),
            getArtistTracks: vi.fn().mockResolvedValue({ success: true, tracks: [] }),
            search: vi.fn().mockResolvedValue({ success: true, tracks: [] }),
            addToPlaylist: vi.fn().mockResolvedValue({ success: true, added: 1 }),
        },
    };
}

async function mount(host: ReturnType<typeof makeHost>, view: TreeInternals['_view'], items: Group[]) {
    vi.stubGlobal('window', { fb: host });
    const { FbLibraryTree } = await import('../FbLibraryTree.js');
    const tree = new FbLibraryTree() as unknown as TreeInternals & TreeNode;
    tree._container = new TreeNode();
    tree._view = view;
    tree._items = items;
    tree._setupEvents();
    tree._rebuildTree();
    return tree;
}

function detail(tree: TreeNode, eventName = 'fb-library-select'): FbLibrarySelectDetail {
    const events = tree.dispatched.filter((event) => event.type === eventName);
    return events[events.length - 1]?.detail;
}

function ref(path: string, subsong?: number): AlbumTrackRef {
    return { path, absolutePath: path, trackNumber: 1, ...(subsong === undefined ? {} : { subsong }) };
}

describe('FbLibraryTree', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.stubGlobal('HTMLElement', TreeNode);
        vi.stubGlobal('CSS', { escape: (value: string) => value });
        vi.stubGlobal('document', {
            createElement: () => new TreeNode(),
            createDocumentFragment: () => Object.assign(new TreeNode(), { fragment: true }),
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('expands equal display names independently and restores each identity after rebuilding', async () => {
        const host = makeHost();
        host.library.getAlbumTracks.mockImplementation(async (_name, _artist, options) => ({
            success: true, tracks: [ref(options?.albumId === 'album1:b90041' ? 'one.cue' : 'two.cue', 2)],
        }));
        const items = ['album1:b90041', 'album1:ba0041'].map((albumId) => ({
            name: '\uFFFD', albumArtist: 'A', albumId,
        }));
        const tree = await mount(host, 'album', items);
        const nodes = tree._container.querySelectorAll('[data-type=group]');

        for (const node of nodes) await tree._toggleNode(node.dataset.key, node);

        expect(nodes.map((node) => node.hasAttribute('expanded'))).toEqual([true, true]);
        expect(host.library.getAlbumTracks.mock.calls.map((call) => call.slice(0, 3))).toEqual([
            ['\uFFFD', 'A', { albumId: items[0].albumId }],
            ['\uFFFD', 'A', { albumId: items[1].albumId }],
        ]);
        expect(tree._container.querySelectorAll('[data-type=track]').map((node) => node.dataset.key))
            .toEqual(['one.cue|subsong:2', 'two.cue|subsong:2']);

        tree._rebuildTree();
        await settle();
        expect(tree._container.querySelectorAll('[expanded]')).toHaveLength(2);
        expect(host.library.getAlbumTracks).toHaveBeenCalledTimes(4);
    });

    it.each(['click', 'dblclick', 'contextmenu'])('carries albumId through %s events and public actions', async (gesture) => {
        const host = makeHost();
        host.library.getAlbumTracks.mockResolvedValue({ success: true, tracks: [ref('album.cue', 3)] });
        const tree = await mount(host, 'album', [{ name: '\uFFFD', albumArtist: '', albumId: 'album1:b900' }]);
        const node = tree._container.querySelector('[data-type=group]')!;

        tree._container.gesture(gesture, node);
        const event = detail(tree, gesture === 'dblclick' ? 'fb-library-play'
            : gesture === 'contextmenu' ? 'fb-library-context' : 'fb-library-select');

        expect(event).toMatchObject({ key: '\uFFFD', artist: '', albumId: 'album1:b900' });
        if (gesture !== 'dblclick') expect(event.selected[0]).toMatchObject({ albumId: 'album1:b900' });
        await tree.addToPlaylist(event.key, event.type, event.artist, event);
        expect(host.library.getAlbumTracks).toHaveBeenCalledWith('\uFFFD', '', { albumId: 'album1:b900' });
        expect(host.library.addToPlaylist).toHaveBeenCalledWith(['album.cue|subsong:3'], ACTIVE_GUID);
    });

    it.each(['click', 'dblclick', 'contextmenu'])('keeps each same-named artist album member set in %s events', async (gesture) => {
        const host = makeHost();
        const tracks = [[ref('shared.cue', 1)], [ref('shared.cue', 2)]];
        host.library.getArtistAlbums.mockResolvedValue({ success: true,
            albums: tracks.map((members) => ({ name: '\uFFFD', tracks: members })),
        });
        const tree = await mount(host, 'artist', [{ name: 'A' }]);
        const group = tree._container.querySelector('[data-type=group]')!;
        await tree._toggleNode(group.dataset.key, group);
        const nodes = tree._container.querySelectorAll('[data-type=album]');
        expect(nodes).toHaveLength(2);

        for (const [index, node] of nodes.entries()) {
            tree._container.gesture(gesture, node, true);
            const event = detail(tree, gesture === 'dblclick' ? 'fb-library-play'
                : gesture === 'contextmenu' ? 'fb-library-context' : 'fb-library-select');
            expect(event).toMatchObject({ key: '\uFFFD', artist: 'A', tracks: tracks[index] });
            await tree.addToPlaylist(event.key, event.type, event.artist, event);
        }

        expect(host.library.addToPlaylist.mock.calls).toEqual([
            [['shared.cue|subsong:1'], ACTIVE_GUID], [['shared.cue|subsong:2'], ACTIVE_GUID],
        ]);
        expect(host.library.getArtistTracks).not.toHaveBeenCalled();
        expect(host.library.getArtistAlbums).toHaveBeenCalledWith('A');
        if (gesture === 'click') expect(detail(tree).selected.map((entry) => entry.tracks)).toEqual(tracks);
    });

    it('treats an explicit empty member set as authoritative', async () => {
        const host = makeHost();
        host.library.getArtistTracks.mockResolvedValue({ success: true, tracks: [{ ...ref('wrong.flac'), album: 'Album' }] });
        host.library.getArtistAlbums.mockResolvedValue({ success: true, albums: [{ name: 'Album', tracks: [] }] });
        const tree = await mount(host, 'artist', [{ name: 'A' }]);
        const group = tree._container.querySelector('[data-type=group]')!;
        await tree._toggleNode(group.dataset.key, group);
        tree._container.gesture('click', tree._container.querySelector('[data-type=album]')!);
        const event = detail(tree);

        expect(event.tracks).toEqual([]);
        await tree.addToPlaylist(event.key, event.type, event.artist, event);
        expect(host.library.getArtistTracks).not.toHaveBeenCalled();
        expect(host.library.addToPlaylist).not.toHaveBeenCalled();
    });

    it('uses the existing artist-name filter only when the host omits member references', async () => {
        const host = makeHost();
        host.library.getArtistTracks.mockResolvedValue({ success: true, tracks: [
            { ...ref('album.cue', 2), album: 'Album' },
            { ...ref('other.flac'), album: 'Other' },
        ] });
        host.library.getArtistAlbums.mockResolvedValue({ success: true, albums: [{ name: 'Album' }] });
        const tree = await mount(host, 'artist', [{ name: 'A' }]);
        const group = tree._container.querySelector('[data-type=group]')!;
        await tree._toggleNode(group.dataset.key, group);
        tree._container.gesture('click', tree._container.querySelector('[data-type=album]')!);
        const event = detail(tree);

        expect(event).not.toHaveProperty('tracks');
        await tree.addToPlaylist(event.key, event.type, event.artist, event);

        expect(host.library.getArtistTracks).toHaveBeenCalledWith('A', Number.MAX_SAFE_INTEGER);
        expect(host.library.addToPlaylist).toHaveBeenCalledWith(['album.cue|subsong:2'], ACTIVE_GUID);
    });

    it('keeps a literal replacement-character album separate from opaque album identities', async () => {
        const host = makeHost();
        const tree = await mount(host, 'album', [
            { name: '\uFFFD', albumArtist: 'A', albumId: 'album1:b90041' },
            { name: '\uFFFD', albumArtist: 'A', albumId: 'album1:ba0041' },
            { name: '\uFFFD', albumArtist: 'A' },
        ]);
        const nodes = tree._container.querySelectorAll('[data-type=group]');

        for (const node of nodes) await tree._toggleNode(node.dataset.key, node);

        expect(nodes.map((node) => node.hasAttribute('expanded'))).toEqual([true, true, true]);
        expect(host.library.getAlbumTracks.mock.calls.map((call) => call[2]?.albumId))
            .toEqual(['album1:b90041', 'album1:ba0041', undefined]);
        tree._container.gesture('click', nodes[2]);
        expect(detail(tree)).not.toHaveProperty('albumId');
    });

    it.each(['artist', 'genre'] as const)('preserves subsongs in whole %s group actions', async (view) => {
        const host = makeHost();
        const tracks = [ref('shared.cue', 1), ref('shared.cue', 2)].map((t) => ({ ...t, genre: 'Group' }));
        host.library.getArtistTracks.mockResolvedValue({ success: true, tracks });
        host.library.search.mockResolvedValue({ success: true, tracks });
        const tree = await mount(host, view, [{ name: 'Group' }]);

        await tree.addToPlaylist('Group', 'group');

        expect(host.library.addToPlaylist).toHaveBeenCalledWith([
            'shared.cue|subsong:1', 'shared.cue|subsong:2',
        ], ACTIVE_GUID);
    });

    it.each(['artist', 'album', 'genre'] as const)('pins the playlist before the %s group lookup', async (view) => {
        const host = makeHost();
        let active = ACTIVE_GUID;
        host.playlist.getActive.mockImplementation(async () => ({ success: true, found: true, guid: active }));
        const lookup = view === 'artist' ? host.library.getArtistTracks
            : view === 'album' ? host.library.getAlbumTracks : host.library.search;
        lookup.mockImplementation(async () => {
            active = '{00000000-0000-0000-0000-00000000000B}';
            return { success: true, tracks: [{ ...ref('song.flac'), genres: ['Group'], genre: 'Group' }] };
        });
        const tree = await mount(host, view, [{ name: 'Group' }]);
        const adding = tree.addToPlaylist('Group', 'group');
        tree._view = view === 'album' ? 'artist' : 'album';
        await adding;
        expect(lookup).toHaveBeenCalledTimes(1);
        expect(host.library.addToPlaylist).toHaveBeenCalledWith(['song.flac'], ACTIVE_GUID);
        expect(detail(tree, 'fb-library-added')).toEqual({ count: 1, type: 'group', key: 'Group' });
    });

    it.each([
        { success: false, code: 'OPERATION_FAILED' },
        { success: true, found: false },
        { success: true, found: true, index: 0 },
    ])('skips writes when the active playlist has no usable GUID (%o)', async (answer) => {
        const host = makeHost();
        host.playlist.getActive.mockResolvedValue(answer);
        const tree = await mount(host, 'artist', []);
        await tree.addToPlaylist('one.flac', 'track');
        expect(host.library.addToPlaylist).not.toHaveBeenCalled();
        expect(detail(tree, 'fb-library-added')).toBeUndefined();
    });

    it.each(['NOT_FOUND', 'LOCKED'])('does not retarget or announce a failed add on %s', async (code) => {
        const host = makeHost();
        host.library.addToPlaylist.mockResolvedValue({ success: false, code });
        const tree = await mount(host, 'artist', []);
        await tree.addToPlaylist('one.flac', 'track');
        expect(host.library.addToPlaylist.mock.calls).toEqual([[['one.flac'], ACTIVE_GUID]]);
        expect(detail(tree, 'fb-library-added')).toBeUndefined();
    });

    it('matches complete genre tags even when the display text contains a quote and a comma', async () => {
        const host = makeHost();
        const genre = '12" Mix';
        const tracks = [
            { ...ref('shared.cue', 1), genres: ['Pop', genre, genre], genre: 'Pop, 12" Mix, 12" Mix' },
            { ...ref('other.flac'), genres: ['12x Mix', '12" Mix, Pop'], genre: '12x Mix, 12" Mix, Pop' },
            { ...ref('untagged.flac'), genres: [], genre },
            { ...ref('shared.cue', 2), genres: [genre], genre },
        ];
        host.library.search.mockResolvedValue({ success: true, tracks, hasMore: false });
        const tree = await mount(host, 'genre', [{ name: genre }]);
        await tree._toggleNode(genre, tree._container.querySelector('[data-type=group]')!);
        await tree.addToPlaylist(genre, 'group');

        const expected = ['shared.cue|subsong:1', 'shared.cue|subsong:2'];
        expect(tree._container.querySelectorAll('[data-type=track]').map((node) => node.dataset.key))
            .toEqual(expected);
        expect(host.library.addToPlaylist.mock.calls[0][0]).toEqual(expected);
    });

    it('pages past 5000 case variants for both expansion and addition, counting only exact matches', async () => {
        const host = makeHost();
        const tracks = [
            ...Array.from({ length: 5000 }, () => ({ ...ref('other.flac'), genres: ['Rock'], genre: 'Rock' })),
            ...Array.from({ length: 501 }, (_, i) => ({ ...ref('rock.cue', i + 1), genres: ['rock'], genre: 'rock' })),
        ];
        host.library.search.mockImplementation(async (_query, limit, { offset = 0 } = {}) => ({
            success: true, tracks: tracks.slice(offset, offset + limit),
            total: tracks.length, hasMore: offset + limit < tracks.length,
        }));
        const tree = await mount(host, 'genre', [{ name: 'rock' }]);
        await tree._toggleNode('rock', tree._container.querySelector('[data-type=group]')!);
        const visible = tree._container.querySelectorAll('[data-type=track]');
        expect(visible).toHaveLength(500);
        expect(visible[0].dataset.key).toBe('rock.cue|subsong:1');
        expect(visible[499].dataset.key).toBe('rock.cue|subsong:500');
        await tree.addToPlaylist('rock', 'group');
        expect(host.library.addToPlaylist.mock.calls[0][0]).toEqual(
            Array.from({ length: 501 }, (_, i) => `rock.cue|subsong:${i + 1}`),
        );
    });

    it('advances by candidates in short pages and stops before an incomplete search can add tracks', async () => {
        const host = makeHost();
        host.library.search.mockResolvedValueOnce({
            success: true, tracks: [{ ...ref('one'), genre: 'rock' }, { ...ref('other'), genre: 'Rock' }],
            hasMore: true, total: 3,
        }).mockResolvedValueOnce({ success: false, code: 'OPERATION_FAILED' });
        const tree = await mount(host, 'genre', [{ name: 'rock' }]);
        await tree.addToPlaylist('rock', 'group');
        expect(host.library.search).toHaveBeenNthCalledWith(2, 'genre IS "rock"', 5000, { offset: 2 });
        expect(host.library.addToPlaylist).not.toHaveBeenCalled();
    });

    it.each([
        { tracks: [], requests: 1 },
        { tracks: [{ ...ref('case'), genre: 'Rock' }], requests: 32 },
    ])('stops at $requests requests when the host keeps claiming more results', async ({ tracks, requests }) => {
        const host = makeHost();
        host.library.search.mockResolvedValue({ success: true, tracks, hasMore: true });
        const tree = await mount(host, 'genre', [{ name: 'rock' }]);
        await tree.addToPlaylist('rock', 'group');
        expect(host.library.search).toHaveBeenCalledTimes(requests);
        expect(host.library.addToPlaylist).not.toHaveBeenCalled();
    });

    it.each([
        // [genre, query sent, genre of each row the host returns, rows that belong to it]
        ['12" Mix', 'genre IS "12? Mix"', { a: '12" Mix', b: 'Pop, 12" Mix', c: '12x Mix' }, ['a', 'b']],
        ['b\\s', 'genre IS "b\\s"', { a: 'b\\s' }, ['a']],
        ['Rock*', 'genre IS "Rock*"', { a: 'Rock*', b: 'Rock Opera' }, ['a']],
        ['rock', 'genre IS "rock"', { a: 'rock', b: 'Rock' }, ['a']],
        ['Folk, World', 'genre IS "Folk, World"', { a: 'Folk, World, Pop' }, ['a']],
    ])('lists and adds only the tracks of genre %s', async (genre, query, rows, expected) => {
        const host = makeHost();
        const tracks = Object.entries(rows).map(([title, value]) => ({ ...ref(title), genre: value }));
        host.library.search.mockResolvedValue({ success: true, tracks });
        const tree = await mount(host, 'genre', [{ name: genre }]);
        const node = tree._container.querySelector('[data-type=group]')!;

        await tree._toggleNode(genre, node);
        await tree.addToPlaylist(genre, 'group');

        expect(host.library.search.mock.calls.map((call) => call[0])).toEqual([query, query]);
        expect(node.nextElementSibling!.querySelectorAll('[data-type=track]').map((n) => n.dataset.key))
            .toEqual(expected);
        expect(host.library.addToPlaylist).toHaveBeenCalledWith(expected, ACTIVE_GUID);
    });
});
