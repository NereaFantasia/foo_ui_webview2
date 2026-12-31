// sdk/src/smp/eventMap.test.ts
//
// Payload adapters that turn a bridge event into the arguments of an SMP callback.

import { describe, expect, it } from 'vitest';

import type { FbMetadbHandleList } from './classes/FbMetadbHandleList.js';
import { FbMetadbHandle } from './classes/FbMetadbHandle.js';
import { SMP_PARAM_ADAPTERS } from './eventMap.js';

describe('SMP_PARAM_ADAPTERS', () => {
    it('keeps on_item_played a single handle when the host reports the count time', () => {
        const result = SMP_PARAM_ADAPTERS.on_item_played!({
            path: 'D:/Music/a.cue',
            subsong: 2,
            hostTime: 1798297596169,
        }) as FbMetadbHandle;
        expect(result).toBeInstanceOf(FbMetadbHandle);
        expect(result.Path).toBe('D:/Music/a.cue');
        expect(result.SubSong).toBe(2);
    });

    describe('on_metadb_changed', () => {
        const adapt = SMP_PARAM_ADAPTERS.on_metadb_changed!;

        // metadb:changed entries carry the subsong next to a path without one, so the handles
        // handed to on_metadb_changed tell the tracks of one cue sheet apart.
        it('keeps the subsong of each changed track', () => {
            const [list, fromHook] = adapt({
                tracks: [
                    { handle: 'D:\\Music\\b.cue|subsong:3', path: 'D:\\Music\\b.cue', subsong: 3 },
                    { handle: 'D:\\Music\\a.flac', path: 'D:\\Music\\a.flac', subsong: 0 },
                ],
                count: 2,
                fromHook: true,
                timestamp: 0,
            }) as [FbMetadbHandleList, boolean];

            expect(fromHook).toBe(true);
            expect(list.Count).toBe(2);
            expect([list[0].Path, list[0].SubSong, list[0].HandleId]).toEqual([
                'D:\\Music\\b.cue',
                3,
                'D:\\Music\\b.cue|subsong:3',
            ]);
            expect([list[1].Path, list[1].SubSong, list[1].HandleId]).toEqual([
                'D:\\Music\\a.flac',
                0,
                'D:\\Music\\a.flac',
            ]);
        });
    });

    describe('on_metadb_changed with handles', () => {
        const adapt = SMP_PARAM_ADAPTERS.on_metadb_changed!;

        it('lists every track named in handles, past the 50 tracks', () => {
            const handles = Array.from({ length: 60 }, (_, i) => `D:\\Music\\${i}.flac`);
            const [list] = adapt({ tracks: [], count: 60, handles, truncated: false, fromHook: false, timestamp: 0 }) as [
                FbMetadbHandleList,
                boolean,
            ];
            expect(list.Count).toBe(60);
        });

        it('falls back to tracks when too many changed to name them', () => {
            const [list] = adapt({
                tracks: [{ handle: 'D:\\Music\\a.flac', path: 'D:\\Music\\a.flac', subsong: 0 }],
                count: 6000,
                handles: [],
                truncated: true,
                fromHook: false,
                timestamp: 0,
            }) as [FbMetadbHandleList, boolean];
            expect(list.Count).toBe(1);
        });
    });

    describe('on_library_items_changed', () => {
        const adapt = SMP_PARAM_ADAPTERS.on_library_items_changed!;

        it('passes fromHook in the second argument', () => {
            expect(adapt({ count: 1, fromHook: true, timestamp: 0 })).toEqual([undefined, true]);
            expect(adapt({ count: 1, fromHook: false, timestamp: 0 })).toEqual([undefined, false]);
        });
    });
});
