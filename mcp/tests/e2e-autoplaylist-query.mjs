/**
 * Run on an idle test instance with six playable library tracks. Only playlists
 * created here are edited. Playback runs muted through the null output module.
 * The original output, volume and active playlist are restored on failure too.
 */
import { isDeepStrictEqual as same } from 'node:util';
import {
    blockedError, closeClient, connectBridgePage, createBridge, createEventCollector,
    createRecorder, report, requireResponsiveBridge, resolvePort,
} from './lib/e2e-harness.mjs';

const recorder = createRecorder();
const check = recorder.assertCase;
const runId = Date.now().toString();
const prefix = 'e2e builtin ' + runId;
const empty = 'title IS __builtin_empty_' + runId + '__';
const nullOutputId = '{EEEB07DE-C2C8-44C2-985C-C85856D96DA1}'; // foobar2000 SDK output_id_null
const eventNames = [
    'playlist:lockChanged', 'playlist:itemsAdded', 'playlist:itemsRemoved',
    'playlist:itemsReordered', 'playlist:itemsReplaced', 'playlist:undoStateChanged',
];
const owned = new Set();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rules = ({ query, sort, keepSorted }) => ({ query, sort, keepSorted });
const keys = (page) => page.tracks.map((track) => [track.path, track.subsong]);
const device = ({ outputId, deviceId }) => ({ outputId, deviceId });
let client, bridge, collector, entry, target, fatalError;

function success(value) {
    if (value?.success !== true) throw new Error('Bridge call failed ' + JSON.stringify(value));
    return value;
}

async function call(method, params) {
    return success(await bridge.invoke(method, params));
}

async function create(method, suffix, options) {
    const created = await call(method, { name: prefix + suffix, ...options });
    const playlistGuid = created.guid ?? created.playlistGuid;
    if (!playlistGuid || entry.playlists.some((list) => list.guid === playlistGuid)) {
        throw new Error('Expected a new playlist GUID');
    }
    owned.add(playlistGuid);
    return { playlistGuid };
}

const read = (ref = target) => call('playlist.getAutoplaylistQuery', ref);
const info = (ref = target) => call('playlist.getAutoplaylistInfo', ref);
const tracks = (ref = target) => call('playlist.getTracks', { ...ref, count: 12, fields: ['path', 'subsong'] });
const update = (current, patch, ref = target) => bridge.invoke('playlist.setAutoplaylistQuery', {
    ...ref, expectedQuery: current.query, expectedSort: current.sort, ...patch,
});

async function waitFor(readValue, matches) {
    const deadline = Date.now() + 6000;
    do {
        const value = await readValue();
        if (matches(value)) return value;
        await pause(40);
    } while (Date.now() < deadline);
    throw new Error('Timed out waiting for ' + matches);
}

const waitRows = (count) => waitFor(tracks, (page) => page.total === count);
const eventsSince = async (start) => (await collector.drain()).slice(start)
    .filter((event) => event.payload.playlistGuid === target.playlistGuid);

async function sampleQuery() {
    const sample = await call('library.query', {
        query: '%length_seconds% GREATER 60', limit: 32, fields: ['absolutePath', 'subsong'],
    });
    const paths = sample.tracks.filter((row) => !row.subsong && row.absolutePath).map((row) => row.absolutePath);
    if (paths.length < 6) throw blockedError('Six playable library tracks longer than a minute are required');
    const formatted = await call('titleformat.evalBatch', { pattern: '%path%', paths });
    const distinct = [...new Set(formatted.results
        .filter((row) => row.success && row.result && !/["?*]/.test(row.result))
        .map((row) => row.result))].slice(0, 6);
    const query = distinct.map((path) => '%path% IS "' + path + '"').join(' OR ');
    if (distinct.length !== 6 || (await call('library.query', { query, limit: 0 })).total !== 6) {
        throw blockedError('The six sample paths must select exactly six tracks');
    }
    return query;
}

async function checkProviders(query) {
    const native = await read();
    const metadata = await info();
    check('Both readers identify the built-in client separately from managed configuration',
        native.provider === 'builtin' && metadata.provider === 'builtin' &&
        native.source === 'sdk' && metadata.source === 'sdk' &&
        native.query === query && native.sort === '%path%' && native.keepSorted === true &&
        metadata.configAvailabilityReason === 'externalProvider',
        [native.provider, metadata.provider, metadata.configAvailabilityReason], ['builtin', 'builtin', 'externalProvider']);

    const managed = await create('playlist.createManagedAutoplaylist', ' managed', { query: empty });
    const config = await call('playlist.getAutoplaylistConfig', managed);
    const managedRead = await read(managed);
    const managedInfo = await info(managed);
    const rejected = await update(config, { query }, managed);
    check('Managed rules stay with their provider',
        [managedRead, managedInfo].every((r) => r.provider === 'managed' && r.source === 'sdk') &&
        managedRead.query === null && managedRead.sort === null && managedInfo.configAvailability === 'available' &&
        rejected.code === 'NOT_SUPPORTED' && rejected.details?.reason === 'managedProvider' &&
        same(config, await call('playlist.getAutoplaylistConfig', managed)),
        [managedRead.provider, managedInfo.provider, rejected], 'managedProvider with an unchanged revision');

    for (const ref of [target, managed]) {
        const before = await read(ref);
        const conversion = await bridge.invoke('playlist.convertToAutoplaylist', { ...ref, query: empty });
        check('Conversion cannot replace an existing ' + before.provider + ' client',
            conversion.code === 'OPERATION_FAILED' && same(before, await read(ref)),
            conversion, 'OPERATION_FAILED with the existing client intact');
    }
    await call('playlist.removeAutoplaylist', managed);
    const released = await update(config, { query }, managed);
    check('Releasing a client leaves an ordinary playlist without provider fields',
        [await read(managed), await info(managed)].every((r) =>
            !r.isAutoplaylist && !Object.hasOwn(r, 'source') && !Object.hasOwn(r, 'provider')) &&
        released.code === 'NOT_SUPPORTED' && released.details?.reason === 'notAutoplaylist',
        released, 'NOT_SUPPORTED / notAutoplaylist');
}

async function checkPreflight(query) {
    const current = await read();
    const page = await tracks();
    const start = (await collector.drain()).length;
    const args = { expectedQuery: current.query, expectedSort: current.sort, keepSorted: false };
    for (const params of [
        args, { ...args, ...target, playlist: current.playlist },
        { ...target, expectedSort: '', query }, { ...target, expectedQuery: query, sort: '' },
        { ...target, expectedQuery: query, expectedSort: current.sort },
    ]) {
        const refused = await bridge.invoke('playlist.setAutoplaylistQuery', params);
        check('Require one target, both old texts and a change (' + Object.keys(params).join(', ') + ')',
            refused.code === 'INVALID_PARAMS', refused.code, 'INVALID_PARAMS');
    }

    for (const key of ['expectedQuery', 'expectedSort']) {
        const stale = await update(current, { [key]: 'outdated', query: empty });
        check('A stale ' + key + ' exposes all three current values',
            stale.code === 'STALE_TARGET' && same(stale.details?.current, rules(current)),
            stale.code, 'STALE_TARGET with current rules');
    }

    const unchanged = success(await update(current, { query }, { playlist: current.playlist }));
    check('An identical query by index returns the same rules and GUID',
        unchanged.playlistGuid === current.playlistGuid && same(rules(current), rules(unchanged)),
        unchanged.playlistGuid, current.playlistGuid);

    for (const [label, patch, param] of [
        ['a filter refused by foobar2000', { query: 'NOT ALL', sort: '', keepSorted: false }, 'query'],
        ['blank query', { query: ' \t\n' }, 'query'],
        ['NUL in query', { query: 'a\0b' }, 'query'],
        ['NUL in sort', { sort: 'a\0b' }, 'sort'],
        ['a descending clause with a retained sort', { query: query + ' SORT DESCENDING BY %path%' }, 'sort'],
        ['an independent sort with a query sort clause', { query: query + ' SORT BY %path%', sort: '%title%' }, 'sort'],
    ]) {
        const rejected = await update(current, patch);
        check('Preflight rejects ' + label + ' before changing rules, flags or tracks',
            rejected.code === 'INVALID_PARAMS' && rejected.details?.param === param &&
            same(current, await read()) && same(page, await tracks()), rejected, 'INVALID_PARAMS / ' + param);
    }
    await pause(220);
    const received = await eventsSince(start);
    check('Refusals and an identical edit leave the client and contents untouched',
        received.length === 0 && same(page, await tracks()) && same(current, await read()),
        received, 'No lock or item events and an unchanged snapshot');
}

async function positions() {
    const rows = await tracks();
    const focus = await call('playlist.getFocusedTrack', target);
    const selected = await call('playlist.getSelection', target);
    const location = await call('playback.getCurrentTrackIndex');
    const undo = await call('playlist.getUndoState', target);
    return {
        rows, focus: focus.index, selection: selected.items, location,
        active: (await call('playlist.getActive')).guid,
        playing: (await call('playlist.getPlaying')).guid,
        state: (await call('playback.getState')).state,
        canUndo: undo.canUndo, canRedo: undo.canRedo,
    };
}

async function reverseWhilePlaying(ascending, descending) {
    await call('playlist.playTrack', { ...target, index: 1 });
    await waitFor(() => call('playback.getCurrentTrackIndex'),
        (r) => r.playlistGuid === target.playlistGuid && r.index === 1);
    await call('playlist.setFocusedTrack', { ...target, index: 2 });
    await call('playlist.setSelection', { ...target, indices: [1, 2] });
    const before = await positions();
    const current = await read();
    const start = (await collector.drain()).length;
    const result = success(await update(current, { query: descending, sort: '' }));
    const firstRead = await read();
    check('One call installs the new rules and reads them back before returning',
        result.playlist === current.playlist && result.playlistGuid === current.playlistGuid &&
        same(rules(result), { query: descending, sort: '', keepSorted: true }) &&
        same(rules(firstRead), rules(result)) && firstRead.provider === 'builtin' &&
        same(Object.keys(result).sort(), ['keepSorted', 'playlist', 'playlistGuid', 'query', 'sort', 'success']),
        { index: result.playlist, guid: result.playlistGuid, fields: Object.keys(result) },
        'Same playlist, new rules and no track count');

    const reversed = [...ascending].reverse();
    await waitFor(tracks, (page) => same(keys(page), reversed));
    await pause(150);
    const after = await positions();
    const received = await eventsSince(start);
    const order = received.map((e) => e.name);
    check('Reversing the six tracks unlocks, locks and reorders once',
        same(order, ['playlist:lockChanged', 'playlist:lockChanged', 'playlist:itemsReordered']) &&
        received[0].payload.locked === false && received[1].payload.locked === true &&
        before.rows.contentVersion !== after.rows.contentVersion &&
        received[2].payload.contentVersion === after.rows.contentVersion,
        { received, before: before.rows.contentVersion, after: after.rows.contentVersion },
        'Two lock changes followed by one new content version');
    check('The active playlist, focused track and selected tracks survive without an undo point',
        before.active === target.playlistGuid && after.active === before.active &&
        before.focus === 2 && after.focus === 3 &&
        same(before.selection, [1, 2]) && same(after.selection, [3, 4]) &&
        !before.canUndo && !after.canUndo && !before.canRedo && !after.canRedo,
        { active: after.active, focus: after.focus, selection: after.selection, canUndo: after.canUndo },
        { active: target.playlistGuid, focus: 3, selection: [3, 4], canUndo: false });
    check('The playing track stays linked to the same playlist at its new row',
        [before, after].every((s) => s.state === 'playing' && s.playing === target.playlistGuid &&
            s.location.playlistGuid === target.playlistGuid && s.location.playlist === current.playlist) &&
        before.location.index === 1 && after.location.index === 4 &&
        same(keys(before.rows)[1], keys(after.rows)[4]),
        { before: before.location, after: after.location }, 'Row 1 moves to row 4 in the same playing playlist');
}

async function checkPlayback(ascending, descending) {
    const original = device(await call('config.getOutputConfig'));
    const volume = await call('playback.getVolume');
    const silent = (await call('config.getOutputDevices')).devices.find((d) => d.outputId === nullOutputId);
    if (!silent) throw blockedError('The null output module is required for the playback check');
    try {
        await call('playback.setVolume', { volume: 0 });
        await call('config.setOutputDevice', device(silent));
        if (!same(device(await call('config.getOutputConfig')), device(silent)) ||
            (await call('playback.getVolume')).volume !== 0) {
            throw new Error('Silent playback could not be verified');
        }
        await reverseWhilePlaying(ascending, descending);
    } finally {
        await call('playback.stop');
        await waitFor(() => call('playback.getState'), (r) => r.state === 'stopped');
        await call('config.setOutputDevice', original);
        await call('playback.setVolume', { volume: volume.volume });
        const restored = device(await call('config.getOutputConfig'));
        const restoredVolume = await call('playback.getVolume');
        check('Restore the original device and volume after silent playback',
            same(restored, original) && Math.abs(restoredVolume.volume - volume.volume) < 0.001 &&
            restoredVolume.muted === volume.muted,
            { restored, restoredVolume }, { original, volume });
    }
}

async function checkFlags() {
    for (const keepSorted of [false, true]) {
        const current = await read();
        const before = await tracks();
        const start = (await collector.drain()).length;
        const result = success(await update(current, { keepSorted }));
        const immediate = await read();
        const status = await info();
        await pause(250);
        const received = await eventsSince(start);
        check('Changing only keepSorted to ' + keepSorted + ' takes effect immediately without rebuilding',
            current.keepSorted !== keepSorted && result.keepSorted === keepSorted &&
            status.keepSorted === keepSorted && immediate.keepSorted === keepSorted &&
            same(rules(result), { ...rules(current), keepSorted }) &&
            same(rules(result), rules(immediate)) && same(before, await tracks()) &&
            received.every(({ name }) => name === 'playlist:lockChanged'),
            { received, keepSorted: immediate.keepSorted, version: before.contentVersion },
            'Immediate flag change with identical tracks and content version');
    }
}

async function checkOrdering(query, ascending) {
    for (const [clause, keepSorted, reverse] of [
        ['SORT BY', true, false],
        ['SORT ASCENDING BY', true, false],
        ['SORT DESCENDING BY', true, true],
        ['SORT DESCENDING BY', false, true],
        ['SORT REVERSE BY', true, true],
    ]) {
        // An existing manual order can survive when keepSorted is false. Compare fresh fills.
        success(await update(await read(), { query: empty, sort: '', keepSorted }));
        await waitRows(0);
        const expression = query + ' ' + clause + ' %path%';
        const withOrder = success(await update(await read(), { query: expression }));
        const page = await waitRows(6);
        const actual = await read();
        const expected = reverse ? [...ascending].reverse() : ascending;
        check(clause + ' on a fresh fill with keepSorted=' + keepSorted,
            same(keys(page), expected) && same(rules(actual), rules(withOrder)) &&
            actual.query === expression && actual.sort === '' && actual.keepSorted === keepSorted &&
            (await info()).keepSorted === keepSorted,
            { order: keys(page).map((key) => ascending.findIndex((row) => same(row, key))), keepSorted: actual.keepSorted },
            reverse ? 'Exact reverse of the ascending tracks' : 'Same tracks in ascending order');
        if (clause === 'SORT BY') {
            const rejected = await update(actual, { sort: '%title%' });
            check('An independent sort cannot override a retained query sort clause',
                rejected.code === 'INVALID_PARAMS' && rejected.details?.param === 'sort' &&
                same(actual, await read()) && same(page, await tracks()), rejected, 'INVALID_PARAMS / sort');
        }
    }
}

async function checkPreviews(query, ascending) {
    const plain = await call('library.query', { query, limit: 0 });
    const ordered = query + ' SORT DESCENDING BY %path%';
    const forbidden = await bridge.invoke('library.query', { query: ordered, limit: 0 });
    const preview = await call('library.search', { query: ordered, limit: 0 });
    const previous = success(await update(await read(), { query: ordered, sort: '', keepSorted: true }));
    const before = await waitFor(tracks, (page) => same(keys(page), [...ascending].reverse()));
    check('Use library.search for counts with embedded sorting and library.query for plain filters',
        plain.total === before.total && preview.total === before.total &&
        forbidden.code === 'INVALID_PARAMS' && forbidden.details?.param === 'query',
        [plain.total, preview.total, forbidden.code], [6, 6, 'INVALID_PARAMS']);

    const literal = '((';
    const count = (await call('library.query', { query: literal, limit: 0 })).total;
    const native = await create('playlist.createAutoplaylist', ' literal', { query: literal });
    const accepted = success(await update(previous, { query: literal }));
    const page = await waitRows(count);
    const nativePage = await waitFor(() => tracks(native), (rows) => rows.total === count);
    check('The host accepts (( and returns the same matches as a native autoplaylist',
        accepted.query === literal && (await read()).query === literal && (await read(native)).query === literal &&
        page.total === nativePage.total && same(keys(page), keys(nativePage)),
        { saved: accepted.query, total: page.total, nativeTotal: nativePage.total }, { saved: literal, total: count });

    const restored = success(await update(accepted, rules(previous)));
    const restoredPage = await waitFor(tracks, (rows) => same(keys(rows), keys(before)));
    check('The returned texts can guard a second update restoring the previous rules',
        same(rules(restored), rules(previous)) && same(rules(await read()), rules(previous)) &&
        restoredPage.total === 6, restoredPage.total, 6);
    await call('playlist.removeAutoplaylist', target);
    const ordinary = await update(restored, { query: empty });
    check('Removing the built-in client keeps the tracks and ends support for editing its rules',
        ordinary.code === 'NOT_SUPPORTED' && ordinary.details?.reason === 'notAutoplaylist' &&
        same(keys(await tracks()), keys(before)), ordinary, 'notAutoplaylist with six retained tracks');
}

async function run() {
    ({ client } = await connectBridgePage({ port: resolvePort() }));
    bridge = createBridge(client.Runtime, { invokeTimeoutMs: 10000 });
    await requireResponsiveBridge(bridge, { probeId: runId });
    if ((await call('playback.getState')).state !== 'stopped' || (await call('queue.getCount')).count !== 0) {
        throw blockedError('An idle instance with an empty queue is required');
    }
    const query = await sampleQuery();
    entry = await call('playlist.getAll');
    target = await create('playlist.createAutoplaylist', ' rules', { query, sort: '%path%', keepSorted: true });
    await call('playlist.setActive', target);
    const ascending = keys(await waitRows(6));
    await checkProviders(query);
    collector = await createEventCollector(bridge, eventNames);
    await checkPreflight(query);
    await checkPlayback(ascending, query + ' SORT DESCENDING BY %path%');
    await checkFlags();
    await checkOrdering(query, ascending);
    await checkPreviews(query, ascending);
}

async function cleanup() {
    if (collector) await collector.stop();
    if (!entry) return;
    const active = entry.playlists.find((list) => list.isActive);
    if (active) await bridge.invokeRaw('playlist.setActive', { playlistGuid: active.guid });
    for (const playlistGuid of owned) {
        const removed = await bridge.invokeRaw('playlist.remove', { playlistGuid });
        check('Remove scratch playlist ' + playlistGuid, removed.value?.success === true, removed, 'success');
    }
    const final = await call('playlist.getAll');
    check('Restore all original playlists and the active playlist',
        same(final, entry), final.playlists.map((list) => list.guid), entry.playlists.map((list) => list.guid));
}

try {
    await run();
} catch (error) {
    fatalError = error;
    console.error(error);
} finally {
    try {
        await cleanup();
    } catch (error) {
        fatalError ??= error;
        console.error(error);
    }
    await closeClient(client);
}

process.exit(report({ recorder, fatalError, blocked: Boolean(fatalError?.blocked), extra: { runId, targetPort: resolvePort() } }));
