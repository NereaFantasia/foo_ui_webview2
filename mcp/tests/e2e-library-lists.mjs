/**
 * Covers library.createList, library.getListTracks, library.addListToPlaylist,
 * library.releaseList, queue.insertNext and both titleformat batch methods with lists
 * that the host keeps for the calling document.
 *
 * Rows of a list are compared with library.query or library.browseTree,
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
const STATS = { added: "%added%", first: "%first_played%", last: "%last_played%", plays: "$if2(%play_count%,0)" };
const TAGS = { title: "%title%", artist: "%artist%", seconds: "%length_seconds%", modified: "%last_modified%" };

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

async function checkMissingList(invoke, listId) {
    const list = { listId };
    const replies = [
        await invoke("titleformat.evalBatch", { list, pattern: "%title%" }),
        await invoke("titleformat.evalFieldsBatch", { list, fields: STATS }),
        await invoke("titleformat.evalFieldsBatch", { list, fields: {} }),
    ];
    return replies.every((r) => failedWith(r, "NOT_FOUND", "listId"));
}

async function runTitleformatCases(bridge, recorder, listId, total) {
    const { invoke } = bridge;
    const components = await invoke("config.getComponents", {});
    const hasStats = components.components.some((c) => /^foo_playcount(?:\.dll)?$/i.test(c.filename));
    const fields = hasStats ? STATS : TAGS;
    const methods = [
        ["titleformat.evalBatch", { pattern: "%title%|%artist%|%subsong%" }],
        ["titleformat.evalFieldsBatch", { fields: { ...fields, title: "%title%", subsong: "%subsong%" } }],
    ];
    const list = { listId };
    const invalid = [
        {}, { paths: [], list }, { list: { ...list, offset: -1 } },
        { list: { ...list, limit: -1 } }, { list: { ...list, limit: 5001 } },
        { list: { ...list, offset: 0.5 } }, { list: {} },
    ];
    const errors = [];
    const pages = [];
    for (const [method, args] of methods) {
        for (const source of invalid) errors.push((await invoke(method, { ...args, ...source })).code);
        for (const source of [{ paths: [] }, { list }, { list: { listId, offset: total - 2, limit: 5 } },
            { list: { listId, offset: total + 1 } }, { list: { listId, limit: 0 } }]) {
            const page = await invoke(method, { ...args, ...source });
            pages.push(page.success && page.results.length === page.total && page.successCount + page.errorCount === page.total
                && (!args.pattern || page.pattern === args.pattern) ? page.total : page);
        }
    }
    recorder.assertCase("LL-18 both batch methods reject missing or conflicting sources and invalid pages",
        errors.every((code) => code === "INVALID_PARAMS"), errors, "INVALID_PARAMS");
    const noFields = await invoke("titleformat.evalFieldsBatch", { list, fields: {} });
    const sizes = [0, Math.min(100, total), 2, 0, 0];
    recorder.assertCase("LL-19 totals count only returned rows, including short, empty and default pages",
        same(pages, [...sizes, ...sizes]) && noFields.success && noFields.total === 0 && noFields.results.length === 0,
        { pages, noFields }, { pages: [...sizes, ...sizes], noFields: 0 });

    // Select existing examples without changing the library or the play counts.
    const samples = [
        ["all", QUERY], ["cue", "%subsong% GREATER 0 AND %__cue_embedded% IS yes"],
        ...(hasStats ? [["played", "%play_count% GREATER 0"], ["unplayed", "%play_count% MISSING"]] : []),
    ];
    const comparisons = {};
    for (const [kind, query] of samples) {
        const sample = await invoke("library.createList", { query });
        if (!sample.success) throw new Error(`Cannot create ${kind} list: ${sample.error}`);
        try {
            if (!sample.total) {
                console.log(`[SKIP] No ${kind} tracks in this library`);
                continue;
            }
            const id = sample.listId;
            const limit = Math.min(20, sample.total);
            const tracks = await invoke("library.getListTracks", { listId: id, limit, fields: ["path", "subsong"] });
            const paths = tracks.tracks.map((t) => t.path + (t.subsong ? "|subsong:" + t.subsong : ""));
            const checks = [];
            for (const [method, args] of methods) {
                const reference = await invoke(method, { ...args, paths });
                const split = Math.ceil(limit / 2);
                const head = await invoke(method, { ...args, list: { listId: id, limit: split } });
                const tail = await invoke(method, { ...args, list: { listId: id, offset: split, limit: limit - split } });
                const rows = [...head.results, ...tail.results];
                checks.push(reference.successCount === limit && head.total === split && tail.total === limit - split &&
                    same(reference.results, rows) && rows.every((r, i) => r.path === paths[i] && r.success &&
                        (kind !== "cue" || tracks.tracks[i].subsong > 0) &&
                        (!args.fields || kind !== "played" || Number(r.plays) > 0) &&
                        (!args.fields || kind !== "unplayed" || r.plays === "0")));
            }
            comparisons[kind] = { limit, checks };
        } finally {
            await invoke("library.releaseList", { listId: sample.listId });
        }
    }
    recorder.assertCase("LL-20 concatenated pages match paths for both methods, including available CUE and play history samples",
        comparisons.all && Object.values(comparisons).every((sample) => sample.checks.every(Boolean)),
        comparisons, "identical rows in both batches");

    async function checkOtherDocument() {
        const popup = await invoke("window.createPopup", {
            title: "List owner check", width: 240, height: 120, behavior: { noActivate: true },
        });
        if (!popup?.windowId) throw new Error(`Cannot create a second document: ${JSON.stringify(popup)}`);
        const marker = `windowId=${popup.windowId}`;
        try {
            const deadline = Date.now() + reloadBudgetMs;
            while (Date.now() < deadline) {
                await new Promise((resolve) => setTimeout(resolve, 100));
                const { client, page } = await connectBridgePage({ preferUrl: marker });
                try {
                    if (!page.url.includes(marker)) continue;
                    const other = createBridge(client.Runtime, { invokeTimeoutMs });
                    const identity = await other.invoke("window.getCurrentWindowId", {});
                    if (identity.windowId === popup.windowId) return await checkMissingList(other.invoke, listId);
                } finally {
                    await closeClient(client);
                }
            }
            throw new Error("The second document did not become ready");
        } finally {
            await invoke("window.closePopup", { windowId: popup.windowId });
        }
    }

    const otherDenied = await checkOtherDocument();
    const owner = await invoke("titleformat.evalBatch", { list: { listId, limit: 1 }, pattern: "%title%" });
    recorder.assertCase("LL-21 only the creating document can evaluate the list, even with empty fields",
        otherDenied && owner.success && owner.total === 1, { otherDenied, owner: owner.success }, { otherDenied: true, owner: true });

    async function measureTitleformat(listId, limit, fields, measure) {
        const source = await window.fb2k.invoke("library.getListTracks", { listId, limit, fields: ["path", "subsong"] });
        const paths = source.tracks.map((t) => t.path + (t.subsong ? "|subsong:" + t.subsong : ""));
        const byList = await measure("titleformat.evalFieldsBatch", { list: { listId, limit }, fields });
        const byPaths = await measure("titleformat.evalFieldsBatch", { paths, fields });
        return {
            rows: byList.result.successCount,
            equal: byList.result.success && JSON.stringify(byList.result) === JSON.stringify(byPaths.result),
            list: byList.timing,
            paths: byPaths.timing,
        };
    }

    const limit = Math.min(total, 5000);
    const timings = await bridge.evaluateValue(
        `(${measureTitleformat})(${JSON.stringify(listId)}, ${limit}, ${JSON.stringify(fields)}, ${measureWithPings})`);
    recorder.assertCase("LL-22 time a full page and test.ping round trips against the same four fields by path",
        timings.equal && timings.rows === limit && timings.paths.pings > 0 && timings.list.pings > 0,
        { fields, ...timings }, { equal: true, rows: limit });

    const releasing = await invoke("library.createList", { query: QUERY });
    const id = releasing.listId;
    let pending = true;
    const page = invoke("titleformat.evalFieldsBatch", { list: { listId: id, limit }, fields })
        .finally(() => { pending = false; });
    const released = await invoke("library.releaseList", { listId: id });
    const pendingAtRelease = pending;
    const gone = await checkMissingList(invoke, id);
    const rows = (await page).successCount;
    recorder.assertCase("LL-23 releasing a list preserves a pending page but prevents all subsequent evaluations",
        released.success && rows === limit && gone, { rows, pendingAtRelease, released, gone }, { rows: limit, gone: true });
}

const fixtureFields = ["handle", "absolutePath", "subsong"];

// Give six existing tracks (a through f in source order) known values without editing tags.
// Other tracks in a folder sort after albums A and B. Subsong distinguishes tracks in one file.
function sortFixture(rows) {
    // A literal cannot hold a quote: close it, write the quote as '' and open it again.
    const ids = rows.map((t) => `${t.absolutePath.replaceAll("'", "''''")}|${t.subsong}`);
    const pattern = (values) => values.reduceRight((rest, value, i) =>
        `$if($strcmp(%path%|%subsong%,'${ids[i]}'),${value},${rest})`, "Z");
    const sortKeys = [
        { pattern: pattern(["A", "A", "A", "A", "A", "B"]) },
        { pattern: pattern([1, 1, 1, 1, 2, 1]) },
        { pattern: pattern([2023, 2024, 2024, 2024, 2025, 2026]), descending: true },
        { pattern: pattern([2, 2, 1, 1, 1, 1]) },
    ];
    const labels = new Map(rows.map((row, i) => [row.handle, "abcdef"[i]]));
    const order = (handles) => handles.map((handle) => labels.get(handle) ?? "?").join("");
    return { pattern, sortKeys, order };
}

async function runSortCases(bridge, recorder, context) {
    const { invoke } = bridge;
    const source = await invoke("library.query", { query: QUERY, fields: [...fixtureFields, "title"], limit: 6 });
    const titles = new Map(source.tracks.map((row) => [row.handle, row.title]));
    const { pattern, sortKeys, order } = sortFixture(source.tracks);
    const selectors = source.tracks.map((t) => `(%path% IS "${t.absolutePath}" AND %subsong% IS ${t.subsong})`);
    const query = selectors.join(" OR ");
    const fields = ["index", "handle", "title"];
    const playlistGuid = await newPlaylist(invoke, context.playlists, "sort");

    async function compare(params, append = false) {
        const full = await invoke("library.query", { query, ...params, fields });
        const made = await invoke("library.createList", { query, ...params });
        if (!made.success) throw new Error(`Cannot create sorted list: ${made.error}`);
        const { listId } = made;
        try {
            const head = await invoke("library.getListTracks", { listId, fields, limit: 3 });
            const tail = await invoke("library.getListTracks", { listId, fields, offset: 3, limit: 3 });
            const rows = [...head.tracks, ...tail.tracks];
            const equal = made.total === 6 && full.total === 6 && rows.length === 6 &&
                rows.every((row, i) => row.index === i && row.title === titles.get(row.handle)) &&
                same(rows, full.tracks);
            const result = { order: order(handlesOf(full.tracks)), equal };
            if (append) {
                const prefix = await invoke("library.query", { query, ...params, fields, limit: 3 });
                const added = await invoke("library.addListToPlaylist", { listId, playlistGuid, replace: true });
                const playlist = await playlistHandles(invoke, playlistGuid, 0, 6);
                result.prefix = prefix.total === 6 && same(prefix.tracks, rows.slice(0, 3));
                result.playlist = added.added === 6 && playlist.total === 6 && same(playlist.handles, handlesOf(rows));
            }
            return result;
        } finally {
            await invoke("library.releaseList", { listId });
        }
    }

    const variants = [];
    for (const flip of [-1, 2, 0, 3]) {
        const keys = sortKeys.map((key, i) => i === flip ? { ...key, descending: !key.descending } : key);
        variants.push(await compare({ sortKeys: keys }, true));
    }
    const expected = ["cdbaef", "acdbef", "fcdbae", "bcdaef"];
    recorder.assertCase("LL-33 changing only year, album or track direction preserves ties and higher-priority groups",
        same(variants.map((v) => v.order), expected), variants.map((v) => v.order), expected);
    recorder.assertCase("LL-34 full queries, three-row prefixes, joined list pages and playlist order agree",
        variants.every((v) => v.equal && v.prefix && v.playlist), variants, "all four orders agree");

    const numeric = pattern([10, 2, 10, 2, 2, 10]);
    const single = await compare({ sortKeys: [{ pattern: numeric }] });
    const legacy = await compare({ sort: numeric });
    recorder.assertCase("LL-35 one ascending key matches sort row for row and places 2 before 10",
        single.equal && legacy.equal && single.order === "bdeacf" && same(single, legacy),
        { single, legacy }, "bdeacf");

    const tied = [{ pattern: "1", descending: true }, { pattern: "2" }];
    const original = [await compare({}), await compare({ sort: "" }), await compare({ sortKeys: tied })];
    const emptySort = await compare({ sort: "", sortKeys });
    recorder.assertCase("LL-36 omitted, empty and constant sorts keep source order, and empty sort allows sortKeys",
        original.every((v) => v.equal && v.order === "abcdef") && emptySort.equal && emptySort.order === expected[0],
        { original, emptySort }, { original: "abcdef", emptySort: expected[0] });

    const none = `title IS e2e-library-sort-no-match-${runId}`;
    const malformed = [[], [{}], [{ pattern: "" }], "title", [null], [{ pattern: 1 }], [{ pattern: null }],
        [{ pattern: "a", descending: 1 }], [{ pattern: "a", descending: "false" }], [{ pattern: "a", unknown: 1 }]];
    const nul = { pattern: "a\0b" };
    const invalid = [
        ...malformed.map((sortKeys) => [{ sortKeys }]),
        [{ sort: SORT, sortKeys }, { param: "sortKeys" }],
        [{ sortKeys: [...sortKeys, sortKeys[0]] }, { param: "sortKeys", limit: 4 }],
        ...[none, selectors[0], query].map((query, index) =>
            [{ query, sortKeys: [...sortKeys.slice(0, index), nul] }, { param: "sortKeys", index }]),
    ];
    const failures = [];
    for (const method of ["library.query", "library.createList"]) {
        for (const [i, [params, details]] of invalid.entries()) {
            const result = await invoke(method, { query: none, ...params });
            if (result.listId) await invoke("library.releaseList", { listId: result.listId });
            if (!failedWith(result, "INVALID_PARAMS") || result.listId ||
                (details && !Object.entries(details).every(([k, v]) => result.details?.[k] === v))) {
                failures.push({ method, i, result });
            }
        }
    }
    recorder.assertCase("LL-37 both methods reject invalid keys, conflicts, excess keys and embedded NUL even on short results",
        failures.length === 0, { checks: invalid.length * 2, failures }, { failures: [] });

    const totals = [];
    for (const filter of [none, selectors[0], query]) {
        for (const params of [{}, { sort: SORT }, { sortKeys }]) {
            const result = await invoke("library.query", { query: filter, ...params, limit: 0 });
            totals.push(result.success && result.tracks.length === 0 ? result.total : result);
        }
    }
    const counts = [0, 0, 0, 1, 1, 1, 6, 6, 6];
    const rejected = await invoke("library.query", { query: selectors[0], limit: 0, sortKeys: [...sortKeys.slice(0, 3), nul] });
    recorder.assertCase("LL-38 limit zero validates the keys and returns no rows with the original total",
        same(totals, counts) && failedWith(rejected, "INVALID_PARAMS", "sortKeys") && rejected.details.index === 3,
        { totals, rejected: rejected.details }, { totals: counts, rejected: { param: "sortKeys", index: 3 } });
}

async function runDirectoryCases(bridge, recorder, context) {
    const { invoke } = bridge;
    const previousLists = context.lists.length;
    const { roots } = await invoke("library.getRoots", {});
    if (!roots.length) {
        console.log("[SKIP] No indexed library folders");
        return;
    }
    roots.sort((a, b) => a.trackCount - b.trackCount);
    const rootId = roots[0].id;
    const invalid = [
        {}, { query: QUERY, directory: { rootId } }, { query: "" }, { directory: {} },
        { directory: { rootId: "" } }, { directory: { rootId, includeFiles: true } },
    ];
    const errors = [];
    for (const params of invalid) errors.push((await invoke("library.createList", params)).code);
    recorder.assertCase("LL-24 createList requires one source and a valid directory object",
        errors.every((code) => code === "INVALID_PARAMS"), errors, "INVALID_PARAMS");

    const badRoot = await invoke("library.createList", { directory: { rootId: `missing-${runId}` } });
    const badPath = await invoke("library.createList", { directory: { rootId, pathId: `missing-${runId}`, recursiveFiles: true } });
    recorder.assertCase("LL-25 unknown roots and folders fail with NOT_FOUND",
        failedWith(badRoot, "NOT_FOUND") && failedWith(badPath, "NOT_FOUND"),
        [badRoot.code, badPath.code], "NOT_FOUND");

    // Look for existing siblings and a folder with both direct and nested tracks.
    let child, empty, siblings, firstChild;
    for (const root of roots) {
        const pending = [{ rootId: root.id, pathId: "", trackCount: root.trackCount }];
        for (let i = 0; i < Math.min(pending.length, 128); i++) {
            const { rootId, pathId, trackCount } = pending[i];
            const { directories } = await invoke("library.browseTree", { rootId, pathId });
            const nested = directories.reduce((count, d) => count + d.trackCount, 0);
            if (nested === trackCount) empty ??= { rootId, pathId };
            if (pathId && nested && nested < trackCount) child ??= { rootId, pathId };
            const ids = directories.map((d) => d.pathId).sort();
            if (ids.length) firstChild ??= { rootId, pathId: ids[0] };
            const pair = ids.findIndex((id, n) => n > 0 && id.startsWith(ids[n - 1]));
            if (pair > 0) siblings ??= ids.slice(pair - 1, pair + 1).map((pathId) => ({ rootId, pathId }));
            if (child && empty && siblings) break;
            pending.push(...directories.filter((d) => d.hasChildren));
        }
        if (child && empty && siblings) break;
    }
    child ??= firstChild;

    // Time createList before materializing the full browseTree response and keep those rows in the page.
    async function compareDirectory(directory) {
        const { treeIndexValid } = await window.fb2k.invoke("library.getCacheStats", {});
        const start = performance.now();
        const made = await window.fb2k.invoke("library.createList", { directory });
        const elapsedMs = performance.now() - start;
        if (!made.success) throw new Error(made.error);
        const { listId, total } = made;
        const tree = await window.fb2k.invoke("library.browseTree", { ...directory, includeFiles: true });
        if (!tree.success) {
            await window.fb2k.invoke("library.releaseList", { listId });
            throw new Error(tree.error);
        }
        const { files } = tree;
        let equal = total === files.length;
        for (let offset = 0; offset === 0 || offset < total; offset += 5000) {
            const page = await window.fb2k.invoke("library.getListTracks", {
                listId, offset, limit: 5000, fields: ["index", "handle", "subsong"],
            });
            equal &&= page.success && page.total === total && page.tracks.length === Math.min(5000, total - offset)
                && page.tracks.every((row, i) => row.index === offset + i && row.handle === files[offset + i].handle
                    && row.subsong === files[offset + i].subsong);
        }
        return {
            listId, total, equal, elapsedMs, cached: treeIndexValid, subsongs: files.filter((t) => t.subsong > 0).length,
            first: files[0]?.handle, last: files.at(-1)?.handle,
        };
    }
    async function compare(directory) {
        const sample = await bridge.evaluateValue(`(${compareDirectory})(${JSON.stringify(directory)})`);
        context.lists.push(sample.listId);
        return sample;
    }
    const direct = await compare({ rootId: rootId.replace(/[A-Z]/g, (c) => c.toLowerCase()) });
    const recursive = await compare({ rootId, recursiveFiles: true });
    const samples = [direct, recursive];
    if (child) samples.push(await compare(child), await compare({ ...child, recursiveFiles: true }));
    else console.log("[SKIP] No subfolders in this library");
    recorder.assertCase("LL-26 root and child lists match browseTree files in order, including subsongs, with and without recursion",
        samples.every((s) => s.equal) && recursive.total === roots[0].trackCount,
        samples.map(({ total, equal, subsongs }) => ({ total, equal, subsongs })), "identical rows");

    if (empty) {
        const result = await compare({ ...empty, recursiveFiles: false });
        recorder.assertCase("LL-27 a folder without direct tracks produces an empty list",
            result.equal && result.total === 0, result.total, 0);
    } else console.log("[SKIP] No folder without direct tracks");

    if (siblings) {
        const groups = [];
        for (const directory of siblings) {
            const { listId, total, equal } = await compare({ ...directory, recursiveFiles: true });
            const page = await invoke("library.getListTracks", { listId, limit: total, fields: ["handle"] });
            groups.push({ total, equal, handles: new Set(handlesOf(page.tracks)) });
        }
        const [a, b] = groups;
        recorder.assertCase("LL-28 sibling folders whose names share a prefix have disjoint tracks",
            groups.every((g) => g.equal && g.total > 0 && g.handles.size === g.total)
                && [...a.handles].every((handle) => !b.handles.has(handle)),
            groups.map((g) => g.handles.size), "two non-empty disjoint sets");
    } else console.log("[SKIP] No sibling folders with a common name prefix");

    const sort = "$num(%length_seconds%,10)";
    const sorted = await invoke("library.createList", { directory: { rootId, recursiveFiles: true }, sort });
    context.lists.push(sorted.listId);
    const limit = Math.min(5000, recursive.total);
    const formatted = await invoke("titleformat.evalBatch", { pattern: sort, list: { listId: sorted.listId, limit } });
    const seconds = formatted.results.map((row) => Number(row.result));
    recorder.assertCase("LL-29 sort orders directory tracks and evalBatch reads the sorted list",
        sorted.total === recursive.total && formatted.successCount === limit && seconds.length === limit
            && seconds.every((s, i) => Number.isFinite(s) && (!i || seconds[i - 1] <= s)),
        { rows: seconds.length, first: seconds[0], last: seconds.at(-1) }, "ascending duration");

    const largest = roots.at(-1);
    const whole = largest.id === rootId ? recursive : await compare({ rootId: largest.id, recursiveFiles: true });
    const { listId, total, first, last } = whole;
    recorder.assertCase("LL-30 time recursive createList on the largest root with the index already built",
        whole.cached && whole.equal && total === largest.trackCount,
        { total, elapsedMs: whole.elapsedMs, cached: whole.cached, equal: whole.equal }, { total: largest.trackCount, cached: true });

    const playlistGuid = await newPlaylist(invoke, context.playlists, "folder");
    const added = await invoke("library.addListToPlaylist", { listId, playlistGuid });
    const head = await playlistHandles(invoke, playlistGuid, 0, 1);
    const tail = await playlistHandles(invoke, playlistGuid, total - 1, 1);
    const picked = await invoke("library.addListToPlaylist", { listId, playlistGuid, replace: true, indices: [total - 1, 0] });
    const rows = await playlistHandles(invoke, playlistGuid, 0, 2);
    recorder.assertCase("LL-31 append the whole folder, then replace it with its last and first tracks",
        added.added === total && head.total === total && head.handles[0] === first && tail.handles[0] === last
            && picked.added === 2 && rows.total === 2 && same(rows.handles, [last, first]),
        { added: added.added, total: head.total, picked: rows.total }, { total, picked: 2 });

    if (total >= 6) {
        const folder = recursive.total >= 6 ? recursive : whole;
        const directory = { rootId: folder === recursive ? rootId : largest.id, recursiveFiles: true };
        const source = await invoke("library.getListTracks", { listId: folder.listId, fields: fixtureFields, limit: 6 });
        const { sortKeys, order } = sortFixture(source.tracks);
        const made = await invoke("library.createList", { directory, sortKeys });
        context.lists.push(made.listId);
        const page = await invoke("library.getListTracks", { listId: made.listId, fields: ["handle"], limit: 6 });
        const appended = await invoke("library.addListToPlaylist", { listId: made.listId, playlistGuid, replace: true });
        const playlist = await playlistHandles(invoke, playlistGuid, 0, 6);
        const firstSix = order(handlesOf(page.tracks));
        recorder.assertCase("LL-39 directory lists apply the same four keys and preserve folder order for ties",
            made.total === folder.total && appended.added === folder.total && playlist.total === folder.total &&
                firstSix === "cdbaef" && order(playlist.handles) === firstSix,
            { firstSix, playlist: order(playlist.handles), total: playlist.total }, { firstSix: "cdbaef", total: folder.total });
    } else console.log("[SKIP] No root with six tracks");

    const released = await invoke("library.releaseList", { listId });
    const gone = await invoke("library.getListTracks", { listId });
    for (const id of context.lists.slice(previousLists)) {
        if (id !== listId) await invoke("library.releaseList", { listId: id });
    }
    context.lists.length = previousLists;
    recorder.assertCase("LL-32 a released directory list is no longer readable",
        released.success && failedWith(gone, "NOT_FOUND", "listId"), gone.code, "NOT_FOUND");
}

// Run inside the page so CDP transfer and JSON logging do not enter the timings.
async function measureWithPings(method, params) {
    let elapsedMs;
    const start = performance.now();
    const pending = window.fb2k.invoke(method, params)
        .finally(() => { elapsedMs = performance.now() - start; });
    let pings = 0;
    let maxPingMs = 0;
    do {
        const sent = performance.now();
        const pong = await window.fb2k.invoke("test.ping", {});
        if (!pong?.pong) throw new Error("test.ping did not answer");
        maxPingMs = Math.max(maxPingMs, performance.now() - sent);
        pings++;
        if (elapsedMs === undefined) await new Promise((resolve) => setTimeout(resolve, 4));
    } while (elapsedMs === undefined);
    return { result: await pending, timing: { elapsedMs, pings, maxPingMs } };
}

async function timeLibrarySorts(bridge, recorder, total) {
    const sorts = {
        string: { sort: SORT },
        single: { sortKeys: [{ pattern: SORT }] },
        four: { sortKeys: [
            { pattern: "%album%" }, { pattern: "%discnumber%" },
            { pattern: "%date%", descending: true }, { pattern: "%tracknumber%" },
        ] },
    };
    const timings = [];
    for (let round = 0; round < 3; round++) {
        for (const [sort, options] of Object.entries(sorts)) {
            for (const method of ["library.query", "library.createList"]) {
                const page = method === "library.query" ? { limit: PAGE, fields: ["handle"] } : {};
                const params = { query: QUERY, ...options, ...page };
                const { result, timing } = await bridge.evaluateValue(
                    `(${measureWithPings})(${JSON.stringify(method)}, ${JSON.stringify(params)})`);
                if (result.listId) await bridge.invoke("library.releaseList", { listId: result.listId });
                const ok = result.success && result.total === total && (method === "library.query"
                    ? result.tracks.length === Math.min(PAGE, total) : Boolean(result.listId));
                timings.push({ method, sort, ok, ...timing });
            }
        }
    }
    recorder.assertCase("LL-40 time full-library sorts and concurrent test.ping round trips",
        timings.every((t) => t.ok && t.pings > 0), { total, timings }, "all queries, lists and pings completed");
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

    await runTitleformatCases(bridge, recorder, listId, total);
    await runSortCases(bridge, recorder, context);
    await runDirectoryCases(bridge, recorder, context);
    await timeLibrarySorts(bridge, recorder, total);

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
    const evictedForFormatting = await checkMissingList(invoke, listId);
    const newest = await invoke("library.getListTracks", { listId: extra.at(-1) });
    recorder.assertCase(
        "LL-11 a document keeps at most 16 lists; the least recently used one is released first",
        extra.every((id) => /^[0-9a-f]{32}$/.test(id ?? "")) &&
            failedWith(evicted, "NOT_FOUND", "listId") && evictedForFormatting &&
            newest?.success === true,
        { evicted: evicted?.code, evictedForFormatting, newest: newest?.success },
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
    // CDP can lose the outstanding evaluation when the old document is destroyed.
    let pageState = "pending";
    const formatting = bridge.invokeRaw("titleformat.evalFieldsBatch", {
        list: { listId: kept.listId, limit: 5000 }, fields: STATS,
    }).then((reply) => { pageState = reply.kind; }, () => { pageState = "document replaced"; });
    const reloaded = await bridge.invokeRaw("window.reload", {});
    const stateAtReload = pageState;
    const deadline = Date.now() + reloadBudgetMs;
    let fresh = false;
    while (!fresh && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        fresh = await bridge
            .evaluateValue("typeof window.__e2eLibraryLists === 'undefined' && typeof window.fb2k?.invoke === 'function'")
            .catch(() => false);
    }
    const afterReload = fresh ? await invoke("library.getListTracks", { listId: kept?.listId }) : undefined;
    const revoked = fresh && await checkMissingList(invoke, kept.listId);
    await formatting;
    recorder.assertCase(
        "LL-13 after the page reloads, its earlier lists fail with NOT_FOUND",
        kept?.success === true && reloaded?.kind === "result" && fresh && revoked && failedWith(afterReload, "NOT_FOUND", "listId"),
        { reloaded: reloaded?.kind, fresh, afterReload, revoked, stateAtReload, pageState },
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
