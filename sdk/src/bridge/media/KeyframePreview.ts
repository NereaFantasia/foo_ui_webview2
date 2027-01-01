import { media } from '../namespaces/media.js';
import { ApiCallError, unwrap } from '../unwrap.js';
import type { MediaGetKeyframesSuccess } from '../../types/generated/responses.js';

/** Options for {@link KeyframePreview}. */
export interface KeyframePreviewOptions {
    /** Video track id from `media.getContainerInfo`; defaults to the first video track. */
    trackId?: string;
    /** Thumbnail width in pixels; the height follows the frame's display aspect ratio. Defaults to 256. */
    width?: number;
    /**
     * The element showing the video. Background prefetching pauses while it plays a
     * picture taller than 1080 pixels.
     */
    video?: Pick<HTMLVideoElement, 'paused' | 'videoHeight'>;
    /** Upper bound of cached thumbnail bytes; defaults to 32 MiB. */
    cacheBytes?: number;
}

/** A thumbnail of the keyframe at or before a requested time. */
export interface KeyframePreviewFrame {
    /** Presentation time of the keyframe, in seconds on the container timeline. */
    time: number;
    /**
     * Object URL of a JPEG thumbnail. The preview revokes it when the cache evicts it
     * or on dispose, so assign it right away instead of storing it.
     */
    url: string;
}

type Keyframe = MediaGetKeyframesSuccess['keyframes'][number];

interface HoverTask {
    index: number;
    controller: AbortController;
    resolve(frame: KeyframePreviewFrame): void;
    reject(error: unknown): void;
}

const DEFAULT_WIDTH = 256;
const DEFAULT_CACHE_BYTES = 32 * 1024 * 1024;
const PREFETCH_RETRY_MS = 1000;
const MAX_PLAYING_HEIGHT = 1080;

const notSupported = (error: string) => new ApiCallError({ success: false, error, code: 'NOT_SUPPORTED' });
const aborted = () => new DOMException('The preview request was superseded or aborted', 'AbortError');

function decodeBase64(text: string): Uint8Array {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

async function supports(config: VideoDecoderConfig): Promise<boolean> {
    try {
        return (await VideoDecoder.isConfigSupported(config)).supported === true;
    } catch {
        return false;
    }
}

/**
 * Seek bar thumbnails decoded from a video file's keyframes only. The keyframe list
 * comes from `media.getKeyframes`; bytes are read through a `media.getStreamUrl` URL
 * and decoded with WebCodecs, one frame at a time. A thumbnail shows the keyframe at
 * or before the requested time, so it can be up to one keyframe interval early.
 * frameAt calls run before background prefetching. Frames are decoded in software when
 * the runtime supports the codec that way, otherwise in hardware; when one way fails to
 * decode, the preview switches to the other. Requires a trusted HTTP(S) page with WebCodecs.
 * @experimental
 */
export class KeyframePreview {
    /**
     * Settles once the keyframe list and decoder support are known. Rejects with an
     * ApiCallError: the host's failure, or NOT_SUPPORTED when WebCodecs cannot decode
     * the track.
     */
    readonly ready: Promise<void>;
    private readonly width: number;
    private readonly cacheLimit: number;
    private readonly video: KeyframePreviewOptions['video'];
    private keyframes: Keyframe[] = [];
    private url = '';
    // Preferred first; a configuration whose decode fails is dropped while another remains.
    private configs: VideoDecoderConfig[] = [];
    private readonly decoders = new Map<VideoDecoderConfig, VideoDecoder>();
    private output: ((frame: VideoFrame) => void) | null = null;
    private readonly cache = new Map<number, { url: string; bytes: number }>();
    private cachedBytes = 0;
    private hover: HoverTask | null = null;
    private current: HoverTask | null = null;
    private active: AbortController | null = null;
    private prefetchQueue: number[] = [];
    private timer: ReturnType<typeof setTimeout> | undefined;
    private running = false;
    private disposed = false;

    /** Starts loading at once; await {@link KeyframePreview.ready} or call frameAt. */
    constructor(path: string, options: KeyframePreviewOptions = {}) {
        this.width = Math.max(1, Math.round(options.width ?? DEFAULT_WIDTH));
        this.cacheLimit = options.cacheBytes ?? DEFAULT_CACHE_BYTES;
        this.video = options.video;
        this.ready = this.load(path, options.trackId);
        this.ready.catch(() => undefined);
    }

    /**
     * Thumbnail of the keyframe at or before seconds, or of the first keyframe when
     * seconds precedes it; null when the track has no keyframes. A newer call rejects
     * a pending one with an AbortError, as does aborting signal.
     * @throws ApiCallError when {@link KeyframePreview.ready} rejects, or Error if disposed.
     */
    async frameAt(seconds: number, options: { signal?: AbortSignal } = {}): Promise<KeyframePreviewFrame | null> {
        await this.ready;
        if (this.disposed) throw new Error('KeyframePreview is disposed');
        options.signal?.throwIfAborted();
        const index = this.indexAt(seconds);
        if (index < 0) return null;
        for (const previous of [this.hover, this.current]) {
            previous?.controller.abort();
            previous?.reject(aborted());
        }
        this.hover = null;
        const cached = this.touch(index);
        if (cached) return { time: this.keyframes[index].time, url: cached };
        return new Promise<KeyframePreviewFrame>((resolve, reject) => {
            let settled = false;
            const task: HoverTask = {
                index,
                controller: new AbortController(),
                resolve: (frame) => { if (!settled) { settled = true; resolve(frame); } },
                reject: (error) => { if (!settled) { settled = true; reject(error); } },
            };
            options.signal?.addEventListener('abort', () => {
                if (this.hover === task) this.hover = null;
                task.controller.abort();
                task.reject(aborted());
            }, { once: true });
            this.hover = task;
            this.pump();
        });
    }

    /**
     * Decode thumbnails in the background, one for every interval seconds (default 10)
     * from the first keyframe. Pauses while the page is hidden or while the video
     * option plays a picture taller than 1080 pixels. Replaces an earlier schedule.
     * @throws RangeError if interval is not positive.
     */
    prefetch(options: { interval?: number } = {}): void {
        const interval = options.interval ?? 10;
        if (!(interval > 0)) throw new RangeError('interval must be positive');
        this.ready.then(() => {
            if (this.disposed || !this.keyframes.length) return;
            const indexes = new Set<number>();
            const last = this.keyframes[this.keyframes.length - 1].time;
            for (let time = this.keyframes[0].time; time <= last; time += interval) indexes.add(this.indexAt(time));
            this.prefetchQueue = [...indexes];
            this.pump();
        }, () => undefined);
    }

    /** Stop decoding, close the decoders and revoke every thumbnail URL. Idempotent. */
    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        clearTimeout(this.timer);
        this.prefetchQueue = [];
        this.active?.abort();
        for (const task of [this.hover, this.current]) task?.reject(aborted());
        this.hover = null;
        for (const decoder of this.decoders.values()) if (decoder.state !== 'closed') decoder.close();
        this.decoders.clear();
        for (const entry of this.cache.values()) URL.revokeObjectURL(entry.url);
        this.cache.clear();
        this.cachedBytes = 0;
    }

    private async load(path: string, trackId: string | undefined): Promise<void> {
        if (typeof VideoDecoder === 'undefined') throw notSupported('WebCodecs VideoDecoder is not available');
        const index = unwrap(await media.getKeyframes(path, trackId));
        const stream = unwrap(await media.getStreamUrl(path));
        const base: VideoDecoderConfig = { codec: index.codec };
        if (index.description) base.description = decodeBase64(index.description);
        const software: VideoDecoderConfig = { ...base, hardwareAcceleration: 'prefer-software' };
        const [softwareSupported, anySupported] = await Promise.all([supports(software), supports(base)]);
        // isConfigSupported does not see the picture size, and hardware decoders can still
        // reject small pictures; software decoding goes first and keeps the hardware decoder
        // free for playback.
        this.configs = [...(softwareSupported ? [software] : []), ...(anySupported ? [base] : [])];
        if (!this.configs.length) throw notSupported(`WebCodecs cannot decode ${index.codec}`);
        this.keyframes = index.keyframes;
        this.url = stream.url;
    }

    private indexAt(seconds: number): number {
        const frames = this.keyframes;
        if (!frames.length) return -1;
        let low = 0;
        let high = frames.length - 1;
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (frames[middle].time <= seconds) low = middle;
            else high = middle - 1;
        }
        return low;
    }

    private prefetchAllowed(): boolean {
        if (typeof document !== 'undefined' && document.hidden) return false;
        return !(this.video && !this.video.paused && this.video.videoHeight > MAX_PLAYING_HEIGHT);
    }

    // One decode at a time; a pending frameAt goes before the prefetch queue.
    private pump(): void {
        if (this.running || this.disposed) return;
        const hover = this.hover;
        if (hover) {
            this.hover = null;
            this.current = hover;
            this.run(hover.index, hover.controller)
                .then((url) => hover.resolve({ time: this.keyframes[hover.index].time, url }), hover.reject);
            return;
        }
        while (this.prefetchQueue.length && this.cache.has(this.prefetchQueue[0])) this.prefetchQueue.shift();
        if (!this.prefetchQueue.length) return;
        if (!this.prefetchAllowed()) {
            this.timer ??= setTimeout(() => { this.timer = undefined; this.pump(); }, PREFETCH_RETRY_MS);
            return;
        }
        this.run(this.prefetchQueue.shift()!, new AbortController()).catch(() => undefined);
    }

    private async run(index: number, controller: AbortController): Promise<string> {
        this.running = true;
        this.active = controller;
        try {
            return await this.thumbnail(index, controller.signal);
        } finally {
            this.running = false;
            this.active = null;
            this.current = null;
            this.pump();
        }
    }

    private async thumbnail(index: number, signal: AbortSignal): Promise<string> {
        const cached = this.touch(index);
        if (cached) return cached;
        const keyframe = this.keyframes[index];
        const data = await this.read(keyframe, signal);
        signal.throwIfAborted();
        const frame = await this.decodeWithFallback(data, keyframe.time);
        const height = Math.max(1, Math.round(this.width * frame.displayHeight / Math.max(1, frame.displayWidth)));
        const canvas = new OffscreenCanvas(this.width, height);
        try {
            const context = canvas.getContext('2d');
            if (!context) throw new Error('OffscreenCanvas 2D context is not available');
            context.drawImage(frame, 0, 0, this.width, height);
        } finally {
            frame.close();
        }
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
        if (this.disposed) throw aborted();
        return this.store(index, blob);
    }

    // The media route returns at most 2 MiB per response, so a large frame takes several requests.
    private async read(keyframe: Keyframe, signal: AbortSignal): Promise<Uint8Array> {
        const data = new Uint8Array(keyframe.size);
        let filled = 0;
        while (filled < keyframe.size) {
            const response = await fetch(this.url, {
                headers: { Range: `bytes=${keyframe.offset + filled}-${keyframe.offset + keyframe.size - 1}` },
                signal,
            });
            if (response.status !== 206) throw new Error(`Keyframe read failed with HTTP ${response.status}`);
            const chunk = new Uint8Array(await response.arrayBuffer());
            if (!chunk.length || chunk.length > keyframe.size - filled) throw new Error('Keyframe read returned an unexpected length');
            data.set(chunk, filled);
            filled += chunk.length;
        }
        return data;
    }

    private async decodeWithFallback(data: Uint8Array, time: number): Promise<VideoFrame> {
        for (;;) {
            const config = this.configs[0];
            try {
                return await this.decode(config, data, time);
            } catch (error) {
                if (this.disposed || this.configs.length < 2 || this.configs[0] !== config) throw error;
                this.configs.shift();
            }
        }
    }

    // A decoder per configuration is reused; one that closed after an error is replaced on the next call.
    private async decode(config: VideoDecoderConfig, data: Uint8Array, time: number): Promise<VideoFrame> {
        let decoder = this.decoders.get(config);
        if (!decoder || decoder.state === 'closed') {
            decoder = new VideoDecoder({
                output: (frame) => {
                    const take = this.output;
                    this.output = null;
                    if (take) take(frame);
                    else frame.close();
                },
                error: () => undefined,
            });
            decoder.configure(config);
            this.decoders.set(config, decoder);
        }
        let decoded = null as VideoFrame | null;
        this.output = (frame) => { decoded = frame; };
        try {
            decoder.decode(new EncodedVideoChunk({ type: 'key', timestamp: Math.round(time * 1e6), data }));
            await decoder.flush();
        } finally {
            this.output = null;
        }
        if (!decoded) throw new Error('The decoder produced no frame');
        return decoded;
    }

    private touch(index: number): string | undefined {
        const entry = this.cache.get(index);
        if (!entry) return undefined;
        this.cache.delete(index);
        this.cache.set(index, entry);
        return entry.url;
    }

    private store(index: number, blob: Blob): string {
        const url = URL.createObjectURL(blob);
        this.cache.set(index, { url, bytes: blob.size });
        this.cachedBytes += blob.size;
        for (const [key, entry] of this.cache) {
            if (this.cachedBytes <= this.cacheLimit || key === index) break;
            this.cache.delete(key);
            this.cachedBytes -= entry.bytes;
            URL.revokeObjectURL(entry.url);
        }
        return url;
    }
}
