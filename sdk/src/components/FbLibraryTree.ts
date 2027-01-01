import { FbBaseElement } from './FbBaseElement.js';
import { formatTime } from './constants.js';
import { getFb } from './runtime.js';
import { trackKeyOf } from './trackKey.js';
import type { AlbumTrackRef } from '../types/generated/schema-types.js';
import type {
    FbLibraryAddedDetail,
    FbLibraryContextDetail,
    FbLibraryPlayDetail,
    FbLibrarySelectDetail,
    FbLibrarySelectionEntry,
} from './types.js';

type LibraryView = 'artist' | 'album' | 'genre';

interface LibraryGroupItem {
    name?: string;
    trackCount?: number;
    /** Album view only; with `name` it identifies albums without `albumId`. */
    albumArtist?: string;
    albumId?: string;
}

interface LibraryAlbumChild {
    name?: string;
    trackCount?: number;
    tracks?: AlbumTrackRef[];
}

interface LibraryTrackChild {
    title?: string;
    duration?: number;
    path?: string;
    absolutePath?: string;
    album?: string;
    genre?: string;
    genres?: string[];
    handle?: string;
    subsong?: number;
}

/** The name `library.getArtistAlbums` gives the tracks that have no `album` tag. */
const UNKNOWN_ALBUM = '(Unknown Album)';

// Each page reruns the library query, even when none of the candidates match exactly.
const MAX_GENRE_PAGES = 32;

const HEADER_LABELS: Record<LibraryView, string> = {
    artist: 'All Artists',
    album: 'All Albums',
    genre: 'All Genres',
};

/**
 * `<fb-library-tree>` — typed library tree (artist / album / genre views).
 *
 * Renders top-level groups (artists, albums, or genres depending on
 * the `view` attribute) and lazily expands the children of each group
 * via `fb.library.getArtistAlbums` / `getAlbumTracks` / `search`. Album
 * groups carry their album artist as `data-artist`, and events report it
 * as `artist`. Events also carry `albumId` or artist album `tracks` when
 * provided by the host; pass these to `addToPlaylist` to preserve identity.
 *
 * Selection model mirrors the DUI library viewer:
 * - Plain click       — single select.
 * - Ctrl / Cmd click  — toggle this row.
 * - Shift click       — range select from the previous anchor.
 * - Right click       — if the row is not selected, single-select it
 *                       first, then emit `fb-library-context` so theme
 *                       code can `fb.ui.showCustomMenu`.
 *
 * Events:
 * - `fb-library-select`   — selection changed (`{ key, type, view, artist?, selected }`).
 * - `fb-library-play`     — row double-clicked.
 * - `fb-library-context`  — right-click (`{ ..., x, y, selected }`).
 * - `fb-library-added`    — internal helper-only; emitted when the
 *                           component proactively adds tracks via
 *                           {@link FbLibraryTree.addToPlaylist}.
 *
 * Attributes (all observed):
 * - `view`   — `'artist' | 'album' | 'genre'` (default `'artist'`).
 * - `sort`   — stored, default `'name'`; it does not change the tree.
 * - `filter` — stored, default empty; it does not change the tree.
 *
 * Reflects host attributes: `view`, `item-count`.
 */
export class FbLibraryTree extends FbBaseElement {
    private _container!: HTMLElement;
    private _view: LibraryView = 'artist';
    private _sort = 'name';
    private _filter = '';
    private _items: LibraryGroupItem[] = [];
    private _expanded = new Set<string>();
    private _loading = false;
    private _lastSelected: HTMLElement | null = null;
    private readonly _albumTracks = new WeakMap<HTMLElement, AlbumTrackRef[]>();
    /**
     * Monotonic counter bumped whenever the component enters a new
     * display generation — view / sort / filter change, or disconnect.
     * Every async `_loadItems` / `_loadChildren` call captures the current
     * value and bails if a newer generation started while the host call
     * was in flight, preventing stale results from clobbering the active
     * view or mutating a detached DOM.
     */
    private _generation = 0;

    static get observedAttributes(): string[] {
        return ['view', 'sort', 'filter'];
    }

    attributeChangedCallback(name: string): void {
        if (!this._domReady) return;
        if (name === 'view') {
            this._view =
                (this.getAttribute('view') as LibraryView) || 'artist';
            this._expanded.clear();
            this._generation++;
            void this._loadItems();
        }
        if (name === 'sort') {
            this._sort = this.getAttribute('sort') || 'name';
            this._generation++;
            void this._loadItems();
        }
        if (name === 'filter') {
            this._filter = this.getAttribute('filter') || '';
            this._generation++;
            void this._loadItems();
        }
    }

    override disconnectedCallback(): void {
        // Invalidate any in-flight `_loadItems` / `_loadChildren`
        // dispatches before the base class tears down subscriptions.
        this._generation++;
        super.disconnectedCallback();
    }

    protected override _buildDOM(): void {
        this._view = (this.getAttribute('view') as LibraryView) || 'artist';
        this._sort = this.getAttribute('sort') || 'name';
        this._filter = this.getAttribute('filter') || '';

        const root = this.shadowRoot;
        if (!root) return;
        root.innerHTML =
            `<style>${FbBaseElement.baseCSS}` +
            `:host{display:block;overflow-y:auto}` +
            `[part=container]{display:flex;flex-direction:column}` +
            `[part~=node]{display:flex;align-items:center;cursor:pointer;gap:4px}` +
            `[part~=child]{display:flex;align-items:center;cursor:pointer;gap:4px}` +
            `</style>` +
            `<div part="container" role="tree"></div>`;
        this._container = this._$<HTMLElement>('[part=container]')!;
    }

    protected override _setupEvents(): void {
        this._listen(this._container, 'click', (e: Event) => {
            const me = e as MouseEvent;
            const target = me.target as HTMLElement | null;
            const node = target?.closest(
                '[part~=node],[part~=child]',
            ) as HTMLElement | null;
            if (!node) return;
            const key = node.dataset.key || '';
            const type = node.dataset.type || '';
            if (type === 'header') return;

            if (type === 'group') {
                // Click on the disclosure caret only — toggle without
                // changing the selection.
                if (target?.closest('[part=node-toggle]')) {
                    void this._toggleNode(key, node);
                    return;
                }
                this._selectNode(node, me.ctrlKey || me.metaKey, me.shiftKey);
                this._emit<FbLibrarySelectDetail>('fb-library-select', {
                    key,
                    type,
                    view: this._view,
                    artist: node.dataset.artist,
                    ...this._getNodeOptions(node),
                    selected: this._getSelectedInfo(),
                });
            } else if (type === 'album' || type === 'track') {
                this._selectNode(node, me.ctrlKey || me.metaKey, me.shiftKey);
                this._emit<FbLibrarySelectDetail>('fb-library-select', {
                    key,
                    type,
                    view: this._view,
                    artist: node.dataset.artist,
                    ...this._getNodeOptions(node),
                    selected: this._getSelectedInfo(),
                });
            }
        });

        this._listen(this._container, 'dblclick', (e: Event) => {
            const target = (e as MouseEvent).target as HTMLElement | null;
            const node = target?.closest(
                '[part~=node],[part~=child]',
            ) as HTMLElement | null;
            if (!node) return;
            const key = node.dataset.key || '';
            const type = node.dataset.type || '';
            this._emit<FbLibraryPlayDetail>('fb-library-play', {
                key,
                type,
                view: this._view,
                artist: node.dataset.artist,
                ...this._getNodeOptions(node),
            });
        });

        this._listen(this._container, 'contextmenu', (e: Event) => {
            const me = e as MouseEvent;
            const target = me.target as HTMLElement | null;
            const node = target?.closest(
                '[part~=node],[part~=child]',
            ) as HTMLElement | null;
            if (!node) return;
            me.preventDefault();
            const type = node.dataset.type || '';
            if (type === 'header') return;
            // DUI behaviour: right-click on an unselected row → single-
            // select it first so the context menu reflects what the
            // user clicked, not the previous selection.
            if (!node.hasAttribute('selected')) {
                this._selectNode(node, false, false);
                this._emit<FbLibrarySelectDetail>('fb-library-select', {
                    key: node.dataset.key || '',
                    type,
                    view: this._view,
                    artist: node.dataset.artist,
                    ...this._getNodeOptions(node),
                    selected: this._getSelectedInfo(),
                });
            }
            this._emit<FbLibraryContextDetail>('fb-library-context', {
                key: node.dataset.key || '',
                type,
                view: this._view,
                artist: node.dataset.artist,
                ...this._getNodeOptions(node),
                x: me.clientX,
                y: me.clientY,
                selected: this._getSelectedInfo(),
            });
        });
    }

    protected override _subscribe(): void {
        const reload = (): void => {
            this._items = [];
            void this._loadItems();
        };
        this._sub('library:itemsAdded', reload);
        this._sub('library:itemsRemoved', reload);
        // Albums, genres and artists come from tags, which a hook change leaves alone.
        this._sub('library:itemsModified', (e) => {
            if (!e.fromHook) reload();
        });
        this._sub('library:initialized', reload);
        void this._loadItems();
    }

    private async _toggleNode(key: string, node: HTMLElement): Promise<void> {
        const nodeKey = node.dataset.nodeKey ?? key;
        if (this._expanded.has(nodeKey)) {
            this._expanded.delete(nodeKey);
            node.removeAttribute('expanded');
            const toggle = node.querySelector('[part=node-toggle]');
            if (toggle) toggle.textContent = '\u25B8';
            const children = node.nextElementSibling as HTMLElement | null;
            if (children?.getAttribute('part') === 'node-children') {
                children.style.display = 'none';
            }
        } else {
            this._expanded.add(nodeKey);
            node.setAttribute('expanded', '');
            const toggle = node.querySelector('[part=node-toggle]');
            if (toggle) toggle.textContent = '\u25BE';
            const children = node.nextElementSibling as HTMLElement | null;
            if (children?.getAttribute('part') === 'node-children') {
                children.style.display = '';
                if (!children.hasChildNodes()) {
                    await this._loadChildren(
                        key, children, node.dataset.artist, node.dataset.albumId,
                    );
                }
            }
        }
    }

    private async _loadItems(): Promise<void> {
        if (this._loading) return;
        this._loading = true;
        const fb = getFb();
        const gen = this._generation;

        try {
            let items: LibraryGroupItem[] = [];
            switch (this._view) {
                case 'album': {
                    const result = (await fb.library.getAlbums(5000)) as
                        | { albums?: LibraryGroupItem[] }
                        | null;
                    items = result?.albums || [];
                    break;
                }
                case 'genre': {
                    const result = (await fb.library.getGenres()) as
                        | {
                              items?: LibraryGroupItem[];
                              genres?: LibraryGroupItem[];
                          }
                        | null;
                    items = result?.items || result?.genres || [];
                    break;
                }
                case 'artist':
                default: {
                    const result = (await fb.library.getArtists(5000)) as
                        | { items?: LibraryGroupItem[] }
                        | null;
                    items = result?.items || [];
                    break;
                }
            }
            // Generation guard: view / sort / filter / disconnect happened
            // while the host call was in flight — drop the late result.
            if (gen !== this._generation || !this.isConnected) return;
            this._items = items;
            this._rebuildTree();
        } catch {
            if (gen !== this._generation || !this.isConnected) return;
            this._items = [];
            this._rebuildTree();
        } finally {
            this._loading = false;
        }
    }

    private _rebuildTree(): void {
        const view = this._view;
        const totalCount = this._items.length;
        const frag = document.createDocumentFragment();

        // Header row
        const header = document.createElement('div');
        header.setAttribute('part', 'header');
        header.dataset.type = 'header';
        header.setAttribute('role', 'treeitem');
        header.innerHTML =
            `<span part="node-label">${HEADER_LABELS[view] || HEADER_LABELS.artist}</span>` +
            `<span part="node-count">(${totalCount})</span>`;
        frag.appendChild(header);

        for (const item of this._items) this._appendGroup(frag, item, view);

        this._container.textContent = '';
        this._container.appendChild(frag);
        this.setAttribute('item-count', totalCount.toString());
        this.setAttribute('view', view);

        // Repopulate previously expanded groups (cache miss → refetch).
        for (const key of this._expanded) {
            const node = this._container.querySelector(
                `[data-node-key="${CSS.escape(key)}"][expanded]`,
            ) as HTMLElement | null;
            if (node) {
                const children = node.nextElementSibling as HTMLElement | null;
                if (
                    children?.getAttribute('part') === 'node-children' &&
                    !children.hasChildNodes()
                ) {
                    void this._loadChildren(
                        node.dataset.key || '', children, node.dataset.artist, node.dataset.albumId,
                    );
                }
            }
        }
    }

    /** Append one top-level group row and its (initially empty) children container. */
    private _appendGroup(
        frag: DocumentFragment,
        item: LibraryGroupItem,
        view: LibraryView,
    ): void {
        const name = item.name || '(Unknown)';
        const key = name;
        const nodeKey = view === 'album'
            ? item.albumId ?? JSON.stringify([name, item.albumArtist ?? ''])
            : key;
        const count = item.trackCount || 0;
        const expanded = this._expanded.has(nodeKey);

        const node = document.createElement('div');
        node.setAttribute('part', 'node');
        node.dataset.key = key;
        node.dataset.nodeKey = nodeKey;
        node.dataset.type = 'group';
        // An album is its name plus its album artist; the name alone can
        // stand for several albums.
        if (view === 'album') {
            node.dataset.artist = item.albumArtist ?? '';
            if (item.albumId !== undefined) node.dataset.albumId = item.albumId;
        }
        node.setAttribute('role', 'treeitem');
        if (expanded) node.setAttribute('expanded', '');
        node.innerHTML =
            `<span part="node-toggle">${expanded ? '\u25BE' : '\u25B8'}</span>` +
            `<span part="node-label">${this._escHtml(name)}</span>` +
            `<span part="node-count">(${count})</span>`;
        frag.appendChild(node);

        const childrenDiv = document.createElement('div');
        childrenDiv.setAttribute('part', 'node-children');
        childrenDiv.setAttribute('role', 'group');
        if (!expanded) childrenDiv.style.display = 'none';
        frag.appendChild(childrenDiv);
    }

    /**
     * Tracks that have `genre` as one of their genre values.
     *
     * The query only narrows the candidates. In foobar2000 queries `*` and `?`
     * are wildcards, a double quote cannot be escaped, and a lowercase letter
     * also matches the uppercase one.
     */
    private async _genreTracks(genre: string, limit: number, generation?: number): Promise<LibraryTrackChild[]> {
        const query = `genre IS "${genre.replace(/"/g, '?')}"`;
        const { library } = getFb();
        const matches: LibraryTrackChild[] = [];
        let offset = 0;
        for (let page = 0; page < MAX_GENRE_PAGES; page++) {
            const result = await library.search(query, limit, { offset });
            if (generation !== undefined && generation !== this._generation) return [];
            if (!result || result.success === false) return [];
            const { items, tracks }: { items?: LibraryTrackChild[]; tracks?: LibraryTrackChild[] } = result;
            const rows = items ?? tracks ?? [];
            for (const track of rows) {
                // A comma can belong to a tag. Only use the joined text when the host omits genres.
                const belongs = track.genres?.includes(genre) ?? `, ${track.genre ?? ''}, `.includes(`, ${genre}, `);
                if (belongs) matches.push(track);
                if (matches.length === limit) return matches;
            }
            offset += rows.length;
            if (!rows.length || !result.hasMore || offset >= result.total) break;
        }
        return matches;
    }

    private async _loadChildren(
        key: string,
        container: HTMLElement,
        artist?: string,
        albumId?: string,
    ): Promise<void> {
        const fb = getFb();
        const gen = this._generation;
        try {
            let html = '';
            let artistAlbums: LibraryAlbumChild[] = [];
            const view = this._view;

            if (view === 'artist') {
                const result = (await fb.library.getArtistAlbums(key)) as
                    | { albums?: LibraryAlbumChild[] }
                    | null;
                const albums = result?.albums || [];
                artistAlbums = albums;
                html = albums
                    .map(
                        (a) =>
                            `<div part="child" data-key="${this._escAttr(a.name || '')}" data-type="album" ` +
                            `data-artist="${this._escAttr(key)}" role="treeitem">` +
                            `<span part="node-label">${this._escHtml(a.name || '(Unknown Album)')}</span>` +
                            `<span part="node-count">(${a.trackCount || 0})</span></div>`,
                    )
                    .join('');
            } else if (view === 'album') {
                const result = (await fb.library.getAlbumTracks(
                    key,
                    artist ?? '',
                    albumId !== undefined ? { albumId } : undefined,
                )) as
                    | {
                          items?: LibraryTrackChild[];
                          tracks?: LibraryTrackChild[];
                      }
                    | null;
                const tracks = result?.items || result?.tracks || [];
                html = tracks
                    .map(
                        (t) =>
                            `<div part="child" data-key="${this._escAttr(trackKeyOf(t))}" ` +
                            `data-type="track" role="treeitem">` +
                            `<span part="node-label">${this._escHtml(t.title || '(Unknown)')}</span>` +
                            `<span part="node-count">${formatTime(t.duration || 0)}</span></div>`,
                    )
                    .join('');
            } else if (view === 'genre') {
                const tracks = await this._genreTracks(key, 500, gen);
                html = tracks
                    .map(
                        (t) =>
                            `<div part="child" data-key="${this._escAttr(trackKeyOf(t))}" ` +
                            `data-type="track" role="treeitem">` +
                            `<span part="node-label">${this._escHtml(t.title || '(Unknown)')}</span>` +
                            `<span part="node-count">${formatTime(t.duration || 0)}</span></div>`,
                    )
                    .join('');
            }
            // Generation guard: disconnect or view / sort / filter change
            // happened while we awaited; drop the result and leave any
            // detached container untouched (GC handles cleanup).
            if (
                gen !== this._generation ||
                !this.isConnected ||
                !container.isConnected
            )
                return;
            container.innerHTML =
                html ||
                '<div part="child" data-type="empty" role="treeitem"><span part="node-label">(empty)</span></div>';
            // Display names can collide, so membership belongs to each rendered node.
            container.querySelectorAll<HTMLElement>('[data-type=album]').forEach((node, index) => {
                const tracks = artistAlbums[index]?.tracks;
                if (tracks !== undefined) this._albumTracks.set(node, tracks);
            });
        } catch {
            if (
                gen !== this._generation ||
                !this.isConnected ||
                !container.isConnected
            )
                return;
            container.innerHTML =
                '<div part="child" data-type="empty" role="treeitem"><span part="node-label">(failed to load)</span></div>';
        }
    }

    /**
     * Add a row's tracks to the playlist active when the action starts.
     * If that playlist is removed during lookup, no tracks are added.
     * Themes typically wire this into the right-click context menu;
     * exposed publicly so callers don't have to re-implement the same
     * fan-out logic.
     *
     * @param key - The row's `key`, as event details carry it.
     * @param type - The row's `type`.
     * @param artist - The row's `artist` from the same event detail: the
     *   parent artist of an album row, or the album artist of a group in the
     *   album view. An album group needs it to tell same-named albums apart.
     * @param options - The same event's `albumId` and `tracks`. Member references
     *   select that row's tracks, including subsongs; an empty array adds nothing.
     */
    async addToPlaylist(
        key: string,
        type: string,
        artist?: string,
        options?: Pick<FbLibrarySelectionEntry, 'albumId' | 'tracks'>,
    ): Promise<void> {
        const fb = getFb();
        try {
            const view = this._view;
            const active = await fb.playlist.getActive();
            if (active.success === false || !active.found || !active.guid) return;
            const guid = active.guid;
            let paths: string[] = [];
            if (type === 'track') {
                paths = [key];
            } else if (type === 'album' && options?.tracks !== undefined) {
                paths = options.tracks.map(trackKeyOf).filter(Boolean);
            } else if (type === 'album') {
                // An album row under an artist stands for that artist's tracks
                // on it, as `getArtistAlbums` counted them; the whole album may
                // hold more. Tracks without an `album` tag have an empty
                // `album` field and sit under the `(Unknown Album)` row.
                const result = (await fb.library.getArtistTracks(
                    artist || '',
                    Number.MAX_SAFE_INTEGER,
                )) as
                    | {
                          items?: LibraryTrackChild[];
                          tracks?: LibraryTrackChild[];
                      }
                    | null;
                const onAlbum = (t: LibraryTrackChild): boolean =>
                    t.album === key || (key === UNKNOWN_ALBUM && !t.album);
                paths = (result?.items || result?.tracks || [])
                    .filter(onAlbum)
                    .map(trackKeyOf)
                    .filter(Boolean);
            } else if (type === 'group') {
                if (view === 'artist') {
                    const result = (await fb.library.getArtistTracks(
                        key,
                    )) as
                        | {
                              items?: LibraryTrackChild[];
                              tracks?: LibraryTrackChild[];
                          }
                        | null;
                    paths = (result?.items || result?.tracks || [])
                        .map(trackKeyOf)
                        .filter(Boolean);
                } else if (view === 'genre') {
                    paths = (await this._genreTracks(key, 5000)).map(trackKeyOf).filter(Boolean);
                } else if (view === 'album') {
                    const result = (await fb.library.getAlbumTracks(
                        key,
                        artist ?? '',
                        options?.albumId !== undefined ? { albumId: options.albumId } : undefined,
                    )) as
                        | {
                              items?: LibraryTrackChild[];
                              tracks?: LibraryTrackChild[];
                          }
                        | null;
                    paths = (result?.items || result?.tracks || [])
                        .map(trackKeyOf)
                        .filter(Boolean);
                }
            }
            if (paths.length > 0) {
                const result = await fb.library.addToPlaylist(paths, guid);
                // Nothing was added when the call failed, a locked playlist included.
                if (result.success === false) return;
                this._emit<FbLibraryAddedDetail>('fb-library-added', {
                    count: result.added,
                    type,
                    key,
                });
            }
        } catch {
            /* silent */
        }
    }

    private _selectNode(
        node: HTMLElement,
        ctrlKey = false,
        shiftKey = false,
    ): void {
        const sel = (n: HTMLElement): void => {
            n.setAttribute('selected', '');
            const part = n.getAttribute('part') || '';
            n.setAttribute('part', `${part} selected`);
        };
        const desel = (n: HTMLElement): void => {
            n.removeAttribute('selected');
            const part = n.getAttribute('part') || '';
            n.setAttribute('part', part.replace(' selected', ''));
        };
        if (ctrlKey) {
            if (node.hasAttribute('selected')) desel(node);
            else sel(node);
        } else if (shiftKey && this._lastSelected) {
            const allNodes = Array.from(
                this._container.querySelectorAll<HTMLElement>(
                    '[data-type=group],[data-type=album],[data-type=track]',
                ),
            );
            const from = allNodes.indexOf(this._lastSelected);
            const to = allNodes.indexOf(node);
            if (from >= 0 && to >= 0) {
                this._container
                    .querySelectorAll<HTMLElement>('[selected]')
                    .forEach((n) => desel(n));
                const [start, end] = from < to ? [from, to] : [to, from];
                for (let i = start; i <= end; i++) sel(allNodes[i]);
            }
        } else {
            this._container
                .querySelectorAll<HTMLElement>('[selected]')
                .forEach((n) => desel(n));
            sel(node);
        }
        this._lastSelected = node;
    }

    private _getNodeOptions(node: HTMLElement): Pick<FbLibrarySelectionEntry, 'albumId' | 'tracks'> {
        const albumId = node.dataset.albumId;
        const tracks = this._albumTracks.get(node);
        return {
            ...(albumId !== undefined ? { albumId } : {}),
            ...(tracks !== undefined ? { tracks } : {}),
        };
    }

    private _getSelectedInfo(): FbLibrarySelectionEntry[] {
        return Array.from(
            this._container.querySelectorAll<HTMLElement>('[selected]'),
        ).map((n) => ({
            key: n.dataset.key || '',
            type: n.dataset.type || '',
            artist: n.dataset.artist,
            ...this._getNodeOptions(n),
        }));
    }

    /**
     * Attribute-safe escape (separate from {@link _escHtml}). HTML
     * escape doesn't always fully sanitise an attribute context, so
     * `&` / `"` / `<` / `>` are escaped together for safe `data-*`
     * payload interpolation.
     */
    private _escAttr(s: string): string {
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }
}
