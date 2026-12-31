/**
 * Covers the playlist namespace beyond the lifecycle events: track insertion and
 * removal, selection, focus, ordering, undo/redo, autoplaylists, the
 * playlist-level operations, naming a playlist by its GUID, and the windowing
 * primitives - the `fields` projection on getTracks and the getGroupRuns group
 * runs.
 *
 * Everything happens on scratch playlists created for the run and removed
 * afterwards, and the entry active playlist is restored, so no playlist of the
 * user's is read or touched. The library supplies the sorting subjects. Temporary
 * WAVs, a chaptered recording, cue sheets and playlists exercise path resolution.
 * The stream URL points to a loopback listener that counts connection attempts.
 *
 * Ordering is asserted without depending on the host's collation: sorting
 * ascending and descending must be exact reverses, reverse must flip the current
 * order, shuffle must preserve the multiset, and `reorder` gets an explicit
 * permutation whose expected result is known. The six subject tracks are picked
 * for distinct titles, so no sort has ties to resolve.
 *
 * Not covered, with reasons: `playTrack` starts playback, which cannot be put
 * back the way it was found, the same reason track changes stay out of the
 * playback suite; `replaceAllAndPlay` is therefore exercised with autoPlay and
 * stopFirst off, so it never starts or stops anything. Autoplaylists supply the
 * locks for the LOCKED cases of the ordering methods (PO-67 to PO-70) and of
 * adding and removing (PO-72), and for undo without a restore point (PO-71);
 * changing an autoplaylist's keep-sorted setting triggers `playlist:lockChanged`.
 * `playlist.lock` and `unlock` are checked on a playlist of the run's own (PO-73 to PO-77).
 * `playlist:itemsReplaced` fires on item replacement rather than on any bridge
 * call, and `playlist:defaultFormatChanged` has no bridge trigger either.
 *
 * Usage: node mcp/tests/e2e-playlist-ops.mjs
 * Environment: FB2K_CDP_PORT, FB2K_E2E_TIMEOUT_MS, FB2K_EVENT_TIMEOUT_MS.
 */

import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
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
import { createFixtureArea } from "./lib/fixture-area.mjs";
import { writeWav } from "./lib/wav-fixture.mjs";

const invokeTimeoutMs = envInt("FB2K_E2E_TIMEOUT_MS", 15000);
const eventTimeoutMs = envInt("FB2K_EVENT_TIMEOUT_MS", 4000);
const runId = new Date().toISOString().replace(/[-:.TZ]/g, "");

/** The naming cases track their own GUIDs. Other scratch playlists carry this prefix. */
const PREFIX = `e2e ops ${runId}`;
const SUBJECT_COUNT = 6;

const EVENT_NAMES = [
    "playlist:itemsAdded",
    "playlist:itemsRemoved",
    "playlist:itemsReordered",
    "playlist:selectionChanged",
    "playlist:focusChanged",
    "playlist:reordered",
    "playlist:addComplete",
    "playlist:undoStateChanged",
    "playlist:lockChanged",
];

function matching(collector, name, filter) {
    return collector.received.filter(
        (event) => event.name === name && (filter === undefined || filter(event.payload)),
    );
}

/** Waits for one more event than the caller has already consumed. */
async function waitForMore(collector, name, alreadySeen, filter) {
    await collector.waitFor(
        (events) =>
            events.filter(
                (event) => event.name === name && (filter === undefined || filter(event.payload)),
            ).length > alreadySeen,
        { timeoutMs: eventTimeoutMs, pollMs: 50 },
    );
    return matching(collector, name, filter);
}

/** A GUID as the host writes it, the shape playlistGuid accepts back. */
const GUID_SHAPE = /^\{[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\}$/;

function keysOf(value) {
    return Object.keys(value ?? {}).sort();
}

function pathsOf(rows) {
    return (rows ?? []).map((row) => String(row?.absolutePath ?? ""));
}

function sameSet(left, right) {
    return JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
}

async function trackPaths(bridge, playlist) {
    const page = await bridge.invoke("playlist.getTracks", { playlist, count: 500 });
    return pathsOf(page?.tracks);
}

/** Resolves a playlist index by name, which is how a consumer survives reordering. */
async function indexOfName(bridge, name) {
    const all = await bridge.invoke("playlist.getAll", {});
    const position = (all?.playlists ?? []).findIndex((entry) => entry?.name === name);
    return position === -1 ? undefined : position;
}

async function runReadShapeCases(bridge, recorder, scratch, subjects) {
    const { invoke } = bridge;

    const playing = await invoke("playlist.getPlaying", {});
    recorder.assertCase(
        "PO-01 getPlaying either names the playlist playback comes from or reports there is none",
        playing?.found === false
            ? playing?.success === true
            : playing?.found === true &&
              typeof playing?.index === "number" &&
              typeof playing?.name === "string" &&
              typeof playing?.trackCount === "number" &&
              typeof playing?.isActive === "boolean" &&
              typeof playing?.isPlaying === "boolean" &&
              typeof playing?.isLocked === "boolean" &&
              typeof playing?.duration === "number",
        { response: playing },
        { either: "found false", or: "found true, index, name, trackCount, isActive, isPlaying, isLocked, duration" },
    );

    const [listCount, list] = await Promise.all([
        invoke("playlist.getCount", {}),
        invoke("playlist.getAll", {}),
    ]);
    recorder.assertCase(
        "PO-01b getCount agrees with the number of playlists getAll enumerates, and getAll counts its own list",
        Array.isArray(list?.playlists) &&
            listCount?.count === list.playlists.length &&
            list.count === list.playlists.length &&
            listCount.count > scratch,
        { getCount: listCount?.count, getAllCount: list?.count, getAllLength: list?.playlists?.length },
        { equal: true },
    );

    const window = await invoke("playlist.getTracks", { playlist: scratch, start: 2, count: 2 });
    recorder.assertCase(
        "PO-02 getTracks pages with start and count, echoing the window it served",
        window?.playlist === scratch &&
            window?.start === 2 &&
            window?.count === 2 &&
            window?.total === SUBJECT_COUNT &&
            JSON.stringify(pathsOf(window?.tracks)) ===
                JSON.stringify(subjects.slice(2, 4).map((track) => track.absolutePath)),
        {
            start: window?.start,
            count: window?.count,
            total: window?.total,
            paths: pathsOf(window?.tracks),
        },
        { start: 2, count: 2, total: SUBJECT_COUNT },
    );

    // The library namespace pages with offset/limit. Here those keys are neither
    // aliases of start and count nor ignored: the declared reader refuses them, so a
    // caller who reaches for the library spelling finds out at once instead of being
    // served the whole playlist.
    const aliasAttempt = await invoke("playlist.getTracks", {
        playlist: scratch,
        offset: 2,
        limit: 2,
    });
    recorder.assertCase(
        "PO-03 offset and limit are refused as unknown parameters rather than treated as aliases of start and count",
        aliasAttempt?.success === false &&
            aliasAttempt?.code === "INVALID_PARAMS" &&
            /^unknown parameter '(offset|limit)'$/.test(aliasAttempt?.error ?? "") &&
            aliasAttempt?.tracks === undefined,
        { requested: { offset: 2, limit: 2 }, response: aliasAttempt },
        { success: false, code: "INVALID_PARAMS", error: "unknown parameter 'limit' or 'offset'" },
    );

    // Two namespaces describe the same track, and a view written against library
    // rows reads playlist rows too: the playlist row is the library row plus two
    // tags and the play statistics. The statistics appear only where foo_playcount
    // gives a value, so they bound the difference rather than fix it.
    const libraryRow = ((await invoke("library.getAll", { limit: 1 }))?.tracks ?? [])[0];
    const playlistRow = (window?.tracks ?? [])[0];
    const onlyInPlaylist = keysOf(playlistRow).filter((key) => !keysOf(libraryRow).includes(key));
    const onlyInLibrary = keysOf(libraryRow).filter((key) => !keysOf(playlistRow).includes(key));
    recorder.assertCase(
        "PO-04 the playlist row is the library row plus composer, comment and whatever play statistics exist",
        ["comment", "composer"].every((key) => onlyInPlaylist.includes(key)) &&
            onlyInPlaylist.every((key) =>
                ["comment", "composer", ...PLAYCOUNT_FIELDS].includes(key),
            ) &&
            onlyInLibrary.length === 0 &&
            (playlistRow?.playCount === undefined || Number.isInteger(playlistRow.playCount)),
        {
            onlyInPlaylistRow: onlyInPlaylist,
            onlyInLibraryRow: onlyInLibrary,
            playCount: playlistRow?.playCount,
        },
        {
            onlyInPlaylistRow: "comment, composer and any of the play statistics",
            onlyInLibraryRow: [],
            playCount: "absent or an integer",
        },
    );

    await invoke("playlist.selectAll", { playlist: scratch });
    const selectedTracks = await invoke("playlist.getSelectedTracks", { playlist: scratch });
    const selectedRow = (selectedTracks?.tracks ?? [])[0];
    const missingFromSelected = keysOf(playlistRow).filter(
        (key) => !keysOf(selectedRow).includes(key),
    );
    recorder.assertCase(
        "PO-05 the selected-tracks row is the playlist row without the play statistics",
        selectedTracks?.success === true &&
            selectedTracks?.count === SUBJECT_COUNT &&
            missingFromSelected.every((key) => PLAYCOUNT_FIELDS.includes(key)) &&
            keysOf(selectedRow).every((key) => keysOf(playlistRow).includes(key)),
        {
            count: selectedTracks?.count,
            missingFromSelectedRow: missingFromSelected,
            selectedRowKeys: keysOf(selectedRow),
        },
        { missingFromSelectedRow: "play statistics only", keysBeyondThePlaylistRow: "none" },
    );

    const columnList = await invoke("playlist.getAvailableColumns", {});
    const columns = columnList?.columns;
    recorder.assertCase(
        "PO-06 getAvailableColumns answers with the column definitions and their count",
        Array.isArray(columns) &&
            columns.length > 0 &&
            columnList.count === columns.length &&
            columns.every(
                (column) =>
                    typeof column?.id === "string" &&
                    typeof column?.name === "string" &&
                    typeof column?.pattern === "string" &&
                    typeof column?.sortPattern === "string" &&
                    typeof column?.numeric === "boolean" &&
                    typeof column?.alignment === "string",
            ),
        { count: columnList?.count, length: columns?.length, first: columns?.[0] },
        { countMatchesLength: true, everyColumn: "id, name, pattern, sortPattern, numeric, alignment" },
    );

    // The same fact under two envelopes: only getLockInfo echoes the playlist
    // index.
    const [lockInfo, locked] = await Promise.all([
        invoke("playlist.getLockInfo", { playlist: scratch }),
        invoke("playlist.isLocked", { playlist: scratch }),
    ]);
    recorder.assertCase(
        "PO-07 the two lock endpoints agree on the fact, and only getLockInfo echoes the playlist",
        lockInfo?.isLocked === false &&
            lockInfo?.playlist === scratch &&
            lockInfo?.success === true &&
            locked?.isLocked === false &&
            locked?.success === true &&
            locked?.playlist === undefined,
        { getLockInfo: lockInfo, isLocked: locked },
        { sameIsLocked: false, bothSucceed: true, isLockedHasNoPlaylist: true },
    );

    const [isAuto, autoInfo, autoQuery] = await Promise.all([
        invoke("playlist.isAutoplaylist", { playlist: scratch }),
        invoke("playlist.getAutoplaylistInfo", { playlist: scratch }),
        invoke("playlist.getAutoplaylistQuery", { playlist: scratch }),
    ]);
    recorder.assertCase(
        "PO-08 a hand-made playlist is not an autoplaylist, and all three endpoints say so",
        isAuto?.isAutoplaylist === false &&
            autoInfo?.isAutoplaylist === false &&
            autoInfo?.editorAvailability === "unavailable" &&
            autoInfo?.editorAvailabilityReason === "notAutoplaylist" &&
            autoQuery?.isAutoplaylist === false &&
            !Object.hasOwn(autoQuery, "editorAvailability") &&
            !Object.hasOwn(autoQuery, "editorAvailabilityReason") &&
            autoQuery?.query === null,
        { isAutoplaylist: isAuto, info: autoInfo, query: autoQuery },
        { allThree: "isAutoplaylist false", query: null },
    );
}

async function runSelectionCases(bridge, recorder, collector, scratch) {
    const { invoke } = bridge;
    const forPlaylist = (payload) => payload?.playlist === scratch;

    let selectionSeen = matching(collector, "playlist:selectionChanged", forPlaylist).length;
    await invoke("playlist.deselectAll", { playlist: scratch });
    const cleared = await invoke("playlist.getSelection", { playlist: scratch });
    recorder.assertCase(
        "PO-09 deselectAll leaves an empty selection",
        cleared?.success === true &&
            cleared?.count === 0 &&
            Array.isArray(cleared?.items) &&
            cleared.items.length === 0 &&
            cleared?.playlist === scratch,
        { response: cleared },
        { count: 0, items: [] },
    );

    await invoke("playlist.selectAll", { playlist: scratch });
    const all = await invoke("playlist.getSelection", { playlist: scratch });
    recorder.assertCase(
        "PO-10 selectAll selects every row and reports their indices",
        all?.count === SUBJECT_COUNT &&
            JSON.stringify(all?.items) ===
                JSON.stringify([...Array(SUBJECT_COUNT).keys()]),
        { count: all?.count, items: all?.items },
        { count: SUBJECT_COUNT, items: [...Array(SUBJECT_COUNT).keys()] },
    );

    const setResponse = await invoke("playlist.setSelection", {
        playlist: scratch,
        indices: [1, 3],
    });
    const narrowed = await invoke("playlist.getSelection", { playlist: scratch });
    const narrowedTracks = await invoke("playlist.getSelectedTracks", { playlist: scratch });
    const paths = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-11 setSelection replaces the selection, and the selected rows are the ones at those indices",
        setResponse?.success === true &&
            JSON.stringify(narrowed?.items) === JSON.stringify([1, 3]) &&
            narrowedTracks?.count === 2 &&
            JSON.stringify(pathsOf(narrowedTracks?.tracks)) ===
                JSON.stringify([paths[1], paths[3]]),
        {
            items: narrowed?.items,
            selectedPaths: pathsOf(narrowedTracks?.tracks),
            expectedPaths: [paths[1], paths[3]],
        },
        { items: [1, 3], selectedRowsMatchIndices: true },
    );

    const selectionEvents = await waitForMore(
        collector,
        "playlist:selectionChanged",
        selectionSeen,
        forPlaylist,
    );
    recorder.assertCase(
        "PO-12 selection changes are announced, naming the playlist by index and GUID and nothing else",
        selectionEvents.length > selectionSeen &&
            sameSet(keysOf(selectionEvents[selectionEvents.length - 1].payload), ["playlist", "playlistGuid"]) &&
            GUID_SHAPE.test(selectionEvents[selectionEvents.length - 1].payload?.playlistGuid ?? ""),
        {
            newEvents: selectionEvents.length - selectionSeen,
            payload: selectionEvents[selectionEvents.length - 1]?.payload,
        },
        { atLeastOneNewEvent: true, payloadKeys: ["playlist", "playlistGuid"] },
    );

    // clearOthers defaults to true; false is the additive spelling.
    await invoke("playlist.setSelection", { playlist: scratch, indices: [0] });
    await invoke("playlist.setSelection", {
        playlist: scratch,
        indices: [2],
        clearOthers: false,
    });
    const additive = await invoke("playlist.getSelection", { playlist: scratch });
    recorder.assertCase(
        "PO-13 clearOthers false adds to the selection instead of replacing it",
        JSON.stringify(additive?.items) === JSON.stringify([0, 2]),
        { items: additive?.items },
        { items: [0, 2] },
    );

    const focusSeen = matching(collector, "playlist:focusChanged", forPlaylist).length;
    await invoke("playlist.focusTrack", { playlist: scratch, index: 2 });
    const [focusA, focusB] = await Promise.all([
        invoke("playlist.getFocusTrack", { playlist: scratch }),
        invoke("playlist.getFocusedTrack", { playlist: scratch }),
    ]);
    await invoke("playlist.setFocusedTrack", { playlist: scratch, index: 4 });
    const moved = await invoke("playlist.getFocusedTrack", { playlist: scratch });
    recorder.assertCase(
        "PO-14 focus is one fact reachable under two setter and two getter names",
        focusA?.index === 2 &&
            focusB?.index === 2 &&
            focusA?.playlist === scratch &&
            moved?.index === 4,
        {
            afterFocusTrack: { getFocusTrack: focusA?.index, getFocusedTrack: focusB?.index },
            afterSetFocusedTrack: moved?.index,
        },
        { afterFocusTrack: 2, afterSetFocusedTrack: 4 },
    );

    const focusEvents = await waitForMore(
        collector,
        "playlist:focusChanged",
        focusSeen,
        forPlaylist,
    );
    const lastFocus = focusEvents[focusEvents.length - 1];
    recorder.assertCase(
        "PO-15 a focus change reports where it moved from and to",
        focusEvents.length > focusSeen &&
            sameSet(keysOf(lastFocus?.payload), ["playlist", "playlistGuid", "from", "to"]) &&
            lastFocus?.payload?.to === 4 &&
            typeof lastFocus?.payload?.from === "number",
        { payload: lastFocus?.payload },
        { payloadKeys: ["from", "playlist", "playlistGuid", "to"], to: 4 },
    );

    // The `index` key used to be an alias for the playlist on the endpoints that
    // resolved it through a shared helper, and was silently ignored on the others,
    // which then fell back to the active playlist. Declared endpoints refuse it as
    // an unknown parameter instead.
    const [refusedPage, refused] = await Promise.all([
        invoke("playlist.getTracks", { index: scratch, count: 1 }),
        invoke("playlist.getSelection", { index: scratch }),
    ]);
    recorder.assertCase(
        "PO-16 declared endpoints refuse the index key instead of falling back to the active playlist",
        [refusedPage, refused].every(
            (response) =>
                response?.success === false &&
                response?.code === "INVALID_PARAMS" &&
                response?.error === "unknown parameter 'index'",
        ),
        { getTracksWithIndexKey: refusedPage, getSelectionWithIndexKey: refused, scratch },
        { both: { success: false, code: "INVALID_PARAMS", error: "unknown parameter 'index'" } },
    );
}

async function runOrderCases(bridge, recorder, collector, scratch) {
    const { invoke } = bridge;
    const forPlaylist = (payload) => payload?.playlist === scratch;

    const before = await trackPaths(bridge, scratch);
    let reorderSeen = matching(collector, "playlist:itemsReordered", forPlaylist).length;

    await invoke("playlist.sort", { playlist: scratch, pattern: "%title%" });
    const ascending = await trackPaths(bridge, scratch);
    await invoke("playlist.sort", { playlist: scratch, pattern: "%title%", descending: true });
    const descending = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-17 sorting keeps the same rows, and descending is the exact reverse of ascending",
        sameSet(ascending, before) &&
            JSON.stringify(descending) === JSON.stringify([...ascending].reverse()),
        { ascending, descending },
        { sameRows: true, descendingIsReverse: true },
    );

    // selectedOnly narrows the sort to the selected rows, but descending is
    // applied afterwards as a reversal of the whole playlist - so the two options
    // together do not mean "sort the selected rows downwards", they mean "sort
    // them upwards, then turn the playlist upside down".
    await invoke("playlist.setSelection", { playlist: scratch, indices: [0, 1, 2] });
    await invoke("playlist.sort", {
        playlist: scratch,
        pattern: "%title%",
        selectedOnly: true,
    });
    const selectedAscending = await trackPaths(bridge, scratch);
    await invoke("playlist.sort", {
        playlist: scratch,
        pattern: "%title%",
        selectedOnly: true,
        descending: true,
    });
    const selectedDescending = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-17b descending reverses the whole playlist even when the sort itself was limited to the selection",
        JSON.stringify(selectedDescending) === JSON.stringify([...selectedAscending].reverse()),
        {
            selection: [0, 1, 2],
            afterSelectedAscending: selectedAscending,
            afterSelectedDescending: selectedDescending,
            characterization: "the unselected rows move too",
        },
        { afterSelectedDescending: [...selectedAscending].reverse() },
    );

    const beforeReverse = await trackPaths(bridge, scratch);
    await invoke("playlist.reverse", { playlist: scratch });
    const reversed = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-18 reverse flips the current order",
        JSON.stringify(reversed) === JSON.stringify([...beforeReverse].reverse()),
        { beforeReverse, afterReverse: reversed },
        { afterReverse: [...beforeReverse].reverse() },
    );

    const shuffled = await (async () => {
        await invoke("playlist.shuffle", { playlist: scratch });
        return trackPaths(bridge, scratch);
    })();
    recorder.assertCase(
        "PO-19 shuffle keeps every row, changing only the order",
        sameSet(shuffled, before) && shuffled.length === before.length,
        {
            sameRows: sameSet(shuffled, before),
            orderChanged: JSON.stringify(shuffled) !== JSON.stringify(reversed),
        },
        { sameRows: true },
    );

    // moveTracks is not "move these rows": it sets the selection to the given
    // indices and then moves the selection. So a caller that had rows selected
    // loses that selection to the call, and a caller that omits items moves
    // whatever happened to be selected. Both halves are asserted, because the
    // second one is how an unrelated selection turns into a silent edit.
    await invoke("playlist.setSelection", { playlist: scratch, indices: [0] });
    const beforeMove = await trackPaths(bridge, scratch);
    const moved = await invoke("playlist.moveTracks", {
        playlist: scratch,
        items: [1],
        delta: 2,
    });
    const afterMove = await trackPaths(bridge, scratch);
    const selectionAfterMove = await invoke("playlist.getSelection", { playlist: scratch });
    const expectedAfterMove = [...beforeMove];
    expectedAfterMove.splice(3, 0, ...expectedAfterMove.splice(1, 1));
    recorder.assertCase(
        "PO-19b moveTracks shifts the named rows and takes the selection over from the caller",
        moved?.success === true &&
            JSON.stringify(afterMove) === JSON.stringify(expectedAfterMove) &&
            JSON.stringify(selectionAfterMove?.items) !== JSON.stringify([0]),
        {
            selectionBefore: [0],
            movedItems: [1],
            delta: 2,
            after: afterMove,
            expected: expectedAfterMove,
            selectionAfter: selectionAfterMove?.items,
            characterization: "the selection the caller had set is replaced by the moved rows",
        },
        { rowMovedByDelta: true, selectionAfter: "no longer the caller's [0]" },
    );

    // An explicit permutation is the one ordering operation with a known expected
    // result, so it is the one that pins what the order array means: position i
    // takes the row currently at newOrder[i].
    const beforeReorder = await trackPaths(bridge, scratch);
    const permutation = [3, 0, 5, 1, 4, 2];
    const reordered = await invoke("playlist.reorder", {
        playlist: scratch,
        newOrder: permutation,
    });
    const afterReorder = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-20 reorder applies the permutation it was given, position by position",
        reordered?.success === true &&
            reordered?.itemCount === SUBJECT_COUNT &&
            JSON.stringify(afterReorder) ===
                JSON.stringify(permutation.map((from) => beforeReorder[from])),
        {
            permutation,
            response: reordered,
            after: afterReorder,
            expected: permutation.map((from) => beforeReorder[from]),
        },
        { itemCount: SUBJECT_COUNT, orderFollowsPermutation: true },
    );

    const [wrongLength, outOfRange, notNumbers] = await Promise.all([
        invoke("playlist.reorder", { playlist: scratch, newOrder: [0, 1] }),
        invoke("playlist.reorder", {
            playlist: scratch,
            newOrder: [0, 1, 2, 3, 4, SUBJECT_COUNT],
        }),
        invoke("playlist.reorder", {
            playlist: scratch,
            newOrder: ["0", 1, 2, 3, 4, 5],
        }),
    ]);
    const unchanged = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-21 an unusable permutation is refused with what was expected, and the order is left alone",
        wrongLength?.success === false &&
            wrongLength?.code === "INVALID_PARAMS" &&
            wrongLength?.expected === SUBJECT_COUNT &&
            wrongLength?.got === 2 &&
            outOfRange?.success === false &&
            outOfRange?.code === "INVALID_INDEX" &&
            outOfRange?.index === SUBJECT_COUNT &&
            notNumbers?.success === false &&
            notNumbers?.code === "INVALID_PARAMS" &&
            JSON.stringify(unchanged) === JSON.stringify(afterReorder),
        {
            wrongLength,
            outOfRange,
            notNumbers: notNumbers?.error,
            orderUnchanged: JSON.stringify(unchanged) === JSON.stringify(afterReorder),
        },
        {
            wrongLength: "INVALID_PARAMS with expected and got",
            outOfRange: "INVALID_INDEX with index",
            notNumbers: "INVALID_PARAMS",
            orderUnchanged: true,
        },
    );

    const reorderEvents = await waitForMore(
        collector,
        "playlist:itemsReordered",
        reorderSeen,
        forPlaylist,
    );
    const lastReorder = reorderEvents[reorderEvents.length - 1];
    recorder.assertCase(
        "PO-22 reordering is announced with the number of rows involved",
        reorderEvents.length > reorderSeen &&
            sameSet(keysOf(lastReorder?.payload), ["playlist", "playlistGuid", "count", "contentVersion"]) &&
            lastReorder?.payload?.count === SUBJECT_COUNT,
        {
            newEvents: reorderEvents.length - reorderSeen,
            payload: lastReorder?.payload,
        },
        { payloadKeys: ["contentVersion", "count", "playlist", "playlistGuid"], count: SUBJECT_COUNT },
    );

    const stateBeforeUndo = await invoke("playlist.getUndoState", { playlist: scratch });
    const undoStateSeen = matching(collector, "playlist:undoStateChanged", forPlaylist).length;
    const beforeUndo = await trackPaths(bridge, scratch);
    const undone = await invoke("playlist.undo", { playlist: scratch });
    const afterUndo = await trackPaths(bridge, scratch);
    const stateAfterUndo = await invoke("playlist.getUndoState", { playlist: scratch });
    const eventsAfterUndo = await waitForMore(collector, "playlist:undoStateChanged", undoStateSeen, forPlaylist);
    const redone = await invoke("playlist.redo", { playlist: scratch });
    const afterRedo = await trackPaths(bridge, scratch);
    const stateAfterRedo = await invoke("playlist.getUndoState", { playlist: scratch });
    const eventsAfterRedo = await waitForMore(collector, "playlist:undoStateChanged", eventsAfterUndo.length, forPlaylist);
    recorder.assertCase(
        "PO-23 undo restores the order before the last change and redo puts it back",
        undone?.success === true &&
            JSON.stringify(afterUndo) !== JSON.stringify(beforeUndo) &&
            redone?.success === true &&
            JSON.stringify(afterRedo) === JSON.stringify(beforeUndo),
        {
            undo: undone,
            redo: redone,
            beforeUndo,
            afterUndo,
            afterRedo,
        },
        { undoChangedTheOrder: true, redoRestoredIt: true },
    );

    const undoEvent = eventsAfterUndo[eventsAfterUndo.length - 1]?.payload;
    const redoEvent = eventsAfterRedo[eventsAfterRedo.length - 1]?.payload;
    recorder.assertCase(
        "PO-66 getUndoState and playlist:undoStateChanged follow undo and redo: redo becomes available after an undo and goes away after the redo",
        stateBeforeUndo?.success === true &&
            stateBeforeUndo.canUndo === true &&
            stateBeforeUndo.playlist === scratch &&
            GUID_SHAPE.test(stateBeforeUndo.playlistGuid ?? "") &&
            stateAfterUndo?.canRedo === true &&
            stateAfterRedo?.canRedo === false &&
            sameSet(keysOf(undoEvent), ["playlist", "playlistGuid", "canUndo", "canRedo"]) &&
            undoEvent?.canRedo === true &&
            undoEvent?.playlistGuid === stateBeforeUndo.playlistGuid &&
            redoEvent?.canRedo === false,
        { stateBeforeUndo, stateAfterUndo, stateAfterRedo, undoEvent, redoEvent },
        { canUndoBefore: true, canRedoAfterUndo: true, canRedoAfterRedo: false, eventsMatch: true },
    );
}

async function runContentCases(bridge, recorder, collector, scratch, subjects) {
    const { invoke } = bridge;
    const forPlaylist = (payload) => payload?.playlist === scratch;
    const extra = subjects[0].absolutePath;

    const addedSeen = matching(collector, "playlist:itemsAdded", forPlaylist).length;
    const inserted = await invoke("playlist.insertTracks", {
        playlist: scratch,
        position: 1,
        handles: [extra],
    });
    const afterInsert = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-24 insertTracks puts the handles at the position it was given and counts what it did",
        inserted?.success === true &&
            inserted?.insertIndex === 1 &&
            inserted?.requestedCount === 1 &&
            inserted?.addedCount === 1 &&
            inserted?.invalidCount === 0 &&
            inserted?.countBefore === SUBJECT_COUNT &&
            inserted?.totalCount === SUBJECT_COUNT + 1 &&
            afterInsert[1] === extra,
        { response: inserted, rowAtPosition1: afterInsert[1] },
        { insertIndex: 1, addedCount: 1, totalCount: SUBJECT_COUNT + 1, rowAtPosition1: extra },
    );

    // The parameter is `handles`, not `paths`. A caller reaching for the spelling
    // every other add endpoint uses is told the key is unknown, and an empty list
    // is refused before anything is resolved.
    const [withPathsKey, empty] = await Promise.all([
        invoke("playlist.insertTracks", { playlist: scratch, position: 0, paths: [extra] }),
        invoke("playlist.addHandles", { playlist: scratch, handles: [] }),
    ]);
    recorder.assertCase(
        "PO-25 insertTracks refuses a paths key as unknown, and addHandles refuses an empty list, both with INVALID_PARAMS",
        withPathsKey?.success === false &&
            withPathsKey?.code === "INVALID_PARAMS" &&
            withPathsKey?.error === "unknown parameter 'paths'" &&
            empty?.success === false &&
            empty?.code === "INVALID_PARAMS" &&
            empty?.error === "handles must have at least 1 item(s)",
        {
            insertTracksWithPathsKey: withPathsKey,
            addHandlesWithEmptyList: empty,
        },
        {
            insertTracksWithPathsKey: { code: "INVALID_PARAMS", error: "unknown parameter 'paths'" },
            addHandlesWithEmptyList: { code: "INVALID_PARAMS", error: "handles must have at least 1 item(s)" },
        },
    );

    const appended = await invoke("playlist.addHandles", {
        playlist: scratch,
        handles: [extra],
    });
    const afterAppend = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-26 addHandles appends and reports the count before and after",
        appended?.success === true &&
            appended?.addedCount === 1 &&
            appended?.countBefore === SUBJECT_COUNT + 1 &&
            appended?.totalCount === SUBJECT_COUNT + 2 &&
            afterAppend[afterAppend.length - 1] === extra,
        { response: appended, lastRow: afterAppend[afterAppend.length - 1] },
        { countBefore: SUBJECT_COUNT + 1, totalCount: SUBJECT_COUNT + 2, lastRow: extra },
    );

    // Being in a playlist makes a path trusted for later media reads and writes, so a
    // handle given as a path string or as { path } has to pass the media read check.
    // A system directory is refused whether or not the file exists.
    const denied = `C:\\Windows\\e2e-no-such-${runId}.flac`;
    const [insertString, insertObject, appendString, appendObject] = await Promise.all([
        invoke("playlist.insertTracks", { playlist: scratch, position: 0, handles: [extra, denied] }),
        invoke("playlist.insertTracks", { playlist: scratch, position: 0, handles: [{ path: denied, subsong: 0 }] }),
        invoke("playlist.addHandles", { playlist: scratch, handles: [denied] }),
        invoke("playlist.addHandles", { playlist: scratch, handles: [extra, { path: denied }] }),
    ]);
    const afterDenied = await trackPaths(bridge, scratch);
    const refused = (res) => res?.success === false && res?.code === "PERMISSION_DENIED" && typeof res?.error === "string";
    recorder.assertCase(
        "PO-56 insertTracks and addHandles refuse a denied path given as a string or as { path } with PERMISSION_DENIED, and add none of the batch",
        refused(insertString) &&
            refused(insertObject) &&
            refused(appendString) &&
            refused(appendObject) &&
            afterDenied.length === SUBJECT_COUNT + 2,
        { insertString, insertObject, appendString, appendObject, rowCount: afterDenied.length },
        { each: { success: false, code: "PERMISSION_DENIED" }, rowCount: SUBJECT_COUNT + 2 },
    );

    const addedEvents = await waitForMore(
        collector,
        "playlist:itemsAdded",
        addedSeen,
        forPlaylist,
    );
    const lastAdded = addedEvents[addedEvents.length - 1];
    recorder.assertCase(
        "PO-27 an insertion is announced with where it landed and how many rows arrived",
        addedEvents.length > addedSeen &&
            sameSet(keysOf(lastAdded?.payload), ["playlist", "playlistGuid", "start", "count", "contentVersion"]) &&
            lastAdded?.payload?.count === 1,
        { newEvents: addedEvents.length - addedSeen, payload: lastAdded?.payload },
        { payloadKeys: ["contentVersion", "count", "playlist", "playlistGuid", "start"], count: 1 },
    );

    // Sequential adding exists so that the order of the given paths survives; the
    // reported positions are what a view needs to place the rows.
    const orderedPaths = [subjects[1].absolutePath, subjects[2].absolutePath, subjects[3].absolutePath];
    const countBefore = (await trackPaths(bridge, scratch)).length;
    const sequential = await invoke("playlist.addPathsSequential", {
        playlist: scratch,
        paths: orderedPaths,
    });
    const afterSequential = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-28 addPathsSequential keeps the given order and reports the position of each row",
        sequential?.success === true &&
            sequential?.addedCount === orderedPaths.length &&
            JSON.stringify(sequential?.order) ===
                JSON.stringify(orderedPaths.map((_, offset) => countBefore + offset)) &&
            JSON.stringify(afterSequential.slice(countBefore)) === JSON.stringify(orderedPaths),
        {
            response: sequential,
            tail: afterSequential.slice(countBefore),
            expectedTail: orderedPaths,
        },
        {
            addedCount: orderedPaths.length,
            order: orderedPaths.map((_, offset) => countBefore + offset),
        },
    );

    // The two add spellings differ in the one way a caller is most likely to
    // assume they agree: plain addPaths resolves the batch and lands the rows
    // in an order of its own, while the sequential spelling keeps the given
    // sequence. Asserted as a pair on the same input, because either half alone
    // reads like an incidental detail. The addPaths order is not asserted at
    // all: it changes from run to run and now and then happens to match the
    // order given, so only the set of rows is checked on that side.
    const orderProbe = [
        subjects[0].absolutePath,
        subjects[1].absolutePath,
        subjects[2].absolutePath,
        subjects[3].absolutePath,
        subjects[4].absolutePath,
        subjects[5].absolutePath,
    ];
    const batchList = await invoke("playlist.create", { name: `${names.scratch} batch` });
    const sequentialList = await invoke("playlist.create", {
        name: `${names.scratch} sequential`,
    });
    await invoke("playlist.addPaths", { playlist: batchList?.index, paths: orderProbe });
    await invoke("playlist.addPathsSequential", {
        playlist: sequentialList?.index,
        paths: orderProbe,
    });
    const batchOrder = await trackPaths(bridge, batchList?.index);
    const sequentialOrder = await trackPaths(bridge, sequentialList?.index);
    recorder.assertCase(
        "PO-28b addPaths lands the same rows in no promised order, which is what the sequential spelling exists to avoid",
        sameSet(batchOrder, orderProbe) &&
            JSON.stringify(sequentialOrder) === JSON.stringify(orderProbe),
        {
            given: orderProbe.map((path) => orderProbe.indexOf(path)),
            addPathsLandedAs: batchOrder.map((path) => orderProbe.indexOf(path)),
            addPathsSequentialLandedAs: sequentialOrder.map((path) => orderProbe.indexOf(path)),
        },
        {
            addPaths: "same rows, any order",
            addPathsSequential: "the order given",
        },
    );

    // The async spelling returns a receipt and finishes on an event, so the two
    // have to be matched by the operation id; without that a page cannot tell
    // whose add completed.
    const asyncPath = [subjects[4].absolutePath];
    const receipt = await invoke("playlist.addPathsAsync", {
        playlist: scratch,
        paths: asyncPath,
    });
    recorder.assertCase(
        "PO-29 addPathsAsync answers with a pending receipt carrying an operation id",
        receipt?.success === true &&
            receipt?.status === "pending" &&
            typeof receipt?.operationId === "string" &&
            receipt.operationId !== "" &&
            receipt?.totalCount === 1 &&
            receipt?.invalidCount === 0,
        { receipt },
        { status: "pending", operationId: "a non-empty id", totalCount: 1 },
    );

    await collector.waitFor(
        (events) =>
            events.some(
                (event) =>
                    event.name === "playlist:addComplete" &&
                    event.payload?.operationId === receipt?.operationId,
            ),
        { timeoutMs: eventTimeoutMs, pollMs: 50 },
    );
    const completion = matching(
        collector,
        "playlist:addComplete",
        (payload) => payload?.operationId === receipt?.operationId,
    )[0];
    recorder.assertCase(
        "PO-30 the completion arrives under the same operation id and playlist GUID as the receipt, with the counts it added",
        completion !== undefined &&
            sameSet(keysOf(completion.payload), [
                "operationId",
                "playlistGuid",
                "success",
                "status",
                "addedCount",
                "totalCount",
            ]) &&
            GUID_SHAPE.test(receipt?.playlistGuid ?? "") &&
            completion.payload?.playlistGuid === receipt?.playlistGuid &&
            completion.payload?.success === true &&
            completion.payload?.status === "completed" &&
            completion.payload?.addedCount === 1 &&
            completion.payload?.totalCount === 1,
        { payload: completion?.payload, receipt },
        {
            payloadKeys: ["addedCount", "operationId", "playlistGuid", "status", "success", "totalCount"],
            playlistGuid: "the receipt's",
            status: "completed",
            addedCount: 1,
        },
    );

    const removedSeen = matching(collector, "playlist:itemsRemoved", forPlaylist).length;
    const beforeRemoval = await trackPaths(bridge, scratch);
    const removed = await invoke("playlist.removeTracks", { playlist: scratch, items: [0, 2] });
    const afterRemoval = await trackPaths(bridge, scratch);
    recorder.assertCase(
        "PO-31 removeTracks drops exactly the named indices and leaves the rest in order",
        removed?.success === true &&
            JSON.stringify(afterRemoval) ===
                JSON.stringify(beforeRemoval.filter((_, index) => index !== 0 && index !== 2)),
        { before: beforeRemoval.length, after: afterRemoval.length, response: removed },
        { after: beforeRemoval.length - 2, remainingRowsKeepOrder: true },
    );

    // Compared position by position rather than by membership: this run added the
    // same track more than once, so a path is still present after its row is
    // gone.
    await invoke("playlist.setSelection", { playlist: scratch, indices: [1] });
    const removedSelected = await invoke("playlist.removeSelectedTracks", { playlist: scratch });
    const afterSelectedRemoval = await trackPaths(bridge, scratch);
    const expectedAfterSelected = afterRemoval.filter((_, index) => index !== 1);
    recorder.assertCase(
        "PO-32 removeSelectedTracks drops the selected row, and nothing else",
        removedSelected?.success === true &&
            JSON.stringify(afterSelectedRemoval) === JSON.stringify(expectedAfterSelected),
        {
            removedRow: 1,
            before: afterRemoval.length,
            after: afterSelectedRemoval.length,
            expected: expectedAfterSelected.length,
        },
        { after: afterRemoval.length - 1, remainingRowsKeepOrder: true },
    );

    const removalEvents = await waitForMore(
        collector,
        "playlist:itemsRemoved",
        removedSeen,
        forPlaylist,
    );
    const lastRemoval = removalEvents[removalEvents.length - 1];
    recorder.assertCase(
        "PO-33 a removal is announced with the count transition rather than the indices",
        removalEvents.length > removedSeen &&
            sameSet(keysOf(lastRemoval?.payload), ["playlist", "playlistGuid", "oldCount", "newCount", "contentVersion"]) &&
            lastRemoval?.payload?.newCount === afterSelectedRemoval.length,
        { newEvents: removalEvents.length - removedSeen, payload: lastRemoval?.payload },
        {
            payloadKeys: ["contentVersion", "newCount", "oldCount", "playlist", "playlistGuid"],
            newCount: afterSelectedRemoval.length,
        },
    );
}

async function runPlaylistNameCases({ invoke }, recorder) {
    const existing = (await invoke("playlist.getAll", {})).playlists;
    const taken = new Set(existing.map((entry) => entry.name.toLowerCase()));
    async function probe(method, base, params = {}) {
        // Leave any matching playlists already on the host in place.
        const free = [];
        for (let n = 1; free.length < 4; ++n) {
            const candidate = n === 1 ? base : `${base} (${n})`;
            if (!taken.has(candidate.toLowerCase())) free.push(candidate);
        }

        const mine = new Set();
        const samples = [];
        const create = async (expected, name) => {
            const result = await invoke(method, name === undefined ? params : { ...params, name });
            const guid = result?.guid ?? result?.playlistGuid;
            if (!result?.success || !GUID_SHAPE.test(guid ?? "") ||
                existing.some((p) => p.guid === guid) || mine.has(guid)) {
                throw new Error(`${method} did not return a new playlist GUID: ${JSON.stringify(result)}`);
            }
            mine.add(guid);
            const row = (await invoke("playlist.getAll", {})).playlists.find((p) => p.guid === guid);
            if (!row || (result.guid && result.index !== row.index)) {
                throw new Error(`${method} returned a playlist that does not match getAll: ${JSON.stringify(result)}`);
            }
            samples.push({ expected, stored: row.name, reported: result.name });
            return guid;
        };
        const remove = async (guid) => {
            const result = await invoke("playlist.remove", { playlistGuid: guid });
            if (!result?.success) throw new Error(`Could not remove ${guid}: ${JSON.stringify(result)}`);
            mine.delete(guid);
        };

        try {
            const first = await create(free[0]);
            const second = await create(free[1]);
            await create(free[2]);
            await remove(second);
            await create(free[1]);
            await remove(first);
            const lower = free[0].toLowerCase();
            await create(lower, lower);
            await create(free[3]);
            await create(base, base);
            await create(base, base);
            await create("", "");
            return samples;
        } finally {
            await Promise.all([...mine].map(remove));
        }
    }

    const matches = (samples, reportsName) => samples.every(({ expected, stored, reported }) =>
        stored === expected && reported === (reportsName ? expected : undefined));
    const plain = await probe("playlist.create", "New Playlist");
    recorder.assertCase(
        "PO-35 create reuses the first free name ignoring case and preserves explicit duplicates and empty names",
        matches(plain, false), plain, { reportsName: false },
    );
    const params = { query: `%title% IS "${PREFIX}"` };
    const auto = await probe("playlist.createAutoplaylist", "New Autoplaylist", params);
    recorder.assertCase(
        "PO-35b createAutoplaylist follows the same naming rules and reports the actual name",
        matches(auto, true), auto, { reportsName: true },
    );
    const managed = await probe("playlist.createManagedAutoplaylist", "New Autoplaylist", params);
    recorder.assertCase(
        "PO-35c createManagedAutoplaylist follows the same naming rules without adding a name field",
        matches(managed, false), managed, { reportsName: false },
    );
}

async function runPlaylistLevelCases(bridge, recorder, collector, scratch, subjects, names) {
    const { invoke } = bridge;

    const sourcePaths = await trackPaths(bridge, scratch);
    const duplicated = await invoke("playlist.duplicate", {
        playlist: scratch,
        name: names.copy,
    });
    const copyPaths = await trackPaths(bridge, duplicated?.index);
    recorder.assertCase(
        "PO-34 duplicate copies the rows into a new playlist and reports both indices",
        duplicated?.success === true &&
            duplicated?.sourcePlaylist === scratch &&
            duplicated?.newPlaylist === duplicated?.index &&
            duplicated?.name === names.copy &&
            duplicated?.trackCount === sourcePaths.length &&
            JSON.stringify(copyPaths) === JSON.stringify(sourcePaths),
        { response: duplicated, copyMatchesSource: JSON.stringify(copyPaths) === JSON.stringify(sourcePaths) },
        { trackCount: sourcePaths.length, copyMatchesSource: true },
    );

    await runPlaylistNameCases(bridge, recorder);

    // Converting to an autoplaylist and back is the pair a consumer can drive.
    // A list created through the built-in query/sort client reads back what it was
    // created with, so a consumer can prefill an editor from it.
    const auto = await invoke("playlist.createAutoplaylist", {
        name: names.auto,
        query: "%genre% IS Game",
    });
    const autoInfo = await invoke("playlist.getAutoplaylistInfo", { playlist: auto?.index });
    const autoQuery = await invoke("playlist.getAutoplaylistQuery", { playlist: auto?.index });
    recorder.assertCase(
        "PO-36 createAutoplaylist echoes the query, and the built-in client reads it back with its sort",
        auto?.success === true &&
            auto?.query === "%genre% IS Game" &&
            auto?.playlist === auto?.index &&
            autoInfo?.isAutoplaylist === true &&
            autoInfo?.source === "sdk" &&
            autoInfo?.editorAvailability === "available" &&
            autoInfo?.editorAvailabilityReason === "supported" &&
            typeof autoInfo?.keepSorted === "boolean" &&
            !Object.hasOwn(autoQuery, "editorAvailability") &&
            !Object.hasOwn(autoQuery, "editorAvailabilityReason") &&
            autoQuery?.query === "%genre% IS Game" &&
            autoQuery?.sort === "" &&
            autoQuery?.keepSorted === autoInfo?.keepSorted &&
            !Object.hasOwn(autoQuery, "note"),
        { created: auto, info: autoInfo, query: autoQuery },
        { isAutoplaylist: true, query: "%genre% IS Game", sort: "", note: "absent" },
    );

    const source = await invoke("playlist.create", { name: names.conversion });
    if (!GUID_SHAPE.test(source?.guid ?? "")) throw new Error("Missing GUID for the conversion test");
    const target = { playlistGuid: source.guid };
    const converted = await invoke("playlist.convertToAutoplaylist", { ...target, query: "ALL" });
    const convertedInfo = await invoke("playlist.isAutoplaylist", target);
    const convertedName = (await invoke("playlist.getAll", {})).playlists.find((p) => p.guid === source.guid)?.name;
    const reverted = await invoke("playlist.removeAutoplaylist", target);
    const revertedInfo = await invoke("playlist.isAutoplaylist", target);
    const stillThere = await indexOfName(bridge, names.conversion);
    recorder.assertCase(
        "PO-37 conversion preserves the playlist name and removing the autoplaylist client keeps the playlist",
        converted?.success === true &&
            convertedInfo?.isAutoplaylist === true &&
            convertedName === names.conversion &&
            reverted?.success === true &&
            revertedInfo?.isAutoplaylist === false &&
            stillThere !== undefined,
        {
            converted,
            convertedName,
            afterConvert: convertedInfo?.isAutoplaylist,
            reverted,
            afterRevert: revertedInfo?.isAutoplaylist,
            playlistStillPresent: stillThere !== undefined,
        },
        { afterConvert: true, convertedName: names.conversion, afterRevert: false, playlistStillPresent: true },
    );

    // replaceAllAndPlay is the atomic clear+add. Playback is kept out of it:
    // stopFirst false leaves whatever is playing alone and autoPlay false focuses
    // the row instead of starting it. The paths go in reversed, against the
    // order the subjects were read in, so an incoming-item sort could not leave
    // them where they were given by chance.
    const replacementPaths = subjects.slice(0, 3).map((track) => track.absolutePath).reverse();
    const replaced = await invoke("playlist.replaceAllAndPlay", {
        playlist: duplicated?.index,
        paths: replacementPaths,
        playIndex: 2,
        stopFirst: false,
        autoPlay: false,
    });
    const afterReplace = await trackPaths(bridge, duplicated?.index);
    const activeAfter = await invoke("playlist.getActive", {});
    const focusAfter = await invoke("playlist.getFocusedTrack", { playlist: duplicated?.index });
    recorder.assertCase(
        "PO-38 replaceAllAndPlay swaps the whole content, activates the playlist and focuses the play index",
        replaced?.success === true &&
            replaced?.clearedCount === sourcePaths.length &&
            replaced?.addedCount === replacementPaths.length &&
            replaced?.totalCount === replacementPaths.length &&
            replaced?.playIndex === 2 &&
            sameSet(afterReplace, replacementPaths) &&
            afterReplace.length === replacementPaths.length &&
            activeAfter?.index === duplicated?.index &&
            focusAfter?.index === 2,
        {
            response: replaced,
            content: afterReplace,
            activeIndex: activeAfter?.index,
            focusIndex: focusAfter?.index,
        },
        {
            clearedCount: sourcePaths.length,
            addedCount: replacementPaths.length,
            playIndex: 2,
            activeIndex: duplicated?.index,
            focusIndex: 2,
        },
    );

    // The rows keep the order of the paths, as addPathsSequential's do (PO-28),
    // so playIndex names one of the given paths: "replace with this list and play
    // the third one" focuses the third path, not whatever an incoming-item sort
    // put at that row.
    const orderPreserved = JSON.stringify(afterReplace) === JSON.stringify(replacementPaths);
    recorder.assertCase(
        "PO-39 replaceAllAndPlay keeps the order of paths, so playIndex focuses the path the caller named",
        orderPreserved && afterReplace[focusAfter?.index] === replacementPaths[2],
        {
            given: replacementPaths,
            landed: afterReplace,
            orderPreserved,
            rowAtFocus: afterReplace[focusAfter?.index],
            rowTheCallerNamed: replacementPaths[2],
        },
        { orderPreserved: true, rowAtFocus: replacementPaths[2] },
    );

    // Reordering the playlist list needs a permutation of every playlist, so the
    // one that only swaps this run's own two playlists is used: a failure cannot
    // scramble the user's order.
    const before = await invoke("playlist.getAll", {});
    const beforeNames = (before?.playlists ?? []).map((entry) => entry?.name);
    const left = beforeNames.indexOf(names.copy);
    const right = beforeNames.indexOf(names.conversion);
    const swap = [...Array(beforeNames.length).keys()];
    swap[left] = right;
    swap[right] = left;
    const reorderSeen = matching(collector, "playlist:reordered").length;
    const reorderedList = await invoke("playlist.reorderPlaylists", { newOrder: swap });
    const afterNames = ((await invoke("playlist.getAll", {}))?.playlists ?? []).map((entry) => entry?.name);
    const expectedNames = swap.map((from) => beforeNames[from]);
    recorder.assertCase(
        "PO-40 reorderPlaylists applies the permutation to the playlist list itself",
        reorderedList?.success === true &&
            reorderedList?.count === beforeNames.length &&
            JSON.stringify(afterNames) === JSON.stringify(expectedNames),
        {
            swappedPositions: [left, right],
            response: reorderedList,
            after: afterNames.slice(Math.min(left, right), Math.max(left, right) + 1),
            expected: expectedNames.slice(Math.min(left, right), Math.max(left, right) + 1),
        },
        { count: beforeNames.length, listFollowsPermutation: true },
    );

    const listEvents = await waitForMore(collector, "playlist:reordered", reorderSeen);
    const reorderedPayload = listEvents[listEvents.length - 1]?.payload;
    const guidsAfter = ((await invoke("playlist.getAll", {}))?.playlists ?? []).map((entry) => entry?.guid);
    recorder.assertCase(
        "PO-41 the playlist list reordering is announced with the number of playlists and every GUID in the new order",
        listEvents.length > reorderSeen &&
            sameSet(keysOf(reorderedPayload), ["count", "guids"]) &&
            reorderedPayload?.count === beforeNames.length &&
            JSON.stringify(reorderedPayload?.guids) === JSON.stringify(guidsAfter),
        { payload: reorderedPayload, guidsAfter },
        { payloadKeys: ["count", "guids"], count: beforeNames.length, guids: "getAll's order after the swap" },
    );

    const wrongLength = await invoke("playlist.reorderPlaylists", { newOrder: [0, 1] });
    const stillSwapped = ((await invoke("playlist.getAll", {}))?.playlists ?? []).map(
        (entry) => entry?.name,
    );
    recorder.assertCase(
        "PO-42 a permutation that is not the full list is refused, and the order stays as it was",
        wrongLength?.success === false &&
            wrongLength?.code === "INVALID_PARAMS" &&
            wrongLength?.expected === beforeNames.length &&
            wrongLength?.got === 2 &&
            JSON.stringify(stillSwapped) === JSON.stringify(afterNames),
        { response: wrongLength, orderUnchanged: JSON.stringify(stillSwapped) === JSON.stringify(afterNames) },
        { code: "INVALID_PARAMS", expected: beforeNames.length, got: 2, orderUnchanged: true },
    );

    // The GUID spelling names playlists, not positions, so the order read before the swap puts
    // the list back as it was. Both keys, and a GUID listed twice, are refused before anything moves.
    const beforeGuids = (before?.playlists ?? []).map((entry) => entry?.guid);
    const [bothKeys, twice] = await Promise.all([
        invoke("playlist.reorderPlaylists", { newOrder: swap, newOrderGuids: beforeGuids }),
        invoke("playlist.reorderPlaylists", {
            newOrderGuids: beforeGuids.map((guid, i) => (i === 1 ? beforeGuids[0] : guid)),
        }),
    ]);
    const restored = await invoke("playlist.reorderPlaylists", { newOrderGuids: beforeGuids });
    const restoredNames = ((await invoke("playlist.getAll", {}))?.playlists ?? []).map((entry) => entry?.name);
    recorder.assertCase(
        "PO-42b reorderPlaylists by GUID restores the order read before the swap, and refuses both keys or a GUID given twice",
        bothKeys?.success === false &&
            bothKeys?.code === "INVALID_PARAMS" &&
            twice?.success === false &&
            twice?.code === "INVALID_PARAMS" &&
            twice?.details?.index === 1 &&
            restored?.success === true &&
            JSON.stringify(restoredNames) === JSON.stringify(beforeNames),
        { bothKeys, twice, restored, restoredMatches: JSON.stringify(restoredNames) === JSON.stringify(beforeNames) },
        { bothKeys: "INVALID_PARAMS", twice: { code: "INVALID_PARAMS", index: 1 }, restored: true },
    );
}

async function runRefusalCases(bridge, recorder, scratch) {
    const { invoke } = bridge;
    const outOfRange = 99999;

    const all = await invoke("playlist.getAll", {});
    const guid = all.playlists[scratch].guid;
    const missingGuid = "{00000000-0000-0000-0000-000000000001}";
    if (all.playlists.some((entry) => entry.guid === missingGuid)) {
        throw new Error("The missing GUID fixture unexpectedly exists");
    }
    const refusalCases = [
        [{}, "INVALID_PARAMS"],
        [{ playlist: scratch, playlistGuid: guid }, "INVALID_PARAMS"],
        [{ playlist: -1 }, "INVALID_PARAMS"],
        [{ playlist: outOfRange }, "INVALID_INDEX"],
        [{ playlistGuid: "invalid-guid" }, "INVALID_PARAMS"],
        [{ playlistGuid: missingGuid }, "NOT_FOUND", "targetGone"],
        [{ playlistGuid: guid }, "NOT_SUPPORTED", "notAutoplaylist"],
    ];
    for (const [params, code, reason] of refusalCases) {
        const response = await invoke("playlist.showAutoplaylistUI", params);
        recorder.assertCase(
            `PO-43c editor refuses ${JSON.stringify(params)}`,
            response?.success === false && response?.code === code &&
                (reason === undefined || response?.details?.reason === reason) &&
                response?.accepted === undefined && response?.operationId === undefined,
            { params, response },
            { code, reason, accepted: false },
        );
    }

    const [sorted, movedTracks, cleared, removedTracks, tracks, count, reversed, selected] =
        await Promise.all([
            invoke("playlist.sort", { playlist: outOfRange, pattern: "%title%" }),
            invoke("playlist.moveTracks", { playlist: outOfRange, items: [0], delta: 1 }),
            invoke("playlist.clear", { playlist: outOfRange }),
            invoke("playlist.removeTracks", { playlist: outOfRange, items: [0] }),
            invoke("playlist.getTracks", { playlist: outOfRange }),
            invoke("playlist.getTrackCount", { playlist: outOfRange }),
            invoke("playlist.reverse", { playlist: outOfRange }),
            invoke("playlist.selectAll", { playlist: outOfRange }),
        ]);
    recorder.assertCase(
        "PO-43 an out-of-range playlist is refused by the mutators but answered as an empty page by the readers",
        sorted?.success === false &&
            /invalid playlist index/i.test(sorted?.error ?? "") &&
            sorted?.code === "INVALID_INDEX" &&
            movedTracks?.success === false &&
            movedTracks?.code === "INVALID_INDEX" &&
            cleared?.success === false &&
            cleared?.code === "INVALID_INDEX" &&
            removedTracks?.success === false &&
            removedTracks?.code === "INVALID_INDEX" &&
            tracks?.success === true &&
            tracks?.total === 0 &&
            tracks?.playlist === outOfRange &&
            count?.success === true &&
            count?.count === 0,
        {
            mutators: {
                sort: sorted?.error,
                moveTracks: movedTracks?.error,
                clear: cleared?.error,
                removeTracks: removedTracks?.error,
            },
            readers: { getTracks: tracks, getTrackCount: count },
            characterization: "readers report an empty playlist instead of a bad index",
        },
        {
            mutators: "refused with INVALID_INDEX",
            readers: { getTracks: "an empty page with success", getTrackCount: "count 0 with success" },
        },
    );

    // These two used to answer a bare false with no message at all; they now
    // refuse the way sort does.
    recorder.assertCase(
        "PO-43b reverse and selectAll refuse a bad index with INVALID_INDEX and the same message as sort",
        [reversed, selected].every(
            (response) =>
                response?.success === false &&
                /invalid playlist index/i.test(response?.error ?? "") &&
                response?.code === "INVALID_INDEX",
        ),
        {
            reverse: reversed,
            selectAll: selected,
            comparedWith: { sort: sorted?.error },
        },
        { both: "INVALID_INDEX" },
    );
}

/**
 * Playlist identity: the `guid` the playlist answers report, and `playlistGuid`, which names
 * a playlist in place of its index. Two playlists of the same name stand for the case a
 * lookup by name and rank gets wrong; swapping them and removing a spacer in front of them
 * move the target away from the index it had when its GUID was taken, as can happen while a
 * menu that listed the playlists is open.
 */
async function runIdentityCases(bridge, recorder, subjects, names) {
    const { invoke } = bridge;
    const guidShape = /^\{[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\}$/;
    const playlists = async () => (await invoke("playlist.getAll", {}))?.playlists ?? [];
    const rowOf = async (guid) => (await playlists()).find((entry) => entry?.guid === guid);
    const countOf = async (params) => (await invoke("playlist.getTrackCount", params))?.count;
    const path = subjects[0].absolutePath;

    const spacer = await invoke("playlist.create", { name: names.spacer });
    const first = await invoke("playlist.create", { name: names.twin });
    const second = await invoke("playlist.create", { name: names.twin });
    const rows = await playlists();
    const malformed = rows.filter((row) => !guidShape.test(row?.guid ?? "")).map((row) => row?.guid);
    recorder.assertCase(
        "PO-57 every playlist row carries a GUID, create reports the same one, and two playlists of the same name get different GUIDs",
        rows.length > 0 &&
            malformed.length === 0 &&
            new Set(rows.map((row) => row.guid)).size === rows.length &&
            rows[first?.index]?.guid === first?.guid &&
            rows[second?.index]?.guid === second?.guid &&
            first?.guid !== second?.guid,
        { created: [spacer, first, second], malformed },
        { shape: "{XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX}", unique: true, twinsDiffer: true },
    );

    const order = [...rows.keys()];
    order[first.index] = second.index;
    order[second.index] = first.index;
    const swapped = await invoke("playlist.reorderPlaylists", { newOrder: order });
    const removedSpacer = await invoke("playlist.remove", { playlistGuid: spacer?.guid });
    const moved = await rowOf(second?.guid);
    const firstBefore = await countOf({ playlistGuid: first?.guid });
    const added = await invoke("library.addToPlaylist", { paths: [path], playlistGuid: second?.guid });
    const secondAfter = await rowOf(second?.guid);
    const firstAfter = await countOf({ playlistGuid: first?.guid });
    const art = await invoke("artwork.getByPlaylistItem", { playlistGuid: second?.guid, index: 0 });
    recorder.assertCase(
        "PO-58 library.addToPlaylist by GUID lands in that playlist after the twins swapped places and a playlist in front of them was removed",
        swapped?.success === true &&
            removedSpacer?.success === true &&
            moved !== undefined &&
            moved.index !== second.index &&
            added?.success === true &&
            added?.added === 1 &&
            secondAfter?.trackCount === 1 &&
            firstAfter === firstBefore &&
            art?.playlist === secondAfter?.index &&
            art?.playlistGuid === second?.guid &&
            art?.index === 0,
        {
            indexWhenTaken: second?.index,
            indexNow: moved?.index,
            added,
            target: secondAfter,
            twinCount: [firstBefore, firstAfter],
            artwork: art && {
                success: art.success,
                playlist: art.playlist,
                playlistGuid: art.playlistGuid,
                index: art.index,
                code: art.code,
            },
        },
        { lands: "in the playlist the GUID names", twinUntouched: true },
    );

    const renamed = await invoke("playlist.rename", { playlistGuid: first?.guid, name: names.renamed });
    const activated = await invoke("playlist.setActive", { playlistGuid: first?.guid });
    const active = await invoke("playlist.getActive", {});
    recorder.assertCase(
        "PO-59 rename and setActive take a GUID in place of the index, and getActive reports it back",
        renamed?.success === true &&
            activated?.success === true &&
            active?.guid === first?.guid &&
            active?.name === names.renamed,
        { renamed, activated, active: active && { guid: active.guid, name: active.name } },
        { guid: first?.guid, name: names.renamed },
    );

    // The removed twin's GUID must not reach the other twin, which is renamed back to the
    // shared name first, nor the active playlist.
    await invoke("playlist.rename", { playlistGuid: first?.guid, name: names.twin });
    const removedTarget = await invoke("playlist.remove", { playlistGuid: second?.guid });
    const survivorBefore = await countOf({ playlistGuid: first?.guid });
    const gone = await invoke("library.addToPlaylist", { paths: [path], playlistGuid: second?.guid });
    const goneRead = await invoke("playlist.getTrackCount", { playlistGuid: second?.guid });
    // A page asking by GUID tells "removed" from "empty" by playlist -1, not by total 0.
    const gonePage = await invoke("playlist.getTracks", { playlistGuid: second?.guid, start: 3 });
    const survivorAfter = await countOf({ playlistGuid: first?.guid });
    recorder.assertCase(
        "PO-60 a removed playlist's GUID fails with NOT_FOUND, reaches no other playlist of the same name, and reads as a missing playlist",
        removedTarget?.success === true &&
            gone?.success === false &&
            gone?.code === "NOT_FOUND" &&
            gone?.details?.playlistGuid === second?.guid &&
            survivorAfter === survivorBefore &&
            goneRead?.success === true &&
            goneRead?.count === 0 &&
            gonePage?.success === true &&
            gonePage?.playlist === -1 &&
            !("playlistGuid" in gonePage) &&
            gonePage?.start === 3 &&
            gonePage?.count === 0 &&
            gonePage?.total === 0 &&
            Array.isArray(gonePage?.tracks) &&
            gonePage.tracks.length === 0,
        { gone, goneRead, gonePage, survivor: [survivorBefore, survivorAfter] },
        {
            code: "NOT_FOUND",
            survivorUntouched: true,
            read: { count: 0 },
            page: { playlist: -1, playlistGuid: "absent", start: 3, count: 0, total: 0, tracks: [] },
        },
    );

    const [both, badGuid, neither, badRead, queueBoth] = await Promise.all([
        invoke("library.addToPlaylist", { paths: [path], playlist: 0, playlistGuid: first?.guid }),
        invoke("playlist.addHandles", { playlistGuid: "not-a-guid", handles: [path] }),
        invoke("playlist.setActive", {}),
        invoke("playlist.getTracks", { playlistGuid: "not-a-guid" }),
        invoke("queue.add", { playlist: 0, playlistGuid: first?.guid, track: 0 }),
    ]);
    const survivorLast = await countOf({ playlistGuid: first?.guid });
    recorder.assertCase(
        "PO-61 both keys, a malformed GUID, and neither key where one is required are refused with INVALID_PARAMS, readers included",
        [both, badGuid, neither, badRead, queueBoth].every(
            (response) => response?.success === false && response?.code === "INVALID_PARAMS",
        ) && survivorLast === survivorAfter,
        {
            libraryBoth: both?.error,
            addHandlesMalformed: badGuid?.error,
            setActiveNeither: neither?.error,
            getTracksMalformed: badRead?.error,
            queueAddBoth: queueBoth?.error,
            survivor: [survivorAfter, survivorLast],
        },
        { every: "INVALID_PARAMS", survivorUntouched: true },
    );

    // Every answer that names a playlist by index names it by GUID too, so a caller can hold on
    // to the list it acted on. Run one after another: the writers change what the readers see.
    const target = { playlistGuid: first?.guid };
    const answers = {};
    for (const [method, params] of [
        ["playlist.getTracks", { ...target, count: 1 }],
        ["playlist.getTracksAt", { ...target, rows: [0] }],
        ["playlist.getMatchingRows", { ...target, query: "ALL" }],
        ["playlist.getSelection", target],
        ["playlist.getSelectedTracks", target],
        ["playlist.getFocusTrack", target],
        ["playlist.getFocusedTrack", target],
        ["playlist.getLockInfo", target],
        ["playlist.isAutoplaylist", target],
        ["playlist.addHandles", { ...target, handles: [path] }],
        ["playlist.insertTracks", { ...target, position: 0, handles: [path] }],
        ["playlist.addPathsSequential", { ...target, paths: [path] }],
    ]) {
        answers[method] = await invoke(method, params);
    }
    // reorder needs every row exactly once, and how many rows the adds above left is theirs to say.
    const rowCount = (await countOf(target)) ?? 0;
    answers["playlist.reorder"] = await invoke("playlist.reorder", {
        ...target,
        newOrder: [...Array(rowCount).keys()].reverse(),
    });
    answers["playlist.clear"] = await invoke("playlist.clear", target);
    const copy = await invoke("playlist.duplicate", { ...target, name: `${names.twin} copy` });
    const misnamed = Object.entries(answers)
        .filter(([, answer]) => answer?.playlistGuid !== first?.guid)
        .map(([method, answer]) => ({
            method,
            success: answer?.success,
            playlistGuid: answer?.playlistGuid,
            error: answer?.error,
        }));
    recorder.assertCase(
        "PO-61b results that name a playlist by index also carry its GUID, and duplicate names both the source and the copy",
        typeof first?.guid === "string" &&
            misnamed.length === 0 &&
            copy?.success === true &&
            copy.sourcePlaylistGuid === first.guid &&
            typeof copy.guid === "string" &&
            copy.guid !== first.guid &&
            (await rowOf(copy.guid))?.index === copy.index,
        {
            misnamed,
            duplicate: copy && {
                sourcePlaylistGuid: copy.sourcePlaylistGuid,
                guid: copy.guid,
                index: copy.index,
            },
        },
        { playlistGuid: first?.guid, duplicate: "source GUID plus a new GUID at the new index" },
    );
}

/**
 * playlist.insertTracks, playlist.addHandles, library.addToPlaylist and library.addListToPlaylist
 * take clearSelection, selectInserted and focusInserted; without them the selection and focus
 * stay as they were. Runs on a playlist of its own.
 */
async function runInsertedRowCases(bridge, recorder, subjects, names) {
    const { invoke } = bridge;
    const list = await invoke("playlist.create", { name: `${names.scratch} rows` });
    const playlistGuid = list?.guid;
    const paths = subjects.slice(0, 3).map((track) => track.absolutePath);
    const state = async () => ({
        selected: (await invoke("playlist.getSelection", { playlistGuid }))?.items,
        focus: (await invoke("playlist.getFocusTrack", { playlistGuid }))?.index,
    });
    const same = (actual, selected, focus) =>
        JSON.stringify(actual.selected) === JSON.stringify(selected) && actual.focus === focus;

    await invoke("playlist.addHandles", { playlistGuid, handles: paths });
    await invoke("playlist.setSelection", { playlistGuid, indices: [0], clearOthers: true });
    await invoke("playlist.setFocusedTrack", { playlistGuid, index: 0 });
    const before = await state();
    const plain = await invoke("playlist.addHandles", { playlistGuid, handles: [paths[0]] });
    const afterPlain = await state();
    recorder.assertCase(
        "PO-64 addHandles without the row options leaves the selection and focus as they were",
        plain?.success === true && same(before, [0], 0) && same(afterPlain, [0], 0),
        { before, after: afterPlain },
        { selected: [0], focus: 0 },
    );

    // Rows 0 to 3 exist. Each step below records what it changed.
    const steps = {};
    const record = async (name, call, selected, focus) => {
        const response = await call();
        const actual = await state();
        steps[name] = { success: response?.success, actual, expected: { selected, focus } };
        return response?.success === true && same(actual, selected, focus);
    };
    const results = [
        await record(
            "insertTracks at 1, all three options",
            () => invoke("playlist.insertTracks", {
                playlistGuid, position: 1, handles: [paths[1], paths[2]],
                clearSelection: true, selectInserted: true, focusInserted: true,
            }),
            [1, 2], 1,
        ),
        await record(
            "addHandles, selectInserted only",
            () => invoke("playlist.addHandles", { playlistGuid, handles: [paths[0]], selectInserted: true }),
            [1, 2, 6], 1,
        ),
        await record(
            "library.addToPlaylist, clearSelection only",
            () => invoke("library.addToPlaylist", { paths: [paths[1]], playlistGuid, clearSelection: true }),
            [], 1,
        ),
    ];
    const created = await invoke("library.createList", { query: "ALL" });
    results.push(
        await record(
            "library.addListToPlaylist, all three options",
            () => invoke("library.addListToPlaylist", {
                listId: created?.listId, indices: [0, 1], playlistGuid,
                clearSelection: true, selectInserted: true, focusInserted: true,
            }),
            [8, 9], 8,
        ),
    );
    if (created?.listId) await invoke("library.releaseList", { listId: created.listId });
    recorder.assertCase(
        "PO-65 insertTracks, addHandles, library.addToPlaylist and library.addListToPlaylist apply clearSelection, selectInserted and focusInserted to the rows they inserted",
        results.every(Boolean),
        { steps },
        { eachStep: "selection and focus as expected" },
    );
}

async function completionOf(collector, receipt) {
    if (!receipt?.operationId) return undefined;
    const matches = (payload) => payload?.operationId === receipt?.operationId;
    await collector.waitFor(
        (events) => events.some((event) => event.name === "playlist:addComplete" && matches(event.payload)),
        { timeoutMs: eventTimeoutMs, pollMs: 50 },
    );
    return matching(collector, "playlist:addComplete", matches)[0]?.payload;
}

// Post both calls from the same page turn. The insertion index distinguishes a successful
// move during the read from a move that came too late to exercise the race.
async function runMovedTargetCases(bridge, recorder, collector, names, path, source) {
    const { invoke } = bridge;
    const countOf = async (guid) => (await invoke("playlist.getTrackCount", { playlistGuid: guid }))?.count;
    const expected = 2;
    const both = (first, second) =>
        bridge.evaluateValue(
            `Promise.all([window.fb2k.invoke(${JSON.stringify(first[0])}, ${JSON.stringify(first[1])}),
                          window.fb2k.invoke(${JSON.stringify(second[0])}, ${JSON.stringify(second[1])})])`,
        );
    const target = await invoke("playlist.create", { name: names.movedTarget });
    const other = await invoke("playlist.create", { name: names.movedOther });
    const rows = (await invoke("playlist.getAll", {}))?.playlists ?? [];
    const order = [...rows.keys()];
    order[target.index] = other.index;
    order[other.index] = target.index;
    // Drain first: events of the earlier cases still waiting in the page would count as ours.
    let from = (await collector.drain()).length;
    const [receipt, swapped] = await both(
        ["playlist.addPathsAsync", { playlist: target.index, paths: [path] }],
        ["playlist.reorderPlaylists", { newOrder: order }],
    );
    let completion = await completionOf(collector, receipt);
    let added = collector.received.slice(from).filter((event) => event.name === "playlist:itemsAdded");
    const targetNow = (await invoke("playlist.getAll", {}))?.playlists?.findIndex((row) => row?.guid === target.guid);
    const counts = { target: await countOf(target.guid), other: await countOf(other.guid) };
    // Tracks in the target, inserted at its old index: the expansion beat the move.
    const moveLost =
        counts.target === expected && added.length === 1 && added[0].payload?.playlist === target.index;
    const moveResult = moveLost
        ? " finished before the move could be exercised"
        : " adds tracks to the original playlist after it moves";
    recorder.assertCase(
        source === "playlist" ? "PO-62 Playlist expansion" + moveResult : "PO-81 Folder read" + moveResult,
        receipt?.success === true &&
            swapped?.success === true &&
            receipt?.playlistGuid === target.guid &&
            completion?.playlistGuid === target.guid &&
            completion?.totalCount === 1 &&
            completion?.status === "completed" &&
            completion?.reason === undefined &&
            completion?.addedCount === expected &&
            counts.target === expected &&
            counts.other === 0 &&
            added.length === 1 &&
            added[0].payload?.playlist === targetNow &&
            targetNow !== target.index,
        { receipt, swapped, completion, itemsAdded: added.map((event) => event.payload), indexNow: targetNow, counts },
        { status: "completed", addedCount: expected, counts: { target: expected, other: 0 }, itemsAddedAt: "the new index" },
    );

    const doomed = await invoke("playlist.create", { name: names.removedTarget });
    const next = await invoke("playlist.create", { name: names.removedNext });
    from = (await collector.drain()).length;
    const [lateReceipt, removed] = await both(
        ["playlist.addPathsAsync", { playlist: doomed.index, paths: [path] }],
        ["playlist.remove", { playlistGuid: doomed.guid }],
    );
    completion = await completionOf(collector, lateReceipt);
    added = collector.received.slice(from).filter((event) => event.name === "playlist:itemsAdded");
    const nextCount = await countOf(next.guid);
    // Tracks counted as added while the next playlist got none: they went into the target
    // before it was removed, so the expansion beat the removal.
    const removalLost = completion?.addedCount === expected && nextCount === 0;
    const removalResult = removalLost
        ? " finished before the removal could be exercised"
        : " reports targetRemoved and leaves the successor untouched";
    recorder.assertCase(
        source === "playlist" ? "PO-63 Playlist expansion" + removalResult : "PO-82 Folder read" + removalResult,
        lateReceipt?.success === true &&
            removed?.success === true &&
            completion?.success === true &&
            lateReceipt?.playlistGuid === doomed.guid &&
            completion?.playlistGuid === doomed.guid &&
            completion?.totalCount === 1 &&
            completion?.status === "failed" &&
            completion?.reason === "targetRemoved" &&
            completion?.addedCount === 0 &&
            nextCount === 0 &&
            added.length === 0,
        { receipt: lateReceipt, removed, completion, itemsAdded: added.map((event) => event.payload), nextCount },
        { status: "failed", reason: "targetRemoved", addedCount: 0, nextCount: 0, itemsAdded: "none" },
    );
}

async function runAsyncReadCases(bridge, recorder, collector, names, fixture) {
    const { invoke } = bridge;
    const makeList = (name) => invoke("playlist.create", { name: `${PREFIX} ${name}` });
    const rowsOf = async (target) => (await invoke("playlist.getTracks", { playlistGuid: target.guid })).tracks;
    const wav = (name, title, seconds) => {
        const file = join(fixture.dir, name);
        writeWav(file, { info: [["INAM", title]], frames: 44100 * seconds });
        return file;
    };
    const folder = join(fixture.dir, "folder");
    const first = wav("folder/first.wav", "First", 1);
    const next = wav("folder/disc/next.wav", "Next", 1.5);
    const single = wav("single.wav", "Single", 2);
    const last = wav("last.wav", "Last", 0.5);
    const playlistFile = fixture.textFile("last.m3u8", `${last}\r\n`);
    const cue = fixture.textFile("x.cue", [
        'FILE "single.wav" WAVE', "  TRACK 01 AUDIO", "    INDEX 01 00:00:00",
        "  TRACK 02 AUDIO", "    INDEX 01 00:01:00", "",
    ].join("\r\n"));

    // Inspect the page buffer in the promise continuation. A second bridge call could
    // return after the background expansion and hide an early receipt or completion.
    async function add(target, paths, lock) {
        const params = { playlistGuid: target.guid, paths };
        await collector.drain();
        const observed = await bridge.evaluateValue(`(async () => {
            const pending = window.fb2k.invoke("playlist.addPathsAsync", ${JSON.stringify(params)});
            const lock = ${JSON.stringify(lock ?? null)};
            const change = lock && window.fb2k.invoke("playlist.lock", lock);
            const receipt = await pending;
            const seen = window[${JSON.stringify(collector.key)}].events.filter(
                event => event.payload?.playlistGuid === ${JSON.stringify(target.guid)});
            const inserted = seen.filter(event => event.name === "playlist:itemsAdded")
                .reduce((n, event) => n + event.payload.count, 0);
            const early = seen.some(event => event.name === "playlist:addComplete");
            return { receipt, inserted, early, change: await change };
        })()`);
        const completion = observed.receipt?.success ? await completionOf(collector, observed.receipt) : undefined;
        return { ...observed, completion };
    }
    function matches(result, target, total, added, status = "completed", reason) {
        const { receipt, completion } = result;
        return receipt?.success === true && receipt.status === "pending" && !result.early &&
            receipt.playlistGuid === target.guid && receipt.totalCount === total &&
            !!receipt.operationId && completion?.operationId === receipt.operationId &&
            completion.playlistGuid === target.guid && completion.totalCount === total &&
            completion.success === true && completion.addedCount === added &&
            completion.status === status && completion.reason === reason;
    }

    const mixed = await makeList("mixed paths");
    let connections = 0;
    const listener = createServer((socket) => {
        connections++;
        socket.destroy();
    });
    listener.listen(0, "127.0.0.1");
    try {
        await once(listener, "listening");
        const url = `http://127.0.0.1:${listener.address().port}/stream.mp3`;
        const result = await add(mixed, [single, single, folder, `${cue}|subsong:2`, url, playlistFile]);
        const rows = await rowsOf(mixed);
        const paths = pathsOf(rows).map(foldAscii);
        const inside = rows.slice(4, 6);
        recorder.assertCase(
            "PO-78 A folder contributes its audio tracks, including nested files, with titles and durations",
            sameSet(paths.slice(4, 6), [first, next].map(foldAscii)) &&
                inside.some((row) => row.title === "First" && row.duration === 1) &&
                inside.some((row) => row.title === "Next" && row.duration === 1.5),
            { paths, metadata: inside.map(({ title, duration }) => ({ title, duration })) },
            { tracks: ["First", "Next"], seconds: [1, 1.5] },
        );
        recorder.assertCase(
            "PO-79 Selected subsongs and URLs precede files, duplicates survive, and playlist files follow the receipt",
            matches(result, mixed, 6, 7) && result.receipt.invalidCount === 0 && result.inserted === 6 &&
                rows.length === 7 && paths[0] === foldAscii(cue) && rows[0].subsong === 2 &&
                paths[1] === url && connections === 0 && paths[2] === foldAscii(single) && paths[3] === paths[2] &&
                rows.slice(2, 4).every((row) => row.title === "Single" && row.duration === 2) &&
                paths[6] === foldAscii(last),
            { result, paths, subsong: rows[0]?.subsong, connections },
            { insertedAtReceipt: 6, addedCount: 7, subsong: 2, connections: 0 },
        );
    } finally {
        listener.close();
    }

    // Use a second copy for the native reference so the first read cannot prime its metadata.
    const source = fileURLToPath(new URL("../../tests/fixtures/media/chapters.mka", import.meta.url));
    const chaptered = await makeList("chapters");
    const chapterResult = await add(chaptered, [fixture.copyFile(source, "chapters.mka")]);
    const chapters = await rowsOf(chaptered);
    const reference = await makeList("native chapters");
    await invoke("playlist.addPathsSequential", {
        playlistGuid: reference.guid, paths: [fixture.copyFile(source, "reference.mka")],
    });
    const native = await rowsOf(reference);
    const timing = (tracks) => tracks.map(({ subsong, duration }) => [subsong, duration]);
    recorder.assertCase(
        "PO-80 Chapter rows and durations follow foobar2000's file reader",
        matches(chapterResult, chaptered, 1, native.length) && chapterResult.inserted === native.length &&
            [1, 3].includes(native.length) && JSON.stringify(timing(chapters)) === JSON.stringify(timing(native)) &&
            chapters.every((row) => Math.abs(row.duration - 1.5 / native.length) < 0.05) &&
            (native.length === 1 || chapters.every((row, i) => row.title === native[i].title && row.title)),
        { chapterResult, chapters: timing(chapters), native: timing(native) },
        { rows: "three chapters or one whole track, as configured", totalSeconds: 1.5 },
    );

    await runMovedTargetCases(bridge, recorder, collector, names, folder, "folder");
    const locked = await makeList("locked during read");
    const lock = { playlistGuid: locked.guid, operations: ["add"] };
    const dropped = await add(locked, [folder], lock);
    const refused = await invoke("playlist.addPathsAsync", { playlistGuid: locked.guid, paths: [single] });
    const empty = await rowsOf(locked);
    await invoke("playlist.lock", { playlistGuid: locked.guid, operations: ["rename"] });
    const partial = await add(locked, [`${cue}|subsong:2`, folder], lock);
    const kept = await rowsOf(locked);
    recorder.assertCase(
        "PO-83 A new add lock drops pending rows, preserves earlier additions and blocks subsequent calls",
        dropped.change?.success && matches(dropped, locked, 1, 0, "failed", "locked") && empty.length === 0 &&
            refused?.code === "LOCKED" && partial.change?.success && matches(partial, locked, 2, 1, "partial", "locked") &&
            kept.length === 1 && kept[0].subsong === 2,
        { dropped, refused, partial, kept: pathsOf(kept) },
        { statuses: ["failed", "partial"], reason: "locked", kept: 1 },
    );
    await invoke("playlist.unlock", { playlistGuid: locked.guid });

    const limits = await makeList("path limits");
    const tooLong = join(fixture.dir, "x".repeat(2049) + ".wav");
    const noPaths = await invoke("playlist.addPathsAsync", { playlistGuid: limits.guid, paths: [] });
    const emptyPath = await invoke("playlist.addPathsAsync", { playlistGuid: limits.guid, paths: [""] });
    const rejected = await add(limits, [tooLong, tooLong]);
    const accepted = await add(limits, [tooLong, single]);
    const completed = matching(collector, "playlist:addComplete", (event) => event?.playlistGuid === limits.guid);
    recorder.assertCase(
        "PO-84 Overlong paths count as invalid and a rejected batch emits no completion",
        noPaths?.code === "INVALID_PARAMS" && emptyPath?.code === "PERMISSION_DENIED" &&
            rejected.receipt?.code === "INVALID_PARAMS" && rejected.receipt.invalidCount === 2 &&
            matches(accepted, limits, 1, 1) && accepted.receipt.invalidCount === 1 && completed.length === 1,
        { noPaths, emptyPath, rejected, accepted, completions: completed.length },
        { code: "INVALID_PARAMS", invalidCount: 2, completions: 1 },
    );

    const unavailable = await makeList("missing files");
    const absent = [join(fixture.dir, "missing.wav"), join(fixture.dir, "missing.flac")];
    const missing = await add(unavailable, absent);
    const missingRows = await rowsOf(unavailable);
    const nativeMissing = await invoke("playlist.addPathsSequential", { playlistGuid: reference.guid, paths: absent });
    recorder.assertCase(
        "PO-85 Missing files pass path validation and contribute as many rows as the native reader returns",
        nativeMissing?.success && matches(missing, unavailable, 2, nativeMissing.addedCount) &&
            missing.receipt.invalidCount === 0 && missing.inserted === missingRows.length &&
            missingRows.length === nativeMissing.addedCount,
        { missing, paths: pathsOf(missingRows), nativeMissing },
        { acceptedPaths: 2, invalidCount: 0, rows: "same as the native reader" },
    );
    const emptyDir = join(fixture.dir, "empty");
    mkdirSync(emptyDir);
    const noTracks = await add(unavailable, [emptyDir]);
    recorder.assertCase(
        "PO-86 An empty folder completes without adding a folder entry",
        matches(noTracks, unavailable, 1, 0) && noTracks.inserted === 0 &&
            (await rowsOf(unavailable)).length === missingRows.length,
        { noTracks },
        { totalCount: 1, addedCount: 0, status: "completed" },
    );
}

/** getTracks without `fields`: the keys every whole row carries. */
const BASELINE_FIELDS = [
    "index", "handle", "title", "artist", "artists", "album", "albumArtist", "albumArtists",
    "genre", "genres", "date",
    "trackNumber", "discNumber", "duration", "path", "absolutePath", "fileSize",
    "subsong", "rating", "codec", "bitrate", "sampleRate", "channels",
    "composer", "comment",
];

/** Whole getTracks rows only, and each only when foo_playcount gives a value. */
const PLAYCOUNT_FIELDS = ["playCount", "firstPlayed", "lastPlayed", "added"];

/** Runs tile a range when they start at its head, abut, and their counts fill it. */
function tilesRange(runs, start, total) {
    let cursor = start;
    for (const run of runs ?? []) {
        if (run?.start !== cursor || !(run?.count > 0)) return false;
        cursor += run.count;
    }
    return cursor === start + total;
}

/** Mirrors the host's ASCII-only case folding, so expectations track the same rule. */
function foldAscii(value) {
    return String(value ?? "").replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

/**
 * The windowing primitives: the `fields` projection on getTracks, and getGroupRuns.
 *
 * The key-set assertions live here because they have nowhere else to live. The
 * native playlist handler test reimplements the handler over a mock that returns a
 * canned rows payload, and the wire-snapshot test project is fb2k-free, so neither
 * reaches the playlist row builder or the projection branch. This suite is their only
 * automated defence.
 *
 * Every case builds its own playlist instead of reusing the shared scratch one,
 * whose contents and order the sections above deliberately churn.
 */
async function runWindowingCases(bridge, recorder, subjects, names, fixture) {
    const { invoke } = bridge;

    const created = await invoke("playlist.create", { name: names.windowing });
    const list = created?.index;
    await invoke("playlist.addPathsSequential", {
        playlist: list,
        paths: subjects.map((track) => track.absolutePath),
    });

    const defaultPage = await invoke("playlist.getTracks", { playlist: list });
    recorder.assertCase(
        "PO-44 getTracks without fields returns the whole row on every row, the play statistics only where they exist",
        (defaultPage?.tracks ?? []).length === SUBJECT_COUNT &&
            (defaultPage?.tracks ?? []).every(
                (row) =>
                    BASELINE_FIELDS.every((field) => field in row) &&
                    keysOf(row).every(
                        (key) => BASELINE_FIELDS.includes(key) || PLAYCOUNT_FIELDS.includes(key),
                    ) &&
                    (row.playCount === undefined || Number.isInteger(row.playCount)),
            ),
        {
            rows: (defaultPage?.tracks ?? []).length,
            firstRowKeys: keysOf((defaultPage?.tracks ?? [])[0]),
        },
        { rows: SUBJECT_COUNT, keys: [...BASELINE_FIELDS].sort(), optional: PLAYCOUNT_FIELDS },
    );

    const projected = await invoke("playlist.getTracks", {
        playlist: list,
        fields: ["title", "album"],
    });
    recorder.assertCase(
        "PO-45 a projected row carries the requested fields plus index and nothing else, the play-count columns included",
        (projected?.tracks ?? []).length === SUBJECT_COUNT &&
            (projected?.tracks ?? []).every((row) =>
                sameSet(keysOf(row), ["index", "title", "album"]),
            ),
        {
            requested: ["title", "album"],
            firstRowKeys: keysOf((projected?.tracks ?? [])[0]),
            playCountKeysPresent: (projected?.tracks ?? []).some((row) =>
                PLAYCOUNT_FIELDS.some((field) => field in (row ?? {})),
            ),
        },
        { keys: ["album", "index", "title"], playCountKeysPresent: false },
    );

    const projectedWithFormats = await invoke("playlist.getTracks", {
        playlist: list,
        count: 1,
        fields: ["title"],
        formats: { plays: "%play_count%" },
    });
    const formatsRow = (projectedWithFormats?.tracks ?? [])[0];
    recorder.assertCase(
        "PO-45b formats columns survive the projection and arrive under formats, by their own names",
        sameSet(keysOf(formatsRow), ["index", "title", "formats"]) &&
            sameSet(keysOf(formatsRow?.formats), ["plays"]) &&
            typeof formatsRow?.formats?.plays === "string",
        { keys: keysOf(formatsRow), formats: formatsRow?.formats },
        { keys: ["formats", "index", "title"], formats: { plays: "a string" } },
    );

    // artists and artist are two shapes of one tag, and a view that reads playlist
    // rows through a validator written for library rows depends on artists staying
    // a list.
    const artistRows = await invoke("playlist.getTracks", {
        playlist: list,
        fields: ["artist", "artists"],
    });
    recorder.assertCase(
        "PO-46 artists projects as an array of strings, not as the joined artist string",
        (artistRows?.tracks ?? []).length === SUBJECT_COUNT &&
            (artistRows?.tracks ?? []).every(
                (row) =>
                    Array.isArray(row?.artists) &&
                    row.artists.every((entry) => typeof entry === "string") &&
                    typeof row?.artist === "string",
            ),
        {
            firstRow: (artistRows?.tracks ?? [])[0],
            artistsIsArray: Array.isArray((artistRows?.tracks ?? [])[0]?.artists),
        },
        { artists: "array of strings", artist: "string" },
    );

    // The library subjects may all be untagged. A known value distinguishes a
    // successful genres-only read from the empty array returned without metadata.
    const genreFile = join(fixture.dir, "genre.wav");
    const genre = "Jazz, Fusion";
    writeWav(genreFile, { id3: [["TCON", genre]] });
    const genreList = await invoke("playlist.create", { name: `${PREFIX} genres` });
    if (!genreList?.guid) throw new Error("Could not create the genre projection playlist");
    await invoke("playlist.addPathsSequential", { playlistGuid: genreList.guid, paths: [genreFile] });
    const genrePage = await invoke("playlist.getTracks", { playlistGuid: genreList.guid, fields: ["genres"] });
    const genreRow = genrePage?.tracks?.[0];
    recorder.assertCase(
        "PO-46b requesting only genres reads the tagged values and returns just genres and index",
        genrePage?.tracks?.length === 1 &&
            sameSet(keysOf(genreRow), ["index", "genres"]) &&
            genreRow.index === 0 &&
            JSON.stringify(genreRow.genres) === JSON.stringify([genre]),
        { row: genreRow },
        { row: { index: 0, genres: [genre] } },
    );

    // composer and comment ship in the default row but are absent from the shared
    // field whitelist, so they cannot be requested. Pinned as the known gap it is.
    const unknownFields = await invoke("playlist.getTracks", {
        playlist: list,
        fields: ["composer", "comment", "bogus"],
    });
    const defaultRow = (defaultPage?.tracks ?? [])[0] ?? {};
    recorder.assertCase(
        "PO-47 composer and comment ship in the default row yet are refused as projection fields",
        unknownFields?.success === false &&
            unknownFields?.code === "INVALID_PARAMS" &&
            sameSet(unknownFields?.details?.unknownFields ?? [], ["composer", "comment", "bogus"]) &&
            ["composer", "comment"].every((field) => field in defaultRow),
        {
            response: unknownFields,
            inDefaultRow: ["composer", "comment"].every((field) => field in defaultRow),
        },
        { unknownFields: ["bogus", "comment", "composer"], inDefaultRow: true },
    );

    const [nullFields, notArray, emptyArray, nonString] = await Promise.all([
        invoke("playlist.getTracks", { playlist: list, fields: null }),
        invoke("playlist.getTracks", { playlist: list, fields: "title" }),
        invoke("playlist.getTracks", { playlist: list, fields: [] }),
        invoke("playlist.getTracks", { playlist: list, fields: [1] }),
    ]);
    // null is the same as leaving fields out, as with every declared parameter.
    const malformed = [notArray, emptyArray, nonString];
    recorder.assertCase(
        "PO-48 every malformed fields argument is refused with INVALID_PARAMS rather than served as a page, and null reads as every field",
        malformed.every(
            (response) =>
                response?.success === false &&
                response?.code === "INVALID_PARAMS" &&
                response?.tracks === undefined,
        ) &&
            nullFields?.success === true &&
            (nullFields?.tracks ?? []).length === SUBJECT_COUNT &&
            (nullFields?.tracks ?? []).every((row) =>
                BASELINE_FIELDS.every((field) => field in row),
            ),
        {
            null: { success: nullFields?.success, keys: keysOf((nullFields?.tracks ?? [])[0]) },
            notAnArray: notArray?.error,
            empty: emptyArray?.error,
            nonString: nonString?.error,
        },
        { null: "whole rows", others: "success false, code INVALID_PARAMS, no tracks" },
    );

    // PO-43 pins what a bad index means to a reader: an empty page and no error.
    // With fields present the field check runs first, so the same index reports the
    // field problem instead of silently serving nothing.
    const badIndexBadFields = await invoke("playlist.getTracks", {
        playlist: 99999,
        fields: ["bogus"],
    });
    recorder.assertCase(
        "PO-49 fields are validated before the playlist index, so a bad index with a bad field reports the field",
        badIndexBadFields?.success === false &&
            badIndexBadFields?.code === "INVALID_PARAMS" &&
            sameSet(badIndexBadFields?.details?.unknownFields ?? [], ["bogus"]),
        {
            response: badIndexBadFields,
            comparedWith: "PO-43, where the same index returns an empty page",
        },
        { code: "INVALID_PARAMS", unknownFields: ["bogus"] },
    );

    // The invalid-handle branch of the playlist row builder is not reachable from the
    // bridge: a path that resolves to nothing still yields a valid handle. This is
    // the closest reachable form, and it carries the same obligation - the
    // projection must not thin the row down for an entry that has no metadata.
    const unresolvableCreated = await invoke("playlist.create", { name: names.unresolvable });
    const unresolvableList = unresolvableCreated?.index;
    await invoke("playlist.addPathsSequential", {
        playlist: unresolvableList,
        paths: [`E:\\__fb2k_e2e_no_such_file_${runId}__.flac`],
    });
    const unresolvedProjected = await invoke("playlist.getTracks", {
        playlist: unresolvableList,
        fields: ["title", "album", "genres", "duration", "rating"],
    });
    const unresolvedRow = (unresolvedProjected?.tracks ?? [])[0];
    recorder.assertCase(
        "PO-50 an entry whose file resolves to nothing still projects every requested field, at its type default",
        sameSet(keysOf(unresolvedRow), ["index", "title", "album", "genres", "duration", "rating"]) &&
            unresolvedRow?.title === "" &&
            unresolvedRow?.album === "" &&
            Array.isArray(unresolvedRow?.genres) && unresolvedRow.genres.length === 0 &&
            unresolvedRow?.duration === 0 &&
            unresolvedRow?.rating === 0,
        { row: unresolvedRow },
        { keys: ["album", "duration", "genres", "index", "rating", "title"], values: "type defaults" },
    );

    const [runsByAlbum, trackCount] = await Promise.all([
        invoke("playlist.getGroupRuns", { playlist: list, patterns: ["%album%"] }),
        invoke("playlist.getTrackCount", { playlist: list }),
    ]);
    recorder.assertCase(
        "PO-51 getGroupRuns tiles the whole playlist: runs start at zero, abut, and sum to total",
        runsByAlbum?.success === true &&
            runsByAlbum?.playlist === list &&
            runsByAlbum?.total === trackCount?.count &&
            tilesRange(runsByAlbum?.runs, 0, runsByAlbum?.total),
        { total: runsByAlbum?.total, trackCount: trackCount?.count, runs: runsByAlbum?.runs },
        { total: trackCount?.count, tiles: true },
    );

    // Titles are distinct by construction, so each row is its own parent run and
    // every parent after the first starts at a non-zero index - which is what lets
    // this tell an absolute sub start from a parent-relative one.
    const folded = subjects.map((track) => foldAscii(track.title));
    const expectedParents = folded.filter(
        (key, index) => index === 0 || key !== folded[index - 1],
    ).length;
    const twoLevel = await invoke("playlist.getGroupRuns", {
        playlist: list,
        patterns: ["%title%", "$if2(%discnumber%,none)"],
    });
    const parents = twoLevel?.runs ?? [];
    const second = parents[1];
    recorder.assertCase(
        "PO-52 sub-runs tile their parent and their start is an absolute row index, not an offset inside the parent",
        parents.length === expectedParents &&
            expectedParents >= 2 &&
            second?.start > 0 &&
            second?.sub?.[0]?.start === second?.start &&
            parents.every((parent) => tilesRange(parent?.sub, parent?.start, parent?.count)),
        {
            parents: parents.length,
            secondParentStart: second?.start,
            secondParentFirstSubStart: second?.sub?.[0]?.start,
        },
        { parents: expectedParents, secondParentFirstSubStart: second?.start },
    );

    const blankCreated = await invoke("playlist.create", { name: names.emptyList });
    const blankRuns = await invoke("playlist.getGroupRuns", {
        playlist: blankCreated?.index,
        patterns: ["%album%"],
    });
    recorder.assertCase(
        "PO-53 an empty playlist answers with no runs rather than with an error",
        blankRuns?.success === true &&
            blankRuns?.total === 0 &&
            Array.isArray(blankRuns?.runs) &&
            blankRuns.runs.length === 0,
        { response: blankRuns },
        { success: true, total: 0, runs: [] },
    );

    const [
        noPatterns,
        patternsNotArray,
        patternsEmpty,
        patternsThree,
        patternsNonString,
        patternsBlank,
        patternsBadIndex,
    ] = await Promise.all([
        invoke("playlist.getGroupRuns", { playlist: list }),
        invoke("playlist.getGroupRuns", { playlist: list, patterns: "%album%" }),
        invoke("playlist.getGroupRuns", { playlist: list, patterns: [] }),
        invoke("playlist.getGroupRuns", { playlist: list, patterns: ["a", "b", "c"] }),
        invoke("playlist.getGroupRuns", { playlist: list, patterns: ["%album%", 7] }),
        invoke("playlist.getGroupRuns", { playlist: list, patterns: ["%album%", ""] }),
        invoke("playlist.getGroupRuns", { playlist: 99999, patterns: ["%album%"] }),
    ]);
    // A non-string entry is a type error the declared reader catches, so its message
    // names the entry; details.pattern is left to the checks behind the reader.
    const refusals = [
        noPatterns,
        patternsNotArray,
        patternsEmpty,
        patternsThree,
        patternsNonString,
        patternsBlank,
    ];
    recorder.assertCase(
        "PO-54 getGroupRuns refuses every malformed patterns argument, naming the offending entry where there is one",
        refusals.every(
            (response) => response?.success === false && response?.code === "INVALID_PARAMS",
        ) &&
            patternsNonString?.error === "patterns[1] must be a string" &&
            patternsBlank?.details?.pattern === 1 &&
            noPatterns?.details === undefined &&
            patternsBadIndex?.success === false &&
            patternsBadIndex?.code === "INVALID_INDEX" &&
            patternsBadIndex?.details?.playlist === 99999,
        {
            missing: noPatterns,
            notAnArray: patternsNotArray?.error,
            empty: patternsEmpty?.error,
            threeOfThem: patternsThree?.error,
            nonString: patternsNonString?.error,
            blankAt: patternsBlank?.details?.pattern,
            badIndex: patternsBadIndex,
        },
        {
            malformed: "success false, code INVALID_PARAMS",
            nonString: "patterns[1] must be a string",
            blankAt: 1,
            badIndex: "INVALID_INDEX with details.playlist, unlike getTracks which serves an empty page",
        },
    );

    // The endpoint also has a compile-failure refusal, and nothing here reaches it:
    // the host's title formatting compiler accepted every malformed spelling tried,
    // unterminated fields and unclosed calls included, so a caller who mistypes a
    // pattern gets rows grouped by something they did not mean rather than an error.
    // Pinned as the characterization it is - if a future host build starts rejecting
    // any of these, this case turns red and the refusal path becomes testable.
    const malformedSpecs = ["%album", "$if(", "[", "$unknownfunc(a)", "'", "$"];
    const compiled = await Promise.all(
        malformedSpecs.map((spec) =>
            invoke("playlist.getGroupRuns", { playlist: list, patterns: [spec] }),
        ),
    );
    recorder.assertCase(
        "PO-54b a malformed title formatting pattern compiles and groups, so the compile-failure refusal has no reachable input",
        compiled.every((response) => response?.success === true && Array.isArray(response?.runs)),
        {
            specs: malformedSpecs,
            runCounts: compiled.map((response) => response?.runs?.length),
            refusedAny: compiled.some((response) => response?.success === false),
        },
        { all: "success true", refusedAny: false },
    );

    // total is the weak version a windowing client compares the two responses on.
    // Adding a row is the only lever that moves it: reorder and replace leave it
    // where it was, which would make this assertion hold for the wrong reason.
    const [runsBefore, pageBefore] = await Promise.all([
        invoke("playlist.getGroupRuns", { playlist: list, patterns: ["%album%"] }),
        invoke("playlist.getTracks", { playlist: list, count: 1, fields: ["index"] }),
    ]);
    await invoke("playlist.addPathsSequential", {
        playlist: list,
        paths: [subjects[0].absolutePath],
    });
    const [runsAfter, pageAfter] = await Promise.all([
        invoke("playlist.getGroupRuns", { playlist: list, patterns: ["%album%"] }),
        invoke("playlist.getTracks", { playlist: list, count: 1, fields: ["index"] }),
    ]);
    recorder.assertCase(
        "PO-55 the two endpoints report the same total, and both follow the playlist when a row is added",
        runsBefore?.total === pageBefore?.total &&
            runsAfter?.total === pageAfter?.total &&
            runsAfter?.total === runsBefore?.total + 1,
        {
            before: { runs: runsBefore?.total, page: pageBefore?.total },
            after: { runs: runsAfter?.total, page: pageAfter?.total },
        },
        { equalBefore: true, equalAfter: true, grewBy: 1 },
    );

    // The list now holds the subjects and subjects[0] once more at the end. A path holds no `*`
    // or `?` on Windows and IS matches uppercase letters only in the same case, so the path as
    // the host reports it names exactly the two rows of that track.
    const repeated = subjects[0];
    const lastRow = SUBJECT_COUNT;
    const listing = await invoke("playlist.getTracks", {
        playlistGuid: created?.guid,
        count: 500,
        fields: ["absolutePath"],
    });
    const expectedRows = (listing?.tracks ?? [])
        .filter((row) => row.absolutePath === repeated.absolutePath)
        .map((row) => row.index);
    const matched = await invoke("playlist.getMatchingRows", {
        playlistGuid: created?.guid,
        query: `%path% IS "${repeated.absolutePath}"`,
    });
    const picked = await invoke("playlist.getTracksAt", {
        playlistGuid: created?.guid,
        rows: [lastRow, 0, 99999, lastRow],
        fields: ["title"],
    });
    recorder.assertCase(
        "PO-55c getMatchingRows finds every row of one track in playlist order, and getTracksAt reads rows in the order given, skipping one past the end",
        matched?.success === true &&
            matched?.playlist === list &&
            matched?.playlistGuid === created?.guid &&
            matched?.total === listing?.total &&
            expectedRows.length >= 2 &&
            JSON.stringify(matched?.items) === JSON.stringify(expectedRows) &&
            matched?.count === expectedRows.length &&
            picked?.success === true &&
            picked?.total === SUBJECT_COUNT + 1 &&
            JSON.stringify((picked?.tracks ?? []).map((row) => row.index)) ===
                JSON.stringify([lastRow, 0, lastRow]) &&
            (picked?.tracks ?? []).every(
                (row) => sameSet(keysOf(row), ["index", "title"]) && row.title === repeated.title,
            ),
        { matched, expectedRows, picked: { total: picked?.total, rows: (picked?.tracks ?? []).map((row) => row.index) } },
        { items: "the rows of that path, [0, 6] here", total: SUBJECT_COUNT + 1, pickedRows: [lastRow, 0, lastRow] },
    );

    const absentGuid = "{00000000-0000-0000-0000-000000000000}";
    const [unparsable, sorted, libraryUnparsable, missing, missingRows] = await Promise.all([
        invoke("playlist.getMatchingRows", { playlist: list, query: 'title HAS "a" AND (' }),
        invoke("playlist.getMatchingRows", { playlist: list, query: "ALL SORT BY %title%" }),
        invoke("library.query", { query: 'title HAS "a" AND (' }),
        invoke("playlist.getMatchingRows", { playlistGuid: absentGuid, query: "ALL" }),
        invoke("playlist.getTracksAt", { playlistGuid: absentGuid, rows: [0] }),
    ]);
    const queryRefused = (response) =>
        response?.success === false && response?.code === "INVALID_PARAMS" && response?.details?.param === "query";
    recorder.assertCase(
        "PO-55d a query the parser rejects or one with SORT BY names details.param query, a missing playlist fails getMatchingRows and reads empty in getTracksAt",
        queryRefused(unparsable) &&
            queryRefused(sorted) &&
            queryRefused(libraryUnparsable) &&
            missing?.success === false &&
            missing?.code === "NOT_FOUND" &&
            missingRows?.success === true &&
            missingRows?.playlist === -1 &&
            missingRows?.total === 0 &&
            (missingRows?.tracks ?? []).length === 0,
        { unparsable, sorted, libraryUnparsable, missing, missingRows },
        {
            refused: { code: "INVALID_PARAMS", details: { param: "query" } },
            missing: "NOT_FOUND",
            missingRows: { playlist: -1, total: 0, tracks: [] },
        },
    );
}

/** Polls until the playlist holds `count` rows; autoplaylists fill after the call returns. */
async function waitForRows(bridge, playlist, count) {
    for (let attempt = 0; attempt < 40; attempt++) {
        const rows = await trackPaths(bridge, playlist);
        if (rows.length === count) return rows;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return trackPaths(bridge, playlist);
}

// An autoplaylist carries a lock. The built-in client's lock blocks reordering only while the
// playlist keeps itself sorted, so the two settings give a lock that allows reordering and one
// that blocks it.
async function runReorderLockCases(bridge, recorder, collector, subjects, names) {
    const { invoke } = bridge;
    const members = subjects.slice(0, 4);
    const query = members.map((track) => `%path% IS "${track.absolutePath}"`).join(" OR ");
    const lockedRefusal = (response) => response?.success === false && response?.code === "LOCKED";

    const open = await invoke("playlist.createAutoplaylist", { name: names.reorderable, query, keepSorted: false });
    const openIndex = open?.index;
    const openRows = await waitForRows(bridge, openIndex, members.length);
    const openLock = await invoke("playlist.getLockInfo", { playlist: openIndex });
    const openEntry = (await invoke("playlist.getAll", {}))?.playlists?.[openIndex];
    recorder.assertCase(
        "PO-67 an autoplaylist that does not keep itself sorted carries a lock that allows reordering",
        openRows.length === members.length &&
            openLock?.isLocked === true &&
            openLock?.canReorder === true &&
            Array.isArray(openLock?.blockedOperations) &&
            !openLock.blockedOperations.includes("reorder") &&
            openEntry?.isLocked === true &&
            openEntry?.canReorder === true,
        { rows: openRows.length, lock: openLock, entry: openEntry },
        { rows: members.length, isLocked: true, canReorder: true, blockedOperations: "without reorder" },
    );

    const start = await trackPaths(bridge, openIndex);
    const reversed = await invoke("playlist.reverse", { playlist: openIndex });
    const afterReverse = await trackPaths(bridge, openIndex);
    const swapFirstTwo = [1, 0, ...start.slice(2).map((_, offset) => offset + 2)];
    const reordered = await invoke("playlist.reorder", { playlist: openIndex, newOrder: swapFirstTwo });
    const afterReorder = await trackPaths(bridge, openIndex);
    const moved = await invoke("playlist.moveTracks", { playlist: openIndex, items: [0], delta: 1 });
    const afterMove = await trackPaths(bridge, openIndex);
    const shuffled = await invoke("playlist.shuffle", { playlist: openIndex });
    const afterShuffle = await trackPaths(bridge, openIndex);
    const sortedUp = await invoke("playlist.sort", { playlist: openIndex, pattern: "%title%" });
    const ascending = await trackPaths(bridge, openIndex);
    const sortedAgain = await invoke("playlist.sort", { playlist: openIndex, pattern: "%title%" });
    const identity = await invoke("playlist.reorder", { playlist: openIndex, newOrder: ascending.map((_, row) => row) });
    const sortedDown = await invoke("playlist.sort", { playlist: openIndex, pattern: "%title%", descending: true });
    const descending = await trackPaths(bridge, openIndex);
    const reversedStart = [...start].reverse();
    const swapped = [reversedStart[1], reversedStart[0], ...reversedStart.slice(2)];
    const responses = { reversed, reordered, moved, shuffled, sortedUp, sortedAgain, identity, sortedDown };
    recorder.assertCase(
        "PO-68 on that autoplaylist sort, shuffle, reverse, reorder and moveTracks succeed and change the order as asked, including a sort that changes nothing and an identity reorder",
        Object.values(responses).every((response) => response?.success !== false) &&
            JSON.stringify(afterReverse) === JSON.stringify(reversedStart) &&
            JSON.stringify(afterReorder) === JSON.stringify(swapped) &&
            JSON.stringify(afterMove) === JSON.stringify(reversedStart) &&
            sameSet(afterShuffle, start) &&
            sameSet(ascending, start) &&
            JSON.stringify(descending) === JSON.stringify([...ascending].reverse()),
        { responses, start, afterReverse, afterReorder, afterMove, afterShuffle, ascending, descending },
        { allSucceed: true, reverse: "start reversed", reorder: "first two swapped", moveTracks: "swapped back" },
    );

    const kept = await invoke("playlist.createAutoplaylist", { name: names.keptSorted, query, keepSorted: true });
    const keptIndex = kept?.index;
    await waitForRows(bridge, keptIndex, members.length);
    const keptLock = await invoke("playlist.getLockInfo", { playlist: keptIndex });
    const keptEntry = (await invoke("playlist.getAll", {}))?.playlists?.[keptIndex];
    const keptBefore = await trackPaths(bridge, keptIndex);
    const undoBefore = await invoke("playlist.getUndoState", { playlist: keptIndex });
    const refusals = {
        sort: await invoke("playlist.sort", { playlist: keptIndex, pattern: "%title%", descending: true }),
        shuffle: await invoke("playlist.shuffle", { playlist: keptIndex }),
        reverse: await invoke("playlist.reverse", { playlist: keptIndex }),
        reorder: await invoke("playlist.reorder", { playlist: keptIndex, newOrder: [1, 0, 2, 3] }),
        moveTracks: await invoke("playlist.moveTracks", { playlist: keptIndex, items: [0], delta: 1 }),
    };
    const keptAfter = await trackPaths(bridge, keptIndex);
    const undoAfter = await invoke("playlist.getUndoState", { playlist: keptIndex });
    recorder.assertCase(
        "PO-69 an autoplaylist that keeps itself sorted blocks reordering: the five methods fail with LOCKED and leave the rows and the undo history as they were",
        keptLock?.canReorder === false &&
            keptLock?.blockedOperations?.includes("reorder") === true &&
            keptEntry?.canReorder === false &&
            Object.values(refusals).every(lockedRefusal) &&
            JSON.stringify(keptAfter) === JSON.stringify(keptBefore) &&
            undoAfter?.canUndo === undoBefore?.canUndo,
        { lock: keptLock, entry: keptEntry, refusals, keptBefore, keptAfter, undoBefore, undoAfter },
        { canReorder: false, blockedOperations: "with reorder", refusals: "LOCKED", rows: "unchanged" },
    );

    // A lock refuses undo only when there is a restore point to go back to.
    const undoMissing = await invoke("playlist.undo", { playlist: keptIndex });
    const redoMissing = await invoke("playlist.redo", { playlist: keptIndex });
    recorder.assertCase(
        "PO-71 undo and redo on a locked playlist without a restore point fail with NOT_FOUND, not LOCKED",
        undoAfter?.canUndo === false &&
            undoAfter?.canRedo === false &&
            undoMissing?.success === false &&
            undoMissing?.code === "NOT_FOUND" &&
            redoMissing?.success === false &&
            redoMissing?.code === "NOT_FOUND",
        { undoState: undoAfter, undo: undoMissing, redo: redoMissing },
        { undoState: { canUndo: false, canRedo: false }, undo: "NOT_FOUND", redo: "NOT_FOUND" },
    );

    // Adding and removing are checked against the lock's mask too; an autoplaylist's lock blocks
    // both whether or not it keeps itself sorted.
    const openBefore = await trackPaths(bridge, openIndex);
    const extra = subjects[4].absolutePath;
    const writeRefusals = {
        addPaths: await invoke("playlist.addPaths", { playlist: openIndex, paths: [extra] }),
        insertTracks: await invoke("playlist.insertTracks", { playlist: openIndex, position: 0, handles: [extra] }),
        removeTracks: await invoke("playlist.removeTracks", { playlist: openIndex, items: [0] }),
        removeSelectedTracks: await invoke("playlist.removeSelectedTracks", { playlist: openIndex }),
        clear: await invoke("playlist.clear", { playlist: openIndex }),
    };
    const openAfter = await trackPaths(bridge, openIndex);
    recorder.assertCase(
        "PO-72 the autoplaylist's lock blocks adding and removing: addPaths, insertTracks, removeTracks, removeSelectedTracks and clear fail with LOCKED and leave the rows as they were",
        ["add", "remove"].every((operation) => openLock?.blockedOperations?.includes(operation)) &&
            Object.values(writeRefusals).every(lockedRefusal) &&
            JSON.stringify(openAfter) === JSON.stringify(openBefore),
        { blockedOperations: openLock?.blockedOperations, writeRefusals, openBefore, openAfter },
        { blockedOperations: "with add and remove", refusals: "LOCKED", rows: "unchanged" },
    );

    // Turning keep-sorted on or off replaces the lock, which is what playlist:lockChanged reports.
    const managed = await invoke("playlist.createManagedAutoplaylist", { name: names.managed, query, keepSorted: true });
    const managedIndex = await indexOfName(bridge, names.managed);
    await waitForRows(bridge, managedIndex, members.length);
    const managedBefore = await invoke("playlist.getLockInfo", { playlist: managedIndex });
    const forManaged = (payload) => payload?.playlistGuid === managed?.playlistGuid;
    // Creating the playlist installs its lock; that event can arrive after the call returns.
    await waitForMore(collector, "playlist:lockChanged", 0, forManaged).catch(() => undefined);
    const lockSeen = matching(collector, "playlist:lockChanged", forManaged).length;
    const toggled = await invoke("playlist.setAutoplaylistConfig", {
        playlistGuid: managed?.playlistGuid,
        expectedRevision: managed?.revision,
        keepSorted: false,
    });
    await waitForMore(collector, "playlist:lockChanged", lockSeen + 1, forManaged).catch(() => undefined);
    const lockEvents = matching(collector, "playlist:lockChanged", forManaged)
        .slice(lockSeen)
        .map((event) => event.payload?.locked);
    const managedAfter = await invoke("playlist.getLockInfo", { playlist: managedIndex });
    recorder.assertCase(
        "PO-70 turning keep-sorted off sends playlist:lockChanged false then true, and the lock read afterwards allows reordering",
        managedBefore?.canReorder === false &&
            toggled?.success !== false &&
            JSON.stringify(lockEvents) === JSON.stringify([false, true]) &&
            managedAfter?.isLocked === true &&
            managedAfter?.canReorder === true,
        { managed, before: managedBefore, toggled, lockEvents, after: managedAfter },
        { before: { canReorder: false }, lockEvents: [false, true], after: { isLocked: true, canReorder: true } },
    );
}

// playlist.lock places a lock of the host's own; foobar2000 then refuses the chosen operations,
// and the methods report them as LOCKED. Locks of other components, such as an autoplaylist's,
// can be neither replaced nor removed.
async function runPageLockCases(bridge, recorder, collector, subjects, names) {
    const { invoke } = bridge;
    const lockedRefusal = (response) => response?.success === false && response?.code === "LOCKED";
    const created = await invoke("playlist.create", { name: names.pageLocked });
    const index = created?.index;
    const guid = created?.guid;
    await invoke("playlist.addPathsSequential", {
        playlist: index,
        paths: subjects.slice(0, 2).map((track) => track.absolutePath),
    });
    const forList = (payload) => payload?.playlistGuid === guid;
    const lockSeen = matching(collector, "playlist:lockChanged", forList).length;

    const locked = await invoke("playlist.lock", { playlistGuid: guid, operations: ["rename", "add", "remove"] });
    await waitForMore(collector, "playlist:lockChanged", lockSeen + 1, forList).catch(() => undefined);
    const lockEvents = matching(collector, "playlist:lockChanged", forList)
        .slice(lockSeen)
        .map((event) => event.payload?.locked);
    const info = await invoke("playlist.getLockInfo", { playlistGuid: guid });
    recorder.assertCase(
        "PO-73 playlist.lock places a page lock with the chosen operations: getLockInfo reports them and pageLock, and playlist:lockChanged reports the lock",
        locked?.success !== false &&
            info?.isLocked === true &&
            info?.pageLock === true &&
            JSON.stringify(info?.blockedOperations) === JSON.stringify(["add", "remove", "rename"]) &&
            lockEvents.includes(true),
        { locked, info, lockEvents },
        { blockedOperations: ["add", "remove", "rename"], pageLock: true, lockEvents: "with true" },
    );

    const before = await trackPaths(bridge, index);
    const refusals = {
        addPaths: await invoke("playlist.addPaths", { playlist: index, paths: [subjects[2].absolutePath] }),
        removeTracks: await invoke("playlist.removeTracks", { playlist: index, items: [0] }),
        rename: await invoke("playlist.rename", { playlistGuid: guid, name: names.renamed }),
    };
    const reversed = await invoke("playlist.reverse", { playlist: index });
    const after = await trackPaths(bridge, index);
    recorder.assertCase(
        "PO-74 foobar2000 refuses the locked operations: addPaths, removeTracks and rename fail with LOCKED, while reversing, which the lock allows, succeeds",
        Object.values(refusals).every(lockedRefusal) &&
            reversed?.success !== false &&
            JSON.stringify(after) === JSON.stringify([...before].reverse()),
        { refusals, reversed, before, after },
        { refusals: "LOCKED", reversed: "success", rows: "reversed" },
    );

    const unknown = await invoke("playlist.lock", { playlistGuid: guid, operations: ["defaultAction"] });
    const relocked = await invoke("playlist.lock", { playlistGuid: guid });
    const allInfo = await invoke("playlist.getLockInfo", { playlistGuid: guid });
    const removal = await invoke("playlist.remove", { playlistGuid: guid });
    recorder.assertCase(
        "PO-75 an unknown operation fails with INVALID_PARAMS; locking again without operations replaces them with all six, so removing the playlist fails with LOCKED",
        unknown?.success === false &&
            unknown?.code === "INVALID_PARAMS" &&
            unknown?.details?.param === "operations" &&
            relocked?.success !== false &&
            JSON.stringify(allInfo?.blockedOperations) ===
                JSON.stringify(["add", "remove", "reorder", "replace", "rename", "removePlaylist"]) &&
            lockedRefusal(removal),
        { unknown, relocked, allInfo, removal },
        { unknown: { code: "INVALID_PARAMS", details: { param: "operations" } }, removal: "LOCKED" },
    );

    const auto = await invoke("playlist.createAutoplaylist", {
        name: names.pageLockAuto,
        query: `%path% IS "${subjects[0].absolutePath}"`,
    });
    // The autoplaylist fills after the call returns; its playlist:itemsAdded must not reach later cases.
    await waitForMore(collector, "playlist:itemsAdded", 0, (payload) => payload?.playlistGuid === auto?.guid).catch(
        () => undefined,
    );
    const autoLock = await invoke("playlist.lock", { playlist: auto?.index });
    const autoUnlock = await invoke("playlist.unlock", { playlist: auto?.index });
    const autoInfo = await invoke("playlist.getLockInfo", { playlist: auto?.index });
    recorder.assertCase(
        "PO-76 an autoplaylist's lock can be neither replaced nor removed: lock and unlock fail with LOCKED, and getLockInfo reports pageLock false",
        lockedRefusal(autoLock) && lockedRefusal(autoUnlock) && autoInfo?.isLocked === true && autoInfo?.pageLock === false,
        { autoLock, autoUnlock, autoInfo },
        { lock: "LOCKED", unlock: "LOCKED", pageLock: false },
    );

    const unlocked = await invoke("playlist.unlock", { playlistGuid: guid });
    const again = await invoke("playlist.unlock", { playlistGuid: guid });
    const freeInfo = await invoke("playlist.getLockInfo", { playlistGuid: guid });
    const addedSeen = matching(collector, "playlist:itemsAdded", forList).length;
    const added = await invoke("playlist.addPaths", { playlist: index, paths: [subjects[2].absolutePath] });
    // The event arrives after the call returns; waiting keeps it out of the cases that count events next.
    await waitForMore(collector, "playlist:itemsAdded", addedSeen, forList).catch(() => undefined);
    recorder.assertCase(
        "PO-77 playlist.unlock removes the lock, a second unlock succeeds on the unlocked playlist, and adding works again",
        unlocked?.success !== false &&
            again?.success !== false &&
            freeInfo?.isLocked === false &&
            freeInfo?.pageLock === false &&
            added?.success !== false,
        { unlocked, again, freeInfo, added },
        { unlock: "success", again: "success", isLocked: false, added: "success" },
    );
}

const recorder = createRecorder();
let client;
let bridge;
let collector;
let blocked = false;
let fatalError;
let targets;
let context;
let entryActiveIndex;
const names = {
    scratch: `${PREFIX} subject`,
    copy: `${PREFIX} copy`,
    conversion: `${PREFIX} conversion`,
    auto: `${PREFIX} auto`,
    windowing: `${PREFIX} windowing`,
    unresolvable: `${PREFIX} unresolvable`,
    emptyList: `${PREFIX} empty`,
    spacer: `${PREFIX} spacer`,
    twin: `${PREFIX} twin`,
    renamed: `${PREFIX} twin renamed`,
    movedTarget: `${PREFIX} moved target`,
    movedOther: `${PREFIX} moved other`,
    removedTarget: `${PREFIX} removed target`,
    removedNext: `${PREFIX} removed next`,
    reorderable: `${PREFIX} reorderable`,
    keptSorted: `${PREFIX} kept sorted`,
    pageLocked: `${PREFIX} page locked`,
    pageLockAuto: `${PREFIX} page lock auto`,
    managed: `${PREFIX} managed`,
};
let fixture;
let readFixture;

try {
    const connection = await connectBridgePage();
    client = connection.client;
    targets = connection.candidates;
    console.log(`Target: ${connection.page.title} ${connection.page.url}`);
    bridge = createBridge(client.Runtime, { invokeTimeoutMs });
    await requireResponsiveBridge(bridge, { probeId: runId });

    const entryActive = await bridge.invoke("playlist.getActive", {});
    entryActiveIndex = entryActive?.index;

    // Distinct titles, so the sort cases have no ties to resolve.
    const page = await bridge.invoke("library.query", { query: "ALL", limit: 200 });
    const seen = new Set();
    const subjects = (page?.tracks ?? [])
        .filter((track) => {
            const title = String(track?.title ?? "");
            if (!track?.absolutePath || title === "" || seen.has(title)) return false;
            seen.add(title);
            return true;
        })
        .slice(0, SUBJECT_COUNT);

    // Use unindexed files so a previous library scan cannot supply missing metadata.
    readFixture = createFixtureArea({ libraryRoot: tmpdir(), runId: `${runId}-read` });
    if (subjects.length < SUBJECT_COUNT) {
        recorder.assertCase(
            "PO-00 the library can supply distinctly titled subject tracks",
            false,
            { available: subjects.length, wanted: SUBJECT_COUNT },
            { available: SUBJECT_COUNT },
        );
    } else {
        const created = await bridge.invoke("playlist.create", { name: names.scratch });
        const scratch = created?.index;
        // Built with the sequential spelling, because plain addPaths does not
        // promise to land the rows in the order it was given (PO-28b) and every
        // ordering case below needs a known starting order.
        await bridge.invoke("playlist.addPathsSequential", {
            playlist: scratch,
            paths: subjects.map((track) => track.absolutePath),
        });
        context = {
            scratchIndex: scratch,
            entryActiveIndex,
            subjects: subjects.map((track) => track.title),
        };

        collector = await createEventCollector(bridge, EVENT_NAMES, { collectorId: runId });

        await runReadShapeCases(bridge, recorder, scratch, subjects);
        await runSelectionCases(bridge, recorder, collector, scratch);
        await runOrderCases(bridge, recorder, collector, scratch);
        await runContentCases(bridge, recorder, collector, scratch, subjects);
        await runPlaylistLevelCases(bridge, recorder, collector, scratch, subjects, names);
        await runRefusalCases(bridge, recorder, scratch);
        await runIdentityCases(bridge, recorder, subjects, names);
        await runWindowingCases(bridge, recorder, subjects, names, readFixture);
        await runInsertedRowCases(bridge, recorder, subjects, names);
        await runReorderLockCases(bridge, recorder, collector, subjects, names);
        await runPageLockCases(bridge, recorder, collector, subjects, names);

        // A playlist file, so addPathsAsync takes its background path; a monitored root is where
        // the path policy lets the host read it.
        const root = ((await bridge.invoke("library.getRoots", {}))?.roots ?? [])[0];
        if (root?.absolutePath) {
            fixture = createFixtureArea({ libraryRoot: root.absolutePath, runId, source: undefined });
            const playlistFile = fixture.textFile(
                "moved-target.m3u8",
                `${subjects[0].absolutePath}\r\n${subjects[1].absolutePath}\r\n`,
            );
            await runMovedTargetCases(bridge, recorder, collector, names, playlistFile, "playlist");
        } else {
            recorder.assertCase(
                "PO-62 the library reports a monitored root to hold the playlist file",
                false,
                { roots: 0 },
                { roots: "at least one" },
            );
        }
    }
    collector ??= await createEventCollector(bridge, EVENT_NAMES, { collectorId: runId });
    await runAsyncReadCases(bridge, recorder, collector, names, readFixture);
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
    console.error(`${blocked ? "BLOCKED" : "ERROR"}: ${error?.message || error}`);
} finally {
    if (collector) await collector.stop();
    if (bridge) {
        const quiet = (method, params) => bridge.invokeRaw(method, params).catch(() => undefined);
        // The active playlist goes back first: removing the active one would make
        // the host pick a replacement of its own.
        if (Number.isInteger(entryActiveIndex)) {
            await quiet("playlist.setActive", { playlist: entryActiveIndex });
        }
        // The prefix identifies this run's scratch playlists. GUIDs survive index changes.
        const all = await bridge.invoke("playlist.getAll", {}).catch(() => undefined);
        const mine = (all?.playlists ?? []).filter(
            (entry) => entry.name.startsWith(PREFIX) && GUID_SHAPE.test(entry.guid),
        );
        for (const entry of mine) {
            // A page lock outlives the run, so it goes before the playlist does.
            await quiet("playlist.unlock", { playlistGuid: entry.guid });
            await quiet("playlist.remove", { playlistGuid: entry.guid });
        }
        if (context) context.removed = mine.map((entry) => entry.name);
        if (Number.isInteger(entryActiveIndex)) {
            await quiet("playlist.setActive", { playlist: entryActiveIndex });
        }
    }
    if (readFixture) readFixture.remove();
    if (fixture) {
        const removal = fixture.remove();
        if (context) context.fixtureRemoved = removal;
    }
    await closeClient(client);
}

process.exit(
    report({
        recorder,
        blocked,
        fatalError,
        extra: {
            runId,
            targetPort: resolvePort(),
            invokeTimeoutMs,
            eventTimeoutMs,
            context,
            eventsSeen: collector?.received.map((event) => event.name),
            targets,
        },
    }),
);
