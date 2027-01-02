/**
 * 在专用实例上运行，需设置 FB2K_E2E_AUDIO_PCM_PLAYBACK=1。每声道的值都由曲目编号和帧号
 * 确定。单独在空白弹窗读取 DSP 后的环形缓冲，提交页面重载时不影响取样。
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import CDP from "chrome-remote-interface";
import { openPcmServer } from "./lib/pcm-server.mjs";
import {
    blockedError, closeClient, connectBridgePage, createBridge, createRecorder,
    report, requireResponsiveBridge, resolvePort,
} from "./lib/e2e-harness.mjs";

const rate = 48000;
const seconds = 6;
const runId = Date.now().toString(36);
const key = "__e2eSplice_" + runId;
const recorder = createRecorder();
const started = Date.now();
const nullDevice = "{5243F9AD-C84F-4723-8194-0788FC021BCC}";
const crossfade = "{AD158637-3B75-4749-A285-50362DCAF461}";
const equalizer = "{82AEF845-DCC3-4DA5-9D80-E9A972B2140D}";
const name = "WebView2 UI transitions";
const root = resolve(process.env.FB2K_E2E_PCM_FIXTURE_DIR || tmpdir());
const profile = process.env.FB2K_LIVE_DIR && join(process.env.FB2K_LIVE_DIR, "profile", "config.fb2k-dsp");

// 编号可由 Float32 精确表示。右声道的短周期还可检出交错次序错误。
function sample(track, frame, channel) {
    if (!track) return 0;
    return channel ? (((frame * 773 + track * 12439) & 65535) - 32768) / 262144
        : (track * 1048576 + frame + 1) / 33554432;
}

function wav(labels, hz = rate, channels = 2) {
    const frames = labels.length * seconds * hz;
    const data = Buffer.alloc(44 + channels * 4 * frames);
    data.write("RIFF");
    data.writeUInt32LE(data.length - 8, 4);
    data.write("WAVEfmt ", 8);
    data.writeUInt32LE(16, 16);
    data.writeUInt16LE(3, 20);
    data.writeUInt16LE(channels, 22);
    data.writeUInt32LE(hz, 24);
    data.writeUInt32LE(4 * channels * hz, 28);
    data.writeUInt16LE(4 * channels, 32);
    data.writeUInt16LE(32, 34);
    data.write("data", 36);
    data.writeUInt32LE(4 * channels * frames, 40);
    for (let i = 0; i < frames; ++i) {
        const track = labels[Math.floor(i / (seconds * hz))], frame = i % (seconds * hz);
        for (let c = 0; c < channels; ++c) data.writeFloatLE(sample(track, frame, c), 44 + 4 * (i * channels + c));
    }
    return data;
}

// 30 秒双声道连同余量约 45 MiB，两种位宽都能排队。整段解码另测超限
const queuedDecode = () => ({ path: join(dir, "resample.wav"), sampleRate: 192000, end: 30 });

function makeFixtures(dir) {
    for (const [file, track] of Object.entries({ a: 1, b: 2, c: 3, silent: 0, missing: 2, change: 2 })) {
        writeFileSync(join(dir, file + ".wav"), wav([track]));
    }
    writeFileSync(join(dir, "other-rate.wav"), wav([2], 44100));
    writeFileSync(join(dir, "mono.wav"), wav([2], rate, 1));
    writeFileSync(join(dir, "resample.wav"), wav(Array(30).fill(1), 8000));
    writeFileSync(join(dir, "long.wav"), wav(Array(16).fill(1)));
    writeFileSync(join(dir, "disc.wav"), wav([1, 2, 3]));
    writeFileSync(join(dir, "disc.cue"), [
        'FILE "disc.wav" WAVE',
        '  TRACK 01 AUDIO', '    TITLE "Alpha"', '    INDEX 01 00:00:00',
        '  TRACK 02 AUDIO', '    TITLE "Beta"', '    INDEX 01 00:06:00',
        '  TRACK 03 AUDIO', '    TITLE "Gamma"', '    INDEX 01 00:12:00', "",
    ].join("\r\n"));
}

async function until(read, label, ms = 7000) {
    const end = Date.now() + ms;
    do {
        const result = await read();
        if (result) return result;
        await delay(15);
    } while (Date.now() < end);
    throw new Error("等待超时 " + (typeof label === "function" ? await label() : label));
}

function ok(result, method) {
    assert.equal(result?.success, true, method + " " + JSON.stringify(result));
    return result;
}

function refused(reply, reason, code) {
    assert.equal(reply?.success, false, JSON.stringify(reply));
    assert.equal(reply.details?.reason, reason, JSON.stringify(reply));
    assert.equal(reply.code, code, JSON.stringify(reply));
    assert.ok(reply.error?.length);
    return { reason, code, message: reply.error };
}

async function test(label, run) {
    try {
        const details = await run();
        recorder.addCase(label, true, details ?? {}, "所有断言通过");
    } catch (error) {
        recorder.addCase(label, false, String(error.stack || error), "所有断言通过");
        throw error;
    }
}

// 只释放本次申请的缓冲。投递既可能早于响应，也可能晚于响应。
function installUploadStore(key, sample) {
    if (window[key]) return;
    const store = window[key] = { buffers: new Map(), events: [], changes: 0 };
    const receive = event => {
        if (event.additionalData?.purpose === "audio.beginSplice") {
            store.buffers.set(event.additionalData.id, event.getBuffer());
        } else if (store.pcm && event.additionalData?.purpose === "audio.decodePcm") {
            const buffer = event.getBuffer();
            try {
                const h = new Uint32Array(buffer, 0, 16);
                const channel = c => new Float32Array(buffer, 64 + 4 * c * h[6], h[8]).slice();
                store.pcm.set(event.additionalData.taskId, { hz: h[4], frames: h[8], left: channel(0), right: channel(1) });
            } finally {
                chrome.webview.releaseBuffer(buffer);
            }
        }
    };
    const observe = state => store.events.push(state);
    const chain = () => ++store.changes;
    chrome.webview.addEventListener("sharedbufferreceived", receive);
    fb2k.on("audio:spliceStateChanged", observe);
    fb2k.on("audio:dspPresetChanged", chain);
    store.dispose = () => {
        if (store.held) chrome.webview.releaseBuffer(store.held);
        fb2k.off("audio:spliceStateChanged", observe);
        fb2k.off("audio:dspPresetChanged", chain);
        chrome.webview.removeEventListener("sharedbufferreceived", receive);
        delete window[key];
    };
    store.fill = (id, frames, label, hold) => {
        const buffer = store.buffers.get(id);
        if (!buffer) return false;
        store.buffers.delete(id);
        try {
            const data = new Float32Array(buffer);
            if (data.length !== frames * 2 || !Number.isNaN(data[0]) || !Number.isNaN(data.at(-1))) {
                throw new Error("上传缓冲长度或初值不正确");
            }
            if (label === "decoded") {
                // 片段两端直接取自同一次本地解码，换用 HTTP 地址后仍提交完全相同的样本
                const { a, b } = store;
                const half = frames / 2;
                for (let i = 0; i < frames; ++i) {
                    const track = i < half ? a : b;
                    const index = i < half ? i : b.frames - frames + i;
                    data[2 * i] = track.left[index];
                    data[2 * i + 1] = track.right[index];
                }
            } else if (label === 0) data.fill(0);
            else if (label > 0) {
                for (let i = 0; i < frames; ++i) {
                    data[2 * i] = sample(label, i, 0);
                    data[2 * i + 1] = sample(label, i, 1);
                }
            }
            if (hold) store.held = buffer;
            return true;
        } finally {
            if (store.held !== buffer) chrome.webview.releaseBuffer(buffer);
        }
    };
    store.overwrite = () => {
        new Float32Array(store.held).fill(NaN);
        chrome.webview.releaseBuffer(store.held);
        store.held = null;
    };
}

// 每次采集短于环形缓冲的容量。读取前后两次序号须相同且为偶数，确保样本来自同一次写入。
function installCapture(key, sample, hz) {
    const store = window[key] = { sample };
    chrome.webview.addEventListener("sharedbufferreceived", event => {
        const meta = event.additionalData;
        if (meta?.purpose !== "audio.subscribeStream" || meta.subscriptionId !== store.id) return;
        if (store.buffer) {
            // 核心可能用另一种格式输出无法打开的曲目，须在换缓冲前保存上一段的末尾
            if (store.beforeChange) store.beforeChange();
            chrome.webview.releaseBuffer(store.buffer);
        }
        store.buffer = event.getBuffer();
        store.header = new Uint32Array(store.buffer, 0, 16);
    });
    store.compare = (parts, maxMissing, afterSeek) => {
        if (!store.header) return null;
        const h = store.header, before = Atomics.load(h, 7);
        if (before & 1) return null;
        const frames = h[8], capacity = h[6];
        if (h[4] !== hz || h[5] !== 2 || frames > capacity) throw new Error("采集格式不符或环形缓冲已覆盖");
        const need = parts.reduce((sum, part) => sum + part.frames, 0);
        if (frames + maxMissing < need) return null;
        const data = new Float32Array(store.buffer, 64);
        const seam = Math.round(.006 * hz);
        // 回跳前的尾帧数不固定，按夹具中的帧号找回跳后的起点
        let begin = 0;
        if (afterSeek) {
            const marker = sample(parts[0].label, parts[0].start, 0);
            begin = frames - 1;
            while (begin >= 0 && data[2 * begin] !== marker) --begin;
            if (begin < 0 || frames - begin < need) return null;
        }
        let offset = begin, first;
        for (const part of parts) {
            for (let i = 0; i < part.frames && offset + i < frames; ++i) {
                for (let ch = 0; ch < 2; ++ch) {
                    const scale = part.gainDb ? 10 ** (part.gainDb / 20) : 1;
                    let expected = sample(part.label, (part.start || 0) + i, ch) * (part.mix ? 1 : scale);
                    if (part.mix) {
                        const { a, b, leave, enter, total } = part.mix;
                        if (i < seam) {
                            const x = i / (seam - 1);
                            expected = Math.fround(expected * x + sample(a, leave + i, ch) * scale * (1 - x));
                        } else if (i >= total - seam) {
                            const x = 1 - (i - total + seam) / (seam - 1);
                            expected = Math.fround(expected * x + sample(b, enter - total + i, ch) * scale * (1 - x));
                        }
                    }
                    if (part.fade) expected = Math.fround(expected * Math.fround((part.frames - 1 - i) / (part.frames - 1)));
                    const actual = data[2 * (offset + i) + ch];
                    // 增益系数可能在核心和 JavaScript 中以不同精度计算。无增益时要求完全相等。
                    const differs = part.gainDb ? !(Math.abs(actual - expected) <= 1e-7) : actual !== expected;
                    if (differs && !first) first = { frame: offset + i, ch, actual, expected };
                }
            }
            offset += part.frames;
        }
        if (Atomics.load(h, 7) !== before) return null;
        return { checked: Math.min(need, frames - begin), captured: frames, expected: need, first, firstSample: data[2 * begin] };
    };
    store.checkReturn = (rate, leave, frames, start) => {
        if (!store.header) return null;
        const h = store.header, before = Atomics.load(h, 7);
        const checked = frames + rate / 10;
        if (before & 1 || h[8] < leave + checked) return null;
        if (h[4] !== rate || h[5] !== 2 || h[8] > h[6]) throw new Error("接回格式不符或已覆盖");
        const data = new Float32Array(store.buffer, 64);
        const seam = start[0].length;
        let first, starts = 0;
        for (let frame = 0; frame < checked; ++frame) {
            const offset = 2 * (leave + frame);
            if (data[offset] === sample(2, seam, 0) && data[offset + 1] === sample(2, seam, 1)) ++starts;
            for (let ch = 0; ch < 2; ++ch) {
                let expected = sample(2, frame, ch);
                if (frame < seam) {
                    const gain = frame / (seam - 1);
                    expected = Math.fround(expected * gain + start[ch][frame] * (1 - gain));
                }
                const actual = data[offset + ch];
                if (actual !== expected && !first) first = { frame, ch, actual, expected };
            }
        }
        if (before !== Atomics.load(h, 7)) return null;
        return { checked, starts, first, resumeFrame: leave + frames };
    };
    store.compareTake = (frames, local) => {
        if (!store.header) return null;
        const h = store.header, before = Atomics.load(h, 7);
        if (before & 1 || h[8] < frames) return null;
        if (h[4] !== hz || h[5] !== 2 || h[8] > h[6]) throw new Error("采集格式不符或已覆盖");
        const data = new Uint32Array(store.buffer, 64, frames * 2).slice();
        if (before !== Atomics.load(h, 7)) return null;
        if (local) {
            store.local = data;
        } else {
            if (data.length !== store.local.length) throw new Error("两次采集长度不符");
            const i = data.findIndex((bits, i) => bits !== store.local[i]);
            if (i !== -1) return { frame: Math.floor(i / 2), channel: i % 2, local: store.local[i], online: data[i] };
            store.local = null;
        }
        return { checked: frames };
    };
    store.release = () => {
        store.beforeChange = null;
        if (store.buffer) chrome.webview.releaseBuffer(store.buffer);
        store.buffer = store.header = store.id = null;
    };
}

let client, bridge, popup, popupId, capture, dir, list, entry, streamId, activeId, rows;
const raw = (method, params = {}) => bridge.invoke(method, params);
const invoke = async (method, params = {}) => ok(await raw(method, params), method);
const page = (body, target = bridge) => target.evaluateValue(
    '(async () => { const s = window[' + JSON.stringify(key) + ']; ' + body + ' })()');
const install = (target, fn) => target.evaluateValue(
    '(' + fn.toString() + ')(' + JSON.stringify(key) + ', ' + sample.toString() + ', ' + rate + ')');
const resources = async () => (await invoke("audio.getPcmDebugState")).splice;
const state = async (id) => (await invoke("audio.getSpliceState", id ? { id } : {})).splice;
const cancel = async id => invoke("audio.cancelSplice", { id });
const queue = async () => (await invoke("queue.get")).items;
const chain = async () => (await invoke("dsp.getChain")).dsps;
const stop = async () => {
    await invoke("playback.stop");
    await until(async () => (await invoke("playback.getState")).state === "stopped", "停止");
    await until(async () => !(await resources()).inChain, "移除过渡 DSP");
};

async function openCapture() {
    const popupInfo = await invoke("window.createPopup", {
        title: "PCM " + runId, width: 240, height: 180, behavior: { noActivate: true },
    });
    popupId = popupInfo.windowId;
    const target = await until(async () => (await CDP.List({ port: resolvePort() })).find(
        t => t.type === "page" && new URL(t.url).searchParams.get("windowId") === popupId), "采集窗口");
    popup = await CDP({ port: resolvePort(), target });
    capture = createBridge(popup.Runtime);
    await until(async () => (await capture.invokeRaw("window.getCurrentWindowId", {}, 800))?.value?.windowId === popupId, "弹窗桥接");
    await test("同源的另一个窗口不能提交或取消上传", async () => {
        assert.equal(await capture.evaluateValue("location.origin", false), await bridge.evaluateValue("location.origin", false));
        const id = await upload();
        const params = { id, from: { path: join(dir, "a.wav"), leaveAt: 2 }, to: { path: join(dir, "b.wav"), enterAt: 1.5 } };
        refused(await capture.invoke("audio.commitSplice", params), "invalid-params", "NOT_OWNER");
        refused(await capture.invoke("audio.cancelSplice", { id }), "invalid-params", "NOT_OWNER");
        assert.equal((await cancel(id)).cancelled, true);
    });
    await popup.Page.navigate({ url: "about:blank" });
    await until(async () => {
        try {
            return await capture.evaluateValue("location.href === 'about:blank' && !!window.fb2k", false);
        } catch { return false; }
    }, "空白页");
    await install(capture, installCapture);
}

async function startCapture() {
    streamId = key + "_" + Date.now();
    await page("s.id = " + JSON.stringify(streamId), capture);
    ok(await capture.invoke("audio.subscribeStream", { subscriptionId: streamId, interval: .02, bufferSeconds: 10 }), "订阅");
}

async function endCapture() {
    if (!streamId) return;
    ok(await capture.invoke("audio.unsubscribeStream", { subscriptionId: streamId }), "取消订阅");
    await page("s.release()", capture);
    streamId = undefined;
}

async function compare(parts, maxMissing = 0, afterSeek = false) {
    const summary = await until(() => page(`return s.compare(${JSON.stringify(parts)}, ${maxMissing}, ${afterSeek})`, capture), async () => {
        const expected = parts.reduce((sum, part) => sum + part.frames, 0);
        const captured = await page("return s.header?.[8] ?? 0", capture);
        const { stream } = await invoke("audio.getPcmDebugState");
        const written = stream.subscriptions.find(s => s.subscriptionId === streamId)?.writeFrames;
        return `采集预期 ${expected} 帧，实际 ${captured} 帧，宿主写入 ${written ?? "未知"} 帧`;
    }, 5000);
    assert.equal(summary.first, undefined, JSON.stringify(summary));
    if (!parts[0].gainDb) assert.equal(summary.firstSample, sample(parts[0].label, parts[0].start || 0, 0));
    await endCapture();
    return summary;
}

async function setup() {
    if (process.env.FB2K_E2E_AUDIO_PCM_PLAYBACK !== "1") throw blockedError("请在专用实例设置 FB2K_E2E_AUDIO_PCM_PLAYBACK=1");
    ({ client } = await connectBridgePage());
    bridge = createBridge(client.Runtime, { invokeTimeoutMs: 10000 });
    await requireResponsiveBridge(bridge, { probeId: runId });
    const original = {
        output: await invoke("config.getOutputConfig"),
        volume: await invoke("playback.getVolume"),
        order: await invoke("playback.getPlaybackOrder"),
        follow: await invoke("config.getPlaybackFollowCursor"),
        after: await invoke("playback.getStopAfterCurrent"),
        active: await invoke("playlist.getActive"),
        lists: (await invoke("playlist.getAll")).playlists.map(p => p.guid),
        queue: await queue(), chain: await chain(), gain: await invoke("replaygain.getSettings"),
        bytes: profile && existsSync(profile) ? readFileSync(profile) : null,
    };
    if ((await invoke("playback.getState")).state !== "stopped" || original.queue.length || original.chain.length ||
        original.order.order < 0 || original.order.order > 6 || (await invoke("jitSession.discover")).session) {
        throw blockedError("需要已停止、队列与 DSP 链为空、无 JIT 会话且播放顺序可恢复的实例");
    }
    if ((await resources()).uploads || await state()) throw blockedError("已有上传或过渡");
    const output = (await invoke("config.getOutputDevices")).devices.find(d => d.deviceId.toUpperCase() === nullDevice);
    if (!output) throw blockedError("未找到无输出设备");
    entry = original;
    if (original.output.deviceId !== output.deviceId || original.output.outputId !== output.outputId) {
        await invoke("config.setOutputDevice", { deviceId: output.deviceId, outputId: output.outputId });
    }
    await invoke("playback.setVolume", { volume: 0 });
    await invoke("config.setOutputBuffer", { milliseconds: 500 });
    await invoke("playback.setPlaybackOrder", { order: 0 });
    await invoke("config.setPlaybackFollowCursor", { enabled: false });
    await invoke("playback.setStopAfterCurrent", { enabled: false });
    await invoke("replaygain.setMode", { sourceMode: "none", processingMode: "none" });
    mkdirSync(root, { recursive: true });
    dir = mkdtempSync(join(root, "splice-"));
    makeFixtures(dir);
    list = await invoke("playlist.create", { name: "PCM " + runId });
    await invoke("playlist.setActive", { playlistGuid: list.guid });
    await install(bridge, installUploadStore);
    await openCapture();
}

async function checkOutput() {
    assert.equal((await invoke("config.getOutputConfig")).deviceId.toUpperCase(), nullDevice);
    assert.equal((await invoke("playback.getVolume")).volume, 0);
}

async function select(files = ["a.wav", "b.wav", "c.wav"]) {
    await stop();
    await invoke("playback.setStopAfterCurrent", { enabled: false });
    await invoke("queue.clear");
    await invoke("playlist.clear", { playlistGuid: list.guid });
    const paths = files.map(file => file.startsWith("http://") ? file : join(dir, file));
    await invoke("playlist.addPathsSequential", { playlistGuid: list.guid, paths });
    const expected = files[0] === "disc.cue" ? 3 : files.length;
    rows = await until(async () => {
        const tracks = (await invoke("playlist.getTracks", { playlistGuid: list.guid, count: 10 })).tracks;
        return tracks.length === expected && tracks;
    }, "临时歌单");
    assert.ok(rows.every(t => t.absolutePath?.startsWith(dir + "\\") || t.path.startsWith("http://")), JSON.stringify(rows.map(t => t.path)));
}

async function play(index = 0) {
    await checkOutput();
    await invoke("playlist.playTrack", { playlistGuid: list.guid, index });
    await until(async () => {
        const now = await invoke("playback.getPosition");
        return now.path === rows[index].path && now.duration > 0 && (await invoke("playback.getState")).canSeek;
    }, "播放夹具");
}

async function upload({ frames = rate * 2, sampleRate = rate, label = 9, hold = false } = {}) {
    const { id } = await invoke("audio.beginSplice", { frames, channels: 2, sampleRate });
    activeId = id;
    await until(() => page("return s.fill(" + JSON.stringify(id) + "," + frames + "," + JSON.stringify(label) + "," + hold + ")"), "可写缓冲");
    return id;
}

function timing(i = 0, leaveAt = 2, enterAt = 1.5) {
    return { from: { path: rows[i].handle, leaveAt }, to: { path: rows[i + 1].handle, enterAt } };
}

async function submit(options = timing(), clip) {
    const id = await upload(clip);
    const result = await invoke("audio.commitSplice", { id, ...options });
    assert.equal(result.splice.id, id);
    assert.equal(result.splice.state, "pending");
    return id;
}

async function waitState(id, wanted, reason) {
    let last;
    await until(async () => {
        last = await state(id);
        if (last?.state === wanted) return true;
        if (["aborted", "finished"].includes(last?.state)) throw new Error(wanted + " " + JSON.stringify(last));
        return false;
    }, "过渡 " + id + " " + wanted, 10000);
    if (reason) {
        assert.equal(last.reason, reason, JSON.stringify(last));
        assert.ok(last.message?.length);
    }
    return last;
}

const original = (label, start, duration) => ({ label, start: Math.round(start * rate), frames: Math.round(duration * rate) });
const mix = (a, leave, label = 9, frames = rate * 2) => ({
    label, frames, mix: { a, b: a + 1, leave: Math.round(leave * rate), enter: rate * 1.5, total: rate * 2 },
});

async function noLeaks() {
    await until(async () => {
        const r = await resources();
        return !r.plans && !r.uploads && !r.readers;
    }, "计划、缓冲与读者归零");
}

async function verifyStopped() {
    await stop();
    await noLeaks();
    assert.deepEqual(await chain(), entry.chain);
    if (entry.bytes) assert.deepEqual(readFileSync(profile), entry.bytes);
}

async function withJitSession(tag, run) {
    const request = key + "-" + tag;
    const session = await invoke("jitSession.create", { requestId: request + "-create" });
    try {
        return await run();
    } finally {
        await invoke("jitSession.release", {
            sessionId: session.sessionId, controlToken: session.controlToken,
            expectedRevision: session.revision, requestId: request + "-release",
        });
    }
}

async function transitions() {
    await select();
    // 先完成一次没有过渡的播放，消耗可能由上一次运行留下的提前插入标志
    await play();
    await stop();
    await test("过渡 DSP 已注册，但不在可选列表中", async () => {
        const registered = (await invoke("discovery.getDspEntries")).entries.find(d => d.name === name);
        assert.ok(registered);
        const { dsps, count } = await invoke("dsp.getAvailable");
        assert.equal(count, dsps.length);
        assert.ok(dsps.some(d => d.guid === crossfade));
        assert.ok(!dsps.some(d => d.guid === registered.guid));
        return { registered, count };
    });
    await test("A→B→C 只插入一次 DSP，两个接缝与接回后的双声道样本逐帧一致", async () => {
        await page("s.changes = 0");
        await startCapture();
        await play();
        assert.equal((await resources()).inChain, false);
        const first = await submit(timing(), { hold: true });
        await page("s.overwrite()");
        const startB = await until(async () => {
            const pos = await invoke("playback.getPosition");
            return pos.path === rows[1].path && pos;
        }, "界面切到 B");
        // 片段切换到 B 时，B 的前半秒已经播过
        assert.ok(startB.position >= .5, JSON.stringify(startB));
        const done = await waitState(first, "finished");
        const atFinish = await page("return s.header[8]", capture);
        assert.ok(atFinish >= 4 * rate, `接回时应已采集 ${4 * rate} 帧，实际 ${atFinish} 帧`);
        assert.equal(done.warnings.length, 2);
        const second = await submit(timing(1, 3.75), { label: 10 });
        await waitState(second, "finished");
        const summary = await compare([
            original(1, 0, 2), mix(1, 2), original(2, 1.5, 2.25), mix(2, 3.75, 10), original(3, 1.5, .25),
        ]);
        assert.equal(await page("return s.changes"), 1);
        const active = await chain();
        assert.equal(active.length, 1);
        assert.equal(active[0].name, name);
        for (const id of [first, second]) {
            const events = await page("return s.events.filter(e => e.id === " + JSON.stringify(id) + ").map(e => e.state)");
            assert.deepEqual(events, ["pending", "playing", "finished"]);
        }
        await verifyStopped();
        return { ...summary, insertions: 1, firstPositionB: startB.position, atFinish };
    });
    await test("第二次播放提前插入，首块从第 0 帧起，未使用过渡的播放清除标志", async () => {
        await startCapture();
        await play();
        assert.equal((await resources()).inChain, true);
        const result = await compare([original(1, 0, .4)]);
        await verifyStopped();
        await play();
        assert.equal((await resources()).inChain, false);
        await stop();
        return result;
    });
    await test("过渡后切歌仍算同一次播放，停止后再播仍提前插入", async () => {
        await play();
        await waitState(await submit(), "finished");
        await play(2);
        assert.equal((await resources()).inChain, true);
        await stop();
        await play();
        assert.equal((await resources()).inChain, true);
        await verifyStopped();
    });
    await test("CUE 共用路径时按子曲目编号接回，普通路径不能替代句柄", async () => {
        await select(["disc.cue"]);
        assert.equal(rows[0].path, rows[1].path);
        assert.notEqual(rows[0].handle, rows[1].handle);
        await startCapture();
        await play();
        const invalid = timing();
        invalid.to.path = rows[1].path;
        refused(await raw("audio.commitSplice", { id: await upload(), ...invalid }), "next-mismatch", "STALE_TARGET");
        const id = await submit();
        await waitState(id, "finished");
        const result = await compare([original(1, 0, 2), mix(1, 2), original(2, 1.5, .25)]);
        await verifyStopped();
        return result;
    });
    await test("采样率 48 → 44.1 → 48 kHz 连续过渡两次，片段沿用前一首的采样率，接回后逐帧等于原声", async () => {
        await select(["a.wav", "other-rate.wav", "c.wav"]);
        await page(`
            s.takes = [];
            s.take = () => ({ hz: s.header[4], data: new Float32Array(s.buffer, 64, 2 * s.header[8]).slice() });
            s.beforeChange = () => s.takes.push(s.take());
        `, capture);
        await startCapture();
        await play();
        const first = await submit({ ...timing(0, 2, .75), allowRateChange: true }, { frames: rate });
        const startB = await until(async () => {
            const pos = await invoke("playback.getPosition");
            return pos.path === rows[1].path && pos;
        }, "界面切到 B");
        assert.ok(startB.position >= .25 && startB.position < .55, JSON.stringify(startB));
        await waitState(first, "finished");
        const back = await invoke("playback.getPosition");
        assert.ok(back.position >= .75 && back.position < 1.15, JSON.stringify(back));
        const second = await submit({ ...timing(1, 3, .75), allowRateChange: true }, { frames: 44100, sampleRate: 44100, label: 10 });
        await waitState(second, "finished");
        await until(() => page(`return s.header?.[4] === ${rate} && s.takes.length === 2 && s.header[8] >= ${rate / 4}`, capture), "采集到 C");
        // 片段末尾 6 毫秒与转换过采样率的原声渐变，左声道是斜坡，转换前后都按时间线性变化
        const checked = await page(`
            const takes = [...s.takes, s.take()], results = [];
            const plan = ${JSON.stringify([
                { hz: rate, parts: [[1, 0, rate * 2], [9, 0, rate, { a: 1, leave: rate * 2, b: 2, enter: 33075, next: 44100 }]] },
                { hz: 44100, parts: [[2, 33075, 99225], [10, 0, 44100, { a: 2, leave: 132300, b: 3, enter: rate * .75, next: rate }]] },
                { hz: rate, parts: [[3, rate * .75, rate / 4]] },
            ])};
            for (const [i, { hz, parts }] of plan.entries()) {
                const take = takes[i], need = parts.reduce((sum, part) => sum + part[2], 0), seam = Math.round(.006 * hz);
                const out = { hz: take.hz, frames: take.data.length / 2, need, worst: 0 };
                let offset = 0;
                for (const [label, start, frames, mix] of parts) {
                    for (let f = 0; f < frames; ++f) for (let ch = 0; ch < 2; ++ch) {
                        const actual = take.data[2 * (offset + f) + ch];
                        let expected = sample(label, start + f, ch);
                        if (mix && f < seam) {
                            const x = f / (seam - 1);
                            expected = Math.fround(expected * x + sample(mix.a, mix.leave + f, ch) * (1 - x));
                        } else if (mix && f >= frames - seam) {
                            if (ch) continue;
                            const x = 1 - (f - frames + seam) / (seam - 1);
                            expected = expected * x + sample(mix.b, mix.enter - (frames - f) * mix.next / hz, ch) * (1 - x);
                            out.worst = Math.max(out.worst, Math.abs(actual - expected));
                            continue;
                        }
                        if (actual !== expected) out.first ??= { label, f, ch, actual, expected };
                    }
                    offset += frames;
                }
                results.push(out);
            }
            return results;
        `.replaceAll("sample(", "s.sample("), capture);
        for (const [i, take] of checked.entries()) {
            assert.equal(take.first, undefined, JSON.stringify(checked));
            assert.ok(take.worst < 1e-5, JSON.stringify(checked));
            if (i < 2) assert.equal(take.frames, take.need, JSON.stringify(checked));
        }
        await endCapture();
        await verifyStopped();
        return { positions: [startB.position, back.position], checked };
    });
}

async function rejections() {
    await test("invalid-params 覆盖生成解析、缓冲上限、未写样本与两端时间范围", async () => {
        const failed = [];
        for (const params of [
            { channels: 2, sampleRate: rate },
            { frames: 8388609, channels: 2, sampleRate: rate },
            { frames: 90, channels: 2, sampleRate: rate },
            { frames: 960, channels: 1, sampleRate: rate },
            { frames: 960, channels: 2, sampleRate: "48000" },
            { frames: 960, channels: 2, sampleRate: rate, extra: true },
        ]) failed.push(refused(await raw("audio.beginSplice", params), "invalid-params", "INVALID_PARAMS"));
        assert.match(failed[1].message, /^frames is out of range/);
        await select();
        await play();
        const options = timing();
        for (const [params, label] of [
            [options, -1],
            [{ ...options, switchAt: 2 }, 9],
            [timing(0, 5.25), 9],
            [timing(0, 2, .75), 9],
            [{ ...options, from: { ...options.from, leaveAt: 2000 } }, 9],
        ]) {
            failed.push(refused(await raw("audio.commitSplice", { id: await upload({ label }), ...params }), "invalid-params", "INVALID_PARAMS"));
        }
        assert.match(failed.at(-3).message, /from\.leaveAt \+ switchAt.*6\.25.*at most 6\.0/);
        assert.match(failed.at(-2).message, /to\.enterAt.*0\.75.*at least 1\.0/);
        // 解析或路径检查拒绝时，提交尚未接手缓冲，原文档仍可取消
        const id = await upload();
        for (const side of ["from", "to"]) {
            const path = join(process.env.SystemRoot, "System32", "blocked.wav");
            const denied = await raw("audio.commitSplice", { id, ...options, [side]: { ...options[side], path } });
            refused(denied, "invalid-params", "PERMISSION_DENIED");
            assert.ok(denied.error.includes(side + ".path"));
        }
        refused(await raw("audio.commitSplice", { id, ...options, from: { ...options.from, extra: 1 } }), "invalid-params", "INVALID_PARAMS");
        assert.equal((await cancel(id)).cancelled, true);
        assert.equal((await invoke("playback.getPosition")).path, rows[0].path);
        await verifyStopped();
        return failed;
    });

    await test("busy 与其他来源的提交、取消都不改变原上传或计划", async () => {
        await play();
        const id = await upload(), options = timing();
        refused(await raw("audio.beginSplice", { frames: rate, channels: 2, sampleRate: rate }), "busy", "BUSY");
        const origin = await bridge.evaluateValue("location.origin", false);
        const other = await capture.evaluateValue("location.origin", false);
        assert.notEqual(origin, other);
        refused(await capture.invoke("audio.commitSplice", { id, ...options }), "invalid-params", "ORIGIN_DENIED");
        refused(await capture.invoke("audio.cancelSplice", { id }), "invalid-params", "ORIGIN_DENIED");
        await invoke("audio.commitSplice", { id, ...options });
        refused(await capture.invoke("audio.cancelSplice", { id }), "invalid-params", "ORIGIN_DENIED");
        refused(await raw("audio.beginSplice", { frames: rate, channels: 2, sampleRate: rate }), "busy", "BUSY");
        assert.equal((await state()).id, id);
        assert.equal((await cancel(id)).cancelled, true);
        await verifyStopped();
        return { origin, other };
    });

    await test("format-mismatch、source-mismatch、next-mismatch 和 too-late 不改动在播曲目", async () => {
        await play();
        const options = timing(), errors = [];
        for (const [reason, params, clip, code = "STALE_TARGET"] of [
            ["format-mismatch", options, { sampleRate: 44100 }, "INVALID_PARAMS"],
            ["source-mismatch", { ...options, from: { path: rows[2].handle, leaveAt: 2 } }],
            ["next-mismatch", { ...options, to: { path: rows[2].handle, enterAt: 1.5 } }],
            ["too-late", timing(0, 0)],
        ]) {
            errors.push(refused(await raw("audio.commitSplice", { id: await upload(clip), ...params }), reason, code));
        }
        await invoke("playback.setStopAfterCurrent", { enabled: true });
        refused(await raw("audio.commitSplice", { id: await upload(), ...options }), "next-mismatch", "STALE_TARGET");
        await invoke("playback.setStopAfterCurrent", { enabled: false });
        assert.equal((await invoke("playback.getPosition")).path, rows[0].path);
        await verifyStopped();
        return errors;
    });

    await test("format-mismatch 报出下一首接缝处实际解码的采样率和声道数", async () => {
        const errors = [];
        for (const [file, channels, hz] of [["other-rate.wav", 2, 44100], ["mono.wav", 1, rate]]) {
            await select(["a.wav", file]);
            await play();
            const error = refused(await raw("audio.commitSplice", { id: await upload(), ...timing() }), "format-mismatch", "INVALID_PARAMS");
            assert.ok(error.message.includes("to.path") && error.message.includes(channels + " channel") && error.message.includes(hz + " Hz"));
            errors.push(error);
            await verifyStopped();
        }
        return errors;
    });

    await select();
    await test("jit-active 不抢占现有 JIT 会话", async () => {
        await play();
        const failure = await withJitSession("before", async () => {
            return refused(await raw("audio.commitSplice", { id: await upload(), ...timing() }), "jit-active", "BUSY");
        });
        await verifyStopped();
        return failure;
    });

    await test("incompatible-chain 保留自带交叉渐变器", async () => {
        await invoke("dsp.addDsp", { guid: crossfade });
        try {
            await play();
            const failure = refused(await raw("audio.commitSplice", { id: await upload(), ...timing() }), "incompatible-chain", "NOT_SUPPORTED");
            assert.ok(failure.message.toUpperCase().includes(crossfade));
            assert.equal((await resources()).inChain, false);
            assert.deepEqual((await chain()).map(d => d.guid), [crossfade]);
            return failure;
        } finally {
            await stop();
            await invoke("dsp.removeDsp", { index: 0 });
        }
    });

    await test("prepare-failed 打开已移走的夹具失败时 A 继续播放", async () => {
        await select(["a.wav", "missing.wav"]);
        await play();
        const file = join(dir, "missing.wav"), moved = file + ".away";
        renameSync(file, moved);
        try {
            const error = refused(await raw("audio.commitSplice", { id: await upload(), ...timing() }), "prepare-failed", "OPERATION_FAILED");
            assert.equal((await invoke("playback.getPosition")).path, rows[0].path);
            return error;
        } finally {
            renameSync(moved, file);
            await verifyStopped();
        }
    });
}

async function checkBackwardSeek(id, leave, enter, frames) {
    await startCapture();
    await invoke("playback.setPosition", { position: .25 });
    // DSP 预读可让第二次等待短于一次状态采样，直接核对切入前、整段过渡和接回后的样本
    await waitState(id, "finished");
    const clip = mix(1, leave, 9, frames);
    clip.mix.enter = Math.round(enter * rate);
    clip.mix.total = frames;
    return compare([original(1, .25, leave - .25), clip, original(2, enter, .2)], 0, true);
}

async function runtimeCases() {
    await select();
    for (const [reason, action] of [
        ["cancelled", async id => {
            const reply = await cancel(id);
            assert.equal(reply.cancelled, true);
            assert.equal(reply.splice.state, "aborted");
            assert.equal((await cancel(id)).cancelled, false);
        }],
        ["next-changed", () => invoke("queue.add", { playlistGuid: list.guid, track: 2 })],
        ["stopped", () => invoke("playback.stop")],
        ["playback-changed", () => play(2)],
        ["seek", () => invoke("playback.setPosition", { position: 4 })],
        ["chain-changed", () => invoke("dsp.setEqualizer", { enabled: true })],
    ]) {
        await test("切入前中止并发出 " + reason, async () => {
            await play();
            const id = await submit();
            await action(id);
            const terminal = await waitState(id, "aborted", reason);
            await until(() => page("return s.events.some(e => e.id === " + JSON.stringify(id) +
                " && e.reason === " + JSON.stringify(reason) + ")"), reason);
            if (reason === "chain-changed") await invoke("dsp.setEqualizer", { enabled: false });
            await verifyStopped();
            await invoke("queue.clear");
            return terminal;
        });
    }

    await test("position-unknown 无法唯一定位静音时放行原曲", async () => {
        await select(["silent.wav", "b.wav"]);
        await play();
        assert.equal((await resources()).inChain, false);
        const id = await submit();
        const failure = await waitState(id, "aborted", "position-unknown");
        assert.equal((await invoke("playback.getPosition")).path, rows[0].path);
        await verifyStopped();
        return failure;
    });

    await test("source-ended 下一首解码格式在提交后改变", async () => {
        await select(["a.wav", "change.wav"]);
        const alternate = wav([2], 44100);
        await play();
        const id = await submit();
        writeFileSync(join(dir, "change.wav"), alternate);
        const failure = await waitState(id, "aborted", "source-ended");
        await verifyStopped();
        return failure;
    });

    await test("切入后取消无效，插队的 C 排在 B 后，完整接回 B", async () => {
        await select();
        await startCapture();
        await play();
        const id = await submit();
        await waitState(id, "playing");
        const late = await cancel(id);
        assert.equal(late.cancelled, false);
        assert.equal(late.splice.state, "playing");
        await invoke("queue.add", { playlistGuid: list.guid, track: 2 });
        const pinned = await until(async () => {
            const q = await queue();
            return q.length === 2 && q.map(t => [t.playlistGuid, t.playlistItem]);
        }, "B 排到 C 前");
        assert.deepEqual(pinned, [[list.guid, 1], [list.guid, 2]]);
        await waitState(id, "finished");
        const checked = await compare([original(1, 0, 2), mix(1, 2), original(2, 1.5, .2)]);
        assert.deepEqual((await queue()).map(t => t.playlistItem), [2]);
        await verifyStopped();
        await invoke("queue.clear");
        return { ...checked, pinned };
    });

    for (const item of [0, 1]) {
        await test(`切入后删除 ${item ? "B" : "A"} 仍按持有的句柄接回 B`, async () => {
            await select();
            await startCapture();
            await play();
            const id = await submit();
            await waitState(id, "playing");
            await invoke("playlist.removeTracks", { playlistGuid: list.guid, items: [item] });
            await until(async () => (await queue())[0]?.path === rows[1].path, "B 排在队首");
            await waitState(id, "finished");
            const checked = await compare([original(1, 0, 2), mix(1, 2), original(2, 1.5, .2)]);
            await verifyStopped();
            return checked;
        });
    }

    await test("用户再次移走 B 时只淡出一次，C 从第 0 帧开始", async () => {
        await select();
        await startCapture();
        await play();
        const id = await submit();
        await waitState(id, "playing");
        await invoke("queue.add", { playlistGuid: list.guid, track: 2 });
        await until(async () => (await queue())[0]?.playlistItem === 1, "B 预排");
        await invoke("queue.remove", { index: 0 });
        await waitState(id, "aborted", "next-changed");
        const checked = await compare([
            original(1, 0, 2), mix(1, 2, 9, rate), { ...original(9, 1, .02), fade: true }, original(3, 0, .2),
        ]);
        await verifyStopped();
        return checked;
    });

    await test("切入后开启播完当前后停止，换曲点淡出 20 毫秒", async () => {
        await startCapture();
        await play();
        const id = await submit();
        await waitState(id, "playing");
        await invoke("playback.setStopAfterCurrent", { enabled: true });
        await waitState(id, "aborted", "next-changed");
        await until(async () => (await invoke("playback.getState")).state === "stopped", "淡出后停止");
        // 核心自然停止时采集可能缺最后一块，已收到的淡出样本仍按完整的 20 毫秒计算
        const checked = await compare([original(1, 0, 2), mix(1, 2, 9, rate), { ...original(9, 1, .02), fade: true }], 1024);
        assert.equal(checked.checked, checked.captured);
        await invoke("playback.setStopAfterCurrent", { enabled: false });
        await verifyStopped();
        return checked;
    });

    await test("停止前撤回宿主的队首项，保留用户队列顺序和坐标", async () => {
        await play();
        const id = await submit();
        await waitState(id, "playing");
        await invoke("queue.add", { playlistGuid: list.guid, tracks: [2, 0] });
        await until(async () => (await queue()).length === 3, "队首保护");
        await verifyStopped();
        const left = (await queue()).map(t => [t.playlistGuid, t.playlistItem]);
        assert.deepEqual(left, [[list.guid, 2], [list.guid, 0]]);
        await invoke("queue.clear");
        return left;
    });

    await test("同一曲目换成另一行后停止，保留用户重排的整个队列", async () => {
        await select(["a.wav", "b.wav", "c.wav", "b.wav"]);
        await play();
        await waitState(await submit(), "playing");
        await invoke("queue.add", { playlistGuid: list.guid, track: 2 });
        await until(async () => (await queue())[0]?.playlistItem === 1, "B 预排");
        const items = [3, 1, 2].map(item => ({ playlistGuid: list.guid, item }));
        await invoke("queue.setContents", { items });
        await verifyStopped();
        assert.deepEqual((await queue()).map(t => t.playlistItem), [3, 1, 2]);
        await invoke("queue.clear");
    });

    await test("预排 B 后按下一首，从头播放 B 并保留余下队列", async () => {
        await select();
        await play();
        const id = await submit();
        await waitState(id, "playing");
        await invoke("queue.add", { playlistGuid: list.guid, tracks: [2, 0] });
        await until(async () => (await queue())[0]?.playlistItem === 1, "B 预排");
        await invoke("playback.next");
        await waitState(id, "aborted", "playback-changed");
        const first = await until(async () => {
            const pos = await invoke("playback.getPosition");
            return pos.path === rows[1].path && pos;
        }, "从头播放 B");
        assert.ok(first.position < .5, JSON.stringify(first));
        assert.deepEqual((await queue()).map(t => t.playlistItem), [2, 0]);
        await verifyStopped();
        await invoke("queue.clear");
        return first;
    });

    for (const phase of ["pending", "playing"]) {
        await test(`提交成功后在 ${phase} 创建空 JIT 会话，照常接回 B`, async () => {
            await startCapture();
            await play();
            const id = await submit();
            await waitState(id, phase);
            const checked = await withJitSession(phase, async () => {
                await waitState(id, "finished");
                return compare([original(1, 0, 2), mix(1, 2), original(2, 1.5, .2)]);
            });
            await verifyStopped();
            return checked;
        });
    }

    for (const move of [false, true]) {
        await test(`用户${move ? "移动" : "移除"}过渡 DSP 后切歌，保留当前链，停止后再播才提前插入`, async () => {
            if (move) await invoke("dsp.setEqualizer", { enabled: true });
            try {
                await play();
                const id = await submit();
                await waitState(id, "playing");
                if (move) await invoke("dsp.moveDsp", { from: 0, to: 1 });
                else await invoke("dsp.removeDsp", { index: 0 });
                await waitState(id, "aborted", "chain-changed");
                const edited = await chain();
                await play(2);
                assert.deepEqual(await chain(), edited);
                await stop();
                await play();
                assert.equal((await chain())[0]?.name, name);
            } finally {
                await stop();
                if (move) await invoke("dsp.setEqualizer", { enabled: false });
            }
            await verifyStopped();
        });
    }

    await test("切入后往回跳转，再次切入并接回 B", async () => {
        await play();
        const id = await submit();
        await waitState(id, "playing");
        const checked = await checkBackwardSeek(id, 2, 1.5, rate * 2);
        await verifyStopped();
        return checked;
    });

    await test("预读完 100 毫秒的短片段后，界面仍为 A 时回跳可重新切入", async () => {
        await invoke("config.setOutputBuffer", { milliseconds: 1000 });
        try {
            await play();
            const id = await submit(timing(0, 3, .06), { frames: 4800 });
            await waitState(id, "playing");
            await until(async () => {
                const pos = await invoke("playback.getPosition");
                return pos.path === rows[0].path && pos.position >= 2.73;
            }, "A 接近切入点");
            return await checkBackwardSeek(id, 3, .06, 4800);
        } finally {
            await verifyStopped();
            await invoke("config.setOutputBuffer", { milliseconds: 500 });
        }
    });
}

async function reload() {
    await client.Page.reload({ ignoreCache: true });
    await until(async () => {
        try {
            return await bridge.evaluateValue("!window[" + JSON.stringify(key) +
                "] && typeof window.fb2k?.invoke === 'function' && document.readyState !== 'loading'", false, 1000);
        } catch { return false; }
    }, "新文档");
    await install(bridge, installUploadStore);
}

async function preparationCases() {
    // 64 MiB 的片段在 48 kHz 下约 175 秒，换曲点前后都要有足够长的原声
    await select(["long.wav", "long.wav", "c.wav"]);
    for (const [action, reason, code] of [
        ["取消", "cancelled", "CANCELLED"],
        ["换曲", "playback-changed", "STALE_TARGET"],
        ["停止", "stopped", "STALE_TARGET"],
        ["插队", "next-changed", "STALE_TARGET"],
        ["改链", "chain-changed", "STALE_TARGET"],
        ["创建 JIT 会话", "jit-active", "BUSY"],
        ["重载", "cancelled", "CANCELLED"],
    ]) {
        await test("后台准备期间" + action + "，不得发布计划", async () => {
            await play();
            const frames = 8388608;
            const id = await upload({ frames, label: 0 });
            const options = timing(0, 3, 90);
            // 在同一个页面任务里紧接着查询和干预，避免依赖固定睡眠来推测准备进度
            const pending = await page("s.reply = null; void fb2k.invoke('audio.commitSplice'," +
                JSON.stringify({ id, ...options }) + ").then(r => s.reply = r); " +
                "const snapshot = await fb2k.invoke('audio.getSpliceState', {}); " +
                "return {snapshot, replied: !!s.reply}");
            assert.equal(pending.replied, false);
            assert.equal(pending.snapshot.splice?.id, id);
            assert.equal(pending.snapshot.splice.state, "pending");
            if (action === "取消") assert.equal((await cancel(id)).cancelled, true);
            if (action === "换曲") await play(2);
            if (action === "停止") await invoke("playback.stop");
            if (action === "插队") await invoke("queue.add", { playlistGuid: list.guid, track: 2 });
            if (action === "改链") await invoke("dsp.setEqualizer", { enabled: true });
            if (action === "重载") {
                await reload();
            } else {
                const response = () => until(() => page("return s.reply"), "准备中断应答");
                const result = await (action === "创建 JIT 会话" ? withJitSession("prepare", response) : response());
                refused(result, reason, code);
            }
            const failure = await waitState(id, "aborted", reason);
            if (action === "改链") await invoke("dsp.setEqualizer", { enabled: false });
            await invoke("queue.clear");
            await verifyStopped();
            return failure;
        });
    }

    await test("整段离线解码超过当前位宽的上限时拒绝且不占用队列", async () => {
        const { path, sampleRate } = queuedDecode();
        const { is64bit } = await invoke("config.getVersionInfo");
        const denied = await raw("audio.decodePcm", { path, sampleRate });
        assert.equal(denied.code, "INVALID_PARAMS");
        assert.equal(denied.details.limitBytes, (is64bit ? 256 : 64) * 1024 * 1024);
        assert.ok(denied.details.estimatedBytes > denied.details.limitBytes);
        const { decode } = await invoke("audio.getPcmDebugState");
        assert.deepEqual(decode, { active: 0, queued: 0, openBufferBytes: 0 });
        return denied.details;
    });

    await test("离线解码排在过渡之后，先收到提交应答，两项都能独立取消", async () => {
        await play();
        const id = await upload({ frames: 8388608, label: 0 });
        const decode = queuedDecode();
        const pending = await page(`
            s.reply = null;
            void fb2k.invoke("audio.commitSplice", ${JSON.stringify({ id, ...timing(0, 3, 90) })}).then(r => s.reply = r);
            const next = await fb2k.invoke("audio.decodePcm", ${JSON.stringify(decode)});
            return { next, state: await fb2k.invoke("audio.getPcmDebugState", {}) };
        `);
        const { taskId } = ok(pending.next, "排入解码");
        try {
            assert.equal(pending.state.decode.queued, 1);
            const ready = ok(await until(() => page("return s.reply"), "提交应答"), "过渡就绪");
            assert.equal(ready.splice.id, id);
            assert.equal(ready.splice.state, "pending");
            assert.equal((await cancel(id)).cancelled, true);
        } finally {
            await invoke("audio.cancelDecodePcm", { taskId });
            await until(async () => (await invoke("audio.getPcmDebugState")).decode.active === 0, "解码结束");
            await verifyStopped();
        }
    });

    await select();
    await test("发布后同源重载可查询原计划并接收 playing 与 finished", async () => {
        await play();
        const id = await submit(timing(0, 3.5));
        await reload();
        assert.equal((await state()).id, id);
        await waitState(id, "finished");
        const events = await until(async () => {
            const values = await page("return s.events.filter(e => e.id === " + JSON.stringify(id) + ")");
            return values.some(e => e.state === "finished") && values;
        }, "重载后收到终态");
        assert.ok(events.some(e => e.state === "playing"));
        assert.equal(await state(), null);
        await verifyStopped();
        return events.map(e => e.state);
    });
}

async function boundaries() {
    await select();
    await test("自定义切换点恰好用完 A、从 B 的第 0 帧起算时，片段仍完整", async () => {
        await startCapture();
        await play();
        const id = await submit({ ...timing(0, 5.25, 1.25), switchAt: .75 });
        await waitState(id, "finished");
        const clip = mix(1, 5.25);
        clip.mix.enter = 1.25 * rate;
        const result = await compare([original(1, 0, 5.25), clip, original(2, 1.25, .25)]);
        await verifyStopped();
        return result;
    });

    await test("接回 B 的最后一帧后自然换曲，仍以 finished 结束", async () => {
        await startCapture();
        await play();
        const enter = seconds - 1 / rate;
        const id = await submit(timing(0, 2, enter));
        await waitState(id, "finished");
        const clip = mix(1, 2);
        clip.mix.enter = seconds * rate - 1;
        const result = await compare([original(1, 0, 2), clip, original(2, enter, 1 / rate), original(3, 0, .2)]);
        await verifyStopped();
        return result;
    });

    await test("按回放增益定位并渐变，暂停恢复后仍准确接回", async () => {
        await invoke("replaygain.setMode", { sourceMode: "track", processingMode: "gain" });
        await invoke("replaygain.setPreamp", { withoutRg: -6 });
        try {
            await play();
            await stop();
            await startCapture();
            await play();
            assert.equal((await resources()).inChain, false);
            const id = await submit();
            await invoke("playback.pause");
            await until(async () => (await invoke("playback.getState")).state === "paused", "暂停");
            assert.equal((await state(id)).state, "pending");
            await invoke("playback.play");
            const done = await waitState(id, "finished");
            assert.ok(done.warnings.every(message => message.includes("replayGain: true")));
            const checked = await compare([original(1, 0, 2), mix(1, 2), original(2, 1.5, .25)]
                .map(part => ({ ...part, gainDb: -6 })));
            await verifyStopped();
            return checked;
        } finally {
            await invoke("replaygain.setMode", { sourceMode: "none", processingMode: "none" });
            await invoke("replaygain.setPreamp", { withoutRg: entry.gain.preampWithoutRg });
        }
    });

    await test("停止后恢复带 18 段非默认增益的 DSP 预设字节", async () => {
        const gains = Array.from({ length: 18 }, (_, i) => i - 9);
        await invoke("dsp.setEqualizer", { enabled: true, gains });
        const before = await chain();
        const bytes = entry.bytes && await until(() => {
            const file = readFileSync(profile);
            return !file.equals(entry.bytes) && file.length > entry.bytes.length && file;
        }, "保存均衡器");
        try {
            await play();
            const id = await submit();
            assert.equal((await chain()).length, before.length + 1);
            if (bytes) await until(() => !readFileSync(profile).equals(bytes), "保存含过渡的链");
            assert.equal((await cancel(id)).cancelled, true);
            await stop();
            await noLeaks();
            assert.deepEqual(await chain(), before);
            assert.deepEqual((await invoke("dsp.getEqualizer")).gains, gains);
            if (bytes) await until(() => readFileSync(profile).equals(bytes), "原样还原预设数据");
            return { gains, comparedBytes: bytes?.length };
        } finally {
            await invoke("dsp.setEqualizer", { enabled: false });
        }
    });

    await test("过渡 DSP 在链里时仍报告用户选中的预设，用户改链后报告没有选中", async () => {
        const { presets } = await invoke("dsp.getPresets");
        // 接口不能新建预设。实例的 profile/dsp-presets 里没有文件时无从验证
        if (!presets.length) return { skipped: "实例里没有 DSP 预设" };
        const expectSelected = async (preset) => {
            const [chain, active, list] = [await invoke("dsp.getChain"),
                await invoke("config.getActiveDspPreset"), await invoke("dsp.getPresets")];
            assert.deepEqual([chain.activePreset, chain.activePresetIndex], [preset?.name ?? null, preset?.index ?? -1]);
            assert.deepEqual([active.name, active.index, active.isActive], [preset?.name ?? null, preset?.index ?? null, !!preset]);
            assert.equal(list.selectedIndex, preset?.index ?? -1);
            assert.deepEqual(list.presets.filter(p => p.active).map(p => p.index), preset ? [preset.index] : []);
        };
        const preset = presets[0];
        try {
            await play();
            await waitState(await submit(), "playing");
            await expectSelected(null);
            await stop();
            await invoke("dsp.applyPreset", { index: preset.index });
            await play();
            assert.equal((await resources()).inChain, true);
            await expectSelected(preset);
            await waitState(await submit(), "finished");
            await expectSelected(preset);
            const { position } = await invoke("dsp.addDsp", { guid: equalizer });
            await expectSelected(null);
            await invoke("dsp.removeDsp", { index: position });
            await expectSelected(preset);
            await stop();
            assert.equal((await resources()).inChain, false);
            await expectSelected(preset);
            return { preset: preset.name };
        } finally {
            await stop();
            await invoke("dsp.setChain", { dsps: [] });
        }
    });

    await test("共享解码队列中的提交可在工作线程接手前取消", async () => {
        await play();
        const id = await upload();
        const decode = await invoke("audio.decodePcm", queuedDecode());
        try {
            const pending = await page("s.reply = null; void fb2k.invoke('audio.commitSplice'," +
                JSON.stringify({ id, ...timing() }) + ").then(r => s.reply = r); " +
                "return fb2k.invoke('audio.getPcmDebugState', {})");
            assert.equal(pending.decode.active, 1);
            assert.equal(pending.decode.queued, 1);
            assert.equal(pending.splice.plans, 1);
            const result = await cancel(id);
            assert.equal(result.cancelled, true);
            refused(await until(() => page("return s.reply"), "排队取消"), "cancelled", "CANCELLED");
            await noLeaks();
            return pending.splice;
        } finally {
            await invoke("audio.cancelDecodePcm", { taskId: decode.taskId });
            await until(async () => (await invoke("audio.getPcmDebugState")).decode.active === 0, "后台解码退出");
            await verifyStopped();
        }
    });

    await test("上传缓冲在送达 15 秒后作废，下一次申请可用", async () => {
        const id = await upload();
        const since = Date.now();
        await until(async () => (await resources()).uploads === 0, "上传过期", 18000);
        const elapsed = Date.now() - since;
        assert.ok(elapsed >= 14800 && elapsed < 18000);
        refused(await raw("audio.commitSplice", { id, ...timing() }), "invalid-params", "NOT_OWNER");
        assert.equal((await cancel(await upload())).cancelled, true);
        return { elapsed };
    });
}

const encode = promisify(execFile);
const shortFrames = rate * .4;
const shortClip = { frames: shortFrames };
const actionClip = { frames: rate * .8 };
const cut = 1.15, resume = .3;
const shortTiming = (from = 0, to = 1, leaveAt = cut, enterAt = resume) => ({
    from: { path: rows[from].handle, leaveAt }, to: { path: rows[to].handle, enterAt },
});
const clipPart = (a = 1, b = 2, leave = cut, enter = resume, label = 9, frames = shortFrames) => ({
    label, frames, mix: { a, b, leave: Math.round(leave * rate), enter: Math.round(enter * rate), total: frames },
});
const online = (server, file, mode) => server.track(join(dir, file), mode);
const remoteRows = server => ["a.wav", "b.wav", "c.wav"].map(file => online(server, file).path);

async function encodeTracks() {
    const ffmpeg = process.env.FB2K_E2E_FFMPEG;
    if (!ffmpeg || !existsSync(ffmpeg)) throw blockedError("请将 FB2K_E2E_FFMPEG 设为 ffmpeg 的可执行文件路径");
    for (const base of ["a", "b"]) {
        const output = ext => join(dir, base + "." + ext);
        const mp3 = ["-c:a", "libmp3lame", "-b:a", "192k"];
        await encode(ffmpeg, [
            "-loglevel", "error", "-nostdin", "-i", output("wav"),
            "-c:a", "flac", output("flac"),
            "-c:a", "alac", "-movflags", "+faststart", output("alac.m4a"),
            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output("aac.m4a"),
            ...mp3, output("mp3"),
            ...(base === "a" ? [...mp3, "-write_xing", "0", "-id3v2_version", "0", output("live.mp3")] : []),
        ], { windowsHide: true });
    }
}

async function decodePart(path, start, end, slot, hz = rate) {
    await page("s.pcm ??= new Map()");
    const { taskId } = await invoke("audio.decodePcm", { path, start, end, replayGain: true });
    const info = await until(() => page(`
        const part = s.pcm.get(${JSON.stringify(taskId)});
        if (!part) return null;
        s.pcm.delete(${JSON.stringify(taskId)});
        s[${JSON.stringify(slot)}] = part;
        return { hz: part.hz, frames: part.frames };
    `), "收到解码样本 " + taskId);
    assert.deepEqual(info, { hz, frames: Math.round((end - start) * hz) });
    return info;
}

async function compareSources(server) {
    for (const ext of ["wav", "flac", "alac.m4a", "aac.m4a", "mp3"]) {
        const leave = ext === "wav" ? cut : .65;
        await test(`${ext} 的本地与 HTTP 过渡逐帧相同，两端均无警告`, async () => {
            const files = ["a." + ext, "b." + ext];
            await decodePart(join(dir, files[0]), leave, leave + .2, "a");
            await decodePart(join(dir, files[1]), resume - .2, resume, "b");
            const checked = Math.round((leave + .4 + .15) * rate);
            const takes = [];
            for (const local of [true, false]) {
                await select(local ? files : files.map(file => online(server, file).path));
                await startCapture();
                await play();
                const id = await submit(shortTiming(0, 1, leave), { ...shortClip, label: "decoded" });
                const done = await waitState(id, "finished");
                assert.deepEqual(done.warnings, []);
                const result = await until(() => page(`return s.compareTake(${checked}, ${local})`, capture), "采集接回后的样本");
                assert.deepEqual(result, { checked });
                await endCapture();
                await verifyStopped();
                takes.push({ local, checked, warnings: done.warnings });
            }
            return takes;
        });
    }
}

async function remotePlayback(server) {
    for (const remote of [0, 1]) {
        await test(remote ? "本地接在线" : "在线接本地，首次插入 DSP 时定位", async () => {
            const files = ["a.wav", "b.wav"];
            files[remote] = online(server, files[remote]).path;
            await select(files);
            if (!remote) {
                await play();
                await stop();
            }
            await startCapture();
            await play();
            if (!remote) assert.equal((await resources()).inChain, false);
            const id = await submit(shortTiming(), shortClip);
            await waitState(id, "finished");
            const checked = await compare([original(1, 0, cut), clipPart(), original(2, resume, .1)]);
            await verifyStopped();
            return checked;
        });
    }
    await test("连续三首在线曲目，接回 B 后再提交 B 到 C", async () => {
        await select(remoteRows(server));
        await startCapture();
        await play();
        await waitState(await submit(shortTiming(), shortClip), "finished");
        const nextCut = 2;
        await waitState(await submit(shortTiming(1, 2, nextCut), { ...shortClip, label: 10 }), "finished");
        const result = await compare([
            original(1, 0, cut), clipPart(), original(2, resume, nextCut - resume),
            clipPart(2, 3, nextCut, resume, 10), original(3, resume, .1),
        ]);
        await verifyStopped();
        return result;
    });
    await select(remoteRows(server));
    for (const action of ["暂停再恢复", "插队", "往回跳转", "切歌", "停止"]) {
        await test("在线过渡切入后" + action, async () => {
            const interrupt = action === "切歌" || action === "停止";
            if (!interrupt && action !== "往回跳转") await startCapture();
            await play();
            const id = await submit(timing(0, cut, .5), actionClip);
            await waitState(id, "playing");
            let result;
            if (interrupt) {
                if (action === "切歌") await play(2);
                else await invoke("playback.stop");
                result = await waitState(id, "aborted", action === "切歌" ? "playback-changed" : "stopped");
            } else if (action === "往回跳转") {
                result = await checkBackwardSeek(id, cut, .5, actionClip.frames);
            } else {
                if (action === "插队") {
                    await invoke("queue.add", { playlistGuid: list.guid, track: 2 });
                    const pinned = await until(async () => {
                        const q = await queue();
                        return q.length === 2 && q.map(t => t.playlistItem);
                    }, "保护 B");
                    assert.deepEqual(pinned, [1, 2]);
                } else {
                    await invoke("playback.pause");
                    await until(async () => (await invoke("playback.getState")).state === "paused", "暂停");
                    assert.equal((await state(id)).state, "playing");
                    await invoke("playback.play");
                }
                await waitState(id, "finished");
                result = await compare([original(1, 0, cut), clipPart(1, 2, cut, .5, 9, actionClip.frames), original(2, .5, .1)]);
                if (action === "插队") assert.deepEqual((await queue()).map(t => t.playlistItem), [2]);
            }
            await verifyStopped();
            await invoke("queue.clear");
            return result;
        });
    }
}

async function waitForIdleDecode() {
    return until(async () => {
        const { decode } = await invoke("audio.getPcmDebugState");
        return !decode.active && !decode.queued && !decode.openBufferBytes && decode;
    }, "解码队列与缓冲归零");
}

async function deadlines(server) {
    const roundTrips = [];
    for (const block of ["A", "B", "排队"]) {
        const label = block === "排队" ? "排队等待时" : block + " 停顿时";
        await test(`${label}超过期限，取消准备并归还解码名额`, async () => {
            const a = online(server, "a.wav"), b = online(server, "b.wav");
            const queued = block === "排队";
            const held = queued ? online(server, "b.wav") : block === "A" ? a : b;
            await select([a.path, b.path]);
            await startCapture();
            await play();
            const id = await upload(shortClip);
            const leaveAt = 1.35;
            let blocker;
            held.stall(true);
            try {
                if (queued) blocker = await invoke("audio.decodePcm", { path: held.path });
                const params = { id, ...shortTiming(0, 1, leaveAt) };
                await page(`s.reply = null; void fb2k.invoke("audio.commitSplice", ${JSON.stringify(params)}).then(r => s.reply = r)`);
                await until(() => held.pending.size, "服务器已收到请求");
                const busy = (await invoke("audio.getPcmDebugState")).decode;
                assert.equal(busy.active, 1);
                assert.equal(busy.queued, queued ? 1 : 0);
                const probes = await page(`
                    const readings = [];
                    for (let i = 0; i < 5; ++i) {
                        const start = performance.now();
                        const state = await fb2k.invoke("audio.getSpliceState", { id: ${JSON.stringify(id)} });
                        readings.push({ ms: performance.now() - start, state: state.splice?.state });
                    }
                    return readings;
                `);
                assert.ok(probes.every(p => p.state === "pending"), JSON.stringify(probes));
                roundTrips.push(...probes.map(p => p.ms));
                // 等应答期间不查询过渡状态，以免由查询触发期限检查
                const result = refused(await until(() => page("return s.reply"), "准备超时", 3000), "too-late", "STALE_TARGET");
                const position = await invoke("playback.getPosition");
                assert.equal(position.path, a.path);
                assert.ok(position.position <= leaveAt + .15, JSON.stringify(position));
                await until(() => page(`return s.events.some(e => e.id === ${JSON.stringify(id)} &&
                    e.state === "aborted" && e.reason === "too-late")`), "超时事件");
                if (queued) {
                    const { decode } = await invoke("audio.getPcmDebugState");
                    assert.equal(decode.active, 1);
                    assert.equal(decode.queued, 0);
                    assert.ok(held.pending.size);
                    assert.equal((await invoke("audio.cancelDecodePcm", { taskId: blocker.taskId })).cancelled, true);
                    blocker = null;
                }
                await until(() => !held.pending.size, "客户端关闭停顿的连接");
                const decoded = await decodePart(join(dir, "c.wav"), 0, .1, "probe");
                const idle = await waitForIdleDecode();
                const samples = await compare([original(1, 0, leaveAt + .1)]);
                assert.equal((await invoke("playback.getPosition")).path, a.path);
                return { result, busy, position: position.position, decoded, idle, samples };
            } finally {
                if (blocker) await raw("audio.cancelDecodePcm", { taskId: blocker.taskId });
                held.stall(false);
                await verifyStopped();
            }
        });
    }
    await test("HTTP 停顿和排队期间，页面查询过渡状态每次往返不超过 5 毫秒", () => {
        assert.equal(roundTrips.length, 15);
        const maxMs = Math.max(...roundTrips);
        assert.ok(maxMs <= 5, JSON.stringify(roundTrips));
        return { maxMs, roundTrips };
    });
}

async function remoteFailures(server) {
    for (const mode of [404, "refused", "disconnect", "live", "no-range"]) {
        await test(`队首 B 的 HTTP 来源 ${mode}`, async () => {
            // 直接排句柄，避免加入歌单时的文件探测先于提交访问失效地址
            const closed = mode === "refused" ? await openPcmServer() : null;
            const route = closed ? online(closed, "b.wav") : online(server, mode === "live" ? "a.live.mp3" : "b.wav", mode);
            closed?.close();
            await select(closed ? ["long.wav", "b.wav"] : ["a.wav", "b.wav"]);
            if (mode === "no-range") await startCapture();
            await play();
            const path = route.path + "|subsong:0";
            await invoke("queue.insertNext", { paths: [path] });
            // 系统重试连接可能超过十秒。留足播放时间，单独核对打开失败
            const id = await upload(shortClip);
            const enterAt = 4.25;
            const params = { id, from: shortTiming(0, 1, closed ? 60 : cut).from, to: { path, enterAt } };
            const answer = await bridge.invokeRaw("audio.commitSplice", params, closed ? 30000 : 10000);
            assert.equal(answer.kind, "result", JSON.stringify(answer));
            let outcome;
            if (mode === "no-range" && answer.value.success) {
                // 核心可能已将整首读入缓存。用接缝与接回后的帧号确认跳转确实有效
                const done = await waitState(id, "finished");
                const samples = await compare([original(1, 0, cut), clipPart(1, 2, cut, enterAt), original(2, enterAt, .1)]);
                outcome = { state: done.state, samples };
            } else {
                const unsupported = mode === "live" || mode === "no-range";
                outcome = refused(answer.value, unsupported ? "unsupported-source" : "prepare-failed",
                    unsupported ? "NOT_SUPPORTED" : "OPERATION_FAILED");
                if (mode === "live") assert.match(outcome.message, /duration/i);
                const before = await invoke("playback.getPosition");
                assert.equal(before.path, rows[0].path);
                await until(async () => {
                    const now = await invoke("playback.getPosition");
                    return now.path === before.path && now.position > before.position;
                }, "拒绝后 A 继续播放");
                await until(() => !route.sockets.size, "释放服务器连接");
                await endCapture();
            }
            if (!closed) assert.ok(route.gets > 0);
            if (mode === "disconnect") assert.ok(route.opens >= 2);
            await verifyStopped();
            await invoke("queue.clear");
            await waitForIdleDecode();
            return { outcome, gets: route.gets, opens: route.opens };
        });
    }
    for (const supported of [true, false]) {
        await test(`未声明 Accept-Ranges，服务器${supported ? "支持" : "忽略"}范围请求`, async () => {
            const b = online(server, "b.flac", supported ? "range" : "no-range");
            b.advertiseRanges = false;
            await select();
            await play();
            const path = b.path + "|subsong:0";
            await invoke("queue.insertNext", { paths: [path] });
            const id = await upload(shortClip);
            const result = await raw("audio.commitSplice", { id, from: shortTiming().from, to: { path, enterAt: 4.25 } });
            if (supported) {
                assert.equal(ok(result, "未声明范围能力").splice.state, "pending");
                assert.equal((await cancel(id)).cancelled, true);
            } else {
                refused(result, "unsupported-source", "NOT_SUPPORTED");
            }
            await verifyStopped();
            await invoke("queue.clear");
            await until(() => !b.sockets.size, "关闭范围请求");
            return { supported, gets: b.gets, result };
        });
    }
    await test("提交成功后 B 失效，换曲点淡出，核心跳过错误项后从头播放 C", async () => {
        const b = online(server, "b.wav");
        await select(["a.wav", b.path, "c.wav"]);
        await startCapture();
        const prefix = [original(1, 0, cut), { ...clipPart(), frames: shortFrames / 2 },
            { ...original(9, .2, .02), fade: true }];
        await page(`
            s.prefix = null;
            s.beforeChange = () => {
                if (s.header[14] === 1) s.prefix = s.compare(${JSON.stringify(prefix)}, 1024);
            };
        `, capture);
        await play();
        const id = await submit(shortTiming(), shortClip);
        b.failAfter = b.opens;
        const terminal = await waitState(id, "aborted", "next-changed");
        await until(async () => (await invoke("playback.getPosition")).path === rows[2].path, "核心改播 C");
        assert.ok(b.opens > b.failAfter);
        const fade = await page("return s.prefix", capture);
        assert.ok(fade && !fade.first && fade.checked > (cut + .2) * rate, JSON.stringify(fade));
        await until(() => page("return s.header?.[14] === 3", capture), "采集由错误提示切换到 C");
        const next = await compare([original(3, 0, .1)]);
        await noLeaks();
        assert.equal(await state(), null);
        await verifyStopped();
        return { terminal, fade, next, opens: b.opens, failedAfter: b.failAfter };
    });
}

async function estimatedLengths(server) {
    const hz = 44100, leave = .75, frames = hz / 2;
    const seam = Math.round(.006 * hz);
    writeFileSync(join(dir, "return.wav"), wav([2], hz));
    const noise = "anoisesrc=color=white:amplitude=0.15:sample_rate=44100:seed=482:d=2.4,aformat=channel_layouts=stereo";
    const silence = "anullsrc=r=44100:cl=stereo:d=2.4";
    for (const longer of [false, true]) {
        const file = longer ? "quiet.mp3" : "loud.mp3";
        const first = longer ? silence : noise, last = longer ? noise : silence;
        await encode(process.env.FB2K_E2E_FFMPEG, [
            "-loglevel", "error", "-nostdin", "-f", "lavfi", "-i", first, "-f", "lavfi", "-i", last,
            "-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1,aformat=sample_fmts=s16[a]", "-map", "[a]",
            "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-q:a", "4",
            "-write_xing", "0", "-id3v2_version", "0", join(dir, file),
        ], { windowsHide: true });
        await decodePart(join(dir, file), leave, leave + seam / hz, "from", hz);
        const start = await page("return [Array.from(s.from.left), Array.from(s.from.right)]");
        for (const remote of [false, true]) {
            await test(`${remote ? "在线" : "本地"}无头 VBR 时长偏${longer ? "长" : "短"}，片段完整且 B 开头只出现一次`, async () => {
                await select([remote ? online(server, file).path : file, "return.wav"]);
                await startCapture();
                await play();
                const { duration } = await invoke("playback.getPosition");
                assert.ok(longer ? duration > 5 : duration < 4, JSON.stringify({ file, duration }));
                const id = await submit(shortTiming(0, 1, leave, .5), { sampleRate: hz, frames, label: 2 });
                const done = await waitState(id, "finished");
                // 片段从 B 的第 0 帧开始，接回点前后应连续。第一个接缝按 A 的实际样本计算
                const result = await until(() => page(`return s.checkReturn(${hz}, ${leave * hz}, ${frames}, ${JSON.stringify(start)})`, capture),
                    "无头 MP3 接回后的样本");
                assert.equal(result.first, undefined, JSON.stringify(result));
                assert.equal(result.starts, 1);
                await endCapture();
                await verifyStopped();
                return { duration, state: done.state, ...result };
            });
        }
    }
}

async function predictableSuccessors() {
    const order = async name => {
        const result = await invoke("playback.setPlaybackOrder", { name });
        assert.equal(result.orderName, name);
    };
    const follow = enabled => invoke("config.setPlaybackFollowCursor", { enabled });
    const enqueue = track => invoke("queue.add", { playlistGuid: list.guid, track });
    const focusC = async () => {
        await invoke("playlist.setFocusedTrack", { playlistGuid: list.guid, index: 2 });
        assert.equal((await invoke("playlist.getFocusedTrack", { playlistGuid: list.guid })).index, 2);
    };
    const rejectNext = async options =>
        refused(await raw("audio.commitSplice", { id: await upload(shortClip), ...options }), "next-mismatch", "STALE_TARGET");
    const finish = async (id, a = 1, b = 2) => {
        const done = await waitState(id, "finished");
        const samples = await compare([original(a, 0, cut), clipPart(a, b), original(b, resume, .1)]);
        await verifyStopped();
        return { state: done.state, samples };
    };

    try {
        await order("repeat-playlist");
        await test("列表循环从最后一行接到第一行", async () => {
            await select(["b.wav", "a.wav"]);
            await startCapture();
            await play(1);
            return finish(await submit(shortTiming(1, 0), shortClip));
        });
        await test("单行列表循环没有确定的下一首", async () => {
            await select(["a.wav"]);
            await play();
            const result = await rejectNext(shortTiming(0, 0));
            await verifyStopped();
            return result;
        });

        await order("random");
        await test("随机播放时即使 A 已移出歌单，仍能接到队首 C", async () => {
            await select();
            await startCapture();
            await play();
            await enqueue(2);
            await invoke("playlist.removeTracks", { playlistGuid: list.guid, items: [0] });
            assert.equal((await invoke("playback.getCurrentTrackIndex")).found, false);
            assert.equal((await queue())[0].path, rows[2].path);
            return finish(await submit(shortTiming(0, 2), shortClip), 1, 3);
        });
        await test("随机播放且队列为空时拒绝提交", async () => {
            await select();
            await play();
            const result = await rejectNext(shortTiming());
            await verifyStopped();
            return result;
        });
        await test("随机播放时在切入前清空队列，中止并报告 next-changed", async () => {
            await play();
            await enqueue(2);
            const id = await submit(shortTiming(0, 2), shortClip);
            await invoke("queue.clear");
            const result = await waitState(id, "aborted", "next-changed");
            await verifyStopped();
            return result;
        });
        await order("default");
        await test("播放跟随光标且队列为空时，拒绝原因说明如何指定 B", async () => {
            await play();
            await follow(true);
            await focusC();
            const result = await rejectNext(shortTiming());
            assert.match(result.message, /turn off playback follows cursor/i);
            assert.match(result.message, /queue the track in to\.path/i);
            await verifyStopped();
            return result;
        });
        await test("播放跟随光标时，队首 B 优先于光标所在的 C", async () => {
            await startCapture();
            await play();
            await focusC();
            await enqueue(1);
            return finish(await submit(shortTiming(), shortClip));
        });
        await follow(false);
        await test("等待切入时启用播放跟随光标，以 next-changed 中止", async () => {
            await play();
            await focusC();
            const id = await submit(shortTiming(), shortClip);
            await follow(true);
            const result = await waitState(id, "aborted", "next-changed");
            await verifyStopped();
            return result;
        });
        await follow(false);
        for (const cursor of [true, false]) {
            await test("切入后" + (cursor ? "启用播放跟随光标" : "切换为随机播放") + "，宿主将 B 排到队首", async () => {
                await select();
                await startCapture();
                await play();
                await focusC();
                const id = await submit(timing(0, cut, .5), actionClip);
                await waitState(id, "playing");
                if (cursor) await follow(true);
                else await order("random");
                await until(async () => (await queue())[0]?.playlistItem === 1, "B 排到队首");
                await waitState(id, "finished");
                const result = await compare([original(1, 0, cut), clipPart(1, 2, cut, .5, 9, actionClip.frames), original(2, .5, .1)]);
                await verifyStopped();
                await follow(false);
                return result;
            });
        }
    } finally {
        await stop();
        await follow(false);
        await order("default");
    }
}

async function onlineCases() {
    const server = await openPcmServer();
    try {
        await invoke("config.setOutputBuffer", { milliseconds: 120 });
        await encodeTracks();
        await compareSources(server);
        await estimatedLengths(server);
        await remotePlayback(server);
        await deadlines(server);
        await remoteFailures(server);
        await predictableSuccessors();
    } finally {
        await stop();
        server.close();
        await invoke("config.setOutputBuffer", { milliseconds: 500 });
    }
}

async function cleanup() {
    const errors = [];
    const restore = async fn => {
        try { await fn(); } catch (error) { errors.push(String(error.message || error)); }
    };
    if (entry) {
        if (activeId) await restore(() => raw("audio.cancelSplice", { id: activeId }));
        await restore(stop);
        await restore(endCapture);
        await restore(() => page("s?.dispose()"));
        if (popupId) await restore(() => invoke("window.closePopup", { windowId: popupId }));
        await restore(() => invoke("queue.clear"));
        await restore(async () => {
            if ((await chain()).length) await invoke("dsp.setChain", { dsps: [] });
        });
        if (list) await restore(() => invoke("playlist.remove", { playlistGuid: list.guid }));
        if (entry.active.found) await restore(() => invoke("playlist.setActive", { playlistGuid: entry.active.guid }));
        await restore(() => invoke("playback.setPlaybackOrder", { order: entry.order.order }));
        await restore(() => invoke("config.setPlaybackFollowCursor", { enabled: entry.follow.enabled }));
        await restore(() => invoke("playback.setStopAfterCurrent", { enabled: entry.after.enabled }));
        await restore(() => invoke("replaygain.setMode", {
            sourceMode: entry.gain.sourceMode, processingMode: entry.gain.processingMode,
        }));
        await restore(() => invoke("replaygain.setPreamp", {
            withRg: entry.gain.preampWithRg, withoutRg: entry.gain.preampWithoutRg,
        }));
        const { outputId, deviceId, bufferLength } = entry.output;
        await restore(() => invoke("config.setOutputBuffer", { milliseconds: Math.round(bufferLength * 1000) }));
        if (deviceId.toUpperCase() !== nullDevice) await restore(() => invoke("config.setOutputDevice", { outputId, deviceId }));
        await restore(() => invoke("playback.setVolume", { volume: entry.volume.volume }));
        await restore(async () => {
            if ((await invoke("playback.getVolume")).muted !== entry.volume.muted) {
                await invoke("playback.mute", { muted: entry.volume.muted });
            }
            await noLeaks();
            assert.deepEqual(await invoke("config.getOutputConfig"), entry.output);
            assert.deepEqual(await invoke("playback.getVolume"), entry.volume);
            assert.deepEqual(await invoke("playback.getPlaybackOrder"), entry.order);
            assert.deepEqual(await invoke("config.getPlaybackFollowCursor"), entry.follow);
            assert.deepEqual(await invoke("playback.getStopAfterCurrent"), entry.after);
            assert.deepEqual(await invoke("replaygain.getSettings"), entry.gain);
            assert.deepEqual(await queue(), entry.queue);
            assert.deepEqual((await invoke("playlist.getAll")).playlists.map(p => p.guid), entry.lists);
            assert.equal((await invoke("playlist.getActive")).guid, entry.active.guid);
            assert.deepEqual(await chain(), entry.chain);
            if (entry.bytes) assert.deepEqual(readFileSync(profile), entry.bytes);
        });
    }
    await closeClient(popup);
    await closeClient(client);
    if (dir) await restore(() => {
        assert.equal(dirname(dir), root);
        assert.match(basename(dir), /^splice-[a-zA-Z0-9]{6}$/);
        rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
    });
    if (entry) recorder.addCase("还原输出设备、音量、播放顺序、播放跟随光标、增益、队列、歌单与 DSP 链", !errors.length, errors, []);
}

let fatalError;
try {
    await setup();
    await transitions();
    await rejections();
    await runtimeCases();
    await preparationCases();
    await boundaries();
    await onlineCases();
} catch (error) {
    fatalError = error;
    console.error(error);
} finally {
    await cleanup();
}
const durationMs = Date.now() - started;
recorder.assertCase("运行时间不超过 3.5 分钟", durationMs <= 210000, durationMs, 210000);
process.exit(report({ recorder, fatalError, blocked: Boolean(fatalError?.blocked), extra: { durationMs } }));
