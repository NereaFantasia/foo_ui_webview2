// sdk/src/bridge/namespaces/titleformat.test.ts
//
// Regression guards — `titleformat.evalFields` and
// `titleformat.evalFieldsBatch` previously sent `fields: string[]` to
// the host, but the C++ handler expects `fields: { fieldName: pattern,
// ... }`. This test gate locks the new contract:
//
//   1. evalFields/evalFieldsBatch send `{ path, fields }` (or
//      `{ paths, fields }`) where `fields` is a plain object map.
//   2. The wrappers return the flat envelope verbatim — fieldName keys
//      sit at the top level (or per-row) alongside the `path`/`success`
//      reply metadata.
//   3. The `infoAvailable` readiness flag survives passthrough: `false`
//      stays `false` (not `undefined`), and a failed row keeps it absent
//      rather than coerced to `false`.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectSuccess } from './__tests__/expectEnvelope.js';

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

describe('titleformat namespace — §5.4 fields contract', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('sends only paths for arrays, including an empty array', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, results: [] });
        vi.stubGlobal('window', { fb2k: native });
        const { titleformat } = await import('./titleformat.js');

        await titleformat.evalBatch('%title%', ['track.flac|subsong:2']);
        await titleformat.evalBatch('%title%', []);
        await titleformat.evalFieldsBatch([], {});

        expect(native.invoke.mock.calls).toStrictEqual([
            ['titleformat.evalBatch', { pattern: '%title%', paths: ['track.flac|subsong:2'] }],
            ['titleformat.evalBatch', { pattern: '%title%', paths: [] }],
            ['titleformat.evalFieldsBatch', { fields: {}, paths: [] }],
        ]);
    });

    it('nests a page under list without filling defaults or dropping zeroes', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, results: [] });
        vi.stubGlobal('window', { fb2k: native });
        const { titleformat } = await import('./titleformat.js');

        await titleformat.evalBatch('%title%', { listId: 'a' });
        await titleformat.evalFieldsBatch({ listId: 'b', offset: 5000, limit: 0 }, { plays: '%play_count%' });

        expect(native.invoke.mock.calls).toStrictEqual([
            ['titleformat.evalBatch', { pattern: '%title%', list: { listId: 'a' } }],
            ['titleformat.evalFieldsBatch', {
                list: { listId: 'b', offset: 5000, limit: 0 },
                fields: { plays: '%play_count%' },
            }],
        ]);
    });

    it('evalFields sends fields as a `{ name: pattern }` map', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            path: '/track.flac',
            artist: 'Band',
            year: '2026',
        });
        vi.stubGlobal('window', { fb2k: native });
        const { titleformat } = await import('./titleformat.js');

        const result = await titleformat.evalFields('/track.flac', {
            artist: '%artist%',
            year: '$year(%date%)',
        });
        expectSuccess(result);

        expect(native.invoke).toHaveBeenCalledWith('titleformat.evalFields', {
            path: '/track.flac',
            fields: {
                artist: '%artist%',
                year: '$year(%date%)',
            },
        });
        // Field map must NOT be flattened to an array.
        const call = native.invoke.mock.calls[0];
        expect(Array.isArray(call[1].fields)).toBe(false);
        expect(typeof call[1].fields).toBe('object');

        // Envelope keys round-trip verbatim (TitleformatFieldsResult).
        expect(result?.success).toBe(true);
        expect(result?.path).toBe('/track.flac');
        expect((result as Record<string, unknown>).artist).toBe('Band');
        expect((result as Record<string, unknown>).year).toBe('2026');
    });

    it('evalFieldsBatch sends `{ paths, fields }` and returns the per-row envelope', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            total: 2,
            successCount: 2,
            errorCount: 0,
            results: [
                {
                    path: '/a.flac',
                    success: true,
                    artist: 'Band A',
                    year: '2026',
                },
                {
                    path: '/b.flac',
                    success: true,
                    artist: 'Band B',
                    year: '2025',
                },
            ],
        });
        vi.stubGlobal('window', { fb2k: native });
        const { titleformat } = await import('./titleformat.js');

        const result = await titleformat.evalFieldsBatch(
            ['/a.flac', '/b.flac'],
            { artist: '%artist%', year: '$year(%date%)' },
        );
        expectSuccess(result);

        expect(native.invoke).toHaveBeenCalledWith(
            'titleformat.evalFieldsBatch',
            {
                paths: ['/a.flac', '/b.flac'],
                fields: {
                    artist: '%artist%',
                    year: '$year(%date%)',
                },
            },
        );
        expect(result?.results).toHaveLength(2);
        expect(
            (result?.results[0] as Record<string, unknown>).artist,
        ).toBe('Band A');
        expect(result?.successCount).toBe(2);
        expect(result?.errorCount).toBe(0);
    });

    it('passes the infoAvailable flag through verbatim (top level)', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            path: '/unindexed.flac',
            bitrate: '',
            infoAvailable: false,
        });
        vi.stubGlobal('window', { fb2k: native });
        const { titleformat } = await import('./titleformat.js');

        const result = await titleformat.evalFields('/unindexed.flac', {
            bitrate: '%bitrate%',
        });
        expectSuccess(result);

        // The wrapper must not normalise, default or drop the flag —
        // `false` has to survive as `false`, not become `undefined`.
        expect(result?.infoAvailable).toBe(false);
        expect('infoAvailable' in (result as object)).toBe(true);
    });

    it('passes the infoAvailable flag through verbatim (per row)', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            total: 3,
            successCount: 2,
            errorCount: 1,
            results: [
                { path: '/indexed.flac', success: true, infoAvailable: true },
                { path: '/unindexed.flac', success: true, infoAvailable: false },
                // Failed rows carry no flag at all.
                { path: '/missing.flac', success: false, error: 'Failed to open file' },
            ],
        });
        vi.stubGlobal('window', { fb2k: native });
        const { titleformat } = await import('./titleformat.js');

        const result = await titleformat.evalFieldsBatch(
            ['/indexed.flac', '/unindexed.flac', '/missing.flac'],
            { bitrate: '%bitrate%' },
        );
        expectSuccess(result);

        const rows = result?.results ?? [];
        expect(rows[0]?.infoAvailable).toBe(true);
        expect(rows[1]?.infoAvailable).toBe(false);
        expect('infoAvailable' in (rows[1] as object)).toBe(true);
        // Absent on a failed row, not coerced to `false`.
        expect(rows[2]?.infoAvailable).toBeUndefined();
        expect('infoAvailable' in (rows[2] as object)).toBe(false);
    });
});

// The host evaluates the playing track only when the request carries no `path`
// key at all; an empty string is rejected as an invalid path instead.
describe('titleformat.eval without a path', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('sends only the pattern, also for an empty path', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            path: '/playing.flac',
            pattern: '%title%',
            result: 'Song',
            infoAvailable: true,
        });
        vi.stubGlobal('window', { fb2k: native });
        const { titleformat } = await import('./titleformat.js');

        await titleformat.eval('%title%');
        await titleformat.eval('%title%', '');

        expect(native.invoke).toHaveBeenNthCalledWith(1, 'titleformat.eval', { pattern: '%title%' });
        expect(native.invoke).toHaveBeenNthCalledWith(2, 'titleformat.eval', { pattern: '%title%' });
    });

    it('utils.formatTitle puts no path on the wire', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, result: 'Song' });
        vi.stubGlobal('window', { fb2k: native });
        const { utils } = await import('./utils.js');

        await utils.formatTitle('%title%');

        // The injected bridge serialises params as JSON, which drops an
        // undefined `path`; compare what actually reaches the host.
        const sent: unknown = JSON.parse(JSON.stringify(native.invoke.mock.calls[0][1]));
        expect(sent).toEqual({ pattern: '%title%' });
    });
});
