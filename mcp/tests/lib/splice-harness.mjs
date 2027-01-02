import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import CDP from "chrome-remote-interface";
import {
    blockedError, closeClient, connectBridgePage, createBridge, createRecorder,
    requireResponsiveBridge, resolvePort,
} from "./e2e-harness.mjs";

const rate = 48000;
const seconds = 6;
const runId = Date.now().toString(36);
const key = "__e2eSplice_" + runId;
const recorder = createRecorder();
const nullDevice = "{5243F9AD-C84F-4723-8194-0788FC021BCC}";
const crossfade = "{AD158637-3B75-4749-A285-50362DCAF461}";
const equalizer = "{82AEF845-DCC3-4DA5-9D80-E9A972B2140D}";
const name = "WebView2 UI transitions";
const root = resolve(process.env.FB2K_E2E_PCM_FIXTURE_DIR || tmpdir());
const profile = process.env.FB2K_LIVE_DIR && join(process.env.FB2K_LIVE_DIR, "profile", "config.fb2k-dsp");

// 编号可由 Float32 精确表示。右声道的短周期还可检出交错次序错误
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

// 只释放本次申请的缓冲。投递既可能早于响应，也可能晚于响应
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

// 每次采集短于环形缓冲的容量。读取前后两次序号须相同且为偶数，确保样本来自同一次写入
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
                    // 增益系数可能在核心和 JavaScript 中以不同精度计算。无增益时要求完全相等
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

async function openCapture(checkPopup) {
    const popupInfo = await invoke("window.createPopup", {
        title: "PCM " + runId, width: 240, height: 180, behavior: { noActivate: true },
    });
    popupId = popupInfo.windowId;
    const target = await until(async () => (await CDP.List({ port: resolvePort() })).find(
        t => t.type === "page" && new URL(t.url).searchParams.get("windowId") === popupId), "采集窗口");
    popup = await CDP({ port: resolvePort(), target });
    capture = createBridge(popup.Runtime);
    await until(async () => (await capture.invokeRaw("window.getCurrentWindowId", {}, 800))?.value?.windowId === popupId, "弹窗桥接");
    if (checkPopup) await checkPopup();
    await popup.Page.navigate({ url: "about:blank" });
    await until(async () => {
        try {
            return await capture.evaluateValue("location.href === 'about:blank' && !!window.fb2k", false);
        } catch { return false; }
    }, "空白页");
    await install(capture, installCapture);
}

async function startCapture(interval = .02) {
    streamId = key + "_" + Date.now();
    await page("s.id = " + JSON.stringify(streamId), capture);
    ok(await capture.invoke("audio.subscribeStream", { subscriptionId: streamId, interval, bufferSeconds: 10 }), "订阅");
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

async function setup(checkPopup) {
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
    await openCapture(checkPopup);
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

export {
    bridge, cancel, capture, chain, checkBackwardSeek, cleanup, client, compare, crossfade, dir, endCapture,
    entry, equalizer, install, installUploadStore, invoke, key, list, mix, name, noLeaks, ok, original, page,
    play, profile, queue, rate, raw, recorder, refused, resources, rows, seconds, select, setup, startCapture,
    state, stop, submit, test, timing, until, upload, verifyStopped, waitState, wav,
};
