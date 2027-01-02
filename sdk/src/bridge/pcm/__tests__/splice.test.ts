import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { SpliceError, SpliceOptions, SpliceReason, SpliceSnapshot } from '../../../index.js';
import type { SharedBufferReceivedEvent } from '../SharedBufferReceiver.js';
import { SHARED_BUFFER_HOLD_MS } from '../SharedBufferReceiver.js';

const options: SpliceOptions = { from: { path: 'A', leaveAt: 12 }, to: { path: 'B', enterAt: 1 } };
const pending: SpliceSnapshot = { id: '12', state: 'pending', warnings: [] };
const playing: SpliceSnapshot = { ...pending, state: 'playing' };
const finished: SpliceSnapshot = { ...pending, state: 'finished', warnings: ['Check the first join.'] };
const aborted: SpliceSnapshot = { ...pending, state: 'aborted', reason: 'cancelled', message: 'Cancelled.' };
const begun = { success: true, id: pending.id };
const accepted = { success: true, splice: pending };
const refused = { success: false, code: 'INVALID_PARAMS', error: 'Expected stereo at 48000 Hz.', details: { reason: 'format-mismatch' } };

class Rendered {
    sampleRate = 8000;
    numberOfChannels = 2;
    length = 8000;
    readonly planes = [new Float32Array(this.length), new Float32Array(this.length)];
    getChannelData(channel: number) { return this.planes[channel]; }
}

function makeHost() {
    const handlers = new Set<(snapshot: SpliceSnapshot) => void>();
    let deliver: (event: SharedBufferReceivedEvent) => void;
    const webview = {
        addEventListener: vi.fn((_type: string, listener: typeof deliver) => { deliver = listener; }),
        removeEventListener: vi.fn(),
        releaseBuffer: vi.fn(),
    };
    const rendered = new Rendered();
    const pcm = rendered as unknown as AudioBuffer;
    const post = (bytes = pcm.length * 8) => {
        const buffer = new ArrayBuffer(bytes);
        deliver({ getBuffer: () => buffer, additionalData: { purpose: 'audio.beginSplice', id: pending.id } });
        return buffer;
    };
    const emit = (snapshot: SpliceSnapshot) => handlers.forEach(fn => fn(snapshot));
    const invoke = vi.fn(async (method: string, _params?: object): Promise<object> => {
        switch (method) {
            case 'audio.beginSplice': post(); return begun;
            case 'audio.commitSplice':
            case 'audio.getSpliceState': return accepted;
            case 'audio.cancelSplice': return { success: true, cancelled: true, splice: aborted };
            default: throw new Error('Unexpected method ' + method);
        }
    });
    const fb2k = {
        invoke,
        on(name: string, fn: (snapshot: SpliceSnapshot) => void) {
            if (name === 'audio:spliceStateChanged') handlers.add(fn);
        },
        off(_name: string, fn: (snapshot: SpliceSnapshot) => void) { handlers.delete(fn); },
    };
    vi.stubGlobal('window', { fb2k, chrome: { webview } });
    vi.stubGlobal('AudioBuffer', Rendered);
    return { invoke, emit, post, handlers, rendered, pcm, webview, fb2k };
}

let host: ReturnType<typeof makeHost>;
let audio: typeof import('../../namespaces/audio.js').audio;

beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    host = makeHost();
    ({ audio } = await import('../../namespaces/audio.js'));
});

afterEach(() => {
    try {
        expect(host.handlers.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    }
});

describe('audio.createSplice', () => {
    it('exports the generated reason union and the same error class to modules and scripts', async () => {
        expectTypeOf<SpliceError['reason']>().toEqualTypeOf<NonNullable<SpliceSnapshot['reason']>>();
        expectTypeOf<SpliceReason>().toEqualTypeOf<SpliceError['reason']>();
        const sdk = await import('../../../index.js');
        expect(sdk.default.SpliceError).toBe(sdk.SpliceError);
        await expect(sdk.default.audio.createSplice(host.pcm, { ...options, switchAt: NaN }))
            .rejects.toBeInstanceOf(sdk.SpliceError);
    });

    it('interleaves an early buffer, sends flat timing and observes events without polling', async () => {
        host.rendered.planes[0].set([1, 2, 3]);
        host.rendered.planes[1].set([4, 5, 6]);
        const controller = new AbortController();
        const splice = await audio.createSplice(host.pcm, {
            ...options, switchAt: 0.6, allowRateChange: true, signal: controller.signal,
        });
        expect(host.invoke).toHaveBeenCalledWith('audio.beginSplice', { channels: 2, sampleRate: 8000, frames: 8000 });
        expect(host.invoke).toHaveBeenCalledWith('audio.commitSplice', {
            id: '12', ...options, switchAt: 0.6, allowRateChange: true,
        });
        expect(host.webview.releaseBuffer).toHaveBeenCalledOnce();
        expect([...new Float32Array(host.webview.releaseBuffer.mock.calls[0][0], 0, 6)]).toEqual([1, 4, 2, 5, 3, 6]);
        host.emit({ ...aborted, id: 'another' });
        expect(splice.state).toBe('pending');
        host.emit(playing);
        expect(splice.state).toBe('playing');
        host.emit(pending); // Seeking back before the cut restores the waiting state.
        expect(splice.state).toBe('pending');
        await vi.advanceTimersByTimeAsync(120000);
        host.emit(finished);
        await expect(splice.finished).resolves.toEqual({ warnings: finished.warnings });
        expect(splice.state).toBe('finished');
        controller.abort();
        await expect(splice.cancel()).resolves.toBe(false);
        expect(host.invoke).toHaveBeenCalledTimes(2);
        // A duplicate arriving after synchronous delivery has no consumer.
        host.post();
        expect(host.webview.releaseBuffer).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(SHARED_BUFFER_HOLD_MS);
        expect(host.webview.releaseBuffer).toHaveBeenCalledTimes(2);
    });

    it('accepts delayed delivery and keeps the coordinates validated before the upload', async () => {
        host.invoke.mockResolvedValueOnce(begun);
        const to = { ...options.to };
        const creating = audio.createSplice(host.pcm, { ...options, to });
        await vi.advanceTimersByTimeAsync(0);
        to.enterAt = Infinity;
        host.post();
        const splice = await creating;
        expect(host.invoke).toHaveBeenLastCalledWith('audio.commitSplice', {
            id: '12', ...options,
        });
        host.emit(finished);
        await splice.finished;
    });

    it.each([
        [null, options, /buffer is null.*AudioBuffer/],
        [{ numberOfChannels: 1 }, options, /numberOfChannels is 1.*2/],
        [{ length: 95 }, options, /length is 95.*96 to 8388608/],
        [{ length: 8388609 }, options, /8388609.*8388608.*64 MiB/],
        [{ sampleRate: 2999 }, options, /2999.*3000 to 768000/],
        [{}, undefined, /options is undefined.*from and to/],
        [{}, { ...options, signal: true }, /signal is true.*AbortSignal/],
        [{}, { ...options, signal: Object.create(null) }, /signal is \[object Object\].*AbortSignal/],
        [{}, { ...options, from: {} }, /from.path is undefined.*non-empty/],
        [{}, { ...options, to: { path: '' } }, /to.path is "".*non-empty/],
        [{}, { ...options, from: { path: 'A', leaveAt: NaN } }, /from.leaveAt is NaN.*finite/],
        [{}, { ...options, to: { path: 'B', enterAt: Infinity } }, /to.enterAt is Infinity.*finite/],
        [{}, { ...options, from: { path: 'A', leaveAt: -1 } }, /leaveAt is -1.*0/],
        [{}, { ...options, switchAt: NaN }, /switchAt is NaN.*0\.006 to 0\.994/],
        [{}, { ...options, switchAt: -Infinity }, /switchAt is -Infinity.*finite/],
        [{}, { ...options, switchAt: 0 }, /switchAt is 0.*0\.006 to 0\.994/],
        [{}, { ...options, switchAt: 12 }, /switchAt is 12.*0\.006 to 0\.994/],
    ] as const)('rejects invalid input before requesting memory (%#)', async (changes, params, message) => {
        const buffer = changes === null ? null : Object.assign(host.pcm, changes);
        await expect(audio.createSplice(buffer as AudioBuffer, params as SpliceOptions))
            .rejects.toMatchObject({ name: 'SpliceError', reason: 'invalid-params', message: expect.stringMatching(message) });
        expect(host.invoke).not.toHaveBeenCalled();
    });

    it.each([[0, NaN], [1, Infinity]])('rejects a non-finite sample in channel %s', async (channel, sample) => {
        host.rendered.planes[channel][17] = sample;
        await expect(audio.createSplice(host.pcm, options)).rejects.toMatchObject({
            reason: 'invalid-params', message: expect.stringContaining(`channel ${channel}, frame 17 is ${sample}`),
        });
        expect(host.webview.releaseBuffer).toHaveBeenCalledOnce();
        expect(host.invoke.mock.calls.map(([method]) => method)).toEqual(['audio.beginSplice', 'audio.cancelSplice']);
    });

    it('requires WebView2 shared buffers', async () => {
        vi.stubGlobal('window', { fb2k: host.fb2k });
        await expect(audio.createSplice(host.pcm, options)).rejects.toMatchObject({ reason: 'unsupported' });
        expect(host.invoke).not.toHaveBeenCalled();
    });

    it('releases a short upload buffer and cancels the reservation', async () => {
        host.invoke.mockImplementationOnce(async () => { host.post(16); return begun; });
        await expect(audio.createSplice(host.pcm, options)).rejects.toMatchObject({
            reason: 'prepare-failed', message: expect.stringMatching(/16 bytes.*64000 bytes/),
        });
        expect(host.webview.releaseBuffer).toHaveBeenCalledOnce();
        expect(host.invoke).toHaveBeenLastCalledWith('audio.cancelSplice', { id: '12' });
    });

    it('expires a missing upload and frees a late buffer', async () => {
        host.invoke.mockResolvedValueOnce(begun);
        const failure = expect(audio.createSplice(host.pcm, options)).rejects.toMatchObject({ reason: 'prepare-failed' });
        await vi.advanceTimersByTimeAsync(SHARED_BUFFER_HOLD_MS);
        await failure;
        expect(host.invoke).toHaveBeenLastCalledWith('audio.cancelSplice', { id: '12' });
        host.post();
        await vi.advanceTimersByTimeAsync(SHARED_BUFFER_HOLD_MS);
        expect(host.webview.releaseBuffer).toHaveBeenCalledOnce();
    });

    it('preserves the commit failure even when cleanup also fails', async () => {
        host.invoke.mockImplementationOnce(async () => { host.post(); return begun; })
            .mockResolvedValueOnce(refused).mockRejectedValueOnce(new Error('Disconnected'));
        await expect(audio.createSplice(host.pcm, options)).rejects.toMatchObject({
            name: 'SpliceError', reason: 'format-mismatch', message: refused.error,
        });
        expect(host.invoke).toHaveBeenLastCalledWith('audio.cancelSplice', { id: '12' });
    });

    it('reports a begin refusal before there is an upload to cancel', async () => {
        host.invoke.mockResolvedValueOnce({ success: false, code: 'BUSY', error: 'Already playing.', details: { reason: 'busy' } });
        await expect(audio.createSplice(host.pcm, options)).rejects.toMatchObject({ reason: 'busy', message: 'Already playing.' });
        expect(host.invoke).toHaveBeenCalledOnce();
    });

    it('keeps the original bridge rejection for failed begin, commit, query and cancel calls', async () => {
        const error = new Error('Unknown method');
        host.invoke.mockRejectedValueOnce(error);
        await expect(audio.createSplice(host.pcm, options)).rejects.toBe(error);
        host.invoke.mockImplementationOnce(async () => { host.post(); return begun; }).mockRejectedValueOnce(error);
        await expect(audio.createSplice(host.pcm, options)).rejects.toBe(error);
        host.invoke.mockRejectedValueOnce(error);
        await expect(audio.getSplice()).rejects.toBe(error);
        const splice = await audio.createSplice(host.pcm, options);
        host.invoke.mockRejectedValueOnce(error);
        await expect(splice.cancel()).rejects.toBe(error);
        host.emit(finished);
        await splice.finished;
    });

    it('does not recast a failure without a splice reason', async () => {
        const answer = { success: false, code: 'NOT_SUPPORTED', error: 'Unknown method' };
        host.invoke.mockResolvedValueOnce(answer);
        await expect(audio.createSplice(host.pcm, options)).rejects.toBe(answer);
    });
});

describe('cancellation and observation', () => {
    it('aborts before reserving memory and while waiting for an upload', async () => {
        const controller = new AbortController();
        const params = { ...options, signal: controller.signal };
        host.invoke.mockResolvedValueOnce(begun);
        const creating = audio.createSplice(host.pcm, params);
        await vi.advanceTimersByTimeAsync(0);
        controller.abort();
        await expect(creating).rejects.toMatchObject({ name: 'AbortError', reason: 'cancelled' });
        expect(host.invoke).toHaveBeenLastCalledWith('audio.cancelSplice', { id: '12' });
        await expect(audio.createSplice(host.pcm, params)).rejects.toMatchObject({ name: 'AbortError' });
        expect(host.invoke).toHaveBeenCalledTimes(2);
    });

    it('releases a held buffer when the signal aborts before the begin reply', async () => {
        const controller = new AbortController();
        const creating = audio.createSplice(host.pcm, { ...options, signal: controller.signal });
        controller.abort();
        await expect(creating).rejects.toMatchObject({ name: 'AbortError', reason: 'cancelled' });
        expect(host.webview.releaseBuffer).toHaveBeenCalledOnce();
        expect(host.invoke).toHaveBeenLastCalledWith('audio.cancelSplice', { id: '12' });
    });

    it('cancels during preparation without waiting for the commit reply', async () => {
        const controller = new AbortController();
        let interrupt!: () => void;
        host.invoke.mockImplementationOnce(async () => { host.post(); return begun; })
            .mockImplementationOnce(() => new Promise(resolve => {
                interrupt = () => resolve({ ...refused, code: 'CANCELLED', details: { reason: 'cancelled' } });
            }));
        const creating = audio.createSplice(host.pcm, { ...options, signal: controller.signal });
        await vi.advanceTimersByTimeAsync(0);
        controller.abort();
        expect(host.invoke).toHaveBeenLastCalledWith('audio.cancelSplice', { id: '12' });
        interrupt();
        await expect(creating).rejects.toMatchObject({ name: 'AbortError', reason: 'cancelled' });
        expect(host.invoke.mock.calls.map(([method]) => method)).toEqual([
            'audio.beginSplice', 'audio.commitSplice', 'audio.cancelSplice',
        ]);
    });

    it('lets cancel settle finished without an event and permits a late await', async () => {
        const splice = await audio.createSplice(host.pcm, options);
        await expect(splice.cancel()).resolves.toBe(true);
        await vi.advanceTimersByTimeAsync(1);
        expect(splice.state).toBe('aborted');
        await expect(splice.finished).rejects.toMatchObject({ name: 'AbortError', reason: 'cancelled' });
        await expect(splice.cancel()).resolves.toBe(false);
    });

    it('cancels a pending transition through its signal', async () => {
        const controller = new AbortController();
        const splice = await audio.createSplice(host.pcm, { ...options, signal: controller.signal });
        controller.abort();
        await expect(splice.finished).rejects.toMatchObject({ name: 'AbortError', reason: 'cancelled' });
    });

    it('detaches both abort listeners on interruption even when finished is ignored', async () => {
        const controller = new AbortController();
        const add = vi.spyOn(controller.signal, 'addEventListener');
        const remove = vi.spyOn(controller.signal, 'removeEventListener');
        const splice = await audio.createSplice(host.pcm, { ...options, signal: controller.signal });
        host.emit({ ...aborted, reason: 'stopped', message: 'Playback stopped.' });
        expect(splice.state).toBe('aborted');
        expect(add).toHaveBeenCalledTimes(2);
        for (const [, listener] of add.mock.calls) {
            expect(remove).toHaveBeenCalledWith('abort', listener);
        }
        controller.abort();
        await vi.advanceTimersByTimeAsync(1);
        expect(host.invoke).toHaveBeenCalledTimes(2);
    });

    it('continues observing after the host wins a cancellation race', async () => {
        const controller = new AbortController();
        const splice = await audio.createSplice(host.pcm, { ...options, signal: controller.signal });
        host.invoke.mockResolvedValue({ success: true, cancelled: false, splice: playing });
        await expect(splice.cancel()).resolves.toBe(false);
        expect(splice.state).toBe('playing');
        controller.abort();
        await vi.advanceTimersByTimeAsync(0);
        host.emit(finished);
        await expect(splice.finished).resolves.toEqual({ warnings: finished.warnings });
    });

    it('keeps the last state even if the event arrives before the commit reply', async () => {
        host.invoke.mockImplementationOnce(async () => { host.post(); return begun; })
            .mockImplementationOnce(async () => { host.emit(playing); host.emit(finished); return accepted; });
        const splice = await audio.createSplice(host.pcm, options);
        expect(splice.state).toBe('finished');
        await expect(splice.finished).resolves.toEqual({ warnings: finished.warnings });
    });

    it('keeps a terminal reply when only an earlier pending event was delivered', async () => {
        host.invoke.mockImplementationOnce(async () => { host.post(); return begun; })
            .mockImplementationOnce(async () => { host.emit(pending); return { success: true, splice: finished }; });
        const splice = await audio.createSplice(host.pcm, options);
        expect(splice.state).toBe('finished');
        await expect(splice.finished).resolves.toEqual({ warnings: finished.warnings });
    });

    it('recovers the current state after reload and does not leave a listener when idle', async () => {
        host.invoke.mockResolvedValueOnce({ success: true, splice: null })
            .mockResolvedValueOnce({ success: true, splice: playing });
        await expect(audio.getSplice()).resolves.toBeNull();
        expect(host.handlers.size).toBe(0);
        const splice = await audio.getSplice();
        expect(splice?.state).toBe('playing');
        host.emit(finished);
        await expect(splice?.finished).resolves.toEqual({ warnings: finished.warnings });
    });

    it('captures an interruption during the first query even when other ids also arrive', async () => {
        host.invoke.mockImplementationOnce(async () => {
            host.emit({ ...aborted, reason: 'next-changed', message: 'The queue changed.' });
            host.emit({ ...finished, id: 'another' });
            return accepted;
        });
        const splice = await audio.getSplice();
        expect(splice?.state).toBe('aborted');
        await expect(splice?.finished).rejects.toMatchObject({
            name: 'SpliceError', reason: 'next-changed', message: 'The queue changed.',
        });
    });
});
