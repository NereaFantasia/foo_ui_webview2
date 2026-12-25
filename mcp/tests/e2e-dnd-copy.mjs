import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import CDP from 'chrome-remote-interface';
import {
    closeClient, connectBridgePage, createBridge, createEventCollector,
    createRecorder, report, requireResponsiveBridge, resolvePort,
} from './lib/e2e-harness.mjs';

const recorder = createRecorder();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const runId = Date.now().toString();
const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'fb2k-dnd-copy-'));
const audio = path.join(directory, 'sample.wav');
const wave = Buffer.alloc(44 + 16000);
wave.write('RIFF'); wave.writeUInt32LE(wave.length - 8, 4); wave.write('WAVEfmt ', 8);
wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
wave.writeUInt32LE(8000, 24); wave.writeUInt32LE(16000, 28);
wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34); wave.write('data', 36);
wave.writeUInt32LE(16000, 40);
await fs.writeFile(audio, wave);

let client, bridge, collector, popupClient, popupId, fatalError, before;
const owned = new Map();
const sources = new Set();
const tickets = new Set();
const outcomes = [];
const prefix = `e2e COPY ${runId}`;

function check(name, condition, observed) {
    recorder.assertCase(name, condition, observed, true);
    assert.ok(condition, name);
}
async function ok(method, params = {}, target = bridge) {
    const result = await target.invoke(method, params);
    assert.equal(result.success, true, JSON.stringify(result));
    return result;
}
async function readItems(guid) {
    const items = [];
    for (let start = 0;;) {
        const page = await ok('playlist.getTracks', { playlistGuid: guid, start, count: 256, fields: ['handle'] });
        items.push(...page.tracks.map(row => row.handle));
        start += page.tracks.length;
        if (start >= page.total || !page.tracks.length) return items;
    }
}
async function publicState() {
    const lists = await ok('playlist.getAll');
    const playlists = [];
    for (const list of lists.playlists) {
        playlists.push({ guid: list.guid, name: list.name, items: await readItems(list.guid),
            selection: (await ok('playlist.getSelection', { playlistGuid: list.guid })).items,
            focus: (await ok('playlist.getFocusedTrack', { playlistGuid: list.guid })).index });
    }
    return { playlists, queue: await ok('queue.get') };
}
async function resolve(handles) {
    const receipt = await ok('dnd.resolveAsync', { handles });
    sources.add(receipt.operationId);
    for (let i = 0; i < 400; ++i) {
        const state = await ok('dnd.getResolveState', { operationId: receipt.operationId });
        if (state.status !== 'pending') {
            assert.equal(state.status, 'ready', JSON.stringify(state));
            return receipt.operationId;
        }
        await sleep(50);
    }
    throw new Error('Resolve did not complete');
}
async function makeList(suffix, autoplaylist = false) {
    const name = `${prefix} ${suffix}`;
    const made = autoplaylist
        ? await ok('playlist.createAutoplaylist', { name, query: `%path% IS "never-match-${runId}"` })
        : await ok('playlist.create', { name });
    owned.set(made.guid, { name, expected: [] });
    return made.guid;
}
async function prepare(source, guid, options = {}) {
    const result = await ok('dnd.prepareCopy', {
        resolveOperationId: source, playlistGuid: guid, placement: 'append', ...options,
    });
    tickets.add(result.copyId);
    return result.copyId;
}
async function state(id) {
    for (let i = 0; i < 400; ++i) {
        const result = await ok('dnd.getCopyState', { copyId: id });
        if (!['prepared', 'pending', 'committing'].includes(result.status)) {
            outcomes.push(result);
            return result;
        }
        await sleep(25);
    }
    throw new Error('COPY did not complete');
}
async function commit(id) {
    const result = await ok('dnd.commitCopy', { copyId: id });
    assert.equal(result.status, 'pending');
    return state(id);
}
async function release(id) {
    await ok('dnd.releaseCopy', { copyId: id });
    tickets.delete(id);
}
async function cleanupLists() {
    for (const [guid, entry] of owned) {
        const actual = (await ok('playlist.getAll')).playlists.find(row => row.guid === guid);
        assert.ok(actual && actual.name === entry.name, 'Owned playlist identity changed');
        assert.deepEqual(await readItems(guid), entry.expected, 'Owned playlist changed outside the confirmed test steps');
        await ok('playlist.remove', { playlistGuid: guid });
        owned.delete(guid);
    }
}
try {
    const connection = await connectBridgePage();
    client = connection.client;
    bridge = createBridge(client.Runtime, { invokeTimeoutMs: 30000 });
    await requireResponsiveBridge(bridge);
    before = await publicState();
    collector = await createEventCollector(bridge, ['dnd:copyCompleted'], { collectorId: runId });
    const source = await resolve([{ path: audio }, { path: audio }]);
    const original = await ok('dnd.getResolvedItems', { operationId: source });
    const keys = original.items.map(row => row.handle);
    const guid = await makeList('target');

    let id = await prepare(source, guid, { clearSelection: true, selectInserted: true, focusInserted: true });
    check('Preparation has no playlist writes', (await readItems(guid)).length === 0, await readItems(guid));
    const added = await commit(id);
    owned.get(guid).expected.push(...keys);
    check('Append confirms original collection and options', added.status === 'completed' && added.insertedCount === 2 &&
        added.position === 0 && added.backupReturned && added.selectionApplied && added.focusApplied, added);
    assert.deepEqual(await readItems(guid), keys);
    assert.deepEqual((await ok('playlist.getSelection', { playlistGuid: guid })).items, [0, 1]);
    assert.equal((await ok('playlist.getFocusedTrack', { playlistGuid: guid })).index, 0);
    const repeated = await ok('dnd.commitCopy', { copyId: id });
    check('Repeated commit does not duplicate insertion', repeated.status === 'completed' &&
        (await readItems(guid)).length === 2, repeated);
    await ok('playlist.undo', { playlistGuid: guid }); owned.get(guid).expected = [];
    check('One undo removes the complete COPY', (await readItems(guid)).length === 0, await readItems(guid));
    await ok('playlist.redo', { playlistGuid: guid }); owned.get(guid).expected = [...keys];
    await release(id);

    let snapshot = await ok('dnd.getPlaylistSnapshot', { playlistGuid: guid, start: 0, count: 1 });
    check('Snapshot returns a continuous versioned page', snapshot.count === 1 && snapshot.total === 2 &&
        snapshot.items[0].handle === keys[0] && snapshot.contentVersion.length > 0, snapshot);
    const beyond = await ok('dnd.getPlaylistSnapshot', { playlistGuid: guid, start: 99 });
    check('Snapshot preserves out-of-range start', beyond.start === 99 && beyond.count === 0, beyond);
    await ok('playlist.setSelection', { playlistGuid: guid, indices: [1] });
    await ok('playlist.setFocusedTrack', { playlistGuid: guid, index: 1 });
    check('Selection and focus preserve content version', (await ok('dnd.getPlaylistSnapshot', { playlistGuid: guid })).contentVersion === snapshot.contentVersion, snapshot);
    id = await prepare(source, guid, { placement: 'insert', position: 1, contentVersion: snapshot.contentVersion });
    const inserted = await commit(id);
    owned.get(guid).expected.splice(1, 0, ...keys);
    check('Precise insertion uses the original version', inserted.status === 'completed' && inserted.position === 1 &&
        inserted.insertedCount === 2 && !inserted.selectionApplied && !inserted.focusApplied, inserted);
    assert.deepEqual(await readItems(guid), owned.get(guid).expected);
    await release(id);

    snapshot = await ok('dnd.getPlaylistSnapshot', { playlistGuid: guid });
    id = await prepare(source, guid, { placement: 'insert', position: 0, contentVersion: snapshot.contentVersion });
    await ok('playlist.reorder', { playlistGuid: guid, newOrder: [3, 2, 1, 0] });
    const stale = await commit(id);
    check('Identical-handle reorder invalidates prepared insertion', stale.status === 'failed' &&
        stale.failureCode === 'STALE_TARGET' && !stale.backupAttempted, stale);
    await release(id);

    id = await prepare(source, guid);
    const cancel = await ok('dnd.cancelCopy', { copyId: id });
    check('Prepared cancellation is side-effect free', cancel.status === 'cancelled' && !cancel.tooLate, cancel);
    assert.equal((await ok('dnd.commitCopy', { copyId: id })).status, 'cancelled');
    await release(id);

    for (const [clearSelection, selectInserted] of [[true, false], [false, true]]) {
        const oldCount = owned.get(guid).expected.length;
        await ok('playlist.setSelection', { playlistGuid: guid, indices: [0] });
        id = await prepare(source, guid, { clearSelection, selectInserted });
        const result = await commit(id);
        owned.get(guid).expected.push(...keys);
        check('Selection combination is confirmed', result.status === 'completed' && result.selectionApplied, result);
        assert.deepEqual((await ok('playlist.getSelection', { playlistGuid: guid })).items,
            selectInserted ? [0, oldCount, oldCount + 1] : []);
        await release(id);
    }

    const empty = await resolve([]);
    id = await prepare(empty, guid, { clearSelection: true, selectInserted: true, focusInserted: true });
    const beforeEmpty = { items: await readItems(guid), selection: await ok('playlist.getSelection', { playlistGuid: guid }),
        focus: await ok('playlist.getFocusedTrack', { playlistGuid: guid }) };
    const zero = await commit(id);
    check('Empty source skips backup and options', zero.status === 'completed' && zero.insertedCount === 0 &&
        !zero.backupAttempted && !zero.selectionApplied && !zero.focusApplied && zero.position === undefined, zero);
    assert.deepEqual({ items: await readItems(guid), selection: await ok('playlist.getSelection', { playlistGuid: guid }),
        focus: await ok('playlist.getFocusedTrack', { playlistGuid: guid }) }, beforeEmpty);
    await release(id);
    const beforeNew = (await ok('playlist.getAll')).playlists.map(row => row.guid);
    const newName = `${prefix}-created`;
    const newTicket = await ok('dnd.prepareNewPlaylistCopy', {
        resolveOperationId: source, name: newName, selectInserted: true, focusInserted: true,
    });
    tickets.add(newTicket.copyId);
    check('New playlist preparation does not create a playlist',
        JSON.stringify((await ok('playlist.getAll')).playlists.map(row => row.guid)) === JSON.stringify(beforeNew), newTicket);
    const created = await commit(newTicket.copyId);
    if (created.actualPlaylistGuid) owned.set(created.actualPlaylistGuid, { name: newName, expected: [...keys] });
    check('New playlist COPY confirms creation and original tracks', created.status === 'completed' &&
        created.playlistCreated && created.creationReturned && created.insertedCount === keys.length &&
        created.selectionApplied && created.focusApplied && created.playlistGuid === '', created);
    assert.ok(created.actualPlaylistGuid);
    assert.deepEqual(await readItems(created.actualPlaylistGuid), keys);
    const newCount = (await ok('playlist.getAll')).playlists.length;
    const duplicateNew = await ok('dnd.commitCopy', { copyId: newTicket.copyId });
    check('Repeated new playlist commit creates nothing else', duplicateNew.status === 'completed' &&
        (await ok('playlist.getAll')).playlists.length === newCount, duplicateNew);
    await ok('playlist.undo', { playlistGuid: created.actualPlaylistGuid });
    owned.get(created.actualPlaylistGuid).expected = [];
    check('New playlist undo removes tracks but preserves the playlist',
        (await readItems(created.actualPlaylistGuid)).length === 0 &&
        (await ok('playlist.getAll')).playlists.some(row => row.guid === created.actualPlaylistGuid), created.actualPlaylistGuid);
    await release(newTicket.copyId);

    const emptyNewTicket = await ok('dnd.prepareNewPlaylistCopy', { resolveOperationId: empty, name: '' });
    tickets.add(emptyNewTicket.copyId);
    const emptyNew = await commit(emptyNewTicket.copyId);
    check('Empty new playlist COPY creates no playlist', emptyNew.status === 'completed' &&
        emptyNew.insertedCount === 0 && !emptyNew.creationAttempted && !emptyNew.playlistCreated &&
        !emptyNew.actualPlaylistGuid && (await ok('playlist.getAll')).playlists.length === newCount, emptyNew);
    await release(emptyNewTicket.copyId);
    await ok('dnd.releaseResolved', { operationId: empty }); sources.delete(empty);

    const locked = await makeList('locked', true);
    id = await prepare(source, locked);
    const refused = await commit(id);
    check('Real autoplaylist lock refuses insertion after backup', refused.status === 'failed' &&
        refused.failureCode === 'LOCKED' && refused.insertedCount === 0 && refused.backupAttempted, refused);
    await release(id);

    id = await prepare(source, guid);
    const popup = await ok('window.createPopup', { url: 'index.html', title: prefix, width: 400, height: 300 });
    popupId = popup.windowId;
    let target;
    for (let i = 0; i < 100 && !target; ++i) {
        target = (await CDP.List({ port: resolvePort() })).find(page => page.type === 'page' && page.url.includes(`windowId=${popupId}`));
        if (!target) await sleep(50);
    }
    assert.ok(target);
    popupClient = await CDP({ port: resolvePort(), target });
    const other = createBridge(popupClient.Runtime);
    await requireResponsiveBridge(other);
    for (const method of ['dnd.getCopyState', 'dnd.commitCopy', 'dnd.cancelCopy', 'dnd.releaseCopy']) {
        const result = await other.invoke(method, { copyId: id });
        check('Another document cannot use a COPY ticket', result.code === 'NOT_FOUND', { method, result });
    }
    await ok('window.closePopup', { windowId: popupId }); popupId = undefined;
    await closeClient(popupClient); popupClient = undefined;
    await release(id);

    id = await prepare(source, guid);
    await ok('dnd.releaseResolved', { operationId: source }); sources.delete(source);
    const lost = await commit(id);
    check('Released source cannot be committed but its failure is queryable',
        lost.status === 'failed' && lost.failureCode === 'NOT_FOUND' && !lost.backupAttempted, lost);
    await release(id);
    await collector.drain();
    check('Each terminal state is delivered once', outcomes.every(row =>
        collector.received.filter(event => event.payload.copyId === row.copyId).length === 1),
        { outcomes, events: collector.received });
    await cleanupLists();
    assert.deepEqual(await publicState(), before);
    check('Original playlists, selection, focus and queue are restored', true, before);
} catch (error) {
    fatalError = error;
} finally {
    if (bridge) {
        if (popupId) await bridge.invoke('window.closePopup', { windowId: popupId }).catch(() => {});
        for (const copyId of tickets) {
            await bridge.invoke('dnd.cancelCopy', { copyId }).catch(() => {});
            await bridge.invoke('dnd.releaseCopy', { copyId }).catch(() => {});
        }
        for (const operationId of sources) {
            await bridge.invoke('dnd.cancelResolve', { operationId }).catch(() => {});
            await bridge.invoke('dnd.releaseResolved', { operationId }).catch(() => {});
        }
        try { await cleanupLists(); } catch (error) { fatalError ??= error; }
    }
    if (collector) await collector.stop();
    await closeClient(popupClient);
    await closeClient(client);
}
process.exitCode = report({ recorder, fatalError, extra: { runId, directory, outcomes,
    remainingFixtures: [...owned] } });
