import { FbBaseElement } from './FbBaseElement.js';
import { getFb } from './runtime.js';
import type {
    FbPlaylistAddDetail,
    FbPlaylistContextDetail,
    FbPlaylistReorderDetail,
    FbPlaylistSelectDetail,
} from './types.js';

interface PlaylistRow {
    guid: string;
    name: string;
    isActive?: boolean;
    isLocked?: boolean;
    trackCount: number;
}

interface DragState {
    guid: string;
    startX: number;
    startY: number;
    started: boolean;
    pointerId: number;
}

interface ResizeState {
    tabEl: HTMLElement;
    guid: string;
    startX: number;
    startWidth: number;
    pointerId: number;
}

/**
 * `<fb-playlist-tabs>` — horizontal playlist tab strip with reorder,
 * per-tab width adjustment, native context menu integration, and a
 * persistent tab-width cache in `localStorage`.
 *
 * Every tab carries its playlist's GUID as `data-guid`, and the tabs
 * address playlists by GUID, so a playlist added or removed after the
 * tabs were drawn cannot make a gesture act on another one.
 *
 * Supported gestures:
 * - **Click** on a tab → `fb.playlist.setActive(guid)`, emits
 *   `fb-playlist-select` once the playlist is active.
 * - **Right-click** → emits `fb-playlist-context`. If
 *   `native-context` attribute is present, also calls
 *   `fb.menu.showNativePopup({ mode: 'playlist' })` after activating.
 * - **Drag** (>= 5 px from press point) → reorder via
 *   `fb.playlist.reorderPlaylists(guids)`, emits `fb-playlist-reorder`
 *   once the host has reordered.
 * - **Drag from rightmost 5 px of tab** → resize tab width;
 *   width is keyed by playlist *name* in `localStorage` so renaming
 *   loses the saved width (intentional).
 * - **Wheel (vertical or horizontal)** → horizontal scroll when the
 *   tabs container overflows.
 * - **`+` button** → `fb.playlist.create()` lets the host choose an unused
 *   name, then the component emits `fb-playlist-add`.
 *
 * Reflects host attributes: `active-index`, `count`, `dragging`,
 * `overflow`.
 */
export class FbPlaylistTabs extends FbBaseElement {
    private static readonly DRAG_THRESHOLD = 5;
    /** Width of the right-edge zone that triggers resize (pixels). */
    private static readonly RESIZE_EDGE = 5;
    private static readonly STORAGE_KEY = 'fb-playlist-tab-widths';

    private _activeIndex = -1;
    private _playlists: PlaylistRow[] = [];
    /** Incremented by every read of the playlists, so an answer that arrives after a newer read is dropped. */
    private _loadQuery = 0;
    private _dragState: DragState | null = null;
    private _resizeState: ResizeState | null = null;
    /** The current press moved a tab or its edge, so the `click` that ends it does not activate the tab. */
    private _dragged = false;
    private _tabWidths: Record<string, number> = {};

    private _container!: HTMLDivElement;
    private _dropIndicator!: HTMLDivElement;
    private _addBtn!: HTMLDivElement;

    protected override _buildDOM(): void {
        const root = this.shadowRoot;
        if (!root) return;
        root.innerHTML =
            `<style>${FbBaseElement.baseCSS}` +
            `:host{display:flex;overflow:hidden;align-items:stretch;width:100%;min-width:0}` +
            `[part=tabs-container]{display:flex;flex:1;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;touch-action:none}` +
            `[part=tabs-container]::-webkit-scrollbar{display:none}` +
            `[part=tab]{cursor:pointer;display:inline-flex;align-items:center;flex-shrink:0;position:relative;box-sizing:border-box;user-select:none}` +
            `[part=drop-indicator]{position:absolute;top:0;bottom:0;width:2px;pointer-events:none;display:none;z-index:1}` +
            `[part=add-button]{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;user-select:none}` +
            `</style>` +
            `<div part="tabs-container" role="tablist">` +
            `<div part="drop-indicator"></div>` +
            `</div>` +
            `<div part="add-button" role="button" tabindex="0" aria-label="New playlist">+</div>`;
        this._container = this._$<HTMLDivElement>('[part=tabs-container]')!;
        this._dropIndicator = this._$<HTMLDivElement>('[part=drop-indicator]')!;
        this._addBtn = this._$<HTMLDivElement>('[part=add-button]')!;
        // Restore persisted tab widths.
        try {
            const saved = localStorage.getItem(FbPlaylistTabs.STORAGE_KEY);
            if (saved) this._tabWidths = JSON.parse(saved);
        } catch {
            /* corrupt JSON — fall through */
        }
    }

    protected override _setupEvents(): void {
        // ── Click activation ──
        this._listen<MouseEvent>(this._container, 'click', (e) => {
            if (this._dragged) return;
            const tab = (e.target as HTMLElement | null)?.closest<HTMLElement>(
                '[part=tab]',
            );
            if (!tab) return;
            const index = parseInt(tab.dataset.index || '-1', 10);
            if (!isNaN(index)) void this._activatePlaylist(index);
        });

        // ── Right-click ──
        this._listen<MouseEvent>(this._container, 'contextmenu', (e) => {
            const tab = (e.target as HTMLElement | null)?.closest<HTMLElement>(
                '[part=tab]',
            );
            if (!tab) return;
            e.preventDefault();
            const index = parseInt(tab.dataset.index || '-1', 10);
            const guid = tab.dataset.guid ?? '';
            this._emit<FbPlaylistContextDetail>('fb-playlist-context', {
                index,
                guid,
                x: e.clientX,
                y: e.clientY,
            });
            if (this.hasAttribute('native-context') && guid) {
                void this._showNativeMenu(guid);
            }
        });

        // ── Keyboard navigation ──
        this._listen<KeyboardEvent>(this._container, 'keydown', (e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const delta = e.key === 'ArrowRight' ? 1 : -1;
                const newIndex = Math.max(
                    0,
                    Math.min(
                        this._playlists.length - 1,
                        this._activeIndex + delta,
                    ),
                );
                void this._activatePlaylist(newIndex);
            }
        });

        // ── Pointer-down dispatches resize vs drag ──
        this._listen<PointerEvent>(this._container, 'pointerdown', (e) => {
            this._dragged = false;
            if (e.button !== 0) return;
            const tab = (e.target as HTMLElement | null)?.closest<HTMLElement>(
                '[part=tab]',
            );
            if (!tab) return;
            const guid = tab.dataset.guid;
            if (!guid) return;

            const rect = tab.getBoundingClientRect();
            const isResizeEdge =
                e.clientX >= rect.right - FbPlaylistTabs.RESIZE_EDGE;

            if (isResizeEdge) {
                e.preventDefault();
                tab.setPointerCapture(e.pointerId);
                this._resizeState = {
                    tabEl: tab,
                    guid,
                    startX: e.clientX,
                    startWidth: rect.width,
                    pointerId: e.pointerId,
                };
            } else {
                this._dragState = {
                    guid,
                    startX: e.clientX,
                    startY: e.clientY,
                    started: false,
                    pointerId: e.pointerId,
                };
            }
        });

        this._listen<PointerEvent>(this._container, 'pointermove', (e) => {
            // Resize path
            if (
                this._resizeState &&
                e.pointerId === this._resizeState.pointerId
            ) {
                const { tabEl, startX, startWidth } = this._resizeState;
                const delta = e.clientX - startX;
                const newWidth = Math.max(40, startWidth + delta);
                tabEl.style.width = newWidth + 'px';
                if (Math.abs(delta) >= FbPlaylistTabs.DRAG_THRESHOLD) this._dragged = true;
                return;
            }
            // Drag-reorder path
            if (
                !this._dragState ||
                e.pointerId !== this._dragState.pointerId
            )
                return;
            const { startX, startY, started } = this._dragState;
            if (!started) {
                const dx = Math.abs(e.clientX - startX);
                const dy = Math.abs(e.clientY - startY);
                if (
                    dx < FbPlaylistTabs.DRAG_THRESHOLD &&
                    dy < FbPlaylistTabs.DRAG_THRESHOLD
                )
                    return;
                this._dragState.started = true;
                this._dragged = true;
                this.setAttribute('dragging', '');
                // A playlist refresh replaces every tab, but keeps the strip itself.
                this._container.setPointerCapture(e.pointerId);
            }
            this._updateDropPosition(e.clientX);
        });

        this._listen<PointerEvent>(this._container, 'pointerup', (e) => {
            // End resize
            if (
                this._resizeState &&
                e.pointerId === this._resizeState.pointerId
            ) {
                const { tabEl, guid } = this._resizeState;
                const name = this._playlists.find((pl) => pl.guid === guid)?.name;
                if (name) {
                    this._tabWidths[name] = tabEl.getBoundingClientRect().width;
                    this._saveTabWidths();
                }
                this._resizeState = null;
                return;
            }
            // End drag-reorder
            if (
                !this._dragState ||
                e.pointerId !== this._dragState.pointerId
            )
                return;
            const ds = this._dragState;
            this._dragState = null;
            this.removeAttribute('dragging');
            this._dropIndicator.style.display = 'none';
            if (!ds.started) return;

            const fromIndex = this._playlists.findIndex((pl) => pl.guid === ds.guid);
            if (fromIndex < 0) return;
            const dropIdx = this._calcDropIndex(e.clientX);
            if (dropIdx === -1 || dropIdx === fromIndex) return;
            void this._reorderPlaylists(fromIndex, dropIdx);
        });

        this._listen<PointerEvent>(this._container, 'pointercancel', () => {
            if (this._resizeState) this._resizeState = null;
            if (this._dragState) {
                this._dragState = null;
                this.removeAttribute('dragging');
                this._dropIndicator.style.display = 'none';
            }
        });

        // ── Horizontal wheel ──
        this._listen<WheelEvent>(
            this,
            'wheel',
            (e) => {
                if (
                    this._container.scrollWidth <= this._container.clientWidth
                )
                    return;
                e.preventDefault();
                this._container.scrollLeft += e.deltaY || e.deltaX;
            },
            { passive: false },
        );

        // ── "+" new playlist button ──
        this._listen(this._addBtn, 'click', () => {
            void (async () => {
                try {
                    const result = await getFb().playlist.create();
                    if (result.success === false) return;
                    this._emit<FbPlaylistAddDetail>('fb-playlist-add', {});
                } catch {
                    /* fb-playlist-tabs create error — silent */
                }
            })();
        });

        // ── Resize-edge cursor ──
        this._listen<MouseEvent>(this._container, 'mousemove', (e) => {
            const tab = (e.target as HTMLElement | null)?.closest<HTMLElement>(
                '[part=tab]',
            );
            if (!tab) {
                this._container.style.cursor = '';
                return;
            }
            const rect = tab.getBoundingClientRect();
            tab.style.cursor =
                e.clientX >= rect.right - FbPlaylistTabs.RESIZE_EDGE
                    ? 'col-resize'
                    : 'pointer';
        });
    }

    private async _showNativeMenu(guid: string): Promise<void> {
        try {
            const fb = getFb();
            const activated = await fb.playlist.setActive(guid);
            // The menu acts on the active playlist; with the tab's one gone it would act on another.
            if (activated.success === false) return;
            await fb.menu.showNativePopup({ mode: 'playlist' });
        } catch {
            /* fb-playlist-tabs nativeMenu error — silent */
        }
    }

    private _updateDropPosition(clientX: number): void {
        const tabs = this._$$<HTMLElement>('[part=tab]');
        let insertBefore = -1;
        for (let i = 0; i < tabs.length; i++) {
            const r = tabs[i]!.getBoundingClientRect();
            if (clientX < r.left + r.width / 2) {
                insertBefore = i;
                break;
            }
        }
        if (insertBefore === -1) insertBefore = tabs.length;
        const containerRect = this._container.getBoundingClientRect();
        let indicatorLeft: number;
        if (insertBefore < tabs.length) {
            indicatorLeft =
                tabs[insertBefore]!.getBoundingClientRect().left -
                containerRect.left +
                this._container.scrollLeft;
        } else if (tabs.length > 0) {
            const last = tabs[tabs.length - 1]!.getBoundingClientRect();
            indicatorLeft =
                last.right - containerRect.left + this._container.scrollLeft;
        } else {
            indicatorLeft = 0;
        }
        this._dropIndicator.style.display = 'block';
        this._dropIndicator.style.left = indicatorLeft + 'px';
    }

    private _calcDropIndex(clientX: number): number {
        const tabs = this._$$<HTMLElement>('[part=tab]');
        for (let i = 0; i < tabs.length; i++) {
            const r = tabs[i]!.getBoundingClientRect();
            if (clientX < r.left + r.width / 2) return i;
        }
        return tabs.length > 0 ? tabs.length : -1;
    }

    private async _reorderPlaylists(
        fromIndex: number,
        toIndex: number,
    ): Promise<void> {
        const count = this._playlists.length;
        const order: number[] = [];
        for (let i = 0; i < count; i++) order.push(i);
        const [removed] = order.splice(fromIndex, 1);
        const insertAt = toIndex > fromIndex ? toIndex - 1 : toIndex;
        order.splice(insertAt, 0, removed!);
        // Sent as GUIDs: indices would be read against the playlists as they
        // are when the call arrives, which may no longer be the ones listed.
        const guids = order.map((i) => this._playlists[i]!.guid);
        try {
            const result = await getFb().playlist.reorderPlaylists(guids);
            if (result.success === false) return;
            this._emit<FbPlaylistReorderDetail>('fb-playlist-reorder', {
                fromIndex,
                toIndex,
                newOrder: order,
                newOrderGuids: guids,
            });
        } catch {
            /* fb-playlist-tabs reorder error — silent */
        }
    }

    private _saveTabWidths(): void {
        try {
            localStorage.setItem(
                FbPlaylistTabs.STORAGE_KEY,
                JSON.stringify(this._tabWidths),
            );
        } catch {
            /* localStorage unavailable / quota — silent */
        }
    }

    private _applyTabWidths(): void {
        const tabs = this._$$<HTMLElement>('[part=tab]');
        tabs.forEach((tab, i) => {
            const name = this._playlists[i]?.name;
            const w = name && this._tabWidths[name];
            if (w) tab.style.width = w + 'px';
            else tab.style.width = '';
        });
    }

    private _checkOverflow(): void {
        if (this._container.scrollWidth > this._container.clientWidth) {
            this.setAttribute('overflow', '');
        } else {
            this.removeAttribute('overflow');
        }
    }

    private async _activatePlaylist(index: number): Promise<void> {
        const guid = this._playlists[index]?.guid;
        if (!guid) return;
        try {
            // A tab whose playlist was removed meanwhile fails with NOT_FOUND and announces nothing.
            const result = await getFb().playlist.setActive(guid);
            if (result.success === false) return;
            this._emit<FbPlaylistSelectDetail>('fb-playlist-select', {
                index,
                guid,
            });
        } catch {
            /* fb-playlist-tabs activate error — silent */
        }
    }

    protected override _subscribe(): void {
        const refresh = (): void => {
            void this._loadPlaylists();
        };
        this._sub('playlist:created', refresh);
        this._sub('playlist:removed', refresh);
        this._sub('playlist:renamed', refresh);
        this._sub('playlist:reordered', refresh);
        this._sub('playlist:itemsAdded', refresh);
        this._sub('playlist:itemsRemoved', refresh);
        this._sub('playlist:activated', (data) => {
            // Found by GUID among the tabs shown: the event's index counts the
            // playlists as they are now, which a pending reload may not show yet.
            const guid = data?.newGuid;
            this._activeIndex = guid ? this._playlists.findIndex((p) => p.guid === guid) : -1;
            this._updateActive();
        });
        void this._loadPlaylists();
    }

    private async _loadPlaylists(): Promise<void> {
        const query = ++this._loadQuery;
        try {
            const result = await getFb().playlist.getAll();
            // A failed call keeps the tabs shown so far; an older answer yields to a newer one.
            if (result.success === false || query !== this._loadQuery) return;
            this._playlists = result.playlists;
            this._activeIndex = this._playlists.findIndex((p) => p.isActive);
            const resize = this._resizeState;
            if (resize && resize.tabEl.hasPointerCapture(resize.pointerId)) {
                this._container.setPointerCapture(resize.pointerId);
            }
            this._rebuildTabs();
            if (resize) {
                const index = this._playlists.findIndex((pl) => pl.guid === resize.guid);
                const tab = this._$$<HTMLElement>('[part=tab]')[index];
                if (tab) {
                    tab.style.width = resize.tabEl.style.width;
                    resize.tabEl = tab;
                } else {
                    this._resizeState = null;
                }
            }
        } catch {
            /* fb-playlist-tabs loadPlaylists error — silent */
        }
    }

    private _rebuildTabs(): void {
        const indicatorEl = this._dropIndicator;
        this._container.innerHTML = this._playlists
            .map(
                (pl, i) =>
                    `<div part="tab" data-index="${i}" data-guid="${this._escHtml(pl.guid)}" role="tab" tabindex="${i === this._activeIndex ? '0' : '-1'}"` +
                    ` aria-selected="${i === this._activeIndex}"` +
                    `${pl.isLocked ? ' locked' : ''}>` +
                    `<span part="tab-name">${this._escHtml(pl.name)}</span>` +
                    `<span part="tab-count">${pl.trackCount}</span>` +
                    `</div>`,
            )
            .join('');
        this._container.appendChild(indicatorEl);
        this.setAttribute('active-index', this._activeIndex.toString());
        this.setAttribute('count', this._playlists.length.toString());
        this._applyTabWidths();
        // Defer overflow detection until layout settles.
        requestAnimationFrame(() => this._checkOverflow());
    }

    private _updateActive(): void {
        const tabs = this._$$<HTMLElement>('[part=tab]');
        tabs.forEach((tab) => {
            const i = parseInt(tab.dataset.index || '-1', 10);
            const active = i === this._activeIndex;
            tab.setAttribute('aria-selected', active.toString());
            tab.setAttribute('tabindex', active ? '0' : '-1');
        });
        this.setAttribute('active-index', this._activeIndex.toString());
        const activeTab = this._$<HTMLElement>(
            '[part=tab][aria-selected="true"]',
        );
        if (activeTab)
            activeTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
}
