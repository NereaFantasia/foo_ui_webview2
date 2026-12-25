import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import CDP from 'chrome-remote-interface';
import {
    closeClient, connectBridgePage, createBridge, createEventCollector,
    createRecorder, report, requireResponsiveBridge, resolvePort,
} from './lib/e2e-harness.mjs';

const recorder = createRecorder();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const runId = Date.now().toString();
const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'fb2k-dnd-resolve-'));
const audio = path.join(directory, 'sample.wav');
const cue = path.join(directory, 'sample.cue');
const list = path.join(directory, 'large.m3u');
const denied = path.join(directory, 'denied.m3u');
const wave = Buffer.alloc(44 + 16000);
wave.write('RIFF'); wave.writeUInt32LE(wave.length - 8, 4); wave.write('WAVEfmt ', 8);
wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
wave.writeUInt32LE(8000, 24); wave.writeUInt32LE(16000, 28);
wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34); wave.write('data', 36);
wave.writeUInt32LE(16000, 40);
await fs.writeFile(audio, wave);
await fs.writeFile(cue, 'FILE "sample.wav" WAVE\n  TRACK 01 AUDIO\n    INDEX 01 00:00:00\n  TRACK 02 AUDIO\n    INDEX 01 00:00:30\n');
await fs.writeFile(list, '#EXTM3U\n' + Array(2300).fill(audio).join('\n'));
await fs.writeFile(denied, '#EXTM3U\nC:\\Windows\\dnd-resolve-missing.wav\n');

const held = new Map();
const server = http.createServer((request, response) => {
    held.set(request.url, response);
    response.on('close', () => held.delete(request.url));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const slowUrl = key => `http://127.0.0.1:${server.address().port}/${key}.m3u`;
async function waitHeld(key) {
    const deadline = Date.now() + 10000;
    while (!held.has(`/${key}.m3u`)) {
        if (Date.now() > deadline) throw new Error(`Native request ${key} never arrived`);
        await sleep(30);
    }
}
function releaseHeld(key) {
    const response = held.get(`/${key}.m3u`);
    if (response) response.writeHead(200, { 'Content-Type': 'audio/x-mpegurl', Connection: 'close' }).end(`#EXTM3U\n${audio}\n`);
}

let client;
let bridge;
let collector;
let popupClient;
let popupId;
let fatalError;
let before;
const ids = new Set();
const observations = [];

function check(name, condition, observed, expected = true) {
    recorder.assertCase(name, condition, observed, expected);
}
async function accept(params, target = bridge) {
    const receipt = await target.invoke('dnd.resolveAsync', params);
    assert.equal(receipt.success, true, JSON.stringify(receipt));
    assert.match(receipt.operationId, /^[a-f0-9]{32}$/);
    assert.equal(receipt.status, 'pending');
    if (target === bridge) ids.add(receipt.operationId);
    return receipt.operationId;
}
async function terminal(id, target = bridge) {
    const deadline = Date.now() + 30000;
    for (;;) {
        const state = await target.invoke('dnd.getResolveState', { operationId: id });
        assert.equal(state.success, true, JSON.stringify(state));
        if (state.status !== 'pending') { observations.push({ id, state }); return state; }
        if (Date.now() > deadline) throw new Error(`Operation ${id} did not finish`);
        await sleep(30);
    }
}
async function release(id, target = bridge) {
    const result = await target.invoke('dnd.releaseResolved', { operationId: id });
    assert.equal(result.success, true, JSON.stringify(result));
    ids.delete(id);
}
async function snapshot() {
    const lists = await bridge.invoke('playlist.getAll', {});
    assert.equal(lists.success, true);
    const playlists = [];
    for (const entry of lists.playlists) {
        const tracks = [];
        for (let start = 0;;) {
            const page = await bridge.invoke('playlist.getTracks', { playlistGuid: entry.guid, start, count: 1000, fields: ['handle'] });
            assert.equal(page.success, true);
            tracks.push(...page.tracks.map(track => track.handle));
            start += page.tracks.length;
            if (start >= page.total || !page.tracks.length) break;
        }
        playlists.push({ guid: entry.guid, name: entry.name, tracks });
    }
    const queue = await bridge.invoke('queue.get', {});
    assert.equal(queue.success, true);
    return { playlists, queue: queue.items.map(item => ({ handle: item.handle, playlistGuid: item.playlistGuid, playlistItem: item.playlistItem })) };
}

try {
    const connection = await connectBridgePage();
    client = connection.client;
    bridge = createBridge(client.Runtime, { invokeTimeoutMs: 30000 });
    await requireResponsiveBridge(bridge, { probeId: runId });
    collector = await createEventCollector(bridge, ['dnd:resolveCompleted'], { collectorId: runId });
    before = await snapshot();

    for (const params of [{}, { paths: [], handles: [] }, { handles: [], noFilter: false },
        { handles: [{ path: audio, subsong: -1 }] }, { handles: [{ path: audio, subsong: 4294967296 }] }]) {
        const result = await bridge.invoke('dnd.resolveAsync', params);
        check('Invalid input is rejected before acceptance', result.code === 'INVALID_PARAMS' && !result.operationId, result);
    }
    const tooMany = await bridge.invoke('dnd.resolveAsync', { paths: Array(257).fill(audio) });
    check('Input item quota', tooMany.code === 'RESOURCE_LIMIT', tooMany);
    const suffix = await bridge.invoke('dnd.resolveAsync', { paths: [audio + '|subsong:1'] });
    check('Path input rejects a subsong suffix', suffix.code === 'INVALID_PATH', suffix);
    const deniedInput = await bridge.invoke('dnd.resolveAsync', { paths: ['C:\\Windows\\dnd-resolve-missing.wav'] });
    check('Input MediaRead denial', deniedInput.code === 'PERMISSION_DENIED', deniedInput);
    const unknown = await bridge.invoke('dnd.getResolveState', { operationId: 'unknown' });
    check('Unknown ID is hidden', unknown.code === 'NOT_FOUND', unknown);

    for (const params of [{ paths: [] }, { handles: [] }]) {
        const id = await accept(params);
        const state = await terminal(id);
        check('Empty input has a ready empty result', state.status === 'ready' && state.count === 0 && !state.nativePending, state);
        const name = await bridge.invoke('dnd.suggestPlaylistName', { operationId: id });
        check('Empty collection has no invented name', name.success && !name.available && name.name === '', name);
        await release(id);
    }

    const handleId = await accept({ handles: [{ path: audio }, { path: audio }, { path: cue, subsong: 2 }] });
    const handleState = await terminal(handleId);
    const page = await bridge.invoke('dnd.getResolvedItems', { operationId: handleId, start: 0, count: 2 });
    const next = await bridge.invoke('dnd.getResolvedItems', { operationId: handleId, start: 2, count: 2 });
    check('Handle order, duplicates and subsongs survive', handleState.count === 3 && page.count === 2 && next.count === 1 &&
        page.items[0].handle === audio && page.items[1].handle === audio && next.items[0].subsong === 2 && next.items[0].index === 2,
        { page, next, handleState });
    const emptyPage = await bridge.invoke('dnd.getResolvedItems', { operationId: handleId, start: Number.MAX_SAFE_INTEGER, count: 256 });
    check('Paging past the end echoes the requested start', emptyPage.start === Number.MAX_SAFE_INTEGER && emptyPage.count === 0, emptyPage);
    const zeroPage = await bridge.invoke('dnd.getResolvedItems', { operationId: handleId, count: 0 });
    check('Page count zero is invalid', zeroPage.code === 'INVALID_PARAMS', zeroPage);
    const suggestion = await bridge.invoke('dnd.suggestPlaylistName', { operationId: handleId });
    check('Naming returns the native availability contract', suggestion.success && typeof suggestion.available === 'boolean' &&
        (suggestion.available || suggestion.name === ''), suggestion);
    await bridge.invoke('dnd.cancelResolve', { operationId: handleId });
    const cancelledPage = await bridge.invoke('dnd.getResolvedItems', { operationId: handleId });
    check('Ready cancellation prevents subsequent reads', cancelledPage.code === 'CANCELLED', cancelledPage);
    await release(handleId);
    check('Released ID is hidden', (await bridge.invoke('dnd.getResolveState', { operationId: handleId })).code === 'NOT_FOUND');

    for (const noFilter of [false, true]) {
        const id = await accept({ paths: [cue], noFilter });
        const state = await terminal(id);
        const result = await bridge.invoke('dnd.getResolvedItems', { operationId: id });
        check('Native CUE expansion', state.status === 'ready' && state.count === 2 && result.items[0].subsong === 1 && result.items[1].subsong === 2,
            { noFilter, state, result });
        await release(id);
    }

    const largeId = await accept({ paths: [list], noFilter: true });
    const largeState = await terminal(largeId);
    check('Oversized native result is rejected', largeState.status === 'failed' && largeState.failureCode === 'RESOURCE_LIMIT', largeState);
    await release(largeId);
    const deniedId = await accept({ paths: [denied], noFilter: true });
    const deniedState = await terminal(deniedId);
    check('Result MediaRead denial rejects the whole result', deniedState.status === 'failed' && deniedState.failureCode === 'PERMISSION_DENIED', deniedState);
    await release(deniedId);

    const slowId = await accept({ paths: [slowUrl('logical')] });
    await waitHeld('logical');
    const cancel = await bridge.invoke('dnd.cancelResolve', { operationId: slowId });
    const busy = await bridge.invoke('dnd.resolveAsync', { handles: [] });
    const pendingRelease = await bridge.invoke('dnd.releaseResolved', { operationId: slowId });
    check('Logical cancellation keeps native occupancy', cancel.cancellationRequested && cancel.nativePending && busy.code === 'BUSY' &&
        pendingRelease.code === 'OPERATION_PENDING', { cancel, busy, pendingRelease });
    releaseHeld('logical');
    check('Actual callback completes logical cancellation', (await terminal(slowId)).status === 'cancelled');
    await release(slowId);

    const quotaIds = [];
    for (let i = 0; i < 2; ++i) { const id = await accept({ handles: [] }); await terminal(id); quotaIds.push(id); }
    check('Terminal records count toward document quota', (await bridge.invoke('dnd.resolveAsync', { handles: [] })).code === 'RESOURCE_LIMIT');

    const popup = await bridge.invoke('window.createPopup', { url: 'index.html', title: 'DnD resolve ownership', width: 400, height: 300 });
    assert.equal(popup.success, true);
    popupId = popup.windowId;
    let target;
    for (let i = 0; i < 100 && !target; ++i) {
        target = (await CDP.List({ port: resolvePort() })).find(page => page.type === 'page' && page.url.includes(`windowId=${popupId}`));
        if (!target) await sleep(50);
    }
    assert.ok(target, 'Popup CDP target');
    popupClient = await CDP({ port: resolvePort(), target });
    const popupBridge = createBridge(popupClient.Runtime, { invokeTimeoutMs: 30000 });
    await requireResponsiveBridge(popupBridge);
    check('Other document cannot query or release an ID', (await popupBridge.invoke('dnd.getResolveState', { operationId: quotaIds[0] })).code === 'NOT_FOUND' &&
        (await popupBridge.invoke('dnd.releaseResolved', { operationId: quotaIds[0] })).code === 'NOT_FOUND');
    const popupOperation = await accept({ paths: [slowUrl('close')] }, popupBridge);
    await waitHeld('close');
    await bridge.invoke('window.closePopup', { windowId: popupId });
    popupId = undefined;
    check('Closing owner retains native slot', (await bridge.invoke('dnd.resolveAsync', { handles: [] })).code === 'BUSY');
    releaseHeld('close');
    await closeClient(popupClient); popupClient = undefined;
    await sleep(500);
    check('Closed document operation stays hidden', (await bridge.invoke('dnd.getResolveState', { operationId: popupOperation })).code === 'NOT_FOUND');
    for (const id of quotaIds) await release(id);

    if (process.env.FB2K_DND_RESOLVE_TTL === '1') {
        const id = await accept({ handles: [] });
        await terminal(id);
        await sleep(61000);
        check('Reading before expiry succeeds', (await bridge.invoke('dnd.getResolveState', { operationId: id })).status === 'ready');
        await sleep(59500);
        check('Reads do not extend terminal TTL', (await bridge.invoke('dnd.getResolveState', { operationId: id })).code === 'NOT_FOUND');
        ids.delete(id);
    }

    await collector.drain();
    const eventCounts = new Map();
    for (const { payload } of collector.received) eventCounts.set(payload.operationId, (eventCounts.get(payload.operationId) ?? 0) + 1);
    check('Every observed terminal emits once to its owner', observations.every(({ id }) => eventCounts.get(id) === 1),
        { observations, eventCounts: [...eventCounts] });
    const navigateId = await accept({ paths: [slowUrl('navigate')] });
    await waitHeld('navigate');
    await collector.stop();
    await client.Page.reload();
    for (let attempt = 0; attempt < 100; ++attempt) {
        await sleep(50);
        try { await requireResponsiveBridge(bridge); break; }
        catch (error) { if (attempt === 99) throw error; }
    }
    collector = await createEventCollector(bridge, ['dnd:resolveCompleted'], { collectorId: `${runId}_new` });
    check('Navigation invalidates the old document ID', (await bridge.invoke('dnd.getResolveState', { operationId: navigateId })).code === 'NOT_FOUND');
    check('Navigation does not free native work early', (await bridge.invoke('dnd.resolveAsync', { handles: [] })).code === 'BUSY');
    releaseHeld('navigate');
    await sleep(500);
    await collector.drain();
    check('New document does not receive the old completion', !collector.received.some(event => event.payload.operationId === navigateId));
    ids.delete(navigateId);
    const recoveredId = await accept({ handles: [] });
    check('Work slot recovers after the old native callback', (await terminal(recoveredId)).status === 'ready');
    await release(recoveredId);
    const oldCapabilities = await bridge.invoke('dnd.getCapabilities', {});
    const oldPaths = await bridge.invoke('dnd.getPathsAsync', {});
    const oldStart = await bridge.invoke('dnd.startDrag', {});
    check('Existing DnD endpoints retain their contracts', oldCapabilities.success && oldPaths.success && oldStart.code === 'NOT_SUPPORTED',
        { oldCapabilities, oldPaths, oldStart });
    const after = await snapshot();
    check('Playlist and queue identities are unchanged', JSON.stringify(before) === JSON.stringify(after), { before, after });
} catch (error) {
    fatalError = error;
} finally {
    for (const response of held.values()) response.destroy();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    if (bridge) {
        if (popupId) await bridge.invoke('window.closePopup', { windowId: popupId }).catch(() => {});
        for (const id of ids) {
            await bridge.invoke('dnd.cancelResolve', { operationId: id }).catch(() => {});
            await bridge.invoke('dnd.releaseResolved', { operationId: id }).catch(() => {});
        }
    }
    if (collector) await collector.stop();
    await closeClient(popupClient);
    await closeClient(client);
}
process.exitCode = report({ recorder, fatalError, blocked: Boolean(fatalError?.blocked),
    extra: { runId, directory, observations, ttlEnabled: process.env.FB2K_DND_RESOLVE_TTL === '1' } });
