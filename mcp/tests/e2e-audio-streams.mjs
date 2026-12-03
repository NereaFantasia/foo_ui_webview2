/**
 * Covers the audio stream selection of multi-stream files: audio.getAudioStreams,
 * audio.getAudioStreamSelection and audio.setAudioStream with the
 * audio:audioStreamChanged event, and the restart of the playing track.
 *
 * Fixtures are silent files ffmpeg writes into FB2K_E2E_STREAM_FIXTURE_DIR (default
 * E:\FB2K\e2e-fixtures\audio-streams), outside the monitored library folders. The streams of a file
 * differ in codec, sample rate and channel count, so the visualization stream tells which one is
 * decoded: stream 0 is 44.1 kHz stereo, stream 1 is 48 kHz mono. The visualization stream carries
 * the output of the DSP chain, and a processor such as an upmixer changes the channel count, so
 * channel counts are compared only while the chain is empty. The suite is blocked when ffmpeg is
 * not on the PATH.
 *
 * Playback cases play a scratch playlist this suite creates and removes. Every preference the
 * suite writes is cleared again.
 *
 * Usage: node mcp/tests/e2e-audio-streams.mjs
 * Environment: FB2K_CDP_PORT, FB2K_E2E_TIMEOUT_MS, FB2K_E2E_STREAM_FIXTURE_DIR.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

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
const FIXTURE_DIR = process.env.FB2K_E2E_STREAM_FIXTURE_DIR || "E:\\FB2K\\e2e-fixtures\\audio-streams";
const SPECTRUM_ID = `e2e-streams-${Date.now().toString(36)}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Fixtures

function ffmpeg(args) {
    const run = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { encoding: "utf8" });
    if (run.error || run.status !== 0) {
        throw blockedError("ffmpeg could not write a fixture", { args, error: String(run.error?.message ?? run.stderr) });
    }
}

function ensureFixtures() {
    mkdirSync(FIXTURE_DIR, { recursive: true });
    const stereo = ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"];
    const mono = ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono"];
    const files = {
        mkv: { name: "two-audio.mkv", args: [...stereo, ...mono, "-map", "0:a", "-map", "1:a", "-c:a:0", "flac", "-c:a:1", "aac", "-b:a:1", "64k", "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=jpn", "-t", "60"] },
        mp4: { name: "two-audio.mp4", args: [...stereo, ...mono, "-map", "0:a", "-map", "1:a", "-c:a:0", "aac", "-b:a:0", "128k", "-c:a:1", "aac", "-b:a:1", "64k", "-t", "60"] },
        single: { name: "one-audio.mkv", args: [...stereo, "-c:a", "flac", "-t", "60"] },
        plain: { name: "plain.flac", args: [...stereo, "-t", "30"] },
    };
    const out = {};
    for (const [key, spec] of Object.entries(files)) {
        const path = join(FIXTURE_DIR, spec.name);
        if (!existsSync(path)) ffmpeg([...spec.args, path]);
        out[key] = path;
    }
    out.missing = join(FIXTURE_DIR, "missing.mkv");
    return out;
}

// ---------------------------------------------------------------------------
// Helpers

async function call(bridge, method, params) {
    const result = await bridge.invokeRaw(method, params);
    return result?.kind === "result" ? result.value : { success: false, thrown: JSON.stringify(result) };
}

const failure = (value, code) => value?.success === false && value.code === code;

async function streamsOf(bridge, path) {
    const res = await call(bridge, "audio.getAudioStreams", { path });
    return res.success === false ? res : res.streams;
}

async function visFormat(bridge) {
    const frame = await call(bridge, "audio.getSpectrum", { subscriptionId: SPECTRUM_ID });
    return { sampleRate: frame.sampleRate, channels: frame.channelCount };
}

async function changedEvents(collector, path) {
    await collector.drain();
    return collector.received.filter((event) => event.name === "audio:audioStreamChanged" && event.payload?.path === path);
}

// ---------------------------------------------------------------------------
// Cases

async function runListingCases(bridge, recorder, files) {
    const mkv = await streamsOf(bridge, files.mkv);
    recorder.assertCase(
        "getAudioStreams lists both streams of a Matroska file with default and selected marks",
        Array.isArray(mkv) &&
            mkv.length === 2 &&
            mkv[0].codec === "FLAC" && mkv[0].channels === 2 && mkv[0].sampleRate === 44100 && mkv[0].language === "eng" &&
            mkv[0].default === true && mkv[0].selected === true &&
            mkv[1].codec === "AAC" && mkv[1].channels === 1 && mkv[1].sampleRate === 48000 && mkv[1].language === "jpn" &&
            mkv[1].default === false && mkv[1].selected === false &&
            mkv[1].info?.codec === "AAC",
        mkv,
        "two streams, stream 0 default and selected",
    );
    const mp4 = await streamsOf(bridge, files.mp4);
    recorder.assertCase(
        "getAudioStreams lists both streams of an MP4 file",
        Array.isArray(mp4) && mp4.length === 2 && mp4[1].channels === 1 && mp4[1].sampleRate === 48000,
        mp4,
        "two streams",
    );
    const single = await streamsOf(bridge, files.single);
    recorder.assertCase("a single-stream file lists one stream", Array.isArray(single) && single.length === 1 && single[0].selected === true, single, "one selected stream");
    const plain = await streamsOf(bridge, files.plain);
    recorder.assertCase("a file whose input offers no stream information answers an empty list", Array.isArray(plain) && plain.length === 0, plain, []);
    const suffixed = await streamsOf(bridge, `${files.mkv}|subsong:0`);
    recorder.assertCase("a |subsong:N suffix is ignored", Array.isArray(suffixed) && suffixed.length === 2, suffixed, "two streams");
    const missing = await call(bridge, "audio.getAudioStreams", { path: files.missing });
    recorder.assertCase("a missing file fails with NOT_FOUND", failure(missing, "NOT_FOUND"), missing, "NOT_FOUND");

    const selection = await call(bridge, "audio.getAudioStreamSelection", { path: files.mkv });
    recorder.assertCase("getAudioStreamSelection reports stream 0 without a preference", selection.selectedIndex === 0, selection, 0);
    const none = await call(bridge, "audio.getAudioStreamSelection", { path: files.plain });
    recorder.assertCase("getAudioStreamSelection reports null without stream information", none.success !== false && none.selectedIndex === null, none, null);
}

async function runSetCases(bridge, recorder, collector, files) {
    const outOfRange = await call(bridge, "audio.setAudioStream", { path: files.mkv, index: 5 });
    recorder.assertCase("an index beyond the stream count fails with INVALID_PARAMS", failure(outOfRange, "INVALID_PARAMS"), outOfRange, "INVALID_PARAMS");
    const unsupported = await call(bridge, "audio.setAudioStream", { path: files.plain, index: 0 });
    recorder.assertCase("a file without selectable streams fails with NOT_SUPPORTED", failure(unsupported, "NOT_SUPPORTED"), unsupported, "NOT_SUPPORTED");
    const missing = await call(bridge, "audio.setAudioStream", { path: files.missing, index: 0 });
    recorder.assertCase("a missing file fails with NOT_FOUND", failure(missing, "NOT_FOUND"), missing, "NOT_FOUND");

    const before = (await changedEvents(collector, files.mkv)).length;
    const set = await call(bridge, "audio.setAudioStream", { path: files.mkv, index: 1, restart: false });
    recorder.assertCase("setAudioStream answers the selected index without a restart", set.success !== false && set.selectedIndex === 1 && set.restarted === false, set, "selectedIndex 1, restarted false");
    await sleep(600);
    const events = (await changedEvents(collector, files.mkv)).slice(before);
    recorder.assertCase("a changed selection sends audio:audioStreamChanged", events.length >= 1 && events.at(-1).payload.selectedIndex === 1, events.map((e) => e.payload), "selectedIndex 1");
    const flags = await streamsOf(bridge, files.mkv);
    recorder.assertCase("getAudioStreams marks the preferred stream as selected", Array.isArray(flags) && flags[0].selected === false && flags[1].selected === true && flags[0].default === true, flags, "stream 1 selected");
    const selection = await call(bridge, "audio.getAudioStreamSelection", { path: files.mkv });
    recorder.assertCase("getAudioStreamSelection follows the preference", selection.selectedIndex === 1, selection, 1);

    const seen = (await changedEvents(collector, files.mkv)).length;
    const again = await call(bridge, "audio.setAudioStream", { path: files.mkv, index: 1, restart: false });
    await sleep(600);
    const afterAgain = (await changedEvents(collector, files.mkv)).length;
    recorder.assertCase("setting the same stream again sends no event", again.success !== false && afterAgain === seen, { again, seen, afterAgain }, "no new event");

    const cleared = await call(bridge, "audio.setAudioStream", { path: files.mkv, restart: false });
    recorder.assertCase("omitting index restores the default stream", cleared.success !== false && cleared.selectedIndex === 0, cleared, 0);
}

async function runRestartCases(bridge, recorder, files) {
    const name = `e2e-audio-streams-${Date.now().toString(36)}`;
    const created = await call(bridge, "playlist.create", { name });
    if (created.success === false) throw new Error(`playlist.create failed: ${JSON.stringify(created)}`);
    const index = created.index;
    const dsps = ((await call(bridge, "dsp.getChain")).dsps ?? []).map((entry) => entry.name);
    const formatIs = (observed, sampleRate, channels) =>
        observed.sampleRate === sampleRate && (dsps.length > 0 || observed.channels === channels);
    const seen = (observed) => (dsps.length > 0 ? { ...observed, dsps } : observed);
    const want = (sampleRate, channels) => (dsps.length > 0 ? `${sampleRate}, channels not compared` : `${sampleRate}/${channels}`);
    try {
        await call(bridge, "playlist.addPathsSequential", { playlist: index, paths: [files.mkv, files.mp4] });
        await call(bridge, "audio.subscribeSpectrum", { subscriptionId: SPECTRUM_ID, output: "bins", channels: "mix", fps: 5 });

        for (const [label, path, row] of [["Matroska", files.mkv, 0], ["MP4", files.mp4, 1]]) {
            await call(bridge, "playlist.playTrack", { playlist: index, index: row });
            await sleep(2000);
            await call(bridge, "playback.setPosition", { position: 20 });
            await sleep(1000);
            const start = await visFormat(bridge);
            const positionBefore = (await call(bridge, "playback.getPosition")).position;
            recorder.assertCase(`${label}: the default stream plays first (44.1 kHz stereo)`, formatIs(start, 44100, 2), seen(start), want(44100, 2));

            const set = await call(bridge, "audio.setAudioStream", { path, index: 1 });
            recorder.assertCase(`${label}: setAudioStream restarts the playing track`, set.success !== false && set.restarted === true && set.selectedIndex === 1, set, "restarted true");
            await sleep(2000);
            const after = await visFormat(bridge);
            const positionAfter = (await call(bridge, "playback.getPosition")).position;
            recorder.assertCase(`${label}: the selected stream plays after the restart (48 kHz mono)`, formatIs(after, 48000, 1), seen(after), want(48000, 1));
            recorder.assertCase(
                `${label}: the restart continues at the old position`,
                positionAfter >= positionBefore - 1 && positionAfter <= positionBefore + 6,
                { positionBefore, positionAfter },
                "within a few seconds of the old position",
            );
            await call(bridge, "audio.setAudioStream", { path, restart: false });
        }

        await call(bridge, "playlist.playTrack", { playlist: index, index: 0 });
        await sleep(2000);
        await call(bridge, "playback.setPosition", { position: 30 });
        await sleep(800);
        await call(bridge, "playback.pause");
        await sleep(500);
        const paused = await call(bridge, "audio.setAudioStream", { path: files.mkv, index: 1 });
        await sleep(2000);
        const state = await call(bridge, "playback.getState");
        const position = (await call(bridge, "playback.getPosition")).position;
        recorder.assertCase("a paused track stays paused at its position after the restart", paused.restarted === true && state.state === "paused" && Math.abs(position - 30) < 2, { paused, state: state.state, position }, "paused near 30 s");

        const keep = await call(bridge, "audio.setAudioStream", { path: files.mkv, index: 0, restart: false });
        await call(bridge, "playback.play");
        await sleep(1500);
        const unchanged = await visFormat(bridge);
        recorder.assertCase("restart false leaves the playing stream until the next opening", keep.restarted === false && formatIs(unchanged, 48000, 1), { keep, unchanged: seen(unchanged) }, `still ${want(48000, 1)}`);
    } finally {
        await call(bridge, "playback.stop");
        await call(bridge, "audio.setAudioStream", { path: files.mkv, restart: false });
        await call(bridge, "audio.setAudioStream", { path: files.mp4, restart: false });
        await call(bridge, "audio.unsubscribeSpectrum", { subscriptionId: SPECTRUM_ID });
        const all = await call(bridge, "playlist.getAll");
        const mine = all.playlists?.find((entry) => entry.name === name);
        if (mine) await call(bridge, "playlist.remove", { playlist: mine.index });
    }
}

// ---------------------------------------------------------------------------
// Entry

const recorder = createRecorder();
let client;
let blocked = false;
let fatalError;

try {
    const connection = await connectBridgePage();
    client = connection.client;
    const bridge = createBridge(client.Runtime, { invokeTimeoutMs });
    await requireResponsiveBridge(bridge, { probeId: "audio-streams" });

    const files = ensureFixtures();
    const collector = await createEventCollector(bridge, ["audio:audioStreamChanged"], { collectorId: `streams-${Date.now().toString(36)}` });
    try {
        await runListingCases(bridge, recorder, files);
        await runSetCases(bridge, recorder, collector, files);
        await runRestartCases(bridge, recorder, files);
    } finally {
        await collector.stop();
    }
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
    console.error(`${blocked ? "BLOCKED" : "ERROR"}: ${error?.message || error}`);
} finally {
    await closeClient(client);
}

process.exit(report({ recorder, blocked, fatalError, extra: { targetPort: resolvePort(), invokeTimeoutMs } }));
