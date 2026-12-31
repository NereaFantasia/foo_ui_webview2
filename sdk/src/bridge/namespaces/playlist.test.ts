// sdk/src/bridge/namespaces/playlist.test.ts
//
// The playlist wrappers resolve with the host's envelope as it arrives:
//
//   1. `getTracks(...)` sends `{ playlist, start, count }` (and the
//      optional `formats` / `fields` keys) to the host.
//   2. A page resolves as `{ playlist, start, count, total, tracks }`.
//   3. A failure resolves as the failure envelope. It is neither thrown
//      nor turned into an empty array, so a failed call and an empty
//      playlist or selection stay distinguishable.
//   4. `getSelectedTracks`, `getAll` and `getAvailableColumns` follow
//      the same policy; `getTracksPage` is the same call as `getTracks`.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectFailure, expectSuccess } from './__tests__/expectEnvelope.js';
import type { PlaylistAutoplaylistUIResultPayload } from '../../types/generated/events.js';
import type { PlaylistShowAutoplaylistUIResponse } from '../../types/generated/responses.js';

interface MockNative {
    invoke: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
    _handleResponse: () => void;
}

function makeNative(): MockNative {
    return {
        invoke: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
        _handleResponse: () => {
            /* dummy */
        },
    };
}

describe('playlist namespace — native autoplaylist editor', () => {
    const GUID = '{12345678-1111-2222-3031-323334353637}';
    const OTHER_GUID = '{00000000-1111-2222-3333-444444444444}';
    const EVENT = 'playlist:autoplaylistUIResult';

    function makeEditorNative() {
        const native = makeNative();
        const listeners = new Set<(event: PlaylistAutoplaylistUIResultPayload) => void>();
        native.on.mockImplementation((name, callback) => {
            if (name === EVENT) listeners.add(callback);
        });
        native.off.mockImplementation((name, callback) => {
            if (name === EVENT) listeners.delete(callback);
        });
        return {
            native,
            emit: (event: PlaylistAutoplaylistUIResultPayload) => {
                for (const listener of listeners) listener(event);
            },
        };
    }

    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([
        [2, { playlist: 2 }],
        [GUID, { playlistGuid: GUID }],
    ] as const)('opens explicit target %s and resolves on acceptance without a result event', async (target, params) => {
        const native = makeNative();
        const accepted = { success: true, accepted: true, operationId: 'open-1', playlistGuid: GUID };
        native.invoke.mockResolvedValue(accepted);
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await expect(playlist.showAutoplaylistUI(target)).resolves.toEqual(accepted);

        expect(native.invoke).toHaveBeenCalledWith('playlist.showAutoplaylistUI', params);
        expect(native.on).not.toHaveBeenCalled();
    });

    it('preserves a pre-acceptance business failure and its reason', async () => {
        const native = makeNative();
        const failure = {
            success: false,
            error: 'An editor call is already in progress',
            code: 'OPERATION_FAILED',
            details: { reason: 'requestInProgress' },
        };
        native.invoke.mockResolvedValue(failure);
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await expect(playlist.showAutoplaylistUI(GUID)).resolves.toEqual(failure);
    });

    it('delivers success and failure results until the subscription is removed', async () => {
        const { native, emit } = makeEditorNative();
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');
        const callback = vi.fn();
        const off = playlist.onAutoplaylistUIResult(callback);
        const success = { operationId: 'open-1', playlistGuid: GUID, success: true };
        const failure: PlaylistAutoplaylistUIResultPayload = {
            operationId: 'open-2',
            playlistGuid: OTHER_GUID,
            success: false,
            error: 'The playlist no longer exists',
            code: 'NOT_FOUND',
            reason: 'targetGone',
        };

        emit(success);
        emit(failure);
        off();
        emit(success);

        expect(callback.mock.calls).toEqual([[success], [failure]]);
        expect(native.off).toHaveBeenCalledWith(EVENT, callback);
    });

    it('delivers an early result before the acceptance promise is handled', async () => {
        const { native, emit } = makeEditorNative();
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');
        const order: string[] = [];
        const result = { operationId: 'early', playlistGuid: GUID, success: true };
        const off = playlist.onAutoplaylistUIResult((event) => {
            expect(event).toEqual(result);
            order.push('result');
        });
        native.invoke.mockImplementation(async () => {
            emit(result);
            return { success: true, accepted: true, operationId: 'early', playlistGuid: GUID };
        });

        const accepted = await playlist.showAutoplaylistUI(GUID);
        order.push('accepted');

        expectSuccess(accepted);
        expect(order).toEqual(['result', 'accepted']);
        off();
    });

    it('lets a consumer match two GUIDs by operationId despite reversed acceptance order', async () => {
        const { native, emit } = makeEditorNative();
        const respond = new Map<string, (response: PlaylistShowAutoplaylistUIResponse) => void>();
        native.invoke.mockImplementation((_method, params: { playlistGuid: string }) =>
            new Promise<PlaylistShowAutoplaylistUIResponse>((resolve) => {
                respond.set(params.playlistGuid, resolve);
            }),
        );
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');
        const early = new Map<string, PlaylistAutoplaylistUIResultPayload>();
        const matched: PlaylistAutoplaylistUIResultPayload[] = [];
        const off = playlist.onAutoplaylistUIResult((event) => {
            if (early.size === 2) early.delete(early.keys().next().value!);
            early.set(event.operationId, event);
        });
        const open = async (guid: string) => {
            const accepted = await playlist.showAutoplaylistUI(guid);
            expectSuccess(accepted);
            const result = early.get(accepted.operationId);
            expect(result?.playlistGuid).toBe(accepted.playlistGuid);
            if (result) matched.push(result);
            early.delete(accepted.operationId);
        };

        const first = open(GUID);
        const second = open(OTHER_GUID);
        const firstResult = { operationId: 'first', playlistGuid: GUID, success: true };
        const secondResult: PlaylistAutoplaylistUIResultPayload = {
            operationId: 'second', playlistGuid: OTHER_GUID, success: false,
            error: 'Provider failed', code: 'OPERATION_FAILED', reason: 'providerFailed',
        };
        emit(firstResult);
        emit(secondResult);
        respond.get(OTHER_GUID)!({ success: true, accepted: true, operationId: 'second', playlistGuid: OTHER_GUID });
        await second;
        respond.get(GUID)!({ success: true, accepted: true, operationId: 'first', playlistGuid: GUID });
        await first;

        expect(matched).toEqual([secondResult, firstResult]);
        expect(early.size).toBe(0);
        off();
        early.clear();
    });

    it('keeps query results separate from editor capability information', async () => {
        const native = makeNative();
        const info = {
            success: true, playlist: 0, isAutoplaylist: true, source: 'dui', provider: 'lock',
            keepSorted: false, editorAvailability: 'unknown',
            editorAvailabilityReason: 'unverifiedLock',
        };
        const query = {
            success: true, playlist: 0, isAutoplaylist: true, source: 'dui', provider: 'lock',
            keepSorted: false, query: null, sort: null,
        };
        native.invoke.mockResolvedValueOnce(info).mockResolvedValueOnce(query);
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await expect(playlist.getAutoplaylistInfo(GUID)).resolves.toEqual(info);
        const result = await playlist.getAutoplaylistQuery(GUID);
        expect(result).toEqual(query);
        expect(result).not.toHaveProperty('editorAvailability');
        expect(result).not.toHaveProperty('editorAvailabilityReason');
    });
});

describe('playlist namespace — built-in autoplaylist rules', () => {
    const guid = '{12345678-1111-2222-3031-323334353637}';
    const expected = { expectedQuery: 'ALL', expectedSort: '' };

    beforeEach(() => vi.resetModules());
    afterEach(() => vi.unstubAllGlobals());

    it.each([[2, { playlist: 2 }], [guid, { playlistGuid: guid }]] as const)(
        'sends only the supplied changes for target %s', async (target, params) => {
            const native = makeNative();
            const result = { success: true, playlist: 2, playlistGuid: guid, query: 'ALL', sort: '', keepSorted: false };
            native.invoke.mockResolvedValue(result);
            vi.stubGlobal('window', { fb2k: native });
            const { playlist } = await import('./playlist.js');

            await expect(playlist.setAutoplaylistQuery(target, { ...expected, keepSorted: false })).resolves.toEqual(result);
            await playlist.setAutoplaylistQuery(target, { ...expected, query: 'ALL SORT DESCENDING BY %path%', sort: '' });
            expect(native.invoke.mock.calls).toStrictEqual([
                ['playlist.setAutoplaylistQuery', { ...params, ...expected, keepSorted: false }],
                ['playlist.setAutoplaylistQuery', { ...params, ...expected, query: 'ALL SORT DESCENDING BY %path%', sort: '' }],
            ]);
        },
    );

    it('keeps the original target and preserves conflict details', async () => {
        const native = makeNative();
        const current = { query: 'artist HAS Example', sort: '%path%', keepSorted: true };
        const failure = { success: false, error: 'Rules changed', code: 'STALE_TARGET', details: { current } };
        native.invoke.mockResolvedValue(failure);
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');
        const options = { ...expected, sort: '%title%', playlist: 7, playlistGuid: 'other' };
        await expect(playlist.setAutoplaylistQuery(guid, options)).resolves.toEqual(failure);
        expect(native.invoke).toHaveBeenCalledWith('playlist.setAutoplaylistQuery', {
            playlistGuid: guid, ...expected, sort: '%title%',
        });
    });
});

describe('playlist namespace — envelopes pass through', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('leaves omitted playlist names to the host and keeps the other arguments', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, index: 3 });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.create();
        await playlist.create(undefined, { position: 0 });
        await playlist.createAutoplaylist(undefined, 'ALL', '%title%', true);
        await playlist.createManagedAutoplaylist(undefined, 'ALL');

        expect(native.invoke.mock.calls).toStrictEqual([
            ['playlist.create', {}],
            ['playlist.create', { position: 0 }],
            ['playlist.createAutoplaylist', { query: 'ALL', sort: '%title%', keepSorted: true }],
            ['playlist.createManagedAutoplaylist', { query: 'ALL' }],
        ]);
    });

    it.each(['', 'New Playlist'])('passes the explicit name "%s" unchanged', async (name) => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.create(name);
        await playlist.createAutoplaylist(name, 'ALL');
        await playlist.createManagedAutoplaylist(name, 'ALL');

        expect(native.invoke.mock.calls).toStrictEqual([
            ['playlist.create', { name }],
            ['playlist.createAutoplaylist', { name, query: 'ALL', keepSorted: false }],
            ['playlist.createManagedAutoplaylist', { name, query: 'ALL' }],
        ]);
    });

    // ── getTracks ─────────────────────────────────────────────────

    it('getTracks sends `{ playlist, start, count }` to the host', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            playlist: 0,
            start: 10,
            count: 0,
            total: 0,
            tracks: [],
        });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.getTracks(0, 10, 50);

        expect(native.invoke).toHaveBeenCalledTimes(1);
        expect(native.invoke).toHaveBeenCalledWith('playlist.getTracks', {
            playlist: 0,
            start: 10,
            count: 50,
        });
    });

    it('getTracks forwards the `formats` key only when non-empty', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            playlist: 0,
            start: 0,
            count: 0,
            total: 0,
            tracks: [],
        });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.getTracks(0, 0, 100, { rating: '%rating%' });
        expect(native.invoke.mock.calls[0][1]).toMatchObject({
            formats: { rating: '%rating%' },
        });

        native.invoke.mockClear();
        await playlist.getTracks(0, 0, 100, {});
        expect(native.invoke.mock.calls[0][1]).not.toHaveProperty('formats');
    });

    it('getTracks resolves with the page envelope', async () => {
        const native = makeNative();
        const envelope = {
            success: true,
            playlist: 0,
            start: 0,
            count: 2,
            total: 2,
            tracks: [
                {
                    index: 0,
                    title: 'A',
                    artist: 'X',
                    album: 'Y',
                    duration: 120,
                    path: '/a.flac',
                    isPlaying: false,
                    isSelected: true,
                },
                {
                    index: 1,
                    title: 'B',
                    artist: 'X',
                    album: 'Y',
                    duration: 180,
                    path: '/b.flac',
                    isPlaying: false,
                    isSelected: false,
                },
            ],
        };
        native.invoke.mockResolvedValue(envelope);
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        const page = await playlist.getTracks(0, 0, 100);

        expect(page).toEqual(envelope);
        expectSuccess(page);
        expect(page.tracks).toHaveLength(2);
        expect(page.tracks[0]).toMatchObject({ index: 0, title: 'A', path: '/a.flac' });
    });

    it('getTracks resolves with the failure envelope instead of an empty array', async () => {
        const native = makeNative();
        const failure = { success: false, error: 'Invalid playlist index', code: 'INVALID_INDEX' };
        native.invoke.mockResolvedValue(failure);
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        const page = await playlist.getTracks(42, 0, 10);
        expect(page).toEqual(failure);
        expectFailure(page);
        expect(page.code).toBe('INVALID_INDEX');
    });

    // ── getSelectedTracks ────────────────────────────────────────

    it('getSelectedTracks sends `{ playlist }` and resolves with the envelope', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            playlist: 1,
            count: 1,
            tracks: [
                {
                    index: 3,
                    title: 'Selected',
                    artist: 'X',
                    album: 'Y',
                    duration: 90,
                    path: '/sel.flac',
                    isPlaying: false,
                    isSelected: true,
                },
            ],
        });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        const selected = await playlist.getSelectedTracks(1);

        expect(native.invoke).toHaveBeenCalledWith(
            'playlist.getSelectedTracks',
            { playlist: 1 },
        );
        expectSuccess(selected);
        expect(selected.tracks[0]?.path).toBe('/sel.flac');
    });

    it('getSelectedTracks tells a failed call apart from an empty selection', async () => {
        const native = makeNative();
        // The host's failure for a missing playlist still carries an empty tracks.
        native.invoke.mockResolvedValueOnce({
            success: false,
            error: 'Invalid playlist index',
            code: 'INVALID_INDEX',
            tracks: [],
        });
        native.invoke.mockResolvedValueOnce({ success: true, playlist: 0, count: 0, tracks: [] });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        const failed = await playlist.getSelectedTracks(99);
        expectFailure(failed);
        expect(failed.code).toBe('INVALID_INDEX');

        const empty = await playlist.getSelectedTracks(0);
        expectSuccess(empty);
        expect(empty.tracks).toEqual([]);
    });

    it('getAll and getAvailableColumns resolve with the envelope and never throw', async () => {
        const native = makeNative();
        const lists = { success: true, playlists: [{ index: 0, name: 'Default' }], count: 1 };
        const failure = { success: false, error: 'boom', code: 'OPERATION_FAILED' };
        native.invoke.mockResolvedValueOnce(lists).mockResolvedValueOnce(failure);
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await expect(playlist.getAll()).resolves.toEqual(lists);
        await expect(playlist.getAvailableColumns()).resolves.toEqual(failure);
        expect(native.invoke.mock.calls.map((c) => c[0])).toEqual([
            'playlist.getAll',
            'playlist.getAvailableColumns',
        ]);
    });

    // -- getTracksPage: deprecated alias of getTracks ---------------------

    it('getTracksPage resolves with the same page as getTracks', async () => {
        const native = makeNative();
        const envelope = {
            success: true,
            playlist: 0,
            start: 200,
            count: 2,
            total: 102400,
            tracks: [{ index: 200 }, { index: 201 }],
        };
        native.invoke.mockResolvedValue(envelope);
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        const page = await playlist.getTracksPage(0, 200, 2);
        expectSuccess(page);

        expect(page).toEqual(envelope);
        // `total` is the whole point: the grouped list compares it against
        // getGroupRuns's total to notice a playlist that changed underneath.
        expect(page.total).toBe(102400);
    });

    it('getTracksPage forwards fields and formats as getTracks does', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ playlist: 0, start: 0, count: 0, total: 0, tracks: [] });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.getTracksPage(0, 0, 100, {}, ['title', 'album']);
        expect(native.invoke).toHaveBeenCalledWith('playlist.getTracks', {
            playlist: 0,
            start: 0,
            count: 100,
            fields: ['title', 'album'],
        });
    });

    // -- getGroupRuns -----------------------------------------------------

    it('getGroupRuns sends patterns and omits playlist when not given', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, playlist: 0, total: 0, runs: [] });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.getGroupRuns(['%album artist% | %album%']);

        expect(native.invoke).toHaveBeenCalledWith('playlist.getGroupRuns', {
            patterns: ['%album artist% | %album%'],
        });
    });

    it('getGroupRuns passes the playlist index through when given', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, playlist: 3, total: 0, runs: [] });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.getGroupRuns(['%album%'], 3);

        expect(native.invoke).toHaveBeenCalledWith('playlist.getGroupRuns', {
            patterns: ['%album%'],
            playlist: 3,
        });
    });

    it('getGroupRuns resolves with the run envelope, sub starts absolute', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            playlist: 0,
            total: 33,
            runs: [
                {
                    start: 0,
                    count: 24,
                    key: 'Nujabes | Modal Soul',
                    sub: [
                        { start: 0, count: 12, key: 'Disc 1' },
                        { start: 12, count: 12, key: 'Disc 2' },
                    ],
                },
                {
                    start: 24,
                    count: 9,
                    key: 'Portishead | Dummy',
                    sub: [{ start: 24, count: 9, key: 'Disc 1' }],
                },
            ],
        });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        const res = await playlist.getGroupRuns(['%album artist% | %album%', '%discnumber%']);
        expectSuccess(res);

        expect(res.success).toBe(true);
        expect(res.runs).toHaveLength(2);
        // The discriminating case: the second run's first sub starts at the
        // parent's start, not at 0.
        expect(res.runs[1].sub?.[0].start).toBe(24);
        // Runs tile the table.
        expect(res.runs.reduce((n, r) => n + r.count, 0)).toBe(res.total);
    });

    it('getGroupRuns surfaces the host error envelope rather than swallowing it', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: false,
            code: 'INVALID_PARAMS',
            error: 'patterns must not contain an empty string',
            details: { pattern: 0 },
        });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        const res = await playlist.getGroupRuns(['']);
        expectFailure(res);

        expect(res.success).toBe(false);
        expect(res.code).toBe('INVALID_PARAMS');
    });
});

describe('playlist namespace — a playlist by index or by GUID', () => {
    const GUID = '{12345678-1111-2222-3031-323334353637}';

    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('sends a string as `playlistGuid` and a number as `playlist`, never both', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.addHandles(GUID, ['a.flac']);
        await playlist.addHandles(2, ['a.flac']);
        await playlist.rename(GUID, 'Renamed');
        await playlist.getTracks(GUID, 0, 10);

        expect(native.invoke.mock.calls[0]).toEqual([
            'playlist.addHandles',
            { playlistGuid: GUID, handles: ['a.flac'] },
        ]);
        expect(native.invoke.mock.calls[1]).toEqual([
            'playlist.addHandles',
            { playlist: 2, handles: ['a.flac'] },
        ]);
        expect(native.invoke.mock.calls[2]).toEqual([
            'playlist.rename',
            { playlistGuid: GUID, name: 'Renamed' },
        ]);
        expect(native.invoke.mock.calls[3]).toEqual([
            'playlist.getTracks',
            { playlistGuid: GUID, start: 0, count: 10 },
        ]);
    });

    it('library.addToPlaylist and artwork.getByPlaylistItem take a GUID the same way', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true });
        vi.stubGlobal('window', { fb2k: native });
        const { library } = await import('./library.js');
        const { artwork } = await import('./artwork.js');

        await library.addToPlaylist(['a.flac'], GUID);
        await library.addToPlaylist(['a.flac']);
        await artwork.getByPlaylistItem(GUID, 3);

        expect(native.invoke.mock.calls[0]).toEqual([
            'library.addToPlaylist',
            { paths: ['a.flac'], playlistGuid: GUID },
        ]);
        expect(native.invoke.mock.calls[1]).toEqual(['library.addToPlaylist', { paths: ['a.flac'] }]);
        expect(native.invoke.mock.calls[2]).toEqual([
            'artwork.getByPlaylistItem',
            { playlistGuid: GUID, index: 3 },
        ]);
    });

    it('reorderPlaylists sends GUIDs as `newOrderGuids` and indices as `newOrder`', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, count: 2 });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        const OTHER = '{00000000-1111-2222-3333-444444444444}';
        await playlist.reorderPlaylists([OTHER, GUID]);
        await playlist.reorderPlaylists([1, 0]);
        await playlist.reorderPlaylists([]);

        expect(native.invoke.mock.calls[0]).toEqual([
            'playlist.reorderPlaylists',
            { newOrderGuids: [OTHER, GUID] },
        ]);
        expect(native.invoke.mock.calls[1]).toEqual(['playlist.reorderPlaylists', { newOrder: [1, 0] }]);
        expect(native.invoke.mock.calls[2]).toEqual(['playlist.reorderPlaylists', { newOrder: [] }]);
    });

    it('getMatchingRows sends the query with the playlist only when one is named', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, playlist: 0, total: 0, items: [], count: 0 });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.getMatchingRows('artist HAS nachi', GUID);
        await playlist.getMatchingRows('%rating% GREATER 3');

        expect(native.invoke.mock.calls).toEqual([
            ['playlist.getMatchingRows', { query: 'artist HAS nachi', playlistGuid: GUID }],
            ['playlist.getMatchingRows', { query: '%rating% GREATER 3' }],
        ]);
    });

    it('getTracksAt sends the rows as given and `formats` / `fields` only when set', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, playlist: 1, total: 9, count: 0, tracks: [] });
        vi.stubGlobal('window', { fb2k: native });
        const { playlist } = await import('./playlist.js');

        await playlist.getTracksAt(GUID, [7, 2, 7]);
        await playlist.getTracksAt(1, [0], { r: '%rating%' }, ['title']);

        expect(native.invoke.mock.calls).toEqual([
            ['playlist.getTracksAt', { playlistGuid: GUID, rows: [7, 2, 7] }],
            [
                'playlist.getTracksAt',
                { playlist: 1, rows: [0], formats: { r: '%rating%' }, fields: ['title'] },
            ],
        ]);
    });
});
describe('playlist namespace — managed configuration', () => {
    const GUID = '{12345678-1111-2222-3031-323334353637}';
    const OTHER_GUID = '{00000000-1111-2222-3333-444444444444}';
    const snapshot = { success: true, playlistGuid: GUID, query: 'artist IS Test', sort: '', keepSorted: false, revision: 'opaque-a' };

    beforeEach(() => vi.resetModules());
    afterEach(() => vi.unstubAllGlobals());

    async function setup() {
        const native = makeNative();
        native.invoke.mockResolvedValue(snapshot);
        vi.stubGlobal('window', { fb2k: native });
        return { native, playlist: (await import('./playlist.js')).playlist };
    }

    it('creates a managed playlist without filling omitted options', async () => {
        const { native, playlist } = await setup();
        await expect(playlist.createManagedAutoplaylist('Test', 'artist IS Test')).resolves.toEqual(snapshot);
        expect(native.invoke).toHaveBeenCalledWith('playlist.createManagedAutoplaylist', { name: 'Test', query: 'artist IS Test' });
    });

    it('preserves explicit empty sorting and false on creation', async () => {
        const { native, playlist } = await setup();
        await playlist.createManagedAutoplaylist('Test', 'artist IS Test', '', false);
        expect(native.invoke).toHaveBeenCalledWith('playlist.createManagedAutoplaylist', {
            name: 'Test', query: 'artist IS Test', sort: '', keepSorted: false,
        });
    });

    it.each([[2, { playlist: 2 }], [GUID, { playlistGuid: GUID }]] as const)(
        'reads and updates explicit target %s without filling omitted fields', async (target, params) => {
            const { native, playlist } = await setup();
            await expect(playlist.getAutoplaylistConfig(target)).resolves.toEqual(snapshot);
            await expect(playlist.setAutoplaylistConfig(target, { expectedRevision: 'opaque-a', query: 'artist IS Next' })).resolves.toEqual(snapshot);
            expect(native.invoke.mock.calls).toEqual([
                ['playlist.getAutoplaylistConfig', params],
                ['playlist.setAutoplaylistConfig', { ...params, expectedRevision: 'opaque-a', query: 'artist IS Next' }],
            ]);
        },
    );

    it('sends clearing values together without inventing a query', async () => {
        const { native, playlist } = await setup();
        await playlist.setAutoplaylistConfig(GUID, { expectedRevision: 'opaque-a', sort: '', keepSorted: false });
        expect(native.invoke).toHaveBeenCalledWith('playlist.setAutoplaylistConfig', {
            playlistGuid: GUID, expectedRevision: 'opaque-a', sort: '', keepSorted: false,
        });
    });

    it('preserves conflict and partial-failure envelopes', async () => {
        const { native, playlist } = await setup();
        const failure = { success: false, error: 'Refresh failed', code: 'OPERATION_FAILED', details: {
            reason: 'refreshFailed', state: 'changed', current: snapshot,
        } };
        native.invoke.mockResolvedValue(failure);
        await expect(playlist.setAutoplaylistConfig(GUID, { expectedRevision: 'old', sort: '%title%' })).resolves.toEqual(failure);
        await expect(playlist.getAutoplaylistConfig(GUID)).resolves.toEqual(failure);
        await expect(playlist.createManagedAutoplaylist('Test', 'NOT ALL')).resolves.toEqual(failure);
    });

    it('lets transport failures reject', async () => {
        const { native, playlist } = await setup();
        native.invoke.mockRejectedValue(new Error('Bridge disconnected'));
        await expect(playlist.getAutoplaylistConfig(GUID)).rejects.toThrow('Bridge disconnected');
    });

    it('subscribes to both playlist identities and removes the listener on disposal', async () => {
        const { native, playlist } = await setup();
        const listeners = new Set<(value: { playlistGuid: string; revision: string }) => void>();
        native.on.mockImplementation((name, callback) => {
            if (name === 'playlist:autoplaylistConfigChanged') listeners.add(callback);
        });
        native.off.mockImplementation((name, callback) => {
            if (name === 'playlist:autoplaylistConfigChanged') listeners.delete(callback);
        });
        const callback = vi.fn();
        const unsubscribe = playlist.onAutoplaylistConfigChanged(callback);
        for (const listener of listeners) {
            listener({ playlistGuid: GUID, revision: 'one' });
            listener({ playlistGuid: OTHER_GUID, revision: 'two' });
        }
        expect(callback.mock.calls).toEqual([
            [{ playlistGuid: GUID, revision: 'one' }], [{ playlistGuid: OTHER_GUID, revision: 'two' }],
        ]);
        unsubscribe();
        expect(listeners.size).toBe(0);
        expect(native.invoke).not.toHaveBeenCalled();
    });
});
