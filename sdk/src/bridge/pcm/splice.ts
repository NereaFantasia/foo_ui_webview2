import { call } from '../call.js';
import { subscribe } from '../subscribe.js';
import { getPageReceiver, SPLICE_PURPOSE } from './pageReceiver.js';
import { SHARED_BUFFER_HOLD_MS, type SharedBufferReceiver } from './SharedBufferReceiver.js';
import type { AudioCommitSpliceParams } from '../../types/generated/params.js';
import type { SpliceSnapshot } from '../../types/generated/schema-types.js';
import type { ApiFailure, SpliceReason } from '../../types/responses.js';

/**
 * Set the cut and return positions in track seconds and the switch in segment seconds.
 * @experimental
 */
export interface SpliceOptions extends Omit<AudioCommitSpliceParams, 'id'> {
    /** Cancel the upload or pending transition. Once playback enters the segment, it continues. */
    signal?: AbortSignal;
}

/**
 * Track a transition from preparation through the return to the next track.
 * @experimental
 */
export type SpliceState = SpliceSnapshot['state'];

/**
 * Inspect the joins after the player returns to the next track.
 * @experimental
 */
export interface SpliceResult {
    /** Differences from the original audio at either end. Empty if both joins matched. */
    readonly warnings: Readonly<SpliceSnapshot['warnings']>;
}

/**
 * Observe a single transition, including one recovered after a page reload.
 * @experimental
 */
export interface Splice {
    /** Reflects the last state reported by the player. Seeking back can restore `pending`. */
    readonly state: SpliceState;
    /** Resolve on return to the next track or reject with {@link SpliceError} if interrupted. */
    readonly finished: Promise<SpliceResult>;
    /** Return true only if this call prevented the transition from starting. */
    cancel(): Promise<boolean>;
}

/**
 * Report a refused or interrupted transition. Cancellation sets `name` to `AbortError`.
 * @experimental
 */
export class SpliceError extends Error {
    /** Use this value to handle a failure independently of its message. */
    readonly reason: SpliceReason;

    constructor(reason: SpliceReason, message: string) {
        super(message);
        this.name = reason === 'cancelled' ? 'AbortError' : 'SpliceError';
        this.reason = reason;
    }
}

function checked<T extends { success: true }>(answer: T | ApiFailure): T {
    if (answer.success) return answer;
    const { details } = answer;
    // Only splice failures carry the snapshot reason. Keep unrelated bridge errors intact.
    if (details && typeof details === 'object' && 'reason' in details && typeof details.reason === 'string') {
        throw new SpliceError(details.reason as SpliceReason, answer.error);
    }
    throw answer;
}

function invalid(field: string, value: unknown, expected: string): never {
    const actual = typeof value === 'string' ? JSON.stringify(value)
        : value !== null && typeof value === 'object' ? Object.prototype.toString.call(value) : String(value);
    throw new SpliceError('invalid-params', `${field} is ${actual}. Expected ${expected}.`);
}

function cancelled(): SpliceError {
    return new SpliceError('cancelled', 'The transition was cancelled.');
}

const BYTES_PER_FRAME = 2 * Float32Array.BYTES_PER_ELEMENT;
const MAX_FRAMES = (64 * 1024 * 1024) / BYTES_PER_FRAME;
const JOIN_SECONDS = 0.006;

function checkBuffer(buffer: AudioBuffer): void {
    if (typeof AudioBuffer === 'undefined' || !(buffer instanceof AudioBuffer)) {
        invalid('buffer', buffer, 'an AudioBuffer from OfflineAudioContext.startRendering()');
    }
    const { sampleRate, numberOfChannels, length } = buffer;
    if (numberOfChannels !== 2) invalid('buffer.numberOfChannels', numberOfChannels, '2 (stereo)');
    if (!Number.isInteger(sampleRate) || sampleRate < 3000 || sampleRate > 768000) {
        invalid('buffer.sampleRate', sampleRate, 'an integer from 3000 to 768000 Hz');
    }
    // Each join occupies six milliseconds, rounded separately to whole frames.
    const minimum = 2 * Math.round(sampleRate * JOIN_SECONDS);
    if (!Number.isInteger(length) || length < minimum || length > MAX_FRAMES) {
        invalid('buffer.length', length, `${minimum} to ${MAX_FRAMES} frames at ${sampleRate} Hz (64 MiB maximum)`);
    }
}

// JSON changes NaN and Infinity to null, losing both the value and the reason for rejection.
function seconds(field: string, value: number): number {
    if (!Number.isFinite(value) || value < 0) invalid(field, value, 'finite seconds greater than or equal to 0');
    return value;
}

function timing(buffer: AudioBuffer, options: SpliceOptions): Omit<AudioCommitSpliceParams, 'id'> {
    if (!options || typeof options !== 'object') invalid('options', options, 'an object with from and to');
    const { from, to, switchAt, allowRateChange, signal } = options;
    if (signal !== undefined && (typeof AbortSignal === 'undefined' || !(signal instanceof AbortSignal))) {
        invalid('signal', signal, 'an AbortSignal from an AbortController');
    }
    if (signal?.aborted) throw cancelled();
    for (const side of ['from', 'to'] as const) {
        const path = options[side]?.path;
        if (typeof path !== 'string' || !path.length) invalid(side + '.path', path, 'a non-empty track handle or path');
    }
    if (switchAt !== undefined) {
        const rate = buffer.sampleRate;
        const seam = Math.round(rate * JOIN_SECONDS);
        const frame = Number.isFinite(switchAt) ? Math.round(switchAt * rate) : -1;
        if (frame < seam || frame > buffer.length - seam) {
            invalid('switchAt', switchAt, `a finite time from ${seam / rate} to ${(buffer.length - seam) / rate} seconds into the segment`);
        }
    }
    // Keep the checked coordinates even if the caller edits the options while the upload is pending.
    return {
        from: {
            path: from.path,
            leaveAt: seconds('from.leaveAt', from.leaveAt),
        },
        to: {
            path: to.path,
            enterAt: seconds('to.enterAt', to.enterAt),
        },
        switchAt,
        allowRateChange,
    };
}

function interleave(pcm: AudioBuffer, target: ArrayBuffer): void {
    const bytes = pcm.length * BYTES_PER_FRAME;
    if (target.byteLength !== bytes) {
        throw new SpliceError('prepare-failed', `The upload buffer has ${target.byteLength} bytes. Expected ${bytes} bytes.`);
    }
    const samples = new Float32Array(target);
    const left = pcm.getChannelData(0);
    const right = pcm.getChannelData(1);
    for (let i = 0; i < pcm.length; ++i) {
        if (!Number.isFinite(left[i])) invalid(`buffer channel 0, frame ${i}`, left[i], 'a finite float32 sample');
        if (!Number.isFinite(right[i])) invalid(`buffer channel 1, frame ${i}`, right[i], 'a finite float32 sample');
        samples[2 * i] = left[i];
        samples[2 * i + 1] = right[i];
    }
}

function upload(receiver: SharedBufferReceiver, id: string, pcm: AudioBuffer, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        let done = false;
        let off: (() => void) | undefined;
        const finish = (error?: unknown): void => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
            off?.();
            if (error !== undefined) reject(error);
            else resolve();
        };
        const abort = (): void => finish(cancelled());
        const timer = setTimeout(() => finish(new SpliceError('prepare-failed',
            `No upload buffer arrived within ${SHARED_BUFFER_HOLD_MS} ms. Submit the transition again.`)), SHARED_BUFFER_HOLD_MS);
        signal?.addEventListener('abort', abort, { once: true });
        off = receiver.listen(SPLICE_PURPOSE, id, ({ buffer }) => {
            try {
                if (done) return;
                if (signal?.aborted) return abort();
                interleave(pcm, buffer);
                finish();
            } catch (error) {
                finish(error);
            } finally {
                receiver.release(buffer);
            }
        });
        // A buffer held before the begin reply is delivered inside listen().
        if (done) off();
        else if (signal?.aborted) abort();
    });
}

async function observe(commit: AudioCommitSpliceParams, signal?: AbortSignal): Promise<Splice>;
async function observe(): Promise<Splice | null>;
async function observe(commit?: AudioCommitSpliceParams, signal?: AbortSignal): Promise<Splice | null> {
    let id = commit?.id;
    let state: SpliceState = 'pending';
    let resolve!: (result: SpliceResult) => void;
    let reject!: (error: unknown) => void;
    const finished = new Promise<SpliceResult>((ok, fail) => { resolve = ok; reject = fail; });
    // Callers can observe state or cancel without ever awaiting finished.
    void finished.catch(() => undefined);

    // A state change can precede either reply. On reload the id is unknown until the query returns.
    const early = new Map<string, SpliceSnapshot>();
    let receive = (next: SpliceSnapshot): void => { early.set(next.id, next); };
    const off = subscribe('audio:spliceStateChanged', next => receive(next));
    let closed = false;
    const close = (): void => {
        if (closed) return;
        closed = true;
        off();
        signal?.removeEventListener('abort', onAbort);
    };
    const fail = (error: unknown): void => {
        if (closed) return;
        state = 'aborted';
        close();
        reject(error);
    };
    const update = (next: SpliceSnapshot): void => {
        if (closed || next.id !== id) return;
        state = next.state;
        if (state === 'finished') {
            close();
            resolve({ warnings: next.warnings });
        } else if (state === 'aborted') {
            fail(next.reason
                ? new SpliceError(next.reason, next.message ?? 'The transition was interrupted.')
                : new Error('The player reported an interrupted transition without a reason.'));
        }
    };
    const cancel = async (): Promise<boolean> => {
        if (closed || !id) return false;
        const answer = checked(await call('audio.cancelSplice', { id }));
        receive(answer.splice);
        return answer.cancelled;
    };
    const onAbort = (): void => { void cancel().catch(fail); };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
        const initial = commit
            ? checked(await call('audio.commitSplice', commit)).splice
            : checked(await call('audio.getSpliceState', {})).splice;
        if (!initial) {
            if (commit) throw new Error('The player returned no transition after accepting the upload.');
            close();
            return null;
        }
        id = initial.id;
        receive = update;
        update(initial);
        const latest = early.get(id);
        if (latest) update(latest);
        early.clear();
        return { get state() { return state; }, finished, cancel };
    } catch (error) {
        close();
        throw error;
    }
}

/**
 * Upload a stereo mix for two seekable tracks at the sample rate of the playing track.
 * @experimental
 */
export async function createSplice(buffer: AudioBuffer, options: SpliceOptions): Promise<Splice> {
    checkBuffer(buffer);
    const params = timing(buffer, options);
    const { signal } = options;
    const receiver = getPageReceiver();
    if (!receiver) throw new SpliceError('unsupported', 'Open the theme in a WebView2 player with shared buffer support.');
    const { id } = checked(await call('audio.beginSplice', {
        frames: buffer.length, channels: buffer.numberOfChannels, sampleRate: buffer.sampleRate,
    }));
    let committing = false;
    try {
        await upload(receiver, id, buffer, signal);
        if (signal?.aborted) throw cancelled();
        committing = true;
        return await observe({ id, ...params }, signal);
    } catch (error) {
        // A rejected commit can leave the buffer reserved. During preparation the
        // observer already forwards an abort to the host as soon as it happens.
        if (!committing || !signal?.aborted) {
            await call('audio.cancelSplice', { id }).catch(() => undefined);
        }
        throw error;
    }
}

/**
 * Recover the active transition in the same window and origin, if any.
 * @experimental
 */
export function getSplice(): Promise<Splice | null> {
    return observe();
}
