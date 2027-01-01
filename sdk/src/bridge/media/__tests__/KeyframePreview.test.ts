import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bridge } from '../../Bridge.js';
import { KeyframePreview } from '../KeyframePreview.js';

const MiB = 1024 * 1024;
const keyframes = [
    { time: 0, offset: 100, size: 10 },
    { time: 2, offset: 200, size: 5 },
    { time: 4, offset: 300, size: 3 * MiB },
];

class FakeDecoder {
    static support: Record<string, boolean> = {};
    static failing = new Set<string>();
    static configs: VideoDecoderConfig[] = [];
    static decoded: number[] = [];
    state: CodecState = 'unconfigured';
    private pending: FakeChunk | null = null;
    private config: VideoDecoderConfig | null = null;
    constructor(private readonly init: VideoDecoderInit) {}
    static async isConfigSupported(config: VideoDecoderConfig) {
        return { supported: FakeDecoder.support[config.hardwareAcceleration ?? 'no-preference'] ?? false, config };
    }
    configure(config: VideoDecoderConfig) { FakeDecoder.configs.push(config); this.config = config; this.state = 'configured'; }
    decode(chunk: FakeChunk) { this.pending = chunk; }
    async flush() {
        if (FakeDecoder.failing.has(this.config?.hardwareAcceleration ?? 'no-preference')) {
            this.state = 'closed';
            throw new DOMException('Decoding error.', 'EncodingError');
        }
        FakeDecoder.decoded.push(this.pending!.byteLength);
        this.init.output({ displayWidth: 640, displayHeight: 360, close: vi.fn() } as unknown as VideoFrame);
    }
    close() { this.state = 'closed'; }
}

class FakeChunk {
    readonly byteLength: number;
    constructor(init: { data: Uint8Array }) { this.byteLength = init.data.byteLength; }
}

const canvases: Array<{ width: number; height: number }> = [];
class FakeCanvas {
    constructor(readonly width: number, readonly height: number) { canvases.push(this); }
    getContext() { return { drawImage: vi.fn() }; }
    async convertToBlob() { return new Blob([new Uint8Array(1000)]); }
}

const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const range = /bytes=(\d+)-(\d+)/.exec((init.headers as Record<string, string>).Range)!;
    const length = Math.min(2 * MiB, Number(range[2]) - Number(range[1]) + 1);
    return { status: 206, arrayBuffer: async () => new ArrayBuffer(length) };
});

let urls = 0;
const revoke = vi.fn();

function answer(method: string) {
    if (method === 'media.getKeyframes') {
        return { success: true, trackId: '1', codec: 'avc1.64000a', description: btoa('\x01\x64'), keyframes };
    }
    return { success: true, url: 'https://route.test/token', size: 10 * MiB, mimeType: 'video/mp4' };
}

describe('KeyframePreview', () => {
    beforeEach(() => {
        FakeDecoder.support = { 'no-preference': true, 'prefer-software': true };
        FakeDecoder.configs = [];
        FakeDecoder.failing = new Set();
        FakeDecoder.decoded = [];
        canvases.length = 0;
        urls = 0;
        vi.spyOn(bridge, 'invoke').mockImplementation(async (method: string) => answer(method) as never);
        vi.stubGlobal('VideoDecoder', FakeDecoder);
        vi.stubGlobal('EncodedVideoChunk', FakeChunk);
        vi.stubGlobal('OffscreenCanvas', FakeCanvas);
        vi.stubGlobal('fetch', fetchMock);
        vi.stubGlobal('document', { hidden: false });
        vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++urls}`);
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke);
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('decodes the keyframe at or before the time and reads large frames in 2 MiB segments', async () => {
        const preview = new KeyframePreview('C:\\clip.mp4');
        expect(await preview.frameAt(5)).toEqual({ time: 4, url: 'blob:1' });
        expect(fetchMock.mock.calls.map(([, init]) => (init.headers as Record<string, string>).Range))
            .toEqual([`bytes=300-${300 + 3 * MiB - 1}`, `bytes=${300 + 2 * MiB}-${300 + 3 * MiB - 1}`]);
        expect(FakeDecoder.decoded).toEqual([3 * MiB]);
        expect(canvases).toEqual([{ width: 256, height: 144 }]);
        expect(FakeDecoder.configs[0].hardwareAcceleration).toBe('prefer-software');
        expect([...new Uint8Array(FakeDecoder.configs[0].description as Uint8Array)]).toEqual([1, 0x64]);
    });

    it('starts from the first keyframe and serves repeated times from the cache', async () => {
        const preview = new KeyframePreview('C:\\clip.mp4');
        expect(await preview.frameAt(-1)).toEqual({ time: 0, url: 'blob:1' });
        expect(await preview.frameAt(1.5)).toEqual({ time: 0, url: 'blob:1' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('rejects a pending frameAt with an AbortError when a newer call arrives', async () => {
        const preview = new KeyframePreview('C:\\clip.mp4');
        await preview.ready;
        const first = preview.frameAt(2);
        const second = preview.frameAt(4);
        await expect(first).rejects.toMatchObject({ name: 'AbortError' });
        expect(await second).toMatchObject({ time: 4 });
    });

    it('cancels a pending read even when the next frame is cached', async () => {
        const preview = new KeyframePreview('C:\\clip.mp4');
        const cached = await preview.frameAt(0);
        const pending = preview.frameAt(2);
        const hit = preview.frameAt(1);

        await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
        expect(await hit).toEqual(cached);
        expect(fetchMock.mock.calls[1][1].signal?.aborted).toBe(true);
        expect(FakeDecoder.decoded).toEqual([10]);
    });

    it('drops a queued frame when a cache hit supersedes both outstanding calls', async () => {
        const preview = new KeyframePreview('C:\\clip.mp4');
        const cached = await preview.frameAt(0);
        const results = await Promise.allSettled([preview.frameAt(2), preview.frameAt(4), preview.frameAt(1)]);
        expect(results).toMatchObject([
            { status: 'rejected', reason: { name: 'AbortError' } },
            { status: 'rejected', reason: { name: 'AbortError' } },
            { status: 'fulfilled', value: cached },
        ]);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('prefetches with software decoding and waits while a 2160p video plays', async () => {
        vi.useFakeTimers();
        const video = { paused: false, videoHeight: 2160 };
        const preview = new KeyframePreview('C:\\clip.mp4', { video });
        await preview.ready;
        preview.prefetch({ interval: 2 });
        await vi.advanceTimersByTimeAsync(2000);
        expect(fetchMock).not.toHaveBeenCalled();
        video.paused = true;
        await vi.advanceTimersByTimeAsync(1000);
        expect(FakeDecoder.decoded).toEqual([10, 5, 3 * MiB]);
        expect(FakeDecoder.configs.map((config) => config.hardwareAcceleration)).toEqual(['prefer-software']);
    });

    it('falls back to the configuration the runtime supports', async () => {
        FakeDecoder.support = { 'no-preference': true, 'prefer-software': false };
        const preview = new KeyframePreview('C:\\clip.mp4');
        await preview.ready;
        preview.prefetch({ interval: 4 });
        await vi.waitFor(() => expect(FakeDecoder.decoded).toHaveLength(2));
        expect(FakeDecoder.configs.map((config) => config.hardwareAcceleration)).toEqual([undefined]);
    });

    it('switches to the other configuration when decoding fails', async () => {
        FakeDecoder.failing = new Set(['prefer-software']);
        const preview = new KeyframePreview('C:\clip.mp4');
        expect(await preview.frameAt(0)).toMatchObject({ time: 0 });
        expect(await preview.frameAt(2)).toMatchObject({ time: 2 });
        expect(FakeDecoder.configs.map((config) => config.hardwareAcceleration)).toEqual(['prefer-software', undefined]);
    });

    it('rejects ready with NOT_SUPPORTED when no configuration decodes', async () => {
        FakeDecoder.support = {};
        const preview = new KeyframePreview('C:\\clip.mp4');
        await expect(preview.ready).rejects.toMatchObject({ name: 'ApiCallError', code: 'NOT_SUPPORTED' });
    });

    it('evicts the oldest thumbnail over the byte limit and revokes every URL on dispose', async () => {
        const preview = new KeyframePreview('C:\\clip.mp4', { cacheBytes: 1500 });
        await preview.frameAt(0);
        await preview.frameAt(2);
        expect(revoke).toHaveBeenCalledWith('blob:1');
        preview.dispose();
        expect(revoke).toHaveBeenCalledWith('blob:2');
        await expect(preview.frameAt(2)).rejects.toThrow('disposed');
    });
});
