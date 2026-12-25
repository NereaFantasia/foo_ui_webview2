/**
 * Covers library.createList, library.getListTracks, library.addListToPlaylist,
 * library.releaseList and queue.insertNext with a list: lists of tracks that the host keeps
 * for the calling document.
 *
 * Rows of a list are compared with library.query under the same query and sort,
 * and playlist rows after an add are compared handle by handle. Every playlist the
 * suite creates is removed again. The last case reloads the page, so this suite
 * leaves a fresh document behind.
 *
 * Usage: node mcp/tests/e2e-library-lists.mjs
 * Environment: FB2K_CDP_PORT, FB2K_E2E_TIMEOUT_MS, FB2K_E2E_RELOAD_BUDGET_MS.
 */

import {
    closeClient,
    connectBridgePage,
    createBridge,
    createRecorder,
    envInt,
    report,
    requireResponsiveBridge,
    resolvePort,
} from "./lib/e2e-harness.mjs";

const invokeTimeoutMs = envInt("FB2K_E2E_TIMEOUT_MS", 30000);
const reloadBudgetMs = envInt("FB2K_E2E_RELOAD_BUDGET_MS", 15000);
const runId = new Date().toISOString().replace(/[-:.TZ]/g, "");
const QUERY = "ALL";
const SORT = "%album artist% | %album% | %discnumber% | %tracknumber%";
const PAGE = 200;
const PER_DOCUMENT_LIMIT = 16;

const failedWith = (value, code, param) =>
    value?.success === false && value?.code === code && (param === undefined || value?.details?.param === param);
const handlesOf = (rows) => (rows ?? []).map((row) => row?.handle);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function playlistHandles(invoke, guid, start, count) {
    const page = await invoke("playlist.getTracks", { playlistGuid: guid, start, count, fields: ["handle"] });
    return { total: page?.total, handles: handlesOf(page?.tracks) };
}

async function newPlaylist(invoke, created, label) {
    const made = await invoke("playlist.create", { name: `E2E lists ${label} ${runId}` });
    if (!made?.guid) throw new Error(`playlist.create failed: ${JSON.stringify(made)}`);
    created.push(made.guid);
    return made.guid;
}

async function runCases(bridge, recorder, context) {
    const { invoke } = bridge;
    const created = context.playlists;

    const reference = await invoke("library.query", { query: QUERY, sort: SORT, limit: PAGE, fields: ["handle"] });
    if (!(reference?.total > 5)) {
        const error = new Error(`the library needs more than 5 tracks; library.query reported ${reference?.total}`);
        error.blocked = true;
        throw error;
    }
    const total = reference.total;

    const list = await invoke("library.createList", { query: QUERY, sort: SORT });
    const listId = list?.listId;
    context.lists.push(listId);
    recorder.assertCase(
        "LL-01 createList answers a 32-digit lowercase hex listId and the same total as library.query",
        list?.success === true && /^[0-9a-f]{32}$/.test(listId ?? "") && list?.total === total,
        { listId, total: list?.total },
        { total },
    );

    const first = await invoke("library.getListTracks", { listId, limit: PAGE, fields: ["index", "handle"] });
    recorder.assertCase(
        "LL-02 the first page has the handles of library.query in the same order, indexed from 0",
        first?.success === true &&
            same(handlesOf(first.tracks), handlesOf(reference.tracks)) &&
            first.tracks.every((row, i) => row.index === i) &&
            first.total === total &&
            first.offset === 0 &&
            first.limit === PAGE &&
            first.hasMore === total > PAGE,
        { rows: first?.tracks?.length, total: first?.total, offset: first?.offset, hasMore: first?.hasMore },
        { rows: Math.min(PAGE, total), total, hasMore: total > PAGE },
    );

    const tail = await invoke("library.getListTracks", { listId, offset: total - 3, limit: 10, fields: ["index", "handle"] });
    const beyond = await invoke("library.getListTracks", { listId, offset: total + 5, limit: 10 });
    recorder.assertCase(
        "LL-03 a page at the end is cut short and indexed by list position; a page past the end is empty",
        tail?.success === true &&
            tail.tracks.length === 3 &&
            same(tail.tracks.map((row) => row.index), [total - 3, total - 2, total - 1]) &&
            tail.hasMore === false &&
            beyond?.success === true &&
            beyond.tracks.length === 0 &&
            beyond.total === total &&
            beyond.hasMore === false,
        { tail: tail?.tracks?.map((row) => row.index), beyond: beyond?.tracks?.length },
        { tail: [total - 3, total - 2, total - 1], beyond: 0 },
    );

    const h = handlesOf(first.tracks);
    const picked = await newPlaylist(invoke, created, "picked");
    const pickedAdd = await invoke("library.addListToPlaylist", { listId, indices: [2, 0, 2, 1], playlistGuid: picked });
    const pickedRows = await playlistHandles(invoke, picked, 0, 10);
    recorder.assertCase(
        "LL-04 indices are added in the order given, repeats included",
        pickedAdd?.success === true && pickedAdd.added === 4 && same(pickedRows.handles, [h[2], h[0], h[2], h[1]]),
        { added: pickedAdd?.added, handles: pickedRows.handles },
        { added: 4, handles: [h[2], h[0], h[2], h[1]] },
    );

    const whole = await newPlaylist(invoke, created, "whole");
    const wholeAdd = await invoke("library.addListToPlaylist", { listId, playlistGuid: whole });
    const wholeHead = await playlistHandles(invoke, whole, 0, PAGE);
    const wholeTail = await playlistHandles(invoke, whole, total - 3, 3);
    recorder.assertCase(
        "LL-05 without indices the whole list is added in list order",
        wholeAdd?.success === true &&
            wholeAdd.added === total &&
            wholeHead.total === total &&
            same(wholeHead.handles, h) &&
            same(wholeTail.handles, handlesOf(tail?.tracks)),
        { added: wholeAdd?.added, playlistTotal: wholeHead.total },
        { added: total, playlistTotal: total },
    );

    const outside = await invoke("library.addListToPlaylist", { listId, indices: [0, total], playlistGuid: picked });
    const negative = await invoke("library.addListToPlaylist", { listId, indices: [-1], playlistGuid: picked });
    const pickedAfter = await playlistHandles(invoke, picked, 0, 10);
    recorder.assertCase(
        "LL-06 a position outside the list fails with INVALID_PARAMS and adds nothing",
        failedWith(outside, "INVALID_PARAMS", "indices") &&
            failedWith(negative, "INVALID_PARAMS") &&
            pickedAfter.total === 4,
        { outside, negative: negative?.code, playlistTotal: pickedAfter.total },
        { code: "INVALID_PARAMS", param: "indices", playlistTotal: 4 },
    );

    const sortBy = await invoke("library.createList", { query: `${QUERY} SORT BY %title%` });
    recorder.assertCase(
        "LL-07 a query with SORT BY fails with INVALID_PARAMS on query, as in library.query",
        failedWith(sortBy, "INVALID_PARAMS", "query"),
        sortBy,
        { code: "INVALID_PARAMS", param: "query" },
    );

    const unknown = "0".repeat(32);
    const unknownRead = await invoke("library.getListTracks", { listId: unknown });
    const unknownAdd = await invoke("library.addListToPlaylist", { listId: unknown, playlistGuid: picked });
    recorder.assertCase(
        "LL-08 an unknown listId fails with NOT_FOUND on listId",
        failedWith(unknownRead, "NOT_FOUND", "listId") && failedWith(unknownAdd, "NOT_FOUND", "listId"),
        { read: unknownRead, add: unknownAdd },
        { code: "NOT_FOUND", param: "listId" },
    );

    // Queues at the end so that entries already in the queue keep their places, and removes the new entries afterwards.
    const queueBefore = await invoke("queue.getCount");
    const atEnd = queueBefore?.count ?? 0;
    const queued = await invoke("queue.insertNext", { list: { listId, indices: [2, 0, 1] }, position: atEnd });
    const queueAfter = await invoke("queue.get");
    const queuedHandles = handlesOf(queueAfter?.items?.slice(atEnd));
    const queueOutside = await invoke("queue.insertNext", { list: { listId, indices: [total] } });
    const queueUnknown = await invoke("queue.insertNext", { list: { listId: unknown } });
    const queueCountAfterFailures = (await invoke("queue.getCount"))?.count;
    if (queued?.success === true) {
        await invoke("queue.remove", { indices: queueAfter.items.slice(atEnd).map((item) => item.queueIndex) });
    }
    recorder.assertCase(
        "LL-14 queue.insertNext queues list positions in the order given; a position outside the list or an unknown listId queues nothing",
        queued?.success === true &&
            queued.insertedCount === 3 &&
            queued.movedCount === 0 &&
            same(queuedHandles, [h[2], h[0], h[1]]) &&
            failedWith(queueOutside, "INVALID_PARAMS", "indices") &&
            failedWith(queueUnknown, "NOT_FOUND", "listId") &&
            queueCountAfterFailures === atEnd + 3,
        { queued, queuedHandles, outside: queueOutside, unknown: queueUnknown, queueCountAfterFailures },
        { insertedCount: 3, handles: [h[2], h[0], h[1]], failures: ["INVALID_PARAMS indices", "NOT_FOUND listId"] },
    );

    const empty = await invoke("library.createList", { query: `title IS e2e-library-lists-no-match-${runId}` });
    context.lists.push(empty?.listId);
    const emptyAdd = await invoke("library.addListToPlaylist", { listId: empty?.listId, playlistGuid: picked });
    const emptyIndexed = await invoke("library.addListToPlaylist", { listId: empty?.listId, indices: [0], playlistGuid: picked });
    recorder.assertCase(
        "LL-09 a query without matches gives an empty list; adding all of it adds nothing, a position fails",
        empty?.success === true &&
            empty.total === 0 &&
            emptyAdd?.success === true &&
            emptyAdd.added === 0 &&
            failedWith(emptyIndexed, "INVALID_PARAMS", "indices"),
        { total: empty?.total, added: emptyAdd?.added, indexed: emptyIndexed?.code },
        { total: 0, added: 0, indexed: "INVALID_PARAMS" },
    );

    // LL-15 to LL-17 work on the playlist LL-05 filled with the whole list.
    const target = { playlistGuid: whole };
    const wholeBefore = await playlistHandles(invoke, whole, 0, PAGE);
    const replaced = await invoke("library.addListToPlaylist", { listId, indices: [2, 0], ...target, replace: true, focusInserted: true });
    const replacedRows = await playlistHandles(invoke, whole, 0, 10);
    const replacedFocus = await invoke("playlist.getFocusTrack", target);
    const undone = await invoke("playlist.undo", target);
    const undoneRows = await playlistHandles(invoke, whole, 0, PAGE);
    recorder.assertCase(
        "LL-15 replace leaves only the new tracks, focuses the first of them, and a single undo restores the previous ones",
        replaced?.success === true &&
            replaced.added === 2 &&
            replacedRows.total === 2 &&
            same(replacedRows.handles, [h[2], h[0]]) &&
            replacedFocus?.index === 0 &&
            undone?.success === true &&
            undoneRows.total === total &&
            same(undoneRows.handles, wholeBefore.handles),
        { replaced, rows: replacedRows, focus: replacedFocus, undoneTotal: undoneRows.total },
        { added: 2, total: 2, focus: 0, undoneTotal: total },
    );

    const refusals = {};
    for (const operation of ["add", "remove"]) {
        await invoke("playlist.lock", { ...target, operations: [operation] });
        try {
            const byList = await invoke("library.addListToPlaylist", { listId, indices: [0], ...target, replace: true });
            const byPath = await invoke("library.addToPlaylist", { paths: [h[0]], ...target, replace: true });
            const left = await playlistHandles(invoke, whole, 0, PAGE);
            refusals[operation] = {
                codes: [byList?.code, byPath?.code],
                untouched: left.total === total && same(left.handles, wholeBefore.handles),
            };
        } finally {
            await invoke("playlist.unlock", target);
        }
    }
    recorder.assertCase(
        "LL-16 replace fails with LOCKED and changes nothing when the lock blocks only adding or only removing",
        ["add", "remove"].every((op) => same(refusals[op]?.codes, ["LOCKED", "LOCKED"]) && refusals[op].untouched),
        refusals,
        { codes: ["LOCKED", "LOCKED"], untouched: true },
    );

    const byPaths = await invoke("library.addToPlaylist", { paths: [h[1], h[0]], ...target, replace: true });
    const byPathsRows = await playlistHandles(invoke, whole, 0, 10);
    const emptied = await invoke("library.addListToPlaylist", { listId: empty?.listId, ...target, replace: true });
    const emptiedRows = await playlistHandles(invoke, whole, 0, 10);
    recorder.assertCase(
        "LL-17 library.addToPlaylist replaces by path, and replacing with an empty list empties the playlist",
        byPaths?.success === true &&
            byPaths.added === 2 &&
            same(byPathsRows, { total: 2, handles: [h[1], h[0]] }) &&
            emptied?.success === true &&
            emptied.added === 0 &&
            emptiedRows.total === 0,
        { byPaths, rows: byPathsRows, emptied, emptiedTotal: emptiedRows.total },
        { added: 2, handles: [h[1], h[0]], emptiedTotal: 0 },
    );

    const released = await invoke("library.releaseList", { listId: empty?.listId });
    const afterRelease = await invoke("library.getListTracks", { listId: empty?.listId });
    const releasedAgain = await invoke("library.releaseList", { listId: empty?.listId });
    recorder.assertCase(
        "LL-10 releaseList succeeds, the list is gone afterwards, and releasing it again still succeeds",
        released?.success === true && failedWith(afterRelease, "NOT_FOUND", "listId") && releasedAgain?.success === true,
        { released, afterRelease: afterRelease?.code, releasedAgain },
        { released: true, afterRelease: "NOT_FOUND" },
    );

    // The document now holds only listId, so PER_DOCUMENT_LIMIT more lists push it out as the least recently used.
    const extra = [];
    for (let i = 0; i < PER_DOCUMENT_LIMIT; i++) {
        const made = await invoke("library.createList", { query: `title IS e2e-library-lists-limit-${runId}` });
        extra.push(made?.listId);
        context.lists.push(made?.listId);
    }
    const evicted = await invoke("library.getListTracks", { listId });
    const newest = await invoke("library.getListTracks", { listId: extra.at(-1) });
    recorder.assertCase(
        "LL-11 a document keeps at most 16 lists; the least recently used one is released first",
        extra.every((id) => /^[0-9a-f]{32}$/.test(id ?? "")) &&
            failedWith(evicted, "NOT_FOUND", "listId") &&
            newest?.success === true,
        { evicted: evicted?.code, newest: newest?.success },
        { evicted: "NOT_FOUND", newest: true },
    );

    // A hash change or history.pushState stays in the same document and does not start a navigation.
    const routed = await invoke("library.createList", { query: QUERY });
    context.lists.push(routed?.listId);
    await bridge.evaluateValue(
        `(location.hash = 'e2e-library-lists-${runId}', history.pushState(null, '', location.pathname + '?e2e=${runId}'), true)`,
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    const afterRoute = await invoke("library.getListTracks", { listId: routed?.listId, limit: 1 });
    recorder.assertCase(
        "LL-12 a hash change and history.pushState keep the document's lists",
        routed?.success === true && afterRoute?.success === true && afterRoute.total === routed.total,
        { afterRoute: afterRoute?.success ?? afterRoute },
        { afterRoute: true },
    );

    // Navigation revokes every list of the document. The sentinel tells the old document from the new one.
    const kept = await invoke("library.createList", { query: QUERY });
    await bridge.evaluateValue("(window.__e2eLibraryLists = 1, true)");
    const reloaded = await bridge.invokeRaw("window.reload", {});
    const deadline = Date.now() + reloadBudgetMs;
    let fresh = false;
    while (!fresh && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        fresh = await bridge
            .evaluateValue("typeof window.__e2eLibraryLists === 'undefined' && typeof window.fb2k?.invoke === 'function'")
            .catch(() => false);
    }
    const afterReload = fresh ? await invoke("library.getListTracks", { listId: kept?.listId }) : undefined;
    recorder.assertCase(
        "LL-13 after the page reloads, its earlier lists fail with NOT_FOUND",
        kept?.success === true && reloaded?.kind === "result" && fresh && failedWith(afterReload, "NOT_FOUND", "listId"),
        { reloaded: reloaded?.kind, fresh, afterReload },
        { fresh: true, code: "NOT_FOUND" },
    );
    context.lists.length = 0;
}

const recorder = createRecorder();
let client;
let bridge;
let blocked = false;
let fatalError;
const context = { playlists: [], lists: [] };

try {
    const connection = await connectBridgePage();
    client = connection.client;
    console.log(`Target: ${connection.page.title} ${connection.page.url}`);
    bridge = createBridge(client.Runtime, { invokeTimeoutMs });
    await requireResponsiveBridge(bridge, { probeId: runId });
    await runCases(bridge, recorder, context);
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
    console.error(`${blocked ? "BLOCKED" : "ERROR"}: ${error?.message || error}`);
} finally {
    if (bridge) {
        for (const listId of context.lists) {
            if (listId) await bridge.invokeRaw("library.releaseList", { listId }).catch(() => undefined);
        }
        for (const playlistGuid of context.playlists) {
            await bridge.invokeRaw("playlist.remove", { playlistGuid }).catch(() => undefined);
        }
    }
    await closeClient(client);
}

process.exit(
    report({
        recorder,
        blocked,
        fatalError,
        extra: { runId, targetPort: resolvePort(), invokeTimeoutMs, playlists: context.playlists },
    }),
);
