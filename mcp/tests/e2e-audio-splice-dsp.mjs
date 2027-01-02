/**
 * 专用实例须设置 FB2K_E2E_AUDIO_PCM_PLAYBACK=1 和 FB2K_LIVE_DIR
 * 停止后同时核对活动链与落盘预设，后者还包含桥接接口没有返回的 DSP 参数
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { blockedError, report } from "./lib/e2e-harness.mjs";
import {
    capture, chain, checkBackwardSeek, cleanup, compare, crossfade, dir, endCapture, entry, invoke, list,
    mix, name, noLeaks, original, page, play, profile, queue, rate, raw, recorder, refused, resources, rows,
    select, setup, startCapture, state, stop, submit, test, timing, until, upload, verifyStopped, waitState, wav,
} from "./lib/splice-harness.mjs";

const started = Date.now();
const skip = "{0860E415-B70D-4453-AFE7-A0964C4B162F}";
const transitions = "{C07AF52A-0E18-439F-A571-A07651018B20}";
const guids = async () => (await chain()).map(d => d.guid);
const enqueueC = () => invoke("queue.add", { playlistGuid: list.guid, track: 2 });
const position = () => invoke("playback.getPosition");

async function setDsps(...ids) {
    await stop();
    await invoke("dsp.setChain", { dsps: ids.map(guid => ({ guid })) });
    assert.deepEqual(await guids(), ids);
}

async function assertHead() {
    const active = await chain();
    assert.equal(active[0]?.name, name);
    const order = active.map(d => d.guid);
    assert.deepEqual(order, [transitions, skip]);
    return order;
}

async function stoppedWithSkip() {
    await stop();
    await noLeaks();
    assert.equal(await state(), null);
    assert.deepEqual(await guids(), [skip]);
}

async function twoTransitions(withSkip) {
    await setDsps(...(withSkip ? [skip] : []));
    // 不使用过渡的播放会清除上一次运行留下的提前插入标志
    await play();
    await stop();
    await startCapture();
    await play();
    assert.equal((await resources()).inChain, false);
    const first = await submit();
    if (withSkip) await assertHead();
    await waitState(first, "finished");
    const second = await submit(timing(1, 3.75), { label: 10 });
    await waitState(second, "finished");
    const parts = [original(1, 0, 2), mix(1, 2), original(2, 1.5, 2.25), mix(2, 3.75, 10), original(3, 1.5, .25)];
    const frames = parts.reduce((n, part) => n + part.frames, 0);
    const take = await until(() => page("return s.compareTake(" + frames + ", " + !withSkip + ")", capture), "接回 C");
    assert.deepEqual(take, { checked: frames });
    const samples = await compare(parts);
    if (withSkip) await stoppedWithSkip();
    else await verifyStopped();
    return { first, second, samples };
}

async function consecutive() {
    await select();
    await test("首次提交插入到链首，A → B → C 两次完成，启用跳过静音区域前后逐帧相同", async () => {
        const reference = await twoTransitions(false);
        const actual = await twoTransitions(true);
        return { reference, actual };
    });

    await test("提前插入后自然换曲，从第 0 帧起计数，重复样本无需匹配参考即可过渡", async () => {
        // 每帧都相同，任何一块在定位参考里都会有多处匹配
        const repeated = wav([2]);
        repeated.fill(repeated.subarray(44, 52), 44);
        writeFileSync(join(dir, "repeat.wav"), repeated);
        await select(["a.wav", "repeat.wav", "c.wav"]);
        await play();
        const order = await assertHead();
        await until(async () => (await position()).path === rows[1].path, "自然换曲到重复样本", 10000);
        assert.equal(await state(), null);
        const id = await submit(timing(1, 2.5));
        const terminal = await waitState(id, "finished");
        await stoppedWithSkip();
        return { order, terminal };
    });
}

// 在采集窗口按双声道的编号找接回帧，同时测出连续静音的实际长度
function readReturn(s, label, start, rate) {
    if (!s.header) return null;
    const h = s.header, before = Atomics.load(h, 7);
    if (before & 1) return null;
    const frames = h[8];
    if (h[4] !== rate || h[5] !== 2 || frames > h[6]) throw new Error("采集格式不符或环形缓冲已覆盖");
    const data = new Float32Array(s.buffer, 64, frames * 2);
    const left = s.sample(label, start, 0), right = s.sample(label, start, 1);
    let frame = 0, silent = 0, longest = 0;
    for (; frame < frames; ++frame) {
        const a = data[frame * 2], b = data[frame * 2 + 1];
        if (a === left && b === right) break;
        silent = a === 0 && b === 0 ? silent + 1 : 0;
        longest = Math.max(longest, silent);
    }
    const checked = frame + rate / 10;
    if (frames < checked) return null;
    let mismatch;
    for (let i = frame; i < checked; ++i) {
        for (let ch = 0; ch < 2; ++ch) {
            const actual = data[2 * i + ch], expected = s.sample(label, start + i - frame, ch);
            if (actual !== expected) mismatch ??= { i, ch, expected, actual };
        }
    }
    if (before !== Atomics.load(h, 7)) return null;
    return { frame, longest, checked, mismatch };
}

async function findReturn(label, start) {
    const read = "return (" + readReturn + ")(s," + [label, start, rate].join(",") + ")";
    const result = await until(() => page(read, capture), "接回编号样本", 12000);
    assert.equal(result.mismatch, undefined, JSON.stringify(result));
    return result;
}

async function silentAndRepeatingInputs() {
    await test("没有计划时，提前插入的 DSP 不改变跳过静音区域对首尾静音的处理", async () => {
        // 默认设置会保留第一段静音，曲尾须长到能实际触发裁剪
        const padded = wav([1, 0]);
        const sourceFrames = (padded.length - 44) / 8;
        padded.fill(0, 44, 44 + 8 * rate * .25);
        padded.fill(0, 44 + 8 * rate * .75);
        writeFileSync(join(dir, "padded.wav"), padded);
        await select(["padded.wav", "c.wav"]);
        const takes = [];
        for (const early of [true, false]) {
            await startCapture();
            await play();
            if (early) await assertHead();
            else assert.deepEqual(await guids(), [skip]);
            assert.equal(await state(), null);
            const result = await findReturn(3, 0);
            assert.ok(result.frame < sourceFrames, JSON.stringify(result));
            const samples = await page("return s.compareTake(" + result.checked + ", " + early + ")", capture);
            assert.deepEqual(samples, { checked: result.checked });
            await compare([
                original(0, 0, .25), original(1, .25, .5), original(0, 0, result.frame / rate - .75), original(3, 0, .1),
            ]);
            await stoppedWithSkip();
            takes.push(result);
        }
        assert.deepEqual(takes[0], takes[1]);
        return { sourceFrames, takes };
    });

    await test("中途插入时，同一份重复样本无法唯一定位", async () => {
        await select(["repeat.wav", "c.wav"]);
        await play();
        assert.equal((await resources()).inChain, false);
        const id = await submit(timing(0, 2.5));
        const terminal = await waitState(id, "aborted", "position-unknown");
        assert.equal((await position()).path, rows[0].path);
        await stoppedWithSkip();
        return terminal;
    });

    await test("跨越换曲点的长静音按实际输出计帧，结束后释放计划", async () => {
        await select();
        await startCapture();
        await play();
        const id = await submit({ ...timing(0, 2, 3.5), switchAt: 3.5 }, { frames: 7 * rate, label: 0 });
        await assertHead();
        const terminal = await waitState(id, "finished");
        const result = await findReturn(2, 3.5 * rate);
        await endCapture();
        await noLeaks();
        assert.equal(await state(), null);
        await stoppedWithSkip();
        return { terminal, ...result, removed: 9 * rate - result.frame };
    });
}

async function beginPlaying(record = true) {
    // 自然停止可能截掉最后一次采集，回调间隔须短于 20 毫秒的淡出
    if (record) await startCapture(.01);
    await play();
    const id = await submit();
    await assertHead();
    await waitState(id, "playing");
    return id;
}

async function pinB() {
    await enqueueC();
    const pinned = await until(async () => {
        const q = await queue();
        return q.length === 2 && q.map(t => [t.playlistGuid, t.playlistItem]);
    }, "B 排到 C 前");
    assert.deepEqual(pinned, [[list.guid, 1], [list.guid, 2]]);
}

async function afterCut() {
    await select();
    for (const stopping of [true, false]) {
        const action = stopping ? "启用播完当前后停止" : "移走预排的 B 并从头播放 C";
        await test("同链切入后" + action + "，换曲点淡出 20 毫秒", async () => {
            const id = await beginPlaying();
            if (stopping) await invoke("playback.setStopAfterCurrent", { enabled: true });
            else {
                await pinB();
                await invoke("queue.remove", { index: 0 });
            }
            const terminal = await waitState(id, "aborted", "next-changed");
            const parts = [original(1, 0, 2), mix(1, 2, 9, rate), { ...original(9, 1, .02), fade: true }];
            let samples;
            if (stopping) {
                await until(async () => (await invoke("playback.getState")).state === "stopped", "自然停止");
                // 自然停止时最后一次采集可能不足一块，须实际收到淡出样本
                samples = await compare(parts, 1024);
                assert.ok(samples.checked > 3 * rate, JSON.stringify(samples));
                assert.equal(samples.checked, samples.captured);
                await invoke("playback.setStopAfterCurrent", { enabled: false });
            } else {
                samples = await compare([...parts, original(3, 0, .2)]);
            }
            await stoppedWithSkip();
            return { terminal, samples };
        });
    }
    await test("同链切入后插队 C，完整接回 B 后队首为 C", async () => {
        const id = await beginPlaying();
        await pinB();
        await waitState(id, "finished");
        const samples = await compare([original(1, 0, 2), mix(1, 2), original(2, 1.5, .2)]);
        assert.deepEqual((await queue()).map(t => t.playlistItem), [2]);
        await stoppedWithSkip();
        await invoke("queue.clear");
        return samples;
    });
    await test("同链切入后往回跳转，重新切入并接回 B", async () => {
        const samples = await checkBackwardSeek(await beginPlaying(false), 2, 1.5, 2 * rate);
        await stoppedWithSkip();
        return samples;
    });
    for (const stopNow of [true, false]) {
        await test(stopNow ? "同链切入后停止立即生效" : "同链切入后点播 C 立即生效", async () => {
            const id = await beginPlaying(false);
            if (stopNow) await stop();
            else await play(2);
            const result = await waitState(id, "aborted", stopNow ? "stopped" : "playback-changed");
            if (!stopNow) assert.equal((await position()).path, rows[2].path);
            await stoppedWithSkip();
            return result;
        });
    }
}

async function edits() {
    for (const add of [false, true]) {
        await test("等待切入时" + (add ? "加入" : "移除") + "跳过静音区域，报告 chain-changed，A 原样播放", async () => {
            await setDsps(...(add ? [] : [skip]));
            await startCapture();
            await play();
            const id = await submit();
            assert.equal((await state(id)).state, "pending");
            if (add) await invoke("dsp.addDsp", { guid: skip });
            else {
                await assertHead();
                await invoke("dsp.removeDsp", { index: 1 });
            }
            const terminal = await waitState(id, "aborted", "chain-changed");
            const samples = await compare([original(1, 0, 2.25)]);
            assert.equal((await position()).path, rows[0].path);
            if (add) await stoppedWithSkip();
            else await verifyStopped();
            return { terminal, samples };
        });
    }
    for (const ids of [[crossfade], [skip, crossfade]]) {
        await test("拒绝交叉渐变器并在错误中指明它的 GUID，链长 " + ids.length, async () => {
            await setDsps(...ids);
            await play();
            const reply = await raw("audio.commitSplice", { id: await upload(), ...timing() });
            const error = refused(reply, "incompatible-chain", "NOT_SUPPORTED");
            assert.ok(error.message.toUpperCase().includes(crossfade));
            assert.ok(!error.message.toUpperCase().includes(skip));
            assert.deepEqual(await guids(), ids);
            await stop();
            await noLeaks();
            return error;
        });
    }
}

async function restorePreset() {
    await test("停止后恢复跳过静音区域的顺序和逐字节相同的配置文件", async () => {
        await setDsps();
        await verifyStopped();
        await invoke("dsp.addDsp", { guid: skip });
        const before = await chain();
        const bytes = await until(() => {
            const file = readFileSync(profile);
            return file.length > entry.bytes.length && file;
        }, "保存跳过静音区域");
        await play();
        const id = await submit();
        await assertHead();
        await until(() => readFileSync(profile).length > bytes.length, "保存含过渡的链");
        await waitState(id, "finished");
        await stoppedWithSkip();
        assert.deepEqual(await chain(), before);
        await until(() => readFileSync(profile).equals(bytes), "恢复跳过静音区域的配置");
        await setDsps();
        await verifyStopped();
        return { before, comparedBytes: bytes.length };
    });
}

let fatalError;
try {
    if (!profile) throw blockedError("请设置 FB2K_LIVE_DIR 以核对隔离实例的 DSP 配置文件");
    await setup();
    if (!entry.bytes) throw blockedError("隔离实例没有 config.fb2k-dsp");
    await consecutive();
    await silentAndRepeatingInputs();
    await afterCut();
    await edits();
    await restorePreset();
} catch (error) {
    fatalError = error;
    console.error(error);
} finally {
    await cleanup();
}
const durationMs = Date.now() - started;
recorder.assertCase("运行时间不超过 90 秒", durationMs <= 90000, durationMs, 90000);
process.exit(report({ recorder, fatalError, blocked: Boolean(fatalError?.blocked), extra: { durationMs } }));
