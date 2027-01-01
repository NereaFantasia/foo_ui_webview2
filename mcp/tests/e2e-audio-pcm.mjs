/**
 * Covers offline PCM decoding: audio.decodePcm, audio.cancelDecodePcm and
 * audio.getPcmDebugState with the audio:pcmReady / audio:pcmFailed events and
 * the shared buffers that carry the samples, against docs/audio-pcm/SPEC.md
 * (§4.1–§4.4, §4.10; acceptance A-C1–A-C6 and A-C10 in §10).
 *
 * ReplayGain cases change the playback order, modes and preamps and restore
 * them in a finally block. They do not start playback. The page
 * side keeps every `sharedbufferreceived` buffer of purpose audio.decodePcm,
 * because a fast task's buffer can arrive before its taskId is known here. It
 * reads the header and samples of this run's tasks in the page and releases
 * only those: every listener of one event shares the same ArrayBuffer, so
 * releasing a buffer of someone else's task would break its owner. The
 * cross-page cases open a small popup of their own and close it again; they
 * are skipped when no popup page shows up.
 *
 * 重载只操作本套件创建的弹窗。退出时解码的检查留给独立实机探针，
 * 避免关闭后续套件还要用的宿主
 *
 * The 16-bit WAV fixtures are written into FB2K_E2E_PCM_FIXTURE_DIR
 * (default E:\FB2K\e2e-fixtures\audio-pcm), outside the monitored library
 * folders: a 20 s mono 1 kHz sine at 0 dBFS, a 20 s stereo one with the tone
 * on the left only, and a 200 s 8 kHz stereo sine whose conversion to 48 kHz
 * takes long enough to cancel. The short-block cases use flac.exe on PATH
 * to encode a temporary stereo FLAC. They catch the regression only with a
 * component such as foo_input_sacd whose resampler passes one frame through.
 * The HTTP cases use a fresh URL per track. FB2K_E2E_FFMPEG supplies the
 * encoder for MP3, raw AAC and M4A. Build sdk/dist to test SDK timeouts
 * in a separate popup.
 *
 * Usage: node mcp/tests/e2e-audio-pcm.mjs
 * Environment: FB2K_CDP_PORT, FB2K_E2E_TIMEOUT_MS, FB2K_E2E_PCM_FIXTURE_DIR, FB2K_E2E_FFMPEG.
 */

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { isDeepStrictEqual, promisify } from "node:util";

import CDP from "chrome-remote-interface";

import { id3Chunk } from "./lib/wav-fixture.mjs";
import {
    blockedError,
    closeClient,
    connectBridgePage,
    createBridge,
    createEventCollector,
    createRecorder,
    envInt,
    report,
    requireResponsiveBridge,
    resolvePort,
} from "./lib/e2e-harness.mjs";

const invokeTimeoutMs = envInt("FB2K_E2E_TIMEOUT_MS", 10000);
const FIXTURE_DIR = process.env.FB2K_E2E_PCM_FIXTURE_DIR || "E:\\FB2K\\e2e-fixtures\\audio-pcm";
const EVENTS = ["audio:pcmReady", "audio:pcmFailed"];
/** Longest wait for one task's terminal event; the 200 s conversion takes about two seconds. */
const TERMINAL_MS = 30000;
/** How long a case keeps listening after a terminal event to prove nothing else arrives. */
const QUIET_MS = 1500;
/** 64-bit foobar2000's single-buffer limit (§4.2, D9). */
const LIMIT_BYTES = 256 * 1024 * 1024;

const runId = Date.now().toString(36);
const storeKey = `__e2ePcm_${runId}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const within = (value, target, tolerance) => typeof value === "number" && Math.abs(value - target) <= tolerance;
const withinPercent = (value, target, percent) => within(value, target, (Math.abs(target) * percent) / 100);

// ---------------------------------------------------------------------------
// Fixtures

function writeWav(path, { sampleRate, seconds, channels, sample, id3 }) {
    const frames = sampleRate * seconds;
    const blockAlign = channels * 2;
    const dataBytes = frames * blockAlign;
    const tags = id3 && id3Chunk(id3);
    const buf = Buffer.alloc(44 + dataBytes + (tags?.length ?? 0));
    buf.write("RIFF", 0);
    buf.writeUInt32LE(buf.length - 8, 4);
    buf.write("WAVE", 8);
    buf.write("fmt ", 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20); // PCM
    buf.writeUInt16LE(channels, 22);
    buf.writeUInt32LE(sampleRate, 24);
    buf.writeUInt32LE(sampleRate * blockAlign, 28);
    buf.writeUInt16LE(blockAlign, 32);
    buf.writeUInt16LE(16, 34);
    buf.write("data", 36);
    buf.writeUInt32LE(dataBytes, 40);
    for (let i = 0; i < frames; i += 1) {
        for (let c = 0; c < channels; c += 1) {
            const v = Math.round(sample(i, c));
            buf.writeInt16LE(Math.max(-32768, Math.min(32767, v)), 44 + i * blockAlign + c * 2);
        }
    }
    tags?.copy(buf, 44 + dataBytes);
    writeFileSync(path, buf);
}

const tone = (sampleRate) => (i) => 32767 * Math.sin((2 * Math.PI * 1000 * i) / sampleRate);

/** Writes the fixtures unless files of the expected size already exist. */
function ensureFixtures() {
    try {
        mkdirSync(FIXTURE_DIR, { recursive: true });
    } catch (error) {
        throw blockedError(`fixture directory is not writable: ${FIXTURE_DIR}`, { error: String(error?.message ?? error) });
    }
    const specs = {
        mono: { file: "pcm_sine_1k_0dBFS_48k_mono_20s.wav", sampleRate: 48000, seconds: 20, channels: 1, sample: tone(48000) },
        left: {
            file: "pcm_sine_1k_left_0dBFS_48k_stereo_20s.wav",
            sampleRate: 48000,
            seconds: 20,
            channels: 2,
            sample: (i, c) => (c === 0 ? tone(48000)(i) : 0),
        },
        long: { file: "pcm_sine_1k_8k_stereo_200s.wav", sampleRate: 8000, seconds: 200, channels: 2, sample: tone(8000) },
    };
    const out = {};
    for (const [key, spec] of Object.entries(specs)) {
        const path = join(FIXTURE_DIR, spec.file);
        const expectedBytes = 44 + spec.sampleRate * spec.seconds * spec.channels * 2;
        const reused = existsSync(path) && statSync(path).size === expectedBytes;
        if (!reused) {
            try {
                writeWav(path, spec);
            } catch (error) {
                throw blockedError(`fixture is not writable: ${path}`, { error: String(error?.message ?? error) });
            }
        }
        out[key] = { path, sampleRate: spec.sampleRate, seconds: spec.seconds, channels: spec.channels, reused };
    }
    return out;
}

const SOURCE_RATE = 48000;
const FLAC_FRAMES = 8193;
const encode = promisify(execFile);

const TRACK_DB = 6;
const ALBUM_DB = -5.25;
const TRACK_PEAK = 0.75;
const PREAMP = { withRg: -1.5, withoutRg: -8.25 };

function writeGainFixtures(dir) {
    const bare = join(dir, "gain.wav");
    const tagged = join(dir, "gain-tagged.wav");
    const cue = join(dir, "gain.cue");
    const signal = {
        sampleRate: SOURCE_RATE, channels: 2, seconds: 2,
        sample: (i, c) => 32768 * (c ? 0.25 : TRACK_PEAK) * Math.sin(2 * Math.PI * (c ? 1500 : 1000) * i / SOURCE_RATE),
    };
    writeWav(bare, signal);
    // Each TXXX frame holds a null-terminated description and a UTF-16 value with its own BOM.
    const tag = (name, value) => ["TXXX", `REPLAYGAIN_${name}\0\ufeff${value}`];
    writeWav(tagged, {
        ...signal,
        id3: [
            tag("TRACK_GAIN", `${TRACK_DB} dB`), tag("TRACK_PEAK", TRACK_PEAK),
            tag("ALBUM_GAIN", `${ALBUM_DB} dB`), tag("ALBUM_PEAK", 0.9375),
        ],
    });
    writeFileSync(cue, [
        'FILE "gain.wav" WAVE',
        '  TRACK 01 AUDIO', '    REM REPLAYGAIN_TRACK_GAIN "-3.25 dB"', '    INDEX 01 00:00:00',
        '  TRACK 02 AUDIO', '    REM REPLAYGAIN_TRACK_GAIN "+2.75 dB"', '    INDEX 01 00:01:00', '',
    ].join("\n"));
    return { bare, tagged, cue };
}

async function writeShortBlockFlac(path) {
    const raw = Buffer.alloc(FLAC_FRAMES * 6);
    for (let i = 0; i < FLAC_FRAMES; i += 1) {
        const phase = (2 * Math.PI * i) / SOURCE_RATE;
        raw.writeIntLE(Math.round(6000000 * Math.sin(997 * phase)), i * 6, 3);
        raw.writeIntLE(Math.round(6000000 * Math.sin(1733 * phase + 0.3)), i * 6 + 3, 3);
    }
    try {
        const encoder = encode(
            "flac.exe",
            [
                "--silent", "--force-raw-format", "--endian=little", "--sign=signed", "--channels=2", "--bps=24",
                `--sample-rate=${SOURCE_RATE}`, "--blocksize=1024", "-o", path, "-",
            ],
            { windowsHide: true },
        );
        encoder.child.stdin.end(raw);
        await encoder;
        return true;
    } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
    }
}

async function encodeHttpFixtures(dir, wav) {
    const flac = join(dir, "stereo.flac");
    const unknown = join(dir, "unknown.bin");
    const html = join(dir, "page.html");
    const short = join(dir, "short.wav");
    writeFileSync(unknown, Buffer.alloc(4096, 0x55));
    writeFileSync(html, "<!doctype html><title>Not an audio stream</title>");
    // Half of this WAV cannot satisfy a 50 ms probe.
    writeWav(short, { sampleRate: SOURCE_RATE, seconds: 0.08, channels: 2, sample: tone(SOURCE_RATE) });
    const files = { wav, unknown, html, short };
    try {
        await encode("flac.exe", ["--silent", "-o", flac, wav], { windowsHide: true });
        files.flac = flac;
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
    }
    const ffmpeg = process.env.FB2K_E2E_FFMPEG;
    if (ffmpeg && existsSync(ffmpeg)) {
        files.mp3 = join(dir, "stereo.mp3");
        files.stream = join(dir, "live.mp3");
        files.aac = join(dir, "raw.aac");
        files.m4a = join(dir, "stereo.m4a");
        const mp3 = ["-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "192k"];
        const aac = ["-map_metadata", "-1", "-c:a", "aac", "-b:a", "192k"];
        // A Xing header would give the decoder a finite frame count even without Content-Length.
        await encode(ffmpeg, [
            "-loglevel", "error", "-i", wav, ...mp3, files.mp3,
            ...mp3, "-write_xing", "0", "-id3v2_version", "0", files.stream,
            ...aac, files.aac, ...aac, "-movflags", "+faststart", files.m4a,
        ], { windowsHide: true });
    }
    return files;
}

async function openPcmServer() {
    const routes = new Map();
    const files = new Map();
    const server = http.createServer((req, res) => {
        const route = routes.get(req.url);
        if (!route) return res.writeHead(404).end();
        const { body, type, mode } = route;
        const head = req.method === "HEAD";
        if (!head) route.gets++;
        if (typeof mode === "number") return res.writeHead(mode).end();
        // Let the client time out while waiting for the first byte of the response.
        if (mode === "no-headers") return;
        if (!head && (!req.headers.range || req.headers.range.startsWith("bytes=0-"))) route.opens++;
        if (mode === "fail-open" && route.opens >= 2) return res.writeHead(503).end();
        if (mode === "live" || mode === "chunked") {
            res.writeHead(200, { "Content-Type": type, "Accept-Ranges": "none", "Transfer-Encoding": "chunked" });
            if (head) return res.end();
            if (mode === "chunked") {
                res.write(body.subarray(0, 8192));
                return res.end(body.subarray(8192));
            }
            route.liveSockets++;
            req.socket.once("close", () => route.liveSockets--);
            let offset = 0;
            const send = () => {
                if (res.writableNeedDrain) return;
                res.write(body.subarray(offset, offset + 16384));
                offset = offset + 16384 >= body.length ? 0 : offset + 16384;
            };
            send();
            const timer = setInterval(send, 20);
            res.once("close", () => clearInterval(timer));
            return;
        }
        const ranges = mode !== "no-range";
        const range = ranges && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
        const start = range ? Number(range[1]) : 0;
        const end = range && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
        if (start > end) return res.writeHead(416, { "Content-Range": `bytes */${body.length}` }).end();
        const headers = {
            "Content-Type": type, "Accept-Ranges": ranges ? "bytes" : "none", "Content-Length": end - start + 1,
        };
        if (range) headers["Content-Range"] = `bytes ${start}-${end}/${body.length}`;
        const respond = () => {
            res.writeHead(range ? 206 : 200, headers);
            res.end(head ? undefined : body.subarray(start, end + 1));
        };
        // Delay a specific GET so the test can verify the phase against the host's open buffer size.
        if (!head && ((mode === "slow" && route.gets === 1) || (mode === "slow-decode" && route.opens === 2))) {
            route.waiting = true;
            const timer = setTimeout(() => {
                route.waiting = false;
                route.replied = true;
                respond();
            }, 5000);
            res.once("close", () => {
                route.waiting = false;
                clearTimeout(timer);
            });
        } else if (!head && mode === "disconnect" && route.opens >= 2) {
            const cut = Math.floor(body.length / 2);
            if (start >= cut) return res.destroy();
            res.writeHead(range ? 206 : 200, headers);
            res.write(body.subarray(start, cut), () => res.destroy());
        } else {
            respond();
        }
    });
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    return {
        track(file, mode = "range") {
            if (!files.has(file)) files.set(file, readFileSync(file));
            const ext = extname(file);
            const type = {
                ".flac": "audio/flac", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".aac": "audio/aac",
                ".m4a": "audio/mp4", ".html": "text/html", ".bin": "application/octet-stream",
            }[ext];
            const name = `/pcm-${runId}/${routes.size}-${mode}${ext}`;
            const path = `http://127.0.0.1:${server.address().port}${name}`;
            const route = { path, mode, type, body: files.get(file), gets: 0, opens: 0, liveSockets: 0, waiting: false, replied: false };
            routes.set(name, route);
            return route;
        },
        close() {
            server.close();
            server.closeAllConnections();
        },
    };
}

// ---------------------------------------------------------------------------
// Page-side buffer store

/** Installs the page listener that keeps every decode buffer until a case reads it. */
async function installBufferStore(bridge) {
    const key = JSON.stringify(storeKey);
    await bridge.evaluateValue(
        `(() => {
            if (window[${key}]) return true;
            const store = window[${key}] = { claimed: new Set(), entries: [] };
            window.chrome.webview.addEventListener('sharedbufferreceived', (e) => {
                const d = e.additionalData;
                if (!d || d.purpose !== 'audio.decodePcm') return;
                store.entries.push({ taskId: d.taskId, data: d, buffer: e.getBuffer() });
            });
            return true;
        })()`,
        false,
        3000,
    );
}

/** Marks task ids as this run's, so the final cleanup may release their buffers. */
const claim = (bridge, taskIds) =>
    bridge.evaluateValue(`(() => { for (const id of ${JSON.stringify(taskIds)}) window[${JSON.stringify(storeKey)}].claimed.add(id); return true; })()`, false, 3000);

/** Reads the header, RMS and optional FFT peak or boundary samples before releasing this task's buffers. */
async function readAndRelease(bridge, taskId, { fft = false, prefixFrames = 0, suffixFrames = 0, sampleBits = false } = {}) {
    return bridge.evaluateValue(
        `(() => {
            const store = window[${JSON.stringify(storeKey)}];
            const mine = store.entries.filter((e) => e.taskId === ${JSON.stringify(taskId)});
            store.entries = store.entries.filter((e) => e.taskId !== ${JSON.stringify(taskId)});
            const views = mine.map((entry) => {
                const buf = entry.buffer;
                const u32 = new Uint32Array(buf, 0, 16);
                const dv = new DataView(buf, 0, 64);
                const header = {
                    magic: u32[0], version: u32[1], headerBytes: u32[2], mode: u32[3], sampleRate: u32[4], channels: u32[5],
                    capacityFrames: u32[6], seq: Atomics.load(u32, 7), writeFrames: u32[8], flags: u32[9],
                    hostTimeMs: dv.getFloat64(40, true), startSeconds: dv.getFloat64(48, true), epoch: u32[14], writeSlot: u32[15],
                };
                const channels = [];
                for (let c = 0; c < header.channels; c += 1) {
                    const view = new Float32Array(buf, 64 + c * header.capacityFrames * 4, header.writeFrames);
                    let sum = 0;
                    for (let i = 0; i < view.length; i += 1) sum += view[i] * view[i];
                    channels.push({ length: view.length, rms: Math.sqrt(sum / view.length) });
                    if (${sampleBits}) channels[c].bits = Array.from(new Uint32Array(buf, view.byteOffset, view.length));
                    if (${prefixFrames} > 0) channels[c].prefix = Array.from(view.subarray(0, ${prefixFrames}));
                    if (${suffixFrames} > 0) channels[c].suffix = Array.from(view.subarray(-${suffixFrames}));
                }
                let peak = null;
                if (${fft} && header.writeFrames >= 4096) {
                    const n = 2048, view = new Float32Array(buf, 64, header.writeFrames), off = Math.floor(view.length / 2) - n / 2;
                    let best = 0, bestK = 0;
                    for (let k = 1; k < n / 2; k += 1) {
                        let re = 0, im = 0;
                        for (let j = 0; j < n; j += 1) { const a = (2 * Math.PI * k * j) / n; re += view[off + j] * Math.cos(a); im -= view[off + j] * Math.sin(a); }
                        const m = re * re + im * im;
                        if (m > best) { best = m; bestK = k; }
                    }
                    peak = { bin: bestK, binHz: header.sampleRate / n, hz: (bestK * header.sampleRate) / n };
                }
                return { byteLength: buf.byteLength, data: entry.data, header, channels, peak };
            });
            for (const entry of mine) { try { window.chrome.webview.releaseBuffer(entry.buffer); } catch {} }
            return views;
        })()`,
        false,
        20000,
    );
}

async function waitForBuffers(bridge, taskId, count, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const n = await bridge.evaluateValue(
            `window[${JSON.stringify(storeKey)}].entries.filter((e) => e.taskId === ${JSON.stringify(taskId)}).length`,
            false,
            3000,
        );
        if (n >= count || Date.now() >= deadline) return n;
        await sleep(30);
    }
}

// ---------------------------------------------------------------------------
// Bridge helpers

const debugState = (bridge) => bridge.invoke("audio.getPcmDebugState", {});

/** Waits until nothing decodes, queues or holds a host-side buffer. */
async function waitIdle(bridge, timeoutMs = TERMINAL_MS) {
    const deadline = Date.now() + timeoutMs;
    let state;
    for (;;) {
        state = await debugState(bridge);
        const d = state?.decode;
        if ((d?.active === 0 && d.queued === 0 && d.openBufferBytes === 0) || Date.now() >= deadline) return state;
        await sleep(50);
    }
}

const eventsOf = (collector, taskId) => collector.received.filter((e) => e.payload?.taskId === taskId);

async function waitTerminal(collector, taskId, timeoutMs = TERMINAL_MS) {
    await collector.waitFor((all) => all.some((e) => e.payload?.taskId === taskId), { timeoutMs, pollMs: 50 });
    return eventsOf(collector, taskId);
}

async function startDecode(bridge, params) {
    const res = await bridge.invokeRaw("audio.decodePcm", params).then((r) => r.value ?? r);
    if (res?.success === true) await claim(bridge, [res.taskId]);
    return res;
}

/** Waits for the terminal event and reads any samples shipped with it. */
async function finishDecode(bridge, collector, res, options = {}) {
    if (res?.success !== true) return { res, events: [], views: [] };
    const events = await waitTerminal(collector, res.taskId);
    if (events[0]?.name === "audio:pcmReady") await waitForBuffers(bridge, res.taskId, 1);
    const views = await readAndRelease(bridge, res.taskId, options);
    return { res, events, views };
}

async function decode(bridge, collector, params, options = {}) {
    return finishDecode(bridge, collector, await startDecode(bridge, params), options);
}

// ---------------------------------------------------------------------------
// Cases

async function runDebugStateCases(bridge, recorder) {
    const state = await debugState(bridge);
    recorder.assertCase(
        "PC-01 (A-C10, §4.10) getPcmDebugState reports the installed runtime version, shared-buffer support of this page and an idle decode queue",
        state?.success === true &&
            typeof state.runtime?.version === "string" &&
            state.runtime.version.length > 0 &&
            state.runtime.environment12 === true &&
            state.runtime.webview17 === true &&
            state.decode?.active === 0 &&
            state.decode.queued === 0 &&
            state.decode.openBufferBytes === 0,
        state,
        { runtime: { version: "non-empty", environment12: true, webview17: true }, decode: { active: 0, queued: 0, openBufferBytes: 0 } },
    );
    return state;
}

async function runDecodeCases(bridge, recorder, collector, fixtures) {
    const whole = await decode(bridge, collector, { path: fixtures.mono.path });
    const ready = whole.events[0]?.payload;
    const view = whole.views[0];
    recorder.assertCase(
        "PC-02 (A-C1) a 20 s 48 kHz mono sine decodes to one ready event and one buffer: 960000 +/- 480 frames, not truncated, a view of exactly `frames` samples with RMS 0.7071 +/- 1%",
        whole.res?.status === "pending" &&
            /^pcm_\d+$/.test(whole.res.taskId) &&
            whole.events.length === 1 &&
            whole.events[0].name === "audio:pcmReady" &&
            ready?.sampleRate === 48000 &&
            ready.channels === 1 &&
            within(ready.frames, 960000, 480) &&
            ready.truncated === false &&
            ready.resampled === false &&
            whole.views.length === 1 &&
            view.channels[0].length === ready.frames &&
            withinPercent(view.channels[0].rms, 0.7071, 1),
        { res: whole.res, ready, views: whole.views.map((v) => ({ byteLength: v.byteLength, channels: v.channels })) },
        { frames: "959520..960480", rms: "0.7000..0.7142", views: 1 },
    );
    recorder.assertCase(
        "PC-03 (§4.1, §4.3) the buffer describes itself: FPCM magic, version 1, one-shot mode, seq 2, ended set, writeFrames equal to the event's frames, and additionalData matching the event",
        view?.header.magic === 0x4d435046 &&
            view.header.version === 1 &&
            view.header.headerBytes === 64 &&
            view.header.mode === 1 &&
            view.header.seq === 2 &&
            (view.header.flags & 1) === 1 &&
            view.header.writeFrames === ready?.frames &&
            view.header.sampleRate === ready.sampleRate &&
            view.header.epoch === 1 &&
            view.data?.taskId === whole.res?.taskId &&
            view.data.frames === ready.frames &&
            view.data.sampleRate === ready.sampleRate &&
            view.data.channels === ready.channels &&
            view.data.headerBytes === 64,
        { header: view?.header, additionalData: view?.data },
        { magic: 0x4d435046, version: 1, mode: 1, seq: 2, ended: true },
    );

    const range = await decode(bridge, collector, { path: fixtures.mono.path, start: 5, end: 7 });
    const beyond = await decode(bridge, collector, { path: fixtures.mono.path, start: 25 });
    const clamped = await decode(bridge, collector, { path: fixtures.mono.path, end: 100 });
    const r = range.events[0]?.payload;
    const c = clamped.events[0]?.payload;
    recorder.assertCase(
        "PC-04 (A-C2) start 5 end 7 gives 96000 +/- 480 frames starting at 5 s; start past the end fails with INVALID_PARAMS; end 100 is cut to the 20 s track",
        range.events[0]?.name === "audio:pcmReady" &&
            within(r?.frames, 96000, 480) &&
            r.start === 5 &&
            within(r.end, 7, 0.01) &&
            range.views[0]?.header.startSeconds === 5 &&
            beyond.events.length === 1 &&
            beyond.events[0].name === "audio:pcmFailed" &&
            beyond.events[0].payload.code === "INVALID_PARAMS" &&
            clamped.events[0]?.name === "audio:pcmReady" &&
            within(c?.end, 20, 0.01) &&
            within(c.frames, 960000, 480),
        { range: r, beyond: beyond.events, clamped: c },
        { range: { frames: "95520..96480", start: 5 }, beyond: "audio:pcmFailed INVALID_PARAMS", clamped: { end: 20 } },
    );

    const down = await decode(bridge, collector, { path: fixtures.mono.path, sampleRate: 8000 }, { fft: true });
    const mono = await decode(bridge, collector, { path: fixtures.left.path, mono: true });
    const stereo = await decode(bridge, collector, { path: fixtures.left.path });
    const d = down.events[0]?.payload;
    const noResampler = down.events[0]?.name === "audio:pcmFailed" && down.events[0].payload.code === "NOT_SUPPORTED";
    recorder.assertCase(
        "PC-05 (A-C3) sampleRate 8000 gives 160000 +/- 80 frames with its 2048-point FFT peak within one bin of 1 kHz (or NOT_SUPPORTED when no resampler handles it); mono averages the left-only sine to RMS 0.354 +/- 1% while the plain decode keeps two channels",
        (noResampler ||
            (d?.sampleRate === 8000 &&
                d.resampled === true &&
                within(d.frames, 160000, 80) &&
                down.views[0]?.peak !== null &&
                Math.abs(down.views[0].peak.hz - 1000) <= down.views[0].peak.binHz)) &&
            mono.events[0]?.payload?.channels === 1 &&
            mono.views[0]?.channels.length === 1 &&
            withinPercent(mono.views[0].channels[0].rms, 0.3536, 1) &&
            stereo.events[0]?.payload?.channels === 2 &&
            stereo.views[0]?.channels.length === 2 &&
            stereo.views[0].channels[1].rms < 1e-6,
        { down: d ?? down.events, peak: down.views[0]?.peak, mono: mono.views[0]?.channels, stereo: stereo.views[0]?.channels },
        { down: { frames: "159920..160080", peakHz: "1000 +/- one bin" }, monoRms: "0.3500..0.3571", stereoChannels: 2 },
    );
}

async function runShortBlockCases(bridge, recorder, collector) {
    const dir = mkdtempSync(join(tmpdir(), "fb2k-pcm-short-"));
    try {
        const path = join(dir, "stereo.flac");
        if (!(await writeShortBlockFlac(path))) {
            recorder.addCase(
                "PC-13–PC-15 short FLAC blocks: skipped, not run",
                true,
                { skipped: "flac.exe not found on PATH" },
                { requires: "flac.exe" },
            );
            return;
        }
        await checkShortBlocks(bridge, recorder, collector, path);
    } finally {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
}

async function checkShortBlocks(bridge, recorder, collector, path) {
    const matrix = [];
    const prefixes = [];
    const isolated = [];
    for (const sampleRate of [22050, 44100, 96000]) {
        // Compare the first 768 source frames to stay clear of the shorter range's filter tail.
        const prefixFrames = Math.floor((768 * sampleRate) / SOURCE_RATE);
        const read = async (first, end, prefix = false) => {
            const range = end === undefined ? {} : { start: first / SOURCE_RATE, end: end / SOURCE_RATE };
            const { res, events, views } = await decode(bridge, collector, { path, sampleRate, ...range }, {
                prefixFrames: prefix ? prefixFrames : 0,
            });
            const payload = events[0]?.payload ?? res;
            const header = views[0]?.header;
            const sourceFrames = (end ?? FLAC_FRAMES) - first;
            const valid =
                events.length === 1 && events[0].name === "audio:pcmReady" && views.length === 1 &&
                payload.resampled === true && payload.truncated === false &&
                payload.sampleRate === sampleRate && header.sampleRate === sampleRate &&
                payload.channels === 2 && header.channels === 2 &&
                payload.start === first / SOURCE_RATE && header.startSeconds === payload.start &&
                header.writeFrames === payload.frames && payload.frames > 0 &&
                within(payload.frames, (sourceFrames * sampleRate) / SOURCE_RATE, 2);
            const failed = events.length === 1 && events[0].name === "audio:pcmFailed" && views.length === 0;
            return { valid, payload, channels: views[0]?.channels, failed };
        };

        const short = await read(0, 1025, true);
        const runs = [
            await read(0, 1024), short, await read(0, 1026),
            await read(1023, 4096), await read(1024, 4096), await read(0),
        ];
        const frames = runs.map((r) => r.payload.frames ?? r.payload.code);
        matrix.push({ sampleRate, frames, valid: runs.every((r) => r.valid) && frames[0] <= frames[1] && frames[1] <= frames[2] });

        const reference = await read(0, 8192, true);
        let maxError = null;
        if (short.valid && reference.valid) {
            maxError = 0;
            for (let c = 0; c < 2; c += 1) {
                const a = short.channels[c].prefix;
                const b = reference.channels[c].prefix;
                for (let i = 0; i < prefixFrames; i += 1) {
                    const error = Number.isFinite(a[i]) && Number.isFinite(b[i]) ? Math.abs(a[i] - b[i]) : Infinity;
                    maxError = Math.max(maxError, error);
                }
            }
        }
        prefixes.push({ sampleRate, prefixFrames, maxError });

        for (const [first, end] of [[0, 1], [1023, 1024], [0, 2]]) {
            const { valid, payload, failed } = await read(first, end);
            const explained = failed && payload.code === "NOT_SUPPORTED" && !("reason" in payload) &&
                payload.error?.includes(`${sampleRate} Hz, 2 channels`) && payload.error.includes(`${SOURCE_RATE} Hz, 2 channels`);
            isolated.push({ sampleRate, first, end, frames: payload.frames, code: payload.code, error: payload.error, valid: valid || explained });
        }
    }
    recorder.assertCase(
        "PC-13 resampling keeps single frames at either range boundary and at EOF, with monotone lengths around a FLAC block boundary",
        matrix.every((r) => r.valid),
        matrix,
        { ranges: ["[0,1024)", "[0,1025)", "[0,1026)", "[1023,4096)", "[1024,4096)", "whole"], frames: "source frames × rate / 48000 ± 2" },
    );
    recorder.assertCase(
        "PC-14 the first part of [0,1025) matches both channels of [0,8192) before the filter tail",
        prefixes.every((r) => r.maxError !== null && r.maxError < 1e-3),
        prefixes,
        { maxError: "< 1e-3" },
    );
    recorder.assertCase(
        "PC-15 one- and two-frame ranges convert or report NOT_SUPPORTED with both formats, including after a seek",
        isolated.every((r) => r.valid),
        isolated,
        { result: "converted or NOT_SUPPORTED with both formats" },
    );
}

async function runRefusalCases(bridge, recorder, fixtures) {
    const before = (await debugState(bridge))?.decode;
    const call = (params) => bridge.invokeRaw("audio.decodePcm", params).then((r) => r.value ?? r);
    const refused = {
        negativeStart: await call({ path: fixtures.mono.path, start: -1 }),
        endEqualsStart: await call({ path: fixtures.mono.path, start: 3, end: 3 }),
        rateTooLow: await call({ path: fixtures.mono.path, sampleRate: 7999 }),
        fractionalRate: await call({ path: fixtures.mono.path, sampleRate: 44100.5 }),
        monoString: await call({ path: fixtures.mono.path, mono: "yes" }),
        unknownKey: await call({ path: fixtures.mono.path, foo: 1 }),
        noPath: await call({}),
    };
    const missing = await call({ path: join(FIXTURE_DIR, `missing-${runId}.wav`) });
    const oversize = await call({ path: fixtures.long.path, sampleRate: 192000 });
    const after = (await debugState(bridge))?.decode;
    const allInvalid = Object.values(refused).every((res) =>
        res?.success === false && res.code === "INVALID_PARAMS" && res.details?.reason === undefined);
    recorder.assertCase(
        "PC-06 (A-C4) out-of-range, mistyped and undeclared parameters answer INVALID_PARAMS synchronously, a missing file INVALID_PATH, and none of them queues a task",
        allInvalid &&
            missing?.success === false &&
            missing.code === "INVALID_PATH" && missing.details?.reason === "not-found" &&
            JSON.stringify(before) === JSON.stringify(after),
        { refused, missing, before, after },
        { refused: "INVALID_PARAMS each", missing: "INVALID_PATH with not-found", queue: "unchanged" },
    );
    recorder.assertCase(
        "PC-07 (A-C4, D9) a range whose estimate exceeds the single-buffer limit (200 s stereo at 192 kHz) answers INVALID_PARAMS with the estimate and the 256 MiB limit in details",
        oversize?.success === false &&
            oversize.code === "INVALID_PARAMS" &&
            oversize.details?.limitBytes === LIMIT_BYTES &&
            !("reason" in oversize.details) &&
            oversize.details.estimatedBytes > LIMIT_BYTES &&
            typeof oversize.details.suggestion === "string",
        oversize,
        { code: "INVALID_PARAMS", details: { limitBytes: LIMIT_BYTES, estimatedBytes: `> ${LIMIT_BYTES}` } },
    );
}

async function runCancelCases(bridge, recorder, collector, fixtures) {
    const res = await bridge.invoke("audio.decodePcm", { path: fixtures.long.path, sampleRate: 48000 });
    await claim(bridge, [res.taskId]);
    await sleep(30);
    const busy = (await debugState(bridge))?.decode;
    const cancelled = await bridge.invoke("audio.cancelDecodePcm", { taskId: res.taskId });
    const again = await bridge.invoke("audio.cancelDecodePcm", { taskId: res.taskId });
    const unknown = await bridge.invoke("audio.cancelDecodePcm", { taskId: `pcm_${runId}` });
    const empty = await bridge.invokeRaw("audio.cancelDecodePcm", { taskId: "" }).then((r) => r.value ?? r);
    await waitTerminal(collector, res.taskId);
    await sleep(QUIET_MS);
    await collector.drain();
    const events = eventsOf(collector, res.taskId);
    const idle = (await waitIdle(bridge))?.decode;
    const views = await readAndRelease(bridge, res.taskId);
    recorder.assertCase(
        "PC-08 (A-C5, §4.4) cancelling a decoding task answers cancelled true, sends exactly one CANCELLED audio:pcmFailed and no buffer, and the host returns to idle with no open buffer; a second cancel and an unknown taskId answer cancelled false, an empty one INVALID_PARAMS",
        busy?.active === 1 &&
            cancelled?.success === true &&
            cancelled.cancelled === true &&
            again?.cancelled === false &&
            unknown?.cancelled === false &&
            empty?.success === false &&
            empty.code === "INVALID_PARAMS" &&
            events.length === 1 &&
            events[0].name === "audio:pcmFailed" &&
            events[0].payload.code === "CANCELLED" &&
            !("reason" in events[0].payload) &&
            views.length === 0 &&
            idle?.active === 0 &&
            idle.openBufferBytes === 0,
        { busy, cancelled, again, unknown, empty, events, views: views.length, idle },
        { events: "one CANCELLED", idle: { active: 0, openBufferBytes: 0 } },
    );
}

async function runQueueCases(bridge, recorder, collector, fixtures) {
    // Fired from the page in one go, so all three arrive while the first decodes.
    const params = { path: fixtures.long.path, sampleRate: 48000 };
    const answers = await bridge.evaluateValue(
        `Promise.all([0, 1, 2].map(() => window.fb2k.invoke("audio.decodePcm", ${JSON.stringify(params)})))`,
        true,
        invokeTimeoutMs,
    );
    const ids = answers.map((a) => a?.taskId);
    await claim(bridge, ids);
    const merged = (await debugState(bridge))?.decode;
    for (const id of ids) await waitTerminal(collector, id);
    for (const id of ids) await waitForBuffers(bridge, id, 1);
    const views = [];
    for (const id of ids) views.push(...(await readAndRelease(bridge, id)));
    recorder.assertCase(
        "PC-09 (A-C6, D7) three identical requests in flight get three task ids but share one decode, and each gets its own ready event and its own view of the same-sized buffer",
        new Set(ids).size === 3 &&
            ids.every((id) => /^pcm_\d+$/.test(id)) &&
            merged?.active === 1 &&
            merged.queued === 0 &&
            ids.every((id) => eventsOf(collector, id).length === 1 && eventsOf(collector, id)[0].name === "audio:pcmReady") &&
            views.length === 3 &&
            views.every((v) => v.byteLength === views[0].byteLength && v.byteLength > 0),
        { ids, merged, events: ids.map((id) => eventsOf(collector, id).map((e) => e.name)), byteLengths: views.map((v) => v.byteLength) },
        { merged: { active: 1, queued: 0 }, readyEach: 1, views: 3 },
    );

    const first = await bridge.invoke("audio.decodePcm", { path: fixtures.long.path, sampleRate: 22050 });
    const second = await bridge.invoke("audio.decodePcm", { path: fixtures.mono.path });
    await claim(bridge, [first.taskId, second.taskId]);
    const serial = (await debugState(bridge))?.decode;
    const firstEvents = await waitTerminal(collector, first.taskId);
    const secondEvents = await waitTerminal(collector, second.taskId);
    await readAndRelease(bridge, first.taskId);
    await readAndRelease(bridge, second.taskId);
    recorder.assertCase(
        "PC-10 (A-C6, D7) two different requests decode one after the other: the second queues while the first decodes and its ready event does not come first",
        serial?.active === 1 &&
            serial.queued === 1 &&
            firstEvents[0]?.name === "audio:pcmReady" &&
            secondEvents[0]?.name === "audio:pcmReady" &&
            firstEvents[0].at <= secondEvents[0].at,
        { serial, firstAt: firstEvents[0]?.at, secondAt: secondEvents[0]?.at },
        { serial: { active: 1, queued: 1 }, order: "first before second" },
    );
    await waitIdle(bridge);
}

/** Opens a small popup and attaches to its page; null when the page does not show up. */
async function openPopup(bridge) {
    const created = await bridge.invoke("window.createPopup", {
        width: 240,
        height: 180,
        maxWidth: 240,
        maxHeight: 180,
        resizable: false,
        title: `foo_ui_webview2 e2e pcm ${runId}`,
        behavior: { noActivate: true },
    });
    const popupId = created?.windowId;
    if (typeof popupId !== "string") return null;
    const pattern = new RegExp(`[?&]windowId=${popupId}(?:[&#]|$)`);
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
        const targets = await CDP.List({ port: resolvePort() });
        const page = targets.find((t) => t.type === "page" && pattern.test(String(t.url || "")));
        if (page) {
            const client = await CDP({ port: resolvePort(), target: page });
            const popupBridge = createBridge(client.Runtime, { invokeTimeoutMs });
            while (Date.now() < deadline) {
                try {
                    const id = await popupBridge.invokeRaw("window.getCurrentWindowId", {});
                    if (id?.value?.windowId === popupId) return { popupId, client, bridge: popupBridge };
                } catch {
                    // The page may still be navigating; retry until the deadline.
                }
                await sleep(100);
            }
            await closeClient(client);
            break;
        }
        await sleep(100);
    }
    await bridge.invokeRaw("window.closePopup", { windowId: popupId }).catch(() => undefined);
    return null;
}

async function runCrossPageCases(bridge, recorder, collector, fixtures) {
    const popup = await openPopup(bridge);
    if (!popup) {
        recorder.addCase(
            "PC-11, PC-12 (A-C5, D15) cross-page cancel and popup close: skipped, not run",
            true,
            { skipped: "no popup page appeared on the DevTools port" },
            { skipped: "needs window.createPopup and a CDP target for the popup" },
        );
        return;
    }
    let popupClosed = false;
    try {
        const popupEvents = await createEventCollector(popup.bridge, EVENTS, { collectorId: `pcm-popup-${runId}` });
        const mine = await bridge.invoke("audio.decodePcm", { path: fixtures.long.path, sampleRate: 48000 });
        await claim(bridge, [mine.taskId]);
        const foreign = await popup.bridge.invoke("audio.cancelDecodePcm", { taskId: mine.taskId });
        const ownEvents = await waitTerminal(collector, mine.taskId);
        await waitForBuffers(bridge, mine.taskId, 1);
        const views = await readAndRelease(bridge, mine.taskId);
        await popupEvents.waitFor(null, { timeoutMs: 300 });
        const leaked = popupEvents.received.filter((e) => e.payload?.taskId === mine.taskId);
        recorder.assertCase(
            "PC-11 (A-C5, §4.4) another page cannot cancel this page's task: it answers cancelled false, the task still completes here with its buffer, and the other page gets none of its events",
            foreign?.success === true &&
                foreign.cancelled === false &&
                ownEvents.length === 1 &&
                ownEvents[0].name === "audio:pcmReady" &&
                views.length === 1 &&
                leaked.length === 0,
            { foreign, ownEvents: ownEvents.map((e) => e.name), views: views.length, leaked },
            { foreign: { cancelled: false }, own: "audio:pcmReady with one buffer", leaked: 0 },
        );

        const theirs = await popup.bridge.invoke("audio.decodePcm", { path: fixtures.long.path, sampleRate: 44100 });
        await sleep(50);
        const busy = (await debugState(bridge))?.decode;
        await popupEvents.stop();
        await closeClient(popup.client);
        const closed = await bridge.invoke("window.closePopup", { windowId: popup.popupId });
        popupClosed = true;
        const idle = (await waitIdle(bridge))?.decode;
        await collector.waitFor(null, { timeoutMs: QUIET_MS });
        const strays = eventsOf(collector, theirs?.taskId);
        recorder.assertCase(
            "PC-12 (D15, §4.3) closing a popup drops the task it started: the decode is aborted without any event, and the host returns to idle with no open buffer",
            theirs?.status === "pending" &&
                busy?.active === 1 &&
                closed?.success === true &&
                idle?.active === 0 &&
                idle.openBufferBytes === 0 &&
                strays.length === 0,
            { theirs, busy, closed, idle, strays },
            { busy: { active: 1 }, idle: { active: 0, openBufferBytes: 0 }, events: 0 },
        );
    } finally {
        if (!popupClosed) {
            await closeClient(popup.client).catch(() => undefined);
            await bridge.invokeRaw("window.closePopup", { windowId: popup.popupId }).catch(() => undefined);
        }
    }
}

// ---------------------------------------------------------------------------
// Remote tracks with no cached technical information

const isIdle = (state) => state?.active === 0 && state.queued === 0 && state.openBufferBytes === 0;
const isReady = ({ res, events, views }) =>
    res?.status === "pending" && events.length === 1 && events[0].name === "audio:pcmReady" && views.length === 1;

async function waitForDelayedGet(route) {
    const deadline = Date.now() + 5000;
    while (!route.waiting && Date.now() < deadline) await sleep(10);
    return route.waiting;
}

async function compareHttpFile(bridge, recorder, collector, server, file, id, format) {
    if (!file) {
        const missing = format === "MP3" ? "FB2K_E2E_FFMPEG is unset or missing" : "flac.exe is not on PATH";
        recorder.addCase(`${id} HTTP ${format}: skipped, not run`, true, { skipped: missing }, { requires: format });
        return;
    }
    const { path } = server.track(file);
    const edges = format === "FLAC" ? { prefixFrames: 16, suffixFrames: 16 } : {};
    const remote = await decode(bridge, collector, { path }, edges);
    const local = await decode(bridge, collector, { path: file }, edges);
    const a = remote.events[0]?.payload;
    const b = local.events[0]?.payload;
    const boundary = (task) => task.views[0]?.channels.map(({ prefix, suffix }) => ({ prefix, suffix }));
    const samples = boundary(remote);
    const sameEdges = format === "FLAC" ? samples?.length === 2 &&
        samples.every((c) => c.prefix?.length === 16 && c.suffix?.length === 16) &&
        isDeepStrictEqual(samples, boundary(local)) : undefined;
    recorder.assertCase(
        `${id} a fresh HTTP ${format} matches its local decode`,
        isReady(remote) && isReady(local) && a.sampleRate === SOURCE_RATE && a.sampleRate === b.sampleRate &&
            a.channels === 2 && a.channels === b.channels && within(a.frames, b.frames, 2) && !a.truncated &&
            (format !== "FLAC" || (a.frames === 960000 && sameEdges)),
        { remote: a ?? remote.res, local: b ?? local.res, frameDelta: a?.frames - b?.frames, sameEdges },
        { sampleRate: SOURCE_RATE, channels: 2, frameDelta: "±2", ...(format === "FLAC" && { sameEdges: true }) },
    );
}

async function checkHttpTiming(bridge, recorder, collector, server, file) {
    const route = server.track(file, "slow");
    const start = performance.now();
    const res = await bridge.invoke("audio.decodePcm", { path: route.path });
    const pendingMs = performance.now() - start;
    if (res.taskId) await claim(bridge, [res.taskId]);
    const waiting = await waitForDelayedGet(route);
    const busy = (await debugState(bridge)).decode;
    const roundTrips = [];
    for (let i = 0; i < 3; i++) {
        const t = performance.now();
        const state = await bridge.invoke("playback.getState", {});
        roundTrips.push({ ms: performance.now() - t, success: state.success });
    }
    const responsive = route.waiting && roundTrips.every((r) => r.success && r.ms < 1000);
    const result = await finishDecode(bridge, collector, res);
    recorder.assertCase(
        "PC-20 a 5 s delay before the first HTTP response does not block decodePcm or playback.getState",
        pendingMs < 1000 && waiting && busy.active === 1 && busy.openBufferBytes === 0 && responsive && route.replied && isReady(result),
        { res, pendingMs, busy, roundTrips, elapsedMs: performance.now() - start, events: result.events },
        { pendingMs: "<1000", duringRead: "responsive with no buffer", terminal: "ready" },
    );
}

const PROBE_RANGE = { start: 0, end: 0.05 };

async function checkHttpProbes(bridge, recorder, collector, server, files) {
    const cases = [
        ["PC-32", "WAV", files.wav],
        ["PC-33", "FLAC", files.flac],
        ["PC-34", "MP3", files.mp3],
        ["PC-35", "M4A", files.m4a],
        ["PC-36", "raw AAC", files.aac],
        ["PC-37", "chunked MP3 without Content-Length", files.stream, "chunked"],
        ["PC-38", "continuous MP3", files.stream, "live"],
    ];
    for (const [id, label, file, mode] of cases) {
        if (!file) {
            const encoder = label === "FLAC" ? "flac.exe" : "FB2K_E2E_FFMPEG";
            recorder.addCase(`${id} HTTP ${label}: skipped, not run`, true, { skipped: `${encoder} unavailable` }, { requires: encoder });
            continue;
        }
        const route = server.track(file, mode);
        const task = await decode(bridge, collector, { path: route.path, ...PROBE_RANGE });
        if (task.res.taskId && !task.events.length) await bridge.invoke("audio.cancelDecodePcm", { taskId: task.res.taskId });
        const ready = task.events[0]?.payload;
        const idle = (await waitIdle(bridge)).decode;
        const deadline = Date.now() + 3000;
        while (route.liveSockets && Date.now() < deadline) await sleep(20);
        recorder.assertCase(
            `${id} a 50 ms HTTP ${label} probe returns 2400 frames and releases the decoder`,
            isReady(task) && ready.sampleRate === SOURCE_RATE && ready.channels === 2 && ready.frames === 2400 &&
                ready.start === 0 && ready.end === PROBE_RANGE.end && !ready.truncated &&
                task.views[0].header.writeFrames === ready.frames && isIdle(idle) &&
                (mode !== "live" || (route.gets >= 2 && route.liveSockets === 0)),
            { events: task.events, buffers: task.views.length, idle, gets: route.gets, liveSockets: route.liveSockets },
            { frames: 2400, sampleRate: SOURCE_RATE, channels: 2, idle: true, liveSockets: 0 },
        );
    }

    if (!files.stream) {
        recorder.addCase("PC-39 early EOF: skipped, not run", true, { skipped: "FB2K_E2E_FFMPEG unavailable" }, { requires: "MP3" });
        return;
    }
    const early = await decode(bridge, collector, { path: server.track(files.stream, "chunked").path, start: 1, end: 30 });
    const ready = early.events[0]?.payload;
    recorder.assertCase(
        "PC-39 a chunked MP3 ending before the requested end returns the frames after the start",
        isReady(early) && ready.start === 1 && within(ready.end, 20, 0.1) && !ready.truncated &&
            ready.frames === early.views[0].header.writeFrames && ready.duration === ready.frames / SOURCE_RATE,
        { events: early.events, buffers: early.views.length },
        { start: 1, end: "20 ± 0.1", truncated: false },
    );
}

async function checkHttpFailures(bridge, recorder, collector, server, files, long) {
    const { stream, wav, flac, unknown, html, short } = files;
    const file = flac ?? wav;
    // Reserve a loopback port, then release it so the connection is refused.
    const closed = await openPcmServer();
    const refused = closed.track(short);
    closed.close();
    const cases = [
        ["PC-21", "404", server.track(file, 404), PROBE_RANGE, "DECODER_FAILED", null, "not-found"],
        ["PC-22", "unknown duration", stream && server.track(stream, "live"), {}, "DECODE_FAILED", /duration/i],
        ["PC-23", "oversize", server.track(long), { sampleRate: 192000 }, "INVALID_PARAMS", /308736064.*268435456/],
        ["PC-24", "start past EOF", server.track(file), { start: 25 }, "INVALID_PARAMS", /start/i],
        ["PC-40", "oversize live MP3", stream && server.track(stream, "live"), { end: 10000 }, "INVALID_PARAMS", /3840384064.*268435456/],
        ["PC-41", "empty MP3 range", stream && server.track(stream, "chunked"), { start: 21, end: 22 }, "INVALID_PARAMS", /start/i],
        ["PC-42", "unknown format", server.track(unknown), PROBE_RANGE, "DECODER_FAILED", null, "unsupported-format"],
        ["PC-43", "HTML", server.track(html), PROBE_RANGE, "DECODER_FAILED", null, "unsupported-format"],
        ["PC-44", "403", server.track(file, 403), PROBE_RANGE, "DECODER_FAILED", null, "read-error"],
        ["PC-45", "503", server.track(file, 503), PROBE_RANGE, "DECODER_FAILED", null, "read-error"],
        ["PC-46", "connection refused", refused, PROBE_RANGE, "DECODER_FAILED", null, "read-error"],
        ["PC-47", "no response headers", server.track(file, "no-headers"), PROBE_RANGE, "DECODER_FAILED", null, "read-error"],
        ["PC-48", "503 on decoder open", server.track(file, "fail-open"), PROBE_RANGE, "DECODE_FAILED", null, "read-error"],
        ["PC-49", "WAV cut in half", server.track(short, "disconnect"), PROBE_RANGE, "DECODE_FAILED", null, "read-error"],
        ["PC-50", "disconnect during decoding", server.track(file, "disconnect"), { end: 18 }, "DECODE_FAILED", null, "read-error"],
    ];
    const completed = [];
    for (const [id, label, route, options, code, message, reason] of cases) {
        if (!route) {
            recorder.addCase(`${id} ${label}: skipped, not run`, true, { skipped: "FB2K_E2E_FFMPEG is unset or missing" }, { requires: "MP3" });
            continue;
        }
        const res = await startDecode(bridge, { path: route.path, ...options });
        if (res.taskId && !(await waitTerminal(collector, res.taskId)).length) {
            // A decoder waiting for EOF on the live stream would block every later case.
            await bridge.invoke("audio.cancelDecodePcm", { taskId: res.taskId });
        }
        completed.push({ id, label, route, res, code, message, reason });
    }
    await sleep(QUIET_MS);
    await collector.drain();
    for (const { id, label, route, res, code, message, reason } of completed) {
        const events = eventsOf(collector, res.taskId);
        const views = await readAndRelease(bridge, res.taskId);
        const failure = events[0]?.payload;
        recorder.assertCase(
            `${id} HTTP ${label} produces one ${code} event with ${reason ?? "no reason"} and no buffer`,
            res.status === "pending" && (route === refused || route.gets > 0) && route.liveSockets === 0 &&
                events.length === 1 && events[0].name === "audio:pcmFailed" &&
                failure.path === route.path && failure.code === code && failure.reason === reason &&
                (!message || message.test(failure.error)) && !views.length,
            { res, events, buffers: views.length, gets: route.gets, opens: route.opens, liveSockets: route.liveSockets },
            { status: "pending", code, reason, events: 1, buffers: 0 },
        );
    }
}

async function checkHttpCancellation(bridge, recorder, collector, server, file) {
    const start = (route) => startDecode(bridge, { path: route.path });
    const cancel = (res) => bridge.invoke("audio.cancelDecodePcm", { taskId: res.taskId });
    const reading = server.track(file, "slow");
    const first = await start(reading);
    const readingInfo = await waitForDelayedGet(reading);
    const queued = server.track(file);
    const second = await start(queued);
    const both = (await debugState(bridge)).decode;
    const cancelQueued = await cancel(second);
    const remaining = (await debugState(bridge)).decode;
    const cancelRead = await cancel(first);
    const afterRead = (await waitIdle(bridge)).decode;

    const decoding = server.track(file, "slow-decode");
    const third = await start(decoding);
    const decodingFile = await waitForDelayedGet(decoding);
    const writing = (await debugState(bridge)).decode;
    const cancelDecode = await cancel(third);
    const afterDecode = (await waitIdle(bridge)).decode;
    await sleep(QUIET_MS);
    await collector.drain();
    for (const [id, phase, task, cancelled, busy, reached, idle] of [
        ["PC-27", "queued", second, cancelQueued, both, both.queued === 1 && queued.gets === 0, afterRead],
        ["PC-28", "reading info", first, cancelRead, remaining, readingInfo && !reading.replied && remaining.queued === 0 && remaining.openBufferBytes === 0, afterRead],
        ["PC-29", "decoding", third, cancelDecode, writing, decodingFile && !decoding.replied && writing.openBufferBytes > 0, afterDecode],
    ]) {
        const events = eventsOf(collector, task.taskId);
        const views = await readAndRelease(bridge, task.taskId);
        recorder.assertCase(
            `${id} cancelling an HTTP task while ${phase} sends one CANCELLED and no buffer`,
            task.status === "pending" && reached && busy.active === 1 && cancelled.cancelled === true &&
                events.length === 1 && events[0].name === "audio:pcmFailed" && events[0].payload.code === "CANCELLED" &&
                !("reason" in events[0].payload) && views.length === 0 && isIdle(idle),
            { task, reached, busy, cancelled, events, buffers: views.length, idle },
            { terminal: "one CANCELLED", buffers: 0, idle: true },
        );
    }
}

async function checkHttpPopupReload(bridge, recorder, collector, server, file) {
    const popup = await openPopup(bridge);
    if (!popup) {
        recorder.addCase("PC-75 弹窗重载，未出现可用的弹窗，跳过", true, { skipped: true }, { requires: "popup" });
        return;
    }
    const subscriptionId = "reload-" + runId;
    const shared = server.track(file, "slow");
    const queued = server.track(file);
    const alone = server.track(file, "slow");
    async function reload() {
        await popup.bridge.evaluateValue("window.__pcmLeaving = true");
        await popup.client.Page.reload({ ignoreCache: true });
        const deadline = Date.now() + 4000;
        while (Date.now() < deadline) {
            try {
                if (await popup.bridge.evaluateValue("!window.__pcmLeaving && document.readyState === 'complete' && !!window.fb2k", false, 500)) return;
            } catch { /* 导航期间执行上下文会被替换 */ }
            await sleep(30);
        }
        throw new Error("PCM 弹窗重载超时");
    }
    let mine;
    try {
        await popup.bridge.invoke("audio.subscribeStream", { subscriptionId, interval: .02, bufferSeconds: 1 });
        const first = await popup.bridge.invoke("audio.decodePcm", { path: shared.path });
        const reading = await waitForDelayedGet(shared);
        mine = await startDecode(bridge, { path: shared.path });
        const second = await popup.bridge.invoke("audio.decodePcm", { path: queued.path });
        const before = await debugState(bridge);
        await reload();
        const after = await debugState(bridge);
        const obsolete = await popup.bridge.invoke("audio.cancelDecodePcm", { taskId: first.taskId });
        const stillWaiting = shared.waiting;
        const result = await finishDecode(bridge, collector, mine);
        const single = await popup.bridge.invoke("audio.decodePcm", { path: alone.path });
        const singleReading = await waitForDelayedGet(alone);
        await reload();
        const idle = (await waitIdle(bridge, 2000)).decode;
        const subscribed = state => state.stream.subscriptions.some(s => s.subscriptionId === subscriptionId);
        recorder.assertCase(
            "PC-75 弹窗重载撤销本页等待者和流订阅，主窗口的同键解码仍能完成",
            reading && first.status === "pending" && second.status === "pending" &&
                before.decode.active === 1 && before.decode.queued === 1 && subscribed(before) &&
                after.decode.active === 1 && after.decode.queued === 0 && !subscribed(after) &&
                obsolete.cancelled === false && stillWaiting && queued.gets === 0 && isReady(result) &&
                single.status === "pending" && singleReading && !alone.replied && isIdle(idle),
            { before: before.decode, after: after.decode, obsolete, stillWaiting, gets: queued.gets,
                ready: isReady(result), subscribed: subscribed(after), singleReading, replied: alone.replied, idle },
            { ready: true, subscribed: false, obsolete: { cancelled: false }, gets: 0, idle: true },
        );
    } finally {
        if (mine?.taskId) await bridge.invoke("audio.cancelDecodePcm", { taskId: mine.taskId });
        await closeClient(popup.client);
        await bridge.invoke("window.closePopup", { windowId: popup.popupId });
    }
}

async function checkHttpPopupClose(bridge, recorder, collector, server, file) {
    const popup = await openPopup(bridge);
    if (!popup) {
        recorder.addCase("PC-30 HTTP popup close: skipped, not run", true, { skipped: "no popup page" }, { requires: "popup" });
        return;
    }
    const route = server.track(file, "slow");
    let res, reading, busy, closed;
    try {
        res = await popup.bridge.invoke("audio.decodePcm", { path: route.path });
        reading = await waitForDelayedGet(route);
        busy = (await debugState(bridge)).decode;
    } finally {
        await closeClient(popup.client);
        closed = await bridge.invoke("window.closePopup", { windowId: popup.popupId });
    }
    const idle = (await waitIdle(bridge)).decode;
    await sleep(QUIET_MS);
    await collector.drain();
    const events = eventsOf(collector, res.taskId);
    const views = await readAndRelease(bridge, res.taskId);
    recorder.assertCase(
        "PC-30 closing a popup during an HTTP information read delivers nothing to the main page",
        res.status === "pending" && reading && busy.active === 1 && busy.openBufferBytes === 0 && closed.success &&
            isIdle(idle) && !events.length && !views.length,
        { res, reading, busy, closed, idle, events, buffers: views.length },
        { idle: true, events: 0, buffers: 0 },
    );
}

async function checkSdkProbe(bridge, recorder, server, files) {
    const sdk = new URL("../../sdk/dist/bridge.global.js", import.meta.url);
    const popup = existsSync(sdk) && await openPopup(bridge);
    if (!popup) {
        recorder.addCase("PC-51 SDK probe: skipped, not run", true,
            { skipped: existsSync(sdk) ? "no popup page" : "SDK bundle missing" }, { requires: "popup and sdk/dist" });
        return;
    }
    const slow = server.track(files.wav, "slow");
    const unsupported = server.track(files.unknown);
    const playable = files.stream ? server.track(files.stream, "chunked") : server.track(files.wav);
    let collector;
    try {
        collector = await createEventCollector(popup.bridge, EVENTS);
        const result = await popup.bridge.evaluateValue(`(async () => {
            ${readFileSync(sdk, "utf8")}
            async function probe(path, timeoutMs) {
                try {
                    const pcm = await fb.audio.decodePcm(path, { start: 0, end: 0.05, timeoutMs });
                    pcm.release();
                    return { frames: pcm.frames };
                } catch (error) {
                    return { name: error.name, code: error.code, reason: error.reason, taskId: error.taskId };
                }
            }
            return {
                playable: await probe(${JSON.stringify(playable.path)}, 5000),
                remote: await probe(${JSON.stringify(unsupported.path)}, 5000),
                local: await probe(${JSON.stringify(files.unknown)}, 5000),
                timeout: await probe(${JSON.stringify(slow.path)}, 500),
            };
        })()`, true, 15000);
        const events = await waitTerminal(collector, result.timeout.taskId, 3000);
        const idle = (await waitIdle(bridge)).decode;
        recorder.assertCase(
            "PC-51 the SDK preserves source errors and times out a stalled request by cancelling the host task",
            result.playable.frames === 2400 && result.remote.name === "PcmDecodeError" && result.remote.code === "DECODER_FAILED" &&
                result.remote.reason === "unsupported-format" && result.remote.taskId &&
                result.local.code === "NO_INFO" && result.local.reason === "unsupported-format" && !result.local.taskId &&
                slow.gets > 0 && !slow.replied && result.timeout.code === "TIMEOUT" && !("reason" in result.timeout) &&
                events.length === 1 && events[0].name === "audio:pcmFailed" && events[0].payload.code === "CANCELLED" &&
                !("reason" in events[0].payload) && isIdle(idle),
            { result, events, gets: slow.gets, replied: slow.replied, idle },
            { frames: 2400, reason: "unsupported-format", timeout: "TIMEOUT", terminal: "CANCELLED", idle: true },
        );
    } finally {
        await collector?.stop();
        await closeClient(popup.client);
        await bridge.invoke("window.closePopup", { windowId: popup.popupId });
    }
}

async function runHttpCases(bridge, recorder, collector, fixtures) {
    const dir = mkdtempSync(join(tmpdir(), "fb2k-pcm-http-"));
    let server;
    try {
        const files = await encodeHttpFixtures(dir, fixtures.left.path);
        const { flac, mp3 } = files;
        const file = flac ?? fixtures.left.path;
        server = await openPcmServer();
        const snapshot = async () => ({
            playback: await bridge.invoke("playback.getState", {}),
            queue: await bridge.invoke("queue.get", {}),
        });
        const before = await snapshot();
        await compareHttpFile(bridge, recorder, collector, server, flac, "PC-16", "FLAC");
        await compareHttpFile(bridge, recorder, collector, server, mp3, "PC-17", "MP3");
        await checkHttpProbes(bridge, recorder, collector, server, files);
        const after = await snapshot();
        recorder.assertCase(
            "PC-18 HTTP decoding preserves playback and the queue",
            before.playback.success && before.queue.success && isDeepStrictEqual(before, after),
            { before: before.playback, after: after.playback, queueUnchanged: isDeepStrictEqual(before.queue, after.queue) },
            { playback: "unchanged", queue: "unchanged" },
        );
        const range = await decode(bridge, collector, {
            path: server.track(file).path, start: 5, end: 7, sampleRate: 22050, mono: true,
        });
        const ready = range.events[0]?.payload;
        recorder.assertCase(
            "PC-19 HTTP range decoding clips, resamples and mixes down",
            isReady(range) && ready.sampleRate === 22050 && ready.channels === 1 && ready.resampled &&
                ready.start === 5 && within(ready.frames, 44100, 2) && within(ready.end, 7, 0.001) && !ready.truncated,
            { res: range.res, events: range.events, buffers: range.views.length },
            { start: 5, end: 7, sampleRate: 22050, channels: 1, frames: 44100 },
        );
        await checkHttpTiming(bridge, recorder, collector, server, file);
        await checkHttpFailures(bridge, recorder, collector, server, files, fixtures.long.path);
        for (const [id, mode] of [["PC-25", "no-range"], ["PC-26", "disconnect"]]) {
            const route = server.track(file, mode);
            const task = await decode(bridge, collector, { path: route.path });
            const failed = task.events.length === 1 && task.events[0].name === "audio:pcmFailed" && !task.views.length;
            recorder.assertCase(
                `${id} HTTP ${mode} reports the decoder's outcome`,
                task.res.status === "pending" && (mode !== "disconnect" || route.gets >= 2) && (isReady(task) || failed),
                { gets: route.gets, events: task.events, buffers: task.views.length },
                { terminal: "ready with a buffer, or failed without one" },
            );
        }
        await checkHttpCancellation(bridge, recorder, collector, server, file);
        await checkHttpPopupClose(bridge, recorder, collector, server, file);
        await checkHttpPopupReload(bridge, recorder, collector, server, file);
        await checkSdkProbe(bridge, recorder, server, files);
        const sub = server.track(file);
        const nonzero = await bridge.invoke("audio.decodePcm", { path: sub.path, cueIndex: 1 });
        const unknown = await bridge.invoke("audio.decodePcm", { path: `unknown-pcm://${runId}/track.flac` });
        recorder.assertCase(
            "PC-31 a nonzero remote subsong and an unrecognized scheme still fail synchronously without a read",
            nonzero.code === "NO_INFO" && unknown.code === "NO_INFO" && sub.gets === 0,
            { nonzero, unknown, gets: sub.gets },
            { code: "NO_INFO", gets: 0 },
        );
        await runReplayGainCases(bridge, recorder, collector, server, dir);
    } finally {
        server?.close();
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
}

function measureGain(reference, output, expectedDb, resampled) {
    if (!reference?.bits?.length || reference.bits.length !== output?.bits?.length) return null;
    const a = new Float32Array(Uint32Array.from(reference.bits).buffer);
    const b = new Float32Array(Uint32Array.from(output.bits).buffer);
    const db = 20 * Math.log10(output.rms / reference.rms);
    let errorDb = Math.abs(db - expectedDb);
    let samples = 0;
    for (let i = 0; i < a.length; ++i) {
        if (a[i] === 0 && b[i] === 0) continue;
        // Filter roundoff dominates ratios near zero crossings. For resampled audio, check
        // individual samples at or above the channel RMS and include every frame in the RMS ratio.
        if (resampled && Math.abs(a[i]) < reference.rms) continue;
        errorDb = Math.max(errorDb, Math.abs(20 * Math.log10(b[i] / a[i]) - expectedDb));
        samples++;
    }
    return { db, errorDb, samples };
}

function checkGain(recorder, name, raw, adjusted, expectedDb, { exact = false, sampleRate = SOURCE_RATE, mono = false } = {}) {
    const reference = raw.views[0]?.channels;
    const output = adjusted.views[0]?.channels;
    const channels = output?.map((channel, c) => measureGain(reference?.[c], channel, expectedDb, sampleRate !== SOURCE_RATE));
    const sameBits = exact && reference?.every((channel, c) => channel.bits?.length > 0 &&
        isDeepStrictEqual(channel.bits, output?.[c]?.bits));
    const valid = (task) => isReady(task) && task.views[0].header.sampleRate === sampleRate &&
        task.views[0].channels.length === (mono ? 1 : 2) && task.events[0].payload.resampled === (sampleRate !== SOURCE_RATE);
    recorder.assertCase(
        name,
        valid(raw) && valid(adjusted) && channels.every((c) => c?.samples > 0 && c.errorDb <= 0.001) && (!exact || sameBits),
        { channels, sameBits: exact ? sameBits : undefined, events: adjusted.events, reference: raw.events },
        { expectedDb, toleranceDb: 0.001, sampleRate, mono, sameBits: exact || undefined },
    );
}

async function runReplayGainCases(bridge, recorder, collector, server, dir) {
    const { bare, tagged, cue } = writeGainFixtures(dir);
    const invoke = async (method, params = {}) => {
        const result = await bridge.invoke(method, params);
        if (!result?.success) throw new Error(`${method}: ${JSON.stringify(result)}`);
        return result;
    };
    const mode = (sourceMode, processingMode = "gain") => invoke("replaygain.setMode", { sourceMode, processingMode });
    const order = async (index) => {
        const applied = await invoke("playback.setPlaybackOrder", { order: index });
        if (applied.order !== index) throw new Error(`Expected order ${index}, got ${applied.order}`);
    };
    const settings = await invoke("replaygain.getSettings");
    const original = await invoke("playback.getPlaybackOrder");
    if (original.order < 0 || original.order > 6) {
        throw blockedError("playback.setPlaybackOrder cannot restore a third-party order", original);
    }
    const trackDb = TRACK_DB + PREAMP.withRg;
    const albumDb = ALBUM_DB + PREAMP.withRg;
    const params = { path: tagged, end: 0.125 };
    const read = (options) => decode(bridge, collector, { ...params, ...options }, { sampleBits: true });
    const compare = async (name, expectedDb, options = {}) => {
        const raw = await read(options);
        const adjusted = await read({ ...options, replayGain: true });
        checkGain(recorder, name, raw, adjusted, expectedDb, options);
    };
    try {
        await invoke("replaygain.setPreamp", PREAMP);
        await mode("track");
        const raw = await read({});
        const off = await read({ replayGain: false });
        checkGain(recorder, "PC-52 omitted replayGain and false return identical sample bytes", raw, off, 0, { exact: true });
        await compare("PC-53 track gain plus preamp can exceed full scale without peak protection", trackDb);
        await mode("album");
        await compare("PC-54 album gain plus preamp", albumDb);
        await mode("auto");
        const orders = [
            ["default", albumDb], ["repeat-playlist", albumDb], ["repeat-track", trackDb], ["random", trackDb],
            ["shuffle-tracks", trackDb], ["shuffle-albums", albumDb], ["shuffle-folders", albumDb],
        ];
        for (const [index, [name, expectedDb]] of orders.entries()) {
            await order(index);
            await compare(`PC-${55 + index} automatic gain for ${name}`, expectedDb);
        }
        await mode("track", "none");
        await compare("PC-62 disabling processing bypasses both gain and preamp", 0);
        await mode("none");
        await compare("PC-62a disabling the gain source ignores tags but keeps the untagged preamp", PREAMP.withoutRg);
        await mode("track");
        await compare("PC-63 an untagged WAV uses only the untagged preamp", PREAMP.withoutRg, { path: bare });
        await mode("track", "gain_and_peak");
        await compare("PC-64 positive gain is limited by the track peak", Math.min(trackDb, -20 * Math.log10(TRACK_PEAK)));
        await mode("album");
        await compare("PC-65 resampling and mono mixdown preserve gain", albumDb, { sampleRate: 32000, mono: true });
        await mode("track");
        const path = `${cue}|subsong:1`;
        await compare("PC-66 a CUE path uses its subsong's gain", -3.25 + PREAMP.withRg, { path });
        await compare("PC-67 cueIndex overrides the path for both audio and tags", 2.75 + PREAMP.withRg, { path, cueIndex: 2 });

        // Hold the first information read open while the order and settings change. The same
        // URL must queue a second job. The three local album requests have equal scales but
        // different orders or source modes. Only the omitted and disabled requests can merge.
        await mode("auto");
        await order(3);
        const route = server.track(tagged, "slow");
        const remote = { ...params, path: route.path, replayGain: true };
        const first = await startDecode(bridge, remote);
        const reading = await waitForDelayedGet(route);
        await order(0);
        const second = await startDecode(bridge, remote);
        const local = { ...params, replayGain: true };
        const automatic = await startDecode(bridge, local);
        await order(1);
        const repeating = await startDecode(bridge, local);
        await mode("album");
        const explicit = await startDecode(bridge, local);
        const beforeRaw = (await debugState(bridge)).decode;
        const omitted = await startDecode(bridge, params);
        await invoke("replaygain.setPreamp", { withRg: 3, withoutRg: 2 });
        const disabled = await startDecode(bridge, { ...params, replayGain: false });
        const pending = (await debugState(bridge)).decode;
        const waiting = route.waiting;
        const finish = (request) => finishDecode(bridge, collector, request, { sampleBits: true });
        checkGain(recorder, "PC-68 HTTP tags use the order and preamp at submission", raw, await finish(first), trackDb);
        checkGain(recorder, "PC-69 a second HTTP request keeps its own album settings", raw, await finish(second), albumDb);
        checkGain(recorder, "PC-70 queued automatic album gain", raw, await finish(automatic), albumDb);
        checkGain(recorder, "PC-70a repeating the playlist also selects album gain", raw, await finish(repeating), albumDb);
        checkGain(recorder, "PC-71 queued explicit album gain", raw, await finish(explicit), albumDb);
        checkGain(recorder, "PC-72 changing preamps leaves raw requests unchanged", await finish(omitted), await finish(disabled), 0);
        recorder.assertCase(
            "PC-73 only requests with matching gain settings share a decode",
            reading && waiting && beforeRaw.queued === 4 && pending.active === 1 &&
                pending.queued === 5 && pending.openBufferBytes === 0,
            { reading, waiting, beforeRaw, pending },
            { queuedBeforeRaw: 4, active: 1, queued: 5, openBufferBytes: 0 },
        );
    } finally {
        await Promise.allSettled([
            mode(settings.sourceMode, settings.processingMode),
            invoke("replaygain.setPreamp", { withRg: settings.preampWithRg, withoutRg: settings.preampWithoutRg }),
            order(original.order),
        ]);
        const restored = await invoke("replaygain.getSettings");
        const current = await invoke("playback.getPlaybackOrder");
        recorder.assertCase(
            "PC-74 the suite restores both ReplayGain settings and playback order",
            isDeepStrictEqual(settings, restored) && original.order === current.order,
            { settings: restored, order: current.order },
            { settings, order: original.order },
        );
    }
}

// ---------------------------------------------------------------------------
// Entry

const recorder = createRecorder();
let client;
let bridge;
let blocked = false;
let fatalError;
let targets;
const entry = {};

try {
    const connection = await connectBridgePage();
    client = connection.client;
    targets = connection.candidates;
    console.log(`Target: ${connection.page.title} ${connection.page.url}`);
    bridge = createBridge(client.Runtime, { invokeTimeoutMs });
    await requireResponsiveBridge(bridge, { probeId: "audio-pcm" });

    const fixtures = ensureFixtures();
    entry.fixtures = Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, { path: v.path, reused: v.reused }]));
    const state = await runDebugStateCases(bridge, recorder);
    if (!state?.runtime?.environment12 || !state.runtime.webview17) {
        throw blockedError("this WebView2 runtime cannot share buffers with pages", { runtime: state?.runtime });
    }
    const idle = await waitIdle(bridge, 5000);
    if (idle?.decode?.active !== 0 || idle.decode.queued !== 0) {
        throw blockedError("another caller is decoding; the queue cases need an idle host", { decode: idle?.decode });
    }

    await installBufferStore(bridge);
    const collector = await createEventCollector(bridge, EVENTS, { collectorId: `pcm-${runId}` });
    try {
        await runDecodeCases(bridge, recorder, collector, fixtures);
        await runRefusalCases(bridge, recorder, fixtures);
        await runCancelCases(bridge, recorder, collector, fixtures);
        await runQueueCases(bridge, recorder, collector, fixtures);
        await runCrossPageCases(bridge, recorder, collector, fixtures);
        await runShortBlockCases(bridge, recorder, collector);
        await runHttpCases(bridge, recorder, collector, fixtures);
    } finally {
        await collector.stop();
    }
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
    console.error(`${blocked ? "BLOCKED" : "ERROR"}: ${error?.message || error}`);
} finally {
    if (bridge) {
        // Releases what a failed case left of this run's buffers; other callers' are only dropped from the store.
        await bridge
            .evaluateValue(
                `(() => {
                    const store = window[${JSON.stringify(storeKey)}];
                    if (!store) return 0;
                    const mine = store.entries.filter((entry) => store.claimed.has(entry.taskId));
                    for (const entry of mine) { try { window.chrome.webview.releaseBuffer(entry.buffer); } catch {} }
                    store.entries = [];
                    store.claimed.clear();
                    return mine.length;
                })()`,
                false,
                3000,
            )
            .catch(() => undefined);
    }
    await closeClient(client);
}

process.exit(
    report({
        recorder,
        blocked,
        fatalError,
        extra: {
            targetPort: resolvePort(),
            invokeTimeoutMs,
            entryState: entry,
            targets,
        },
    }),
);
