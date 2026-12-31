import { call } from '../call.js';
import { subscribe } from '../subscribe.js';
import { playlistTarget, type PlaylistRef } from '../playlistRef.js';
import type { PlaylistAutoplaylistUIResultPayload, PlaylistAutoplaylistConfigChangedPayload } from '../../types/generated/events.js';
import type {
    InsertedRowOptions,
    PlaylistHandleRef,
    PlaylistTrack,
    PlaylistTrackPartial,
} from '../../types/responses.js';
import type {
    PlaylistCreateParams,
    PlaylistPlayTrackParams,
    PlaylistReplaceAllAndPlayParams,
    PlaylistSetAutoplaylistConfigParams,
    PlaylistSetAutoplaylistQueryParams,
} from '../../types/generated/params.js';
import type { PlaylistGetLockInfoSuccess } from '../../types/generated/responses.js';

/** An operation that {@link playlist.lock} can refuse. */
type PageLockOperation = Exclude<PlaylistGetLockInfoSuccess['blockedOperations'][number], 'defaultAction'>;

/** Whether a playlist order names its playlists by GUID; an empty order is sent as indices. */
function isGuidOrder(order: readonly number[] | readonly string[]): order is readonly string[] {
    return typeof order[0] === 'string';
}

/** Omission preserves the current rules. An empty sort and a false flag are explicit changes. */
function autoplaylistChanges(options: Pick<PlaylistSetAutoplaylistQueryParams, 'query' | 'sort' | 'keepSorted'>) {
    return {
        ...(options.query !== undefined ? { query: options.query } : {}),
        ...(options.sort !== undefined ? { sort: options.sort } : {}),
        ...(options.keepSorted !== undefined ? { keepSorted: options.keepSorted } : {}),
    };
}

/** The `playlist.getTracks` request behind `getTracks` and `getTracksPage`. */
function getTracksPage(
    playlist: PlaylistRef,
    start?: number,
    count?: number,
    formats?: Record<string, string>,
    fields?: string[],
) {
    return call('playlist.getTracks', {
        ...playlistTarget(playlist),
        ...(start != null ? { start } : {}),
        ...(count != null ? { count } : {}),
        ...(formats && Object.keys(formats).length ? { formats } : {}),
        ...(fields != null ? { fields } : {}),
    });
}

/**
 * `playlist` — playlist management namespace.
 *
 * Methods that take a playlist accept a {@link PlaylistRef}: its index, or the `guid` from
 * `getAll`, which still names the same playlist after others are added, removed or reordered.
 */
export const playlist = {
    // === Basic operations ===
    /** Every playlist in playlist order, in `playlists`. */
    getAll: () => call('playlist.getAll'),
    /** Resolve with `found: false` and no other fields when there is no active playlist. */
    getActive: () => call('playlist.getActive'),
    /** Make a playlist the active one. */
    setActive: (playlist: PlaylistRef) =>
        call('playlist.setActive', {
            ...playlistTarget(playlist),
        }),
    /** Resolve with `found: false` and no other fields when nothing is playing. */
    getPlaying: () => call('playlist.getPlaying'),
    /**
     * Fetch a slice of tracks from a playlist, as the page
     * `{ playlist, start, count, total, tracks }`.
     *
     * Without `fields` each row is a whole {@link PlaylistTrack}, with the
     * play statistics foo_playcount provides. `fields` narrows every row to
     * the requested keys plus `index`, out of the same case-sensitive list
     * `library.query` takes, which is why rows are typed as
     * `PlaylistTrackPartial`. `formats` maps column names to Title
     * Formatting patterns; each row carries their values under `formats`.
     * An unknown field name resolves with
     * `{ success: false, code: 'INVALID_PARAMS' }`. A playlist that does not
     * exist answers an empty page.
     *
     * Compare `total` with {@link playlist.getGroupRuns}'s `total` for the
     * same playlist to detect a change in track count between the reads.
     * Equal totals do not rule out replacements or reordering: the calls
     * return independent snapshots, not a shared playlist revision.
     */
    getTracks: getTracksPage,
    /** @deprecated Use {@link playlist.getTracks}, which resolves with the same page. */
    getTracksPage,
    /**
     * Group a whole playlist into consecutive runs and get back only the run
     * boundaries, never the rows.
     *
     * A run is a maximal stretch of adjacent tracks whose group key is equal,
     * compared case-insensitively over ASCII `A-Z`/`a-z`. Rows are never
     * reordered, so runs follow playlist order. Pass one Title Formatting
     * pattern, or two to sub-group within each run.
     *
     * Pair it with {@link playlist.getTracks} to drive a grouped virtual
     * list: the runs give header positions and total scroll height, each
     * visible page of rows is fetched separately.
     *
     * A pattern that groups every row on its own makes `runs` as long as
     * `total`. Payload size also depends on key lengths and second-level
     * runs. There is no cap; choose patterns that combine adjacent tracks.
     *
     * Malformed `patterns`, or a pattern that fails to compile, resolves with
     * `{ success: false, code: 'INVALID_PARAMS' }`; for an empty pattern or
     * one that fails to compile, `details.pattern` carries its index. An
     * index past the last playlist resolves with `INVALID_INDEX`.
     */
    getGroupRuns: (patterns: string[], playlist?: PlaylistRef) =>
        call('playlist.getGroupRuns', {
            patterns,
            ...(playlist !== undefined ? playlistTarget(playlist) : {}),
        }),
    /**
     * The rows of a playlist whose tracks match a foobar2000 query, as
     * `{ playlist, playlistGuid, total, items, count }` with `items` ascending;
     * one call however long the playlist is. Read the rows with
     * {@link playlist.getTracksAt}.
     *
     * A query the parser rejects, or one carrying `SORT BY`, resolves with
     * `{ success: false, code: 'INVALID_PARAMS', details: { param: 'query' } }`;
     * the `error` text is in the host's language. A lowercase letter matches
     * either case in the tag, an uppercase one only the same case. The answer
     * is a snapshot: drop it on `playlist:itemsAdded`, `itemsRemoved`,
     * `itemsReordered`, `itemsReplaced` and `metadb:changed`. A query that
     * depends on the time (`DURING LAST`) also drifts with no event.
     *
     * @param playlist - Omitted, the active playlist.
     */
    getMatchingRows: (query: string, playlist?: PlaylistRef) =>
        call('playlist.getMatchingRows', {
            query,
            ...(playlist !== undefined ? playlistTarget(playlist) : {}),
        }),
    /**
     * Rows of a playlist picked by row number, as
     * `{ playlist, total, count, tracks }`, the rows in the order given. Rows
     * past the last one are skipped and every row carries its `index`, so
     * match rows by `index` rather than by position in `tracks`. `formats`
     * and `fields` work as in {@link playlist.getTracks}; a playlist that does
     * not exist answers an empty result, as there.
     */
    getTracksAt: (
        playlist: PlaylistRef,
        rows: readonly number[],
        formats?: Record<string, string>,
        fields?: string[],
    ) =>
        call('playlist.getTracksAt', {
            ...playlistTarget(playlist),
            rows: [...rows],
            ...(formats && Object.keys(formats).length ? { formats } : {}),
            ...(fields != null ? { fields } : {}),
        }),
    /**
     * Number of tracks in `playlist`, sent as the host's
     * `playlist.getTrackCount`; the envelope carries it in `count`. Resolves
     * with `count` `0` when the playlist does not exist. The number of
     * playlists is {@link playlist.getPlaylistCount}, which is what the host's
     * `playlist.getCount` returns.
     */
    getCount: (playlist: PlaylistRef) =>
        call('playlist.getTrackCount', {
            ...playlistTarget(playlist),
        }),
    /**
     * Create an empty playlist. Omit `name` to use the first available name
     * in the sequence `New Playlist`, `New Playlist (2)`, `New Playlist (3)`, …
     */
    create: (name?: string, options?: Omit<PlaylistCreateParams, 'name'>) =>
        call('playlist.create', {
            ...(name !== undefined ? { name } : {}),
            ...(options && typeof options === 'object' ? options : {}),
        }),
    /** Delete a playlist. */
    remove: (playlist: PlaylistRef) =>
        call('playlist.remove', {
            ...playlistTarget(playlist),
        }),
    /** Rename a playlist. */
    rename: (playlist: PlaylistRef, name: string) =>
        call('playlist.rename', {
            ...playlistTarget(playlist),
            name,
        }),
    /** `name` omitted or empty, the copy is named after the original with ` (Copy)` appended. */
    duplicate: (playlist: PlaylistRef, name?: string) =>
        call('playlist.duplicate', {
            ...playlistTarget(playlist),
            ...(name !== undefined ? { name } : {}),
        }),
    /** Remove every track from a playlist, saving an undo point first. */
    clear: (playlist: PlaylistRef) =>
        call('playlist.clear', {
            ...playlistTarget(playlist),
        }),

    // === Track addition ===
    /**
     * Append files, folders or URLs. foobar2000 resolves the batch as its own
     * Add Files does, so the rows do not keep the given order; use
     * {@link playlist.addSequential} for that. Entries over 2048 characters and
     * entries that resolve to nothing are counted in `invalidCount`; when
     * nothing is added the call fails with `NOT_FOUND`.
     */
    add: (playlist: PlaylistRef, paths: string[]) =>
        call('playlist.addPaths', {
            ...playlistTarget(playlist),
            paths,
        }),
    /**
     * Append direct URLs, selected subsongs, files and folder contents before
     * resolving with a receipt. Playlist files expand afterwards. Match the
     * `playlist:addComplete` event by the receipt's `operationId`.
     */
    addAsync: (playlist: PlaylistRef, paths: string[]) =>
        call('playlist.addPathsAsync', {
            ...playlistTarget(playlist),
            paths,
        }),
    /**
     * Append paths in the given order and report the row of each added track.
     * Entries over 2048 characters and entries that resolve to nothing are
     * skipped.
     */
    addSequential: (playlist: PlaylistRef, paths: string[]) =>
        call('playlist.addPathsSequential', {
            ...playlistTarget(playlist),
            paths,
        }),
    /**
     * Append tracks by path or `{ path, subsong }`. Unusable entries are counted
     * in `invalidCount`; when none is usable the call fails with `NOT_FOUND`.
     *
     * @param options - Selection and focus once the tracks are added.
     */
    addHandles: (playlist: PlaylistRef, handles: PlaylistHandleRef[], options?: InsertedRowOptions) =>
        call('playlist.addHandles', {
            ...playlistTarget(playlist),
            handles,
            ...options,
        }),
    /**
     * Insert tracks before row `insertIndex`; past the last row, they are appended.
     *
     * @param expectedVersion - Change nothing and fail with `STALE_TARGET` unless the playlist
     *   still has this `contentVersion`.
     * @param options - Selection and focus once the tracks are inserted.
     */
    insertTracks: (
        playlist: PlaylistRef,
        insertIndex: number,
        handles: PlaylistHandleRef[],
        expectedVersion?: string,
        options?: InsertedRowOptions,
    ) =>
        call('playlist.insertTracks', {
            ...playlistTarget(playlist),
            position: insertIndex,
            handles,
            expectedVersion,
            ...options,
        }),

    // === Track removal ===
    /**
     * Remove rows; rows past the last one are ignored.
     *
     * @param expectedVersion - Change nothing and fail with `STALE_TARGET` unless the playlist
     *   still has this `contentVersion`.
     */
    removeTracks: (playlist: PlaylistRef, indices: number[], expectedVersion?: string) =>
        call('playlist.removeTracks', {
            ...playlistTarget(playlist),
            items: indices,
            expectedVersion,
        }),
    /** Remove all selected tracks from a playlist, saving an undo point first. */
    removeSelectedTracks: (playlist: PlaylistRef) =>
        call('playlist.removeSelectedTracks', {
            ...playlistTarget(playlist),
        }),

    // === Playback control ===
    /** Start playing the track at the specified index in a playlist. */
    playTrack: (
        playlist: PlaylistRef,
        trackIndex: number,
        options?: Omit<PlaylistPlayTrackParams, 'playlist' | 'playlistGuid' | 'index'>,
    ) =>
        call('playlist.playTrack', {
            ...playlistTarget(playlist),
            index: trackIndex,
            ...options,
        }),

    // === Focused track ===
    /** `index` is `-1` when the playlist has no focus or does not exist. */
    getFocused: (playlist: PlaylistRef) =>
        call('playlist.getFocusedTrack', {
            ...playlistTarget(playlist),
        }),
    /**
     * A negative `trackIndex` removes the focus.
     *
     * @param expectedVersion - Change nothing and fail with `STALE_TARGET` unless the playlist
     *   still has this `contentVersion`.
     */
    setFocused: (playlist: PlaylistRef, trackIndex: number, expectedVersion?: string) =>
        call('playlist.setFocusedTrack', {
            ...playlistTarget(playlist),
            index: trackIndex,
            expectedVersion,
        }),

    // === Selection ===
    /** Report the 0-based indices of all selected tracks in a playlist. */
    getSelection: (playlist: PlaylistRef) =>
        call('playlist.getSelection', {
            ...playlistTarget(playlist),
        }),
    /**
     * The selected tracks of a playlist, as `{ playlist, count, tracks }`.
     * Rows are whole {@link PlaylistTrack}s without the play statistics. An
     * empty selection succeeds with an empty `tracks`; a playlist that does
     * not exist resolves with a failure envelope.
     */
    getSelectedTracks: (playlist: PlaylistRef) =>
        call('playlist.getSelectedTracks', playlistTarget(playlist)),
    /**
     * Rows past the last one are ignored; a negative row fails with `INVALID_PARAMS`.
     *
     * @param expectedVersion - Change nothing and fail with `STALE_TARGET` unless the playlist
     *   still has this `contentVersion`.
     */
    setSelection: (
        playlist: PlaylistRef,
        indices: number[],
        clearOthers = true,
        expectedVersion?: string,
    ) =>
        call('playlist.setSelection', {
            ...playlistTarget(playlist),
            indices,
            clearOthers,
            expectedVersion,
        }),
    /** Select all tracks in a playlist. */
    selectAll: (playlist: PlaylistRef) =>
        call('playlist.selectAll', {
            ...playlistTarget(playlist),
        }),
    /** Deselect all tracks in a playlist. */
    deselectAll: (playlist: PlaylistRef) =>
        call('playlist.deselectAll', {
            ...playlistTarget(playlist),
        }),

    // === Move and sort tracks ===
    /**
     * Replace the selection with `indices`, then move the selection by `delta`
     * rows; the caller's own selection is lost. An empty `indices` moves the
     * current selection.
     *
     * @param expectedVersion - Change nothing and fail with `STALE_TARGET` unless the playlist
     *   still has this `contentVersion`.
     */
    moveTracks: (playlist: PlaylistRef, indices: number[], delta: number, expectedVersion?: string) =>
        call('playlist.moveTracks', {
            ...playlistTarget(playlist),
            items: indices,
            delta,
            expectedVersion,
        }),
    /**
     * `order[i]` is the current row of the track that moves to row `i`.
     *
     * @param expectedVersion - Change nothing and fail with `STALE_TARGET` unless the playlist
     *   still has this `contentVersion`.
     */
    reorder: (playlist: PlaylistRef, order: number[], expectedVersion?: string) =>
        call('playlist.reorder', {
            ...playlistTarget(playlist),
            newOrder: order,
            expectedVersion,
        }),
    /**
     * `descending` reverses the whole playlist after sorting, the unselected
     * tracks too when `selectedOnly` is set.
     */
    sort: (
        playlist: PlaylistRef,
        pattern: string,
        descending = false,
        selectedOnly = false,
    ) =>
        call('playlist.sort', {
            ...playlistTarget(playlist),
            pattern,
            descending,
            selectedOnly,
        }),
    /** Randomly shuffle tracks in a playlist, saving an undo point first. */
    shuffle: (playlist: PlaylistRef) =>
        call('playlist.shuffle', {
            ...playlistTarget(playlist),
        }),
    /** Reverse track order in a playlist, saving an undo point first. */
    reverse: (playlist: PlaylistRef) =>
        call('playlist.reverse', {
            ...playlistTarget(playlist),
        }),

    // === Undo and redo ===
    /** Fails with `NOT_FOUND` when there is nothing to undo. */
    undo: (playlist: PlaylistRef) =>
        call('playlist.undo', {
            ...playlistTarget(playlist),
        }),
    /** Fails with `NOT_FOUND` when there is nothing to redo. */
    redo: (playlist: PlaylistRef) =>
        call('playlist.redo', {
            ...playlistTarget(playlist),
        }),
    /**
     * Report whether a playlist has a change to undo and a change to redo.
     * `playlist:undoStateChanged` reports later changes.
     */
    getUndoState: (playlist: PlaylistRef) =>
        call('playlist.getUndoState', {
            ...playlistTarget(playlist),
        }),

    // === Autoplaylist ===
    /**
     * Create an autoplaylist with editable query and sorting rules.
     * Pass `undefined` for `name` to use the same naming rule as {@link playlist.createAutoplaylist}.
     * It requires this component to remain installed. Success returns the
     * configuration, without waiting for track rebuilding or disk persistence.
     */
    createManagedAutoplaylist: (name: string | undefined, query: string, sort?: string, keepSorted?: boolean) =>
        call('playlist.createManagedAutoplaylist', {
            ...(name !== undefined ? { name } : {}),
            query,
            ...(sort !== undefined ? { sort } : {}),
            ...(keepSorted !== undefined ? { keepSorted } : {}),
        }),
    /**
     * Read this component's managed autoplaylist configuration and revision.
     * Other providers return a failure envelope. Use configAvailability from
     * getAutoplaylistInfo to decide whether to offer a configuration form.
     */
    getAutoplaylistConfig: (playlist: PlaylistRef) =>
        call('playlist.getAutoplaylistConfig', playlistTarget(playlist)),
    /**
     * Edit rules using the revision from a recent configuration snapshot.
     * Omitted fields stay unchanged; an empty sort clears it and false disables
     * keep-sorted. Host failures can leave partial changes: inspect the failure
     * envelope and re-read before retrying. A revision is not a track version.
     */
    setAutoplaylistConfig: (
        playlist: PlaylistRef,
        options: Omit<PlaylistSetAutoplaylistConfigParams, 'playlist' | 'playlistGuid'>,
    ) => call('playlist.setAutoplaylistConfig', {
        ...playlistTarget(playlist),
        expectedRevision: options.expectedRevision,
        ...autoplaylistChanges(options),
    }),
    /**
     * Observe managed configuration changes from all component windows.
     * Re-read the snapshot before editing; this does not signal completion of
     * track rebuilding or disk persistence. Returns an unsubscribe function.
     */
    onAutoplaylistConfigChanged: (callback: (event: PlaylistAutoplaylistConfigChangedPayload) => void) =>
        subscribe('playlist:autoplaylistConfigChanged', callback),
    /** Report whether a playlist is an autoplaylist or carries an automatic-playlist lock. */
    isAutoplaylist: (playlist: PlaylistRef) =>
        call('playlist.isAutoplaylist', {
            ...playlistTarget(playlist),
        }),
    /**
     * Inspect autoplaylist state and editor availability without opening UI.
     * `unknown` means the provider has no editor capability probe.
     * Use `provider` to choose between built-in rules and managed configuration.
     * `source: 'sdk'` includes third-party clients. `source: 'dui'` means only
     * a lock name containing `Auto` matched. It cannot identify the UI that
     * created the playlist. For such locks, `keepSorted: false` is a placeholder.
     * `configAvailability` refers to the managed configuration methods.
     */
    getAutoplaylistInfo: (playlist: PlaylistRef) =>
        call('playlist.getAutoplaylistInfo', {
            ...playlistTarget(playlist),
        }),
    /**
     * Read the current built-in query and independent sort expression.
     * Check both strings before editing. Older hosts may omit `sort`.
     * Other providers and unreadable rules return `null` for both fields
     * and a `note` for autoplaylists. Use `getAutoplaylistConfig` for managed
     * rules and `getAutoplaylistInfo` for native editor availability.
     */
    getAutoplaylistQuery: (playlist: PlaylistRef) =>
        call('playlist.getAutoplaylistQuery', {
            ...playlistTarget(playlist),
        }),
    /**
     * Update a built-in autoplaylist using the last query and sort text.
     * Pass both strings from `getAutoplaylistQuery`. A mismatch returns
     * `STALE_TARGET` with the current rules in `details.current`. Supply at
     * least one change. To sort in descending order, include `SORT DESCENDING BY`
     * in `query` and set `sort` to an empty string. Tracks rebuild asynchronously.
     */
    setAutoplaylistQuery: (
        playlist: PlaylistRef,
        options: Omit<PlaylistSetAutoplaylistQueryParams, 'playlist' | 'playlistGuid'>,
    ) => call('playlist.setAutoplaylistQuery', {
        ...playlistTarget(playlist),
        expectedQuery: options.expectedQuery,
        expectedSort: options.expectedSort,
        ...autoplaylistChanges(options),
    }),
    /**
     * Request the native editor for an explicitly named autoplaylist.
     * A numeric index selects the playlist at that position when first handled
     * by the host; subsequent work follows its GUID. Pass a GUID to preserve
     * identity before that first lookup. Does not activate the playlist or play.
     *
     * Resolves with acceptance or a business failure envelope, without waiting
     * for the native call to return or the editor to close. Subscribe with
     * `onAutoplaylistUIResult` before calling: a result can arrive before this
     * promise is handled. Match it by `operationId`; it does not report saving
     * or cancellation. Navigation or destruction discards result delivery.
     */
    showAutoplaylistUI: (playlist: PlaylistRef) =>
        call('playlist.showAutoplaylistUI', playlistTarget(playlist)),
    /**
     * Subscribe to native editor call results for this calling document.
     * Subscribe before `showAutoplaylistUI` and retain early events by
     * `operationId` in a bounded buffer until acceptance is handled. Success
     * only means the native call returned normally, not that an editor opened,
     * closed or saved changes. Results are not forwarded after navigation.
     * Returns the unsubscribe function; call it when the consumer is disposed.
     */
    onAutoplaylistUIResult: (callback: (event: PlaylistAutoplaylistUIResultPayload) => void) =>
        subscribe('playlist:autoplaylistUIResult', callback),
    /**
     * Create a playlist that foobar2000 fills from a library query and keeps up to date.
     * A query that foobar2000 cannot parse gives an empty playlist, and the call still succeeds.
     *
     * @param name - Pass `undefined` for the first available name in the sequence
     *   `New Autoplaylist`, `New Autoplaylist (2)`, `New Autoplaylist (3)`, …
     * @param query - foobar2000 query string (e.g. `artist HAS rock`).
     * @param sort - Title formatting pattern for sorting. When set, it overrides a `SORT BY`
     *   clause in `query`. For descending order, put `SORT DESCENDING BY` in `query` and omit this.
     * @param keepSorted - Whether to re-sort automatically when new items match.
     */
    createAutoplaylist: (
        name: string | undefined,
        query: string,
        sort?: string,
        keepSorted?: boolean,
    ) =>
        call('playlist.createAutoplaylist', {
            ...(name !== undefined ? { name } : {}),
            query,
            ...(sort !== undefined ? { sort } : {}),
            keepSorted: !!keepSorted,
        }),
    /**
     * Turn an existing playlist into an autoplaylist; its tracks are replaced by the query results.
     * A query that foobar2000 cannot parse empties the playlist, and the call still succeeds.
     *
     * @param playlist - Target playlist index or GUID.
     * @param query - foobar2000 query string.
     * @param sort - Title formatting pattern for sorting, as for `createAutoplaylist`.
     * @param keepSorted - Whether to re-sort automatically when new items match.
     */
    convertToAutoplaylist: (
        playlist: PlaylistRef,
        query: string,
        sort?: string,
        keepSorted?: boolean,
    ) =>
        call('playlist.convertToAutoplaylist', {
            ...playlistTarget(playlist),
            query,
            ...(sort !== undefined ? { sort } : {}),
            keepSorted: !!keepSorted,
        }),
    /** Release an autoplaylist-manager client, keeping the current tracks. */
    removeAutoplaylist: (playlist: PlaylistRef) =>
        call('playlist.removeAutoplaylist', {
            ...playlistTarget(playlist),
        }),

    // === Lock state ===
    /** Report whether a playlist carries a lock (e.g. from an autoplaylist). */
    isLocked: (playlist: PlaylistRef) =>
        call('playlist.isLocked', {
            ...playlistTarget(playlist),
        }),
    /** Report the operations the lock controls and whether {@link playlist.unlock} can remove it. */
    getLockInfo: (playlist: PlaylistRef) =>
        call('playlist.getLockInfo', {
            ...playlistTarget(playlist),
        }),
    /**
     * Lock a playlist: foobar2000 refuses the given operations on it until {@link playlist.unlock}
     * or the user removes the lock under View > WebView2 UI > Unlock Playlist. The lock is kept
     * across restarts. Fails with `LOCKED` when another component already locks the playlist.
     *
     * @param operations - Operations to refuse; omitted, all of them.
     */
    lock: (playlist: PlaylistRef, operations?: readonly PageLockOperation[]) =>
        call('playlist.lock', {
            ...playlistTarget(playlist),
            ...(operations ? { operations: [...operations] } : {}),
        }),
    /** Remove the lock {@link playlist.lock} placed. Fails with `LOCKED` for another component's lock. */
    unlock: (playlist: PlaylistRef) =>
        call('playlist.unlock', {
            ...playlistTarget(playlist),
        }),

    // === Playlist reordering ===
    /**
     * Reorder the playlist list. `order[i]` names the playlist that moves to
     * position `i`, every playlist exactly once: all current indices, sent as
     * `newOrder`, or all `guid`s from {@link playlist.getAll}, sent as
     * `newOrderGuids`. Indices are read as the call arrives, so an order built
     * from an earlier `getAll` silently moves the wrong playlists once another
     * one was added and removed in between; GUIDs keep naming the playlists
     * they were read from and fail with `NOT_FOUND` for one that is gone.
     */
    reorderPlaylists: (order: readonly number[] | readonly string[]) =>
        call(
            'playlist.reorderPlaylists',
            isGuidOrder(order) ? { newOrderGuids: [...order] } : { newOrder: [...order] },
        ),

    // === Advanced operations ===
    /**
     * Replace the playlist in path order, activate it and play or focus `playIndex`.
     * Set `stopFirst` to `false` to skip the initial stop. The playlist is cleared before
     * the paths are resolved. If none resolve, the call fails with `NOT_FOUND` and leaves it empty.
     */
    replaceAllAndPlay: (options: PlaylistReplaceAllAndPlayParams) =>
        call('playlist.replaceAllAndPlay', options),

    // === Column definitions ===
    /** The Default UI playlist columns, in `columns`. */
    getAvailableColumns: () => call('playlist.getAvailableColumns'),

    // === Focused track (namespace supplement) ===
    /** @deprecated Use {@link playlist.setFocused}. */
    focusTrack: (playlist: PlaylistRef, trackIndex: number) =>
        call('playlist.focusTrack', {
            ...playlistTarget(playlist),
            index: trackIndex,
        }),
    /**
     * Number of playlists, sent as the host's `playlist.getCount`; the
     * envelope carries it in `count`. For the number of tracks in one
     * playlist use {@link playlist.getCount}.
     */
    getPlaylistCount: () => call('playlist.getCount'),
    /** @deprecated Use {@link playlist.getFocused}. */
    getFocusTrack: (playlist: PlaylistRef) =>
        call('playlist.getFocusTrack', {
            ...playlistTarget(playlist),
        }),
};
