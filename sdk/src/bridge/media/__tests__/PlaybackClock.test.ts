import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackClockChange, PlaybackClockOptions } from '../PlaybackClock.js';

type Handler = (data: unknown) => void;

// Stand-in for the injected bridge (window.fb2k) and two clocks the test moves by hand.
function makeHost() {
    const handlers = new Map<string, Set<Handler>>();
    const answers: Record<string, unknown> = {
        'playback.getState': { success: true, state: 'playing', canSeek: true, canPause: true },
        'playback.getPosition': { success: true, position: 0, duration: 0, subsong: 0, path: '', hostTime: 0 },
    };
    const native = {
        invoke: vi.fn(async (method: string) => answers[method] ?? { success: false, error: 'unexpected', code: 'X' }),
        on: vi.fn((event: string, handler: Handler) => {
            const set = handlers.get(event) ?? new Set<Handler>();
            set.add(handler);
            handlers.set(event, set);
        }),
        off: vi.fn((event: string, handler: Handler) => {
            handlers.get(event)?.delete(handler);
        }),
    };
    const clock = { wall: 1_000_000, mono: 5_000 };
    const advance = (ms: number): void => {
        clock.wall += ms;
        clock.mono += ms;
    };
    const emit = (event: string, payload: unknown): void => {
        for (const handler of [...(handlers.get(event) ?? [])]) handler(payload);
    };
    const listenerCount = (): number => [...handlers.values()].reduce((sum, set) => sum + set.size, 0);
    const options: PlaybackClockOptions = { now: () => clock.wall, monotonicNow: () => clock.mono };
    return { native, answers, clock, advance, emit, listenerCount, options };
}

type Host = ReturnType<typeof makeHost>;

async function start(host: Host, overrides: PlaybackClockOptions = {}) {
    vi.stubGlobal('window', { fb2k: host.native });
    const { PlaybackClock } = await import('../PlaybackClock.js');
    const clock = new PlaybackClock({ ...host.options, ...overrides });
    const changes: PlaybackClockChange[] = [];
    clock.onChange((change) => changes.push(change));
    await clock.ready;
    return { clock, changes };
}

// A host position read `ageMs` ago on the wall clock.
const tick = (host: Host, position: number, ageMs = 0) =>
    host.emit('playback:timeHighRes', { position, hostTime: host.clock.wall - ageMs });

function holdPosition(host: Host, position: number): void {
    tick(host, position);
    for (let i = 0; i < 3; i++) {
        host.advance(100);
        tick(host, position);
    }
}

function activeReadDisposals(clock: object): number {
    const callbacks: unknown = Reflect.get(clock, 'readDisposers');
    expect(callbacks).toBeInstanceOf(Set);
    return callbacks instanceof Set ? callbacks.size : -1;
}

describe('PlaybackClock', () => {
    beforeEach(() => {
        vi.resetModules();
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('starts from the first read, counting the time since the host read the position', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = {
            success: true, position: 10, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall - 20,
        };
        const { clock, changes } = await start(host);
        expect(clock.state).toBe('playing');
        expect(clock.duration).toBe(100);
        expect(clock.position()).toBeCloseTo(10.02, 6);
        host.advance(500);
        expect(clock.position()).toBeCloseTo(10.52, 6);
        expect(changes.map((change) => change.reason)).toEqual(['start']);
    });

    it('nudges the estimate on a small disagreement and replaces it on a large one', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = {
            success: true, position: 10, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const { clock, changes } = await start(host);
        host.advance(100);
        tick(host, 10.14);
        // Predicted 10.1, error 0.04, a quarter of it applied.
        expect(clock.position()).toBeCloseTo(10.11, 6);
        host.advance(100);
        tick(host, 20);
        expect(clock.position()).toBeCloseTo(20, 6);
        expect(changes.map((change) => change.reason)).toEqual(['start', 'resync']);
    });

    it.each([0, 5.952])('holds a stalled host at %s and resumes from the first changed reading', async (position) => {
        const host = makeHost();
        host.answers['playback.getPosition'] = { success: true, position, duration: 90, hostTime: host.clock.wall };
        const { clock, changes } = await start(host);
        holdPosition(host, position);
        expect(clock.state).toBe('playing');
        expect(clock.position()).toBe(position);
        expect(clock.position(host.clock.mono + 5000)).toBe(position);
        for (let i = 0; i < 20; i++) {
            host.advance(110);
            expect(clock.position()).toBe(position);
            tick(host, position);
        }
        host.advance(110);
        tick(host, position + 0.016, 20);
        expect(clock.position()).toBeCloseTo(position + 0.036, 6);
        host.advance(100);
        expect(clock.position()).toBeCloseTo(position + 0.136, 6);
        expect(changes.map((change) => change.reason)).toEqual(['start']);
    });

    it('keeps interpolating across short steps even if the same reading arrives late', async () => {
        const host = makeHost();
        const { clock, changes } = await start(host);
        tick(host, 0);
        host.advance(110);
        tick(host, 0);
        host.advance(610);
        tick(host, 0, 500);
        // Only 220 ms elapsed at the host. The last reading is already 500 ms old.
        expect(clock.position()).toBeCloseTo(0.644375, 6);
        tick(host, 0.33, 390);
        host.advance(50);
        expect(clock.position()).toBeCloseTo(0.71328125, 6);
        expect(changes.map((change) => change.reason)).toEqual(['start']);
    });

    it('uses the host time span even when delayed ticks arrive together', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        host.advance(700);
        for (const age of [700, 600, 500, 400]) tick(host, 0, age);
        expect(clock.position()).toBe(0);
        tick(host, 10, 450);
        tick(host, 20, 1500);
        host.advance(100);
        expect(clock.position()).toBe(0);
    });

    it('preserves the resync threshold across a stall and a large jump on recovery', async () => {
        const host = makeHost();
        const { clock, changes } = await start(host, { resyncThresholdSeconds: 0.05 });
        holdPosition(host, 0);
        const count = changes.length;
        host.advance(500);
        tick(host, 0);
        expect(changes).toHaveLength(count);
        host.advance(100);
        tick(host, 1);
        expect(changes.slice(count)).toEqual([{ reason: 'resync', state: 'playing', position: 1 }]);
        host.advance(50);
        expect(clock.position()).toBeCloseTo(1.05, 6);
    });

    it('still smooths a small backward correction when a stall ends', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = { success: true, position: 10, duration: 90, hostTime: host.clock.wall };
        const { clock, changes } = await start(host);
        holdPosition(host, 10);
        host.advance(100);
        tick(host, 9.96);
        expect(clock.position()).toBeCloseTo(9.99, 6);
        host.advance(100);
        expect(clock.position()).toBeCloseTo(10.09, 6);
        expect(changes.map((change) => change.reason)).toEqual(['start']);
    });

    it('keeps a stall on refresh until a newer read reports movement', async () => {
        const host = makeHost();
        const { clock, changes } = await start(host);
        holdPosition(host, 0);
        host.advance(100);
        host.answers['playback.getPosition'] = { success: true, position: 0, duration: 90, hostTime: host.clock.wall };
        await clock.resync({ rejectOnFailure: true });
        host.advance(200);
        expect(clock.position()).toBe(0);
        host.answers['playback.getPosition'] = { success: true, position: 0.1, duration: 90, hostTime: host.clock.wall };
        await clock.resync();
        host.advance(100);
        expect(clock.position()).toBeCloseTo(0.2, 6);
        expect(changes.map((change) => change.reason)).toEqual(['start', 'resync', 'resync']);
    });

    it.each(['tick', 'resync'])('recovers a stalled clock on the first changed %s after a wall clock rollback', async (source) => {
        const host = makeHost();
        const { clock } = await start(host);
        holdPosition(host, 10);
        expect(clock.stalled).toBe(true);
        host.clock.wall -= 60_000;
        host.advance(100);
        if (source === 'tick') {
            tick(host, 10);
            expect(clock.stalled).toBe(true);
            host.advance(100);
            tick(host, 10.1, 20);
        } else {
            host.answers['playback.getPosition'] = {
                success: true, position: 10.1, duration: 90, hostTime: host.clock.wall - 20,
            };
            await clock.resync({ rejectOnFailure: true });
        }
        expect(clock.stalled).toBe(false);
        expect(clock.position()).toBeCloseTo(10.12, 6);
        host.advance(100);
        expect(clock.position()).toBeCloseTo(10.22, 6);
    });

    it('keeps only the remaining seek guard across a rollback', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        host.emit('playback:seeked', { position: 60, hostTime: host.clock.wall });
        host.clock.wall -= 60_000;
        host.advance(100);
        tick(host, 10);
        expect(clock.position()).toBeCloseTo(60.1, 6);
        host.advance(200);
        tick(host, 70);
        expect(clock.position()).toBe(70);
    });

    it('accepts a wake reading after sleep and detects a later rollback against the new clock offset', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        holdPosition(host, 10);
        host.clock.wall += 3_600_000;
        host.advance(100);
        tick(host, 15);
        expect(clock.position()).toBe(15);
        tick(host, 30, 3_600_000);
        tick(host, 30, 50);
        expect(clock.position()).toBe(15);
        host.clock.wall -= 60_000;
        host.advance(100);
        tick(host, 20);
        expect(clock.position()).toBe(20);
    });

    it('rejects late ticks and a pre-rollback read without blocking fresh ticks', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        holdPosition(host, 10);
        const oldTime = host.clock.wall;
        host.answers['playback.getPosition'] = { success: true, position: 90, duration: 100, hostTime: oldTime };
        const pending = clock.resync();
        host.clock.wall -= 60_000;
        host.advance(100);
        tick(host, 12);
        await pending;
        host.emit('playback:timeHighRes', { position: 90, hostTime: oldTime });
        tick(host, 80, 50);
        expect(clock.position()).toBe(12);
        host.advance(100);
        tick(host, 15);
        expect(clock.position()).toBe(15);
    });

    it.each(['paused', 'stopped', 'seek', 'track'])('clears a stall on %s even at the same position', async (action) => {
        const host = makeHost();
        const { clock } = await start(host);
        holdPosition(host, 0);
        host.advance(100);
        if (action === 'seek') {
            host.emit('playback:seeked', { position: 0, hostTime: host.clock.wall });
            tick(host, 20);
        } else if (action === 'track') {
            host.emit('playback:trackChanged', { duration: 90 });
        } else {
            host.emit('playback:stateChanged', { state: action, position: 0, duration: 90, hostTime: host.clock.wall });
            host.advance(500);
            expect(clock.position()).toBe(0);
            host.emit('playback:stateChanged', { state: 'playing', position: 0, duration: 90, hostTime: host.clock.wall });
        }
        tick(host, 0);
        host.advance(100);
        expect(clock.position()).toBeCloseTo(0.1, 6);
    });

    it('does not infer a stall from repeated positions without host timestamps', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = { success: true, position: 0, duration: 90 };
        const { clock } = await start(host);
        for (let i = 0; i < 10; i++) {
            host.advance(100);
            host.emit('playback:timeHighRes', { position: 0 });
        }
        const estimate = clock.position();
        host.advance(100);
        expect(clock.position()).toBeCloseTo(estimate + 0.1, 6);
    });

    it('ignores updates that are too old, from across a clock change, or older than one already applied', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = {
            success: true, position: 10, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const { clock } = await start(host);
        tick(host, 50, 1500);
        tick(host, 50, -10);
        expect(clock.position()).toBeCloseTo(10, 6);
        host.advance(100);
        tick(host, 10.1);
        host.emit('playback:timeHighRes', { position: 60, hostTime: host.clock.wall - 50 });
        expect(clock.position()).toBeCloseTo(10.1, 6);
    });

    it('jumps to the seek target and ignores a stale position read right after the seek', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = {
            success: true, position: 10, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const { clock, changes } = await start(host);
        host.emit('playback:seeked', { position: 60, hostTime: host.clock.wall });
        tick(host, 10.001);
        expect(clock.position()).toBeCloseTo(60, 6);
        host.advance(300);
        tick(host, 70);
        expect(clock.position()).toBeCloseTo(70, 6);
        expect(changes.map((change) => change.reason)).toEqual(['start', 'seek', 'resync']);
    });

    it('holds still while paused and reads zero once stopped', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = {
            success: true, position: 10, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const { clock, changes } = await start(host);
        host.emit('playback:stateChanged', {
            state: 'paused', position: 12, duration: 100, canSeek: true, hostTime: host.clock.wall,
        });
        host.advance(1000);
        expect(clock.state).toBe('paused');
        expect(clock.position()).toBeCloseTo(12, 6);
        host.emit('playback:stateChanged', {
            state: 'stopped', position: 12, duration: 100, canSeek: false, hostTime: host.clock.wall,
        });
        expect(clock.position()).toBe(0);
        expect(clock.duration).toBe(0);
        expect(changes.map((change) => change.reason)).toEqual(['start', 'state', 'state']);
    });

    it('starts a new track at zero and takes its first update without a resync', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = {
            success: true, position: 90, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const { clock, changes } = await start(host);
        host.emit('playback:trackChanged', { duration: 200 });
        expect(clock.position()).toBe(0);
        expect(clock.duration).toBe(200);
        host.advance(100);
        tick(host, 1.5);
        expect(clock.position()).toBeCloseTo(1.5, 6);
        expect(changes.map((change) => change.reason)).toEqual(['start', 'track']);
    });

    it('stays within the track duration', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = {
            success: true, position: 99.9, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const { clock } = await start(host);
        host.advance(5000);
        expect(clock.position()).toBe(100);
    });

    it('counts updates from a host without hostTime as read on arrival', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = { success: true, position: 10, duration: 100, subsong: 0, path: '' };
        const { clock } = await start(host);
        expect(clock.position()).toBeCloseTo(10, 6);
        host.advance(100);
        host.emit('playback:timeHighRes', { position: 30 });
        expect(clock.position()).toBeCloseTo(30, 6);
    });

    it('keeps a state change that arrived while a read was pending', async () => {
        const host = makeHost();
        host.answers['playback.getPosition'] = {
            success: true, position: 10, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const { clock } = await start(host);
        const pending = clock.resync();
        host.emit('playback:stateChanged', {
            state: 'paused', position: 11, duration: 100, canSeek: true, hostTime: host.clock.wall + 1,
        });
        await pending;
        expect(clock.state).toBe('paused');
        expect(clock.position()).toBeCloseTo(11, 6);
    });

    it('resolves ready without an estimate when the host is missing', async () => {
        const host = makeHost();
        host.native.invoke.mockImplementation(async () => {
            throw new Error('no host');
        });
        const { clock, changes } = await start(host);
        expect(clock.state).toBe('stopped');
        expect(clock.position()).toBe(0);
        expect(changes).toEqual([]);
    });

    it('stops following playback after dispose', async () => {
        const host = makeHost();
        const { clock, changes } = await start(host);
        expect(host.listenerCount()).toBe(4);
        clock.dispose();
        clock.dispose();
        expect(host.listenerCount()).toBe(0);
        host.emit('playback:seeked', { position: 5, hostTime: host.clock.wall });
        expect(changes.map((change) => change.reason)).toEqual(['start']);
    });

    it.each(['playback.getState', 'playback.getPosition'])(
        'strict refresh rejects %s failures without applying the other answer', async (method) => {
            const host = makeHost();
            host.answers['playback.getPosition'] = {
                success: true, position: 10, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
            };
            const { clock, changes } = await start(host);
            changes.length = 0;
            host.answers['playback.getState'] = { success: true, state: 'paused', canSeek: true, canPause: true };
            host.answers['playback.getPosition'] = {
                success: true, position: 50, duration: 200, subsong: 0, path: '', hostTime: host.clock.wall,
            };
            host.answers[method] = { success: false, code: 'PERMISSION_DENIED', error: 'denied' };
            const { ApiCallError } = await import('../../unwrap.js');
            await expect(clock.resync({ rejectOnFailure: true })).rejects.toMatchObject({
                name: 'ApiCallError', code: 'PERMISSION_DENIED', message: 'denied',
            });
            await expect(clock.resync({ rejectOnFailure: true })).rejects.toBeInstanceOf(ApiCallError);
            expect(clock.state).toBe('playing');
            expect(clock.position()).toBe(10);
            expect(clock.duration).toBe(100);
            expect(changes).toEqual([]);
            clock.dispose();
        },
    );

    it('strict refresh preserves invoke rejection and leaves the estimate unchanged', async () => {
        const host = makeHost();
        const { clock, changes } = await start(host);
        const failure = new Error('bridge disconnected');
        host.native.invoke.mockRejectedValueOnce(failure);
        changes.length = 0;
        await expect(clock.resync({ rejectOnFailure: true })).rejects.toBe(failure);
        expect(clock.state).toBe('playing');
        expect(clock.position()).toBe(0);
        expect(changes).toEqual([]);
        clock.dispose();
    });

    it('strict refresh applies both successful answers together and emits one change', async () => {
        const host = makeHost();
        const { clock, changes } = await start(host);
        changes.length = 0;
        host.answers['playback.getState'] = { success: true, state: 'paused', canSeek: true, canPause: true };
        host.answers['playback.getPosition'] = {
            success: true, position: 50, duration: 200, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        await clock.resync({ rejectOnFailure: true });
        expect(clock.state).toBe('paused');
        expect(clock.position()).toBe(50);
        expect(clock.duration).toBe(200);
        expect(changes).toEqual([{ reason: 'resync', state: 'paused', position: 50 }]);
        clock.dispose();
    });

    it.each(['envelope', 'invoke'] as const)('keeps ready and default resync resolving on %s failures', async (failure) => {
        const host = makeHost();
        if (failure === 'invoke') host.native.invoke.mockRejectedValue(new Error('offline'));
        else {
            host.answers['playback.getState'] = { success: false, code: 'NOT_SUPPORTED', error: 'offline' };
            host.answers['playback.getPosition'] = { success: false, code: 'NOT_SUPPORTED', error: 'offline' };
        }
        const { clock } = await start(host);
        await expect(clock.ready).resolves.toBeUndefined();
        await expect(clock.resync()).resolves.toBeUndefined();
        await expect(clock.resync({ rejectOnFailure: false })).resolves.toBeUndefined();
        clock.dispose();
    });

    it('resolves strict refresh when newer state has already superseded its successful answers', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        const pending = clock.resync({ rejectOnFailure: true });
        host.emit('playback:stateChanged', {
            state: 'paused', position: 25, duration: 100, canSeek: true, hostTime: host.clock.wall + 1,
        });
        await expect(pending).resolves.toBeUndefined();
        expect(clock.state).toBe('paused');
        expect(clock.position()).toBe(25);
        clock.dispose();
    });

    it.each(['success', 'failure'] as const)('discards an older successful read after a newer %s', async (outcome) => {
        const host = makeHost();
        const { clock, changes } = await start(host);
        changes.length = 0;
        let resolveState!: (value: object) => void;
        let resolvePosition!: (value: object) => void;
        host.native.invoke
            .mockReturnValueOnce(new Promise((resolve) => { resolveState = resolve; }))
            .mockReturnValueOnce(new Promise((resolve) => { resolvePosition = resolve; }));
        const old = clock.resync({ rejectOnFailure: true });
        host.answers['playback.getState'] = outcome === 'success'
            ? { success: true, state: 'paused', canSeek: true, canPause: true }
            : { success: false, code: 'NOT_SUPPORTED', error: 'offline' };
        host.answers['playback.getPosition'] = {
            success: true, position: 70, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const latest = clock.resync({ rejectOnFailure: true });
        if (outcome === 'success') await latest;
        else await expect(latest).rejects.toMatchObject({ code: 'NOT_SUPPORTED' });
        resolveState({ success: true, state: 'playing', canSeek: true, canPause: true });
        resolvePosition({ success: true, position: 50, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall });
        if (outcome === 'success') await expect(old).resolves.toBeUndefined();
        else await expect(old).rejects.toThrow('superseded');
        expect(clock.state).toBe(outcome === 'success' ? 'paused' : 'playing');
        expect(clock.position()).toBe(outcome === 'success' ? 70 : 0);
        expect(changes).toHaveLength(outcome === 'success' ? 1 : 0);
        clock.dispose();
    });

    it.each([true, false])('waits for a newer complete read only with strict=%s', async (strict) => {
        const host = makeHost();
        const { clock } = await start(host);
        let finishOld!: (value: object) => void;
        let finishNew!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        const old = clock.resync({ rejectOnFailure: strict });
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishNew = resolve; }));
        const latest = clock.resync();
        let settled = false;
        const outcome = old.then(() => { settled = true; }, (error: unknown) => { settled = true; return error; });
        finishOld({ success: true, state: 'paused', canSeek: true, canPause: true });
        for (let i = 0; i < 12; i++) await Promise.resolve();
        expect(settled).toBe(!strict);
        expect(clock.state).toBe('playing');
        finishNew({ success: true, state: 'playing', canSeek: true, canPause: true });
        await latest;
        await expect(outcome).resolves.toBeUndefined();
        clock.dispose();
    });

    it('follows the newest pending read without waiting for an abandoned intermediate response', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        let finishOld!: (value: object) => void;
        let finishMiddle!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        const old = clock.resync({ rejectOnFailure: true });
        const outcome = old.then(() => undefined, (error: unknown) => error);
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishMiddle = resolve; }));
        const middle = clock.resync({ rejectOnFailure: true });
        const middleOutcome = middle.then(() => undefined, (error: unknown) => error);
        finishOld({ success: true, state: 'playing', canSeek: true, canPause: true });
        for (let i = 0; i < 12; i++) await Promise.resolve();
        host.answers['playback.getPosition'] = {
            success: true, position: 50, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        await clock.resync({ rejectOnFailure: true });
        await expect(outcome).resolves.toBeUndefined();
        expect(clock.position()).toBe(50);
        finishMiddle({ success: true, state: 'paused', canSeek: true, canPause: true });
        await expect(middleOutcome).resolves.toBeUndefined();
        expect(clock.state).toBe('playing');
        clock.dispose();
    });

    it('settles waiting and pending reads on dispose without applying their later answers', async () => {
        const host = makeHost();
        const { clock, changes } = await start(host);
        let finishOld!: (value: object) => void;
        let finishLatest!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        const old = clock.resync({ rejectOnFailure: true });
        const outcome = old.then(() => undefined, (error: unknown) => error);
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishLatest = resolve; }));
        const latest = clock.resync({ rejectOnFailure: true });
        finishOld({ success: true, state: 'paused', canSeek: true, canPause: true });
        for (let i = 0; i < 12; i++) await Promise.resolve();
        clock.dispose();
        await expect(Promise.all([outcome, latest])).resolves.toEqual([undefined, undefined]);
        finishLatest({ success: true, state: 'paused', canSeek: true, canPause: true });
        for (let i = 0; i < 12; i++) await Promise.resolve();
        expect(clock.state).toBe('playing');
        expect(changes).toHaveLength(1);
    });

    it('unregisters disposal callbacks after every completed read without accumulating history', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        expect(activeReadDisposals(clock)).toBe(0);
        for (let index = 0; index < 64; index++) {
            const read = clock.resync({ rejectOnFailure: true });
            expect(activeReadDisposals(clock)).toBe(1);
            await read;
            expect(activeReadDisposals(clock)).toBe(0);
        }
        clock.dispose();
        expect(activeReadDisposals(clock)).toBe(0);
    });

    it.each(['envelope', 'invoke'] as const)('unregisters disposal callbacks after a strict %s failure', async (failure) => {
        const host = makeHost();
        const { clock } = await start(host);
        if (failure === 'invoke') host.native.invoke.mockRejectedValueOnce(new Error('offline'));
        else host.answers['playback.getState'] = { success: false, code: 'NOT_SUPPORTED', error: 'offline' };
        const read = clock.resync({ rejectOnFailure: true });
        const outcome = read.catch((error: unknown) => error);
        expect(activeReadDisposals(clock)).toBe(1);
        expect(await outcome).toMatchObject({ message: 'offline' });
        expect(activeReadDisposals(clock)).toBe(0);
        clock.dispose();
    });

    it('disposes every active read and clears registrations while host promises remain pending', async () => {
        const host = makeHost();
        const { clock, changes } = await start(host);
        host.native.invoke.mockImplementation(() => new Promise(() => {}));
        const reads = [clock.resync(), clock.resync({ rejectOnFailure: true }), clock.resync({ rejectOnFailure: true })];
        expect(activeReadDisposals(clock)).toBe(3);
        clock.dispose();
        expect(activeReadDisposals(clock)).toBe(0);
        await expect(Promise.all(reads)).resolves.toEqual([undefined, undefined, undefined]);
        expect(activeReadDisposals(clock)).toBe(0);
        expect(changes).toHaveLength(1);
    });

    it('does not settle a waiting read on an intermediate failure while a newer read is pending', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        let finishOld!: (value: object) => void;
        let finishMiddle!: (value: object) => void;
        let finishLatest!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        let settled = false;
        const old = clock.resync({ rejectOnFailure: true });
        const outcome = old.then(() => { settled = true; }, (error: unknown) => { settled = true; return error; });
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishMiddle = resolve; }));
        const middle = clock.resync({ rejectOnFailure: true });
        const middleOutcome = middle.catch((error: unknown) => error);
        finishOld({ success: true, state: 'playing', canSeek: true, canPause: true });
        for (let i = 0; i < 12; i++) await Promise.resolve();
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishLatest = resolve; }));
        const latest = clock.resync({ rejectOnFailure: true });
        finishMiddle({ success: false, code: 'NOT_SUPPORTED', error: 'middle failed' });
        expect(await middleOutcome).toMatchObject({ code: 'NOT_SUPPORTED' });
        expect(settled).toBe(false);
        finishLatest({ success: true, state: 'playing', canSeek: true, canPause: true });
        await latest;
        await expect(outcome).resolves.toBeUndefined();
        clock.dispose();
    });

    it('rejects waiters on a track change without waiting for a stale pending response', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        let finishOld!: (value: object) => void;
        let finishLatest!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        const old = clock.resync({ rejectOnFailure: true });
        const outcome = old.catch((error: unknown) => error);
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishLatest = resolve; }));
        const latest = clock.resync({ rejectOnFailure: true });
        const latestOutcome = latest.catch((error: unknown) => error);
        finishOld({ success: true, state: 'playing', canSeek: true, canPause: true });
        for (let i = 0; i < 12; i++) await Promise.resolve();
        host.emit('playback:trackChanged', { duration: 200 });
        expect(await outcome).toMatchObject({ message: expect.stringContaining('superseded') });
        expect(clock.position()).toBe(0);
        finishLatest({ success: true, state: 'playing', canSeek: true, canPause: true });
        expect(await latestOutcome).toMatchObject({ message: expect.stringContaining('superseded') });
        clock.dispose();
    });

    it('does not count a newer partial default read as a complete snapshot', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        let finishOld!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        const old = clock.resync({ rejectOnFailure: true });
        host.answers['playback.getState'] = { success: false, code: 'NOT_SUPPORTED', error: 'offline' };
        host.answers['playback.getPosition'] = {
            success: true, position: 40, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        await clock.resync();
        finishOld({ success: true, state: 'playing', canSeek: true, canPause: true });
        await expect(old).rejects.toThrow('superseded');
        expect(clock.position()).toBe(40);
        clock.dispose();
    });

    it.each([true, false])('discards a previous-track read with strict=%s', async (strict) => {
        const host = makeHost();
        const { clock } = await start(host);
        let finishOld!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        host.answers['playback.getPosition'] = {
            success: true, position: 70, duration: 100, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        const old = clock.resync({ rejectOnFailure: strict });
        host.emit('playback:trackChanged', { duration: 200 });
        finishOld({ success: true, state: 'playing', canSeek: true, canPause: true });
        if (strict) await expect(old).rejects.toThrow('superseded');
        else await expect(old).resolves.toBeUndefined();
        expect(clock.position()).toBe(0);
        expect(clock.duration).toBe(200);
        clock.dispose();
    });

    it('does not let a successful read before a track change validate older reads', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        let finishOld!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        const old = clock.resync({ rejectOnFailure: true });
        await clock.resync({ rejectOnFailure: true });
        host.emit('playback:trackChanged', { duration: 200 });
        finishOld({ success: true, state: 'playing', canSeek: true, canPause: true });
        await expect(old).rejects.toThrow('superseded');
        expect(clock.position()).toBe(0);
        expect(clock.duration).toBe(200);
        clock.dispose();
    });

    it('lets a complete current-track snapshot satisfy a discarded previous-track read', async () => {
        const host = makeHost();
        const { clock } = await start(host);
        let finishOld!: (value: object) => void;
        host.native.invoke.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
        const old = clock.resync({ rejectOnFailure: true });
        host.emit('playback:trackChanged', { duration: 200 });
        host.answers['playback.getPosition'] = {
            success: true, position: 30, duration: 200, subsong: 0, path: '', hostTime: host.clock.wall,
        };
        await clock.resync();
        finishOld({ success: true, state: 'paused', canSeek: true, canPause: true });
        await expect(old).resolves.toBeUndefined();
        expect(clock.state).toBe('playing');
        expect(clock.position()).toBe(30);
        expect(clock.duration).toBe(200);
        clock.dispose();
    });
});
