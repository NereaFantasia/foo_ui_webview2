// Use an isolated instance. Keep the current window open throughout the run so changing
// the next-start and hidden-window policies cannot interrupt the bridge.
import { isDeepStrictEqual as same } from "node:util";
import {
    closeClient, connectBridgePage, createBridge, createEventCollector, createRecorder,
    report, requireResponsiveBridge, resolvePort,
} from "./lib/e2e-harness.mjs";

const recorder = createRecorder();
const flags = [
    "rememberPosition", "backgroundMode", "restoreVisibility", "minimizeToTray", "closeToTray",
    "taskbarButtons", "taskbarProgress", "relayCtrl", "relayAlt", "relayWin", "relayFKeys",
    "relayMedia", "relayBare", "preheat", "deepSuspend",
];
const keys = ["backdrop", "language", ...flags, "zoomPercent"];
const restartKeys = ["language", "backgroundMode", "taskbarButtons", "preheat"];
const backdrops = ["none", "mica", "mica-alt", "acrylic", "tabbed"];
const languages = ["auto", "en", "zh"];
const zoomLevels = [50, 75, 100, 125, 150, 175, 200];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sameKeys = (a, b) => Array.isArray(a) && Array.isArray(b) && same([...a].sort(), [...b].sort());
const validRestart = (list) => Array.isArray(list) && list.length === new Set(list).size &&
    list.every((key) => restartKeys.includes(key));

function alternate(key, value) {
    if (key === "backdrop") return value === "mica-alt" ? "acrylic" : "mica-alt";
    if (key === "language") return value === "en" ? "zh" : "en";
    if (key === "zoomPercent") return value === 125 ? 100 : 125;
    return !value;
}

function validSnapshot({ success, values, restartRequired }) {
    return success === true && values && sameKeys(Object.keys(values), keys) &&
        flags.every((key) => typeof values[key] === "boolean") && backdrops.includes(values.backdrop) &&
        languages.includes(values.language) && zoomLevels.includes(values.zoomPercent) && validRestart(restartRequired);
}

let client, bridge, collector, original, fatalError;

async function readInitial() {
    const initial = await bridge.invoke("prefs.get");
    recorder.assertCase("PF-01 read all 18 saved preferences and restart hints",
        validSnapshot(initial), initial, { keys, restartKeys });
    if (!validSnapshot(initial)) throw new Error("Refusing writes without a complete restore point");
    return initial;
}

async function checkWrite(name, before, request) {
    const changes = Object.fromEntries(Object.entries(request).filter(([key, value]) => before.values[key] !== value));
    const expected = { ...before.values, ...changes };
    const changed = Object.keys(changes);
    const mark = (await collector.drain()).length;
    const result = await bridge.invoke("prefs.set", request);
    const after = await bridge.invoke("prefs.get");
    if (changed.length) await collector.waitFor((items) => items.length > mark);
    await pause(100);
    const events = (await collector.drain()).slice(mark).map(({ payload }) => payload);
    const pending = after.restartRequired;
    const expectedEvents = changed.length ? [{ changes, restartRequired: pending }] : [];
    // A pending language can have either of the two other startup values.
    const restartMatches = validRestart(pending) && restartKeys.every((key) => {
        const wasPending = original.restartRequired.includes(key);
        if (expected[key] === original.values[key]) return pending.includes(key) === wasPending;
        return (key === "language" && wasPending) || pending.includes(key) !== wasPending;
    });
    recorder.assertCase(name, result.success && sameKeys(result.changed, changed) &&
        validSnapshot(after) && same(after.values, expected) && restartMatches &&
        sameKeys(result.restartRequired, pending) && same(events, expectedEvents),
        { request, result, after, events }, { changed, values: expected, events: expectedEvents });
    if (!validSnapshot(after)) throw new Error("Cannot continue without a valid preferences snapshot");
    return after;
}

try {
    ({ client } = await connectBridgePage());
    bridge = createBridge(client.Runtime);
    await requireResponsiveBridge(bridge);
    collector = await createEventCollector(bridge, ["prefs:changed"]);
    original = await readInitial();

    let state = original;
    for (const key of keys) {
        state = await checkWrite("PF-02 change, read back and receive one event for " + key, state,
            { [key]: alternate(key, state.values[key]) });
    }

    const delivered = (await collector.drain()).map(({ payload }) => Object.keys(payload.changes));
    recorder.assertCase("PF-02a one notification per key in write order",
        same(delivered, keys.map((key) => [key])), delivered, keys.map((key) => [key]));

    state = await checkWrite("PF-03 a single event covers three pages and excludes the unchanged flag", state, {
        backdrop: original.values.backdrop,
        rememberPosition: original.values.rememberPosition,
        closeToTray: state.values.closeToTray,
        zoomPercent: original.values.zoomPercent,
    });
    state = await checkWrite("PF-04 identical saved values produce no event", state, state.values);
    state = await checkWrite("PF-05 an empty change set produces no event", state, {});

    const mark = (await collector.drain()).length;
    for (const invalid of [
        { zoomPercent: 110 }, { zoomPercent: 25 }, { zoomPercent: 100.5 }, { zoomPercent: "125" },
        { backdrop: "micaAlt" }, { language: "fr" }, { preheat: 1 },
        { devTools: true }, { cdpRemote: true }, { cdpPort: resolvePort() },
        { localNetwork: false }, { insecureHttp: false }, { insecureTls: false },
        // Unknown keys are rejected even when null. A host that accidentally accepts
        // one of these optional keys would leave its template and server unchanged.
        { template: null }, { useDevServer: null }, { devServerUrl: null },
        { windowId: "main" }, { changes: { zoomPercent: 125 } },
    ]) {
        const request = { rememberPosition: !state.values.rememberPosition, ...invalid };
        const result = await bridge.invoke("prefs.set", request);
        const after = await bridge.invoke("prefs.get");
        recorder.assertCase("PF-06 invalid request leaves all preferences intact " + JSON.stringify(invalid),
            result.success === false && result.code === "INVALID_PARAMS" && same(after, state),
            { result, after }, { code: "INVALID_PARAMS", state });
    }
    await pause(150);
    const unexpected = (await collector.drain()).slice(mark);
    recorder.assertCase("PF-07 no duplicate events or notifications for rejected requests",
        mark === keys.length + 1 && unexpected.length === 0,
        { countBeforeInvalidRequests: mark, unexpected }, { countBeforeInvalidRequests: keys.length + 1, unexpected: [] });

    for (const [guid, code] of [
        ["not-a-guid", "INVALID_PARAMS"], ["", "INVALID_PARAMS"],
        ["{1-0000-0000-0000-000000000000}", "INVALID_PARAMS"],
        ["{00000000-0000-0000-0000-000000000000}", "NOT_FOUND"],
    ]) {
        const result = await bridge.invoke("misc.showPreferences", { guid });
        recorder.assertCase("PF-08 reject invalid or unregistered preferences GUID " + guid,
            result.success === false && result.code === code, result, code);
    }
} catch (error) {
    fatalError = error;
} finally {
    if (original) {
        try {
            const restored = await bridge.invoke("prefs.set", original.values);
            const verified = await bridge.invoke("prefs.get");
            recorder.assertCase("PF-09 restore all 18 values and the original restart hints",
                restored.success && same(verified, original), { restored, verified }, original);
        } catch (error) {
            recorder.addCase("PF-09 restore failed", false, String(error), original);
            fatalError ??= error;
        }
    }
    await collector?.stop();
    await closeClient(client);
}

process.exitCode = report({ recorder, fatalError, blocked: Boolean(fatalError?.blocked || (!client && fatalError)) });
