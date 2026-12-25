/**
 * Checks that a finger reaches pages as touch, and that it still moves and resizes windows.
 *
 * Gestures come from the Windows touch injection API (lib/touch-injector.ps1), so no touch screen
 * is needed and the mouse pointer stays where it is. They land on the topmost window under the
 * point: the suite works in an always-on-top popup of its own, and is blocked when another window
 * covers it. On a standalone main window it also drags that window, then puts its bounds and
 * always-on-top state back.
 *
 * The suite is blocked where touch injection is unavailable, such as a locked session.
 *
 * The header component comes from sdk/dist, so build the SDK first.
 *
 * Usage: node mcp/tests/e2e-touch-input.mjs
 * Environment: FB2K_CDP_PORT, FB2K_E2E_TIMEOUT_MS.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import CDP from "chrome-remote-interface";
import {
    blockedError,
    closeClient,
    connectBridgePage,
    createBridge,
    createRecorder,
    envInt,
    report,
    requireResponsiveBridge,
    resolvePort,
} from "./lib/e2e-harness.mjs";

const invokeTimeoutMs = envInt("FB2K_E2E_TIMEOUT_MS", 8000);
const POPUP_READY_MS = 20000;
const SDK_COMPONENTS = new URL("../../sdk/dist/components.global.js", import.meta.url);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const near = (actual, expected, tolerance = 3) => Math.abs(actual - expected) <= tolerance;

async function startInjector() {
    const script = fileURLToPath(new URL("./lib/touch-injector.ps1", import.meta.url));
    const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
        stdio: ["pipe", "pipe", "inherit"],
    });
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    const read = async () => {
        const next = await lines.next();
        return next.done ? "error: the injector exited" : next.value.trim();
    };
    const first = await read();
    if (first !== "ready") throw blockedError(`Touch injection is unavailable: ${first}`);
    return {
        async gesture({ from, to = from, moveMs = 300, holdMs = 30 }) {
            child.stdin.write(`${[from.x, from.y, to.x, to.y, moveMs, holdMs].map(Math.round).join(" ")}\n`);
            const answer = await read();
            if (answer !== "done") throw blockedError(`Touch injection failed: ${answer}`);
            await sleep(250);
        },
        stop: () => child.stdin.end(),
    };
}

/** Draws the test controls over the page and records the input events they receive. */
const SETUP = `(() => {
    document.getElementById("touch-check")?.remove();
    const root = document.createElement("div");
    root.id = "touch-check";
    root.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#223;color:#fff;font:14px sans-serif";
    const box = (id, top, css = "") =>
        '<div id="' + id + '" style="position:absolute;left:20px;right:20px;top:' + top + 'px;height:44px;background:#446;' + css + '">' + id + '</div>';
    root.innerHTML =
        '<div style="position:absolute;inset:0;-webkit-app-region:no-drag"></div>' +
        box("tc-region", 60, "-webkit-app-region:drag") + box("tc-pointer", 110) + box("tc-resize", 160) +
        box("tc-mouse", 210) + box("tc-tap", 260) + box("tc-drag", 470) + box("tc-header", 520, "right:auto;width:420px;") +
        '<div id="tc-scroll" style="position:absolute;left:20px;right:20px;top:310px;height:150px;overflow:auto;background:#264">' +
        '<div style="height:3000px">scroll</div></div>';
    document.body.append(root);
    const log = (window.__touchLog = []);
    for (const type of ["pointerdown", "pointerup", "pointercancel", "mousedown", "click", "contextmenu"]) {
        root.addEventListener(type, (e) => log.push({ type, id: e.target.id, pointerType: e.pointerType }), true);
    }
    const call = (id, type, method, params) =>
        document.getElementById(id).addEventListener(type, () => {
            window.fb2k.invoke(method, params).then(() => log.push({ type: method }), (e) => log.push({ type: method, error: String(e) }));
        });
    // Without a handler the bridge would open foobar2000's own menu over the test.
    root.addEventListener("contextmenu", (e) => e.preventDefault());
    document.getElementById("tc-drag").draggable = true;
    document.getElementById("tc-drag").addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", "touch check");
        log.push({ type: "dragstart" });
    });
    call("tc-pointer", "pointerdown", "window.startDrag", {});
    call("tc-resize", "pointerdown", "window.startResize", { edge: "bottomright" });
    call("tc-mouse", "mousedown", "window.startDrag", {});
    return true;
})()`;

/** Two columns: the centre of the box is on column a, and the right half of column b starts at 80% of its width. */
const HEADER_SETUP = `(() => {
    const log = (window.__touchColumns = {});
    const header = document.createElement("fb-resizable-header");
    header.setAttribute("columns", JSON.stringify([{ id: "a", label: "A", width: "3fr" }, { id: "b", label: "B", width: "2fr" }]));
    header.style.cssText = "position:absolute;inset:0";
    header.addEventListener("fb-column-reorder", (e) => (log.reordered = e.detail.columns));
    header.addEventListener("fb-column-sort", (e) => (log.sorted = e.detail.column));
    const box = document.getElementById("tc-header");
    box.textContent = "";
    box.append(header);
    return true;
})()`;

/** One window under test: its bridge, the page's Runtime domain and the injector. */
function createSurface(Runtime, bridge, injector) {
    const evaluate = async (expression) =>
        (await Runtime.evaluate({ expression, returnByValue: true, awaitPromise: true })).result.value;
    const bounds = () => bridge.invoke("window.getBounds", {});
    /** Screen position of an element's centre; the window is frameless, so its client area starts at its corner. */
    const centre = async (id) => {
        const { x, y } = await bounds();
        const r = await evaluate(`(() => { const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();
            return { x: (r.left + r.width / 2) * devicePixelRatio, y: (r.top + r.height / 2) * devicePixelRatio }; })()`);
        return { x: x + r.x, y: y + r.y };
    };
    const run = async (id, { startDx = 0, dx = 0, dy = 0, ...timing } = {}) => {
        const from = await centre(id);
        from.x += startDx;
        const { x, y, width, height } = await bounds();
        if (from.x < x || from.x >= x + width || from.y < y || from.y >= y + height) throw new Error(`${id} lies outside the window`);
        await evaluate("window.__touchLog.length = 0");
        const before = await bounds();
        await injector.gesture({ from, to: { x: from.x + dx, y: from.y + dy }, ...timing });
        return { before, after: await bounds(), events: await evaluate("window.__touchLog") };
    };
    return { evaluate, bounds, run };
}

async function checkDragging(recorder, prefix, surface) {
    const moved = ({ before, after }, dx, dy) =>
        near(after.x - before.x, dx) && near(after.y - before.y, dy) &&
        near(after.width, before.width, 0) && near(after.height, before.height, 0);

    const region = await surface.run("tc-region", { dx: 90, dy: 60, moveMs: 400 });
    recorder.assertCase(
        `${prefix}-01 a finger on a CSS app-region: drag area moves the window`,
        // Windows starts the move only after its own drag threshold, so the distance is approximate.
        near(region.after.x - region.before.x, 90, 40) && near(region.after.y - region.before.y, 60, 40),
        region, { dx: 90, dy: 60, tolerance: 40 },
    );

    const pointer = await surface.run("tc-pointer", { dx: -80, dy: 50, holdMs: 120 });
    recorder.assertCase(
        `${prefix}-02 window.startDrag called on pointerdown moves the window with the finger`,
        moved(pointer, -80, 50) && pointer.events.some((e) => e.type === "pointercancel"),
        pointer, { dx: -80, dy: 50, then: "pointercancel" },
    );

    const resized = await surface.run("tc-resize", { dx: 70, dy: 40, holdMs: 120 });
    recorder.assertCase(
        `${prefix}-03 window.startResize called on pointerdown resizes the window with the finger`,
        near(resized.after.width - resized.before.width, 70) && near(resized.after.height - resized.before.height, 40) &&
            near(resized.after.x, resized.before.x, 0) && near(resized.after.y, resized.before.y, 0),
        resized, { width: "+70", height: "+40", x: 0, y: 0 },
    );

    const tap = await surface.run("tc-mouse");
    recorder.assertCase(
        `${prefix}-04 a tap that calls window.startDrag on mousedown leaves the window in place`,
        moved(tap, 0, 0) && tap.events.some((e) => e.type === "window.startDrag" && !e.error),
        tap, { dx: 0, dy: 0, startDrag: "answered" },
    );
}

const recorder = createRecorder();
const port = resolvePort();
let client;
let page;
let popupClient;
let popupId;
let injector;
let mainRestore;
let blocked = false;
let fatalError;

try {
    ({ client } = await connectBridgePage({ port }));
    page = createBridge(client.Runtime, { invokeTimeoutMs });
    await requireResponsiveBridge(page, { probeId: "touch-input" });
    injector = await startInjector();

    const knownIds = new Set((await CDP.List({ port })).map((target) => target.id));
    ({ windowId: popupId } = await page.invoke("window.createPopup", {
        title: "Touch input check", width: 900, height: 590, frame: false, resizable: true, alwaysOnTop: true,
        behavior: { noActivate: true },
    }));
    let popup;
    for (const deadline = Date.now() + POPUP_READY_MS; !popup && Date.now() < deadline; await sleep(100)) {
        if (!popupClient) {
            const target = (await CDP.List({ port })).find((t) => t.type === "page" && !knownIds.has(t.id));
            if (target) popupClient = await CDP({ port, target });
            else continue;
        }
        const bridge = createBridge(popupClient.Runtime, { invokeTimeoutMs });
        const id = await bridge.invokeRaw("window.getCurrentWindowId", {}).catch(() => undefined);
        if (id?.value?.windowId === popupId) popup = bridge;
    }
    if (!popup) throw new Error(`Popup page did not become ready: ${popupId}`);
    await sleep(500);
    const surface = createSurface(popupClient.Runtime, popup, injector);
    // The controls are laid out in CSS pixels, the window size is in physical ones.
    const scale = await surface.evaluate("devicePixelRatio");
    await popup.invoke("window.setSize", { width: Math.round(900 * scale), height: Math.round(590 * scale) });
    await surface.evaluate(SETUP);

    const swipe = await surface.run("tc-scroll", { dy: -60, moveMs: 200 });
    const scrollTop = await surface.evaluate('document.getElementById("tc-scroll").scrollTop');
    recorder.assertCase(
        "TI-01 a swipe scrolls the page and arrives as touch, without mouse events",
        scrollTop > 0 && swipe.events[0]?.type === "pointerdown" && swipe.events[0].pointerType === "touch" &&
            !swipe.events.some((e) => e.type === "mousedown" || e.type === "click"),
        { scrollTop, events: swipe.events }, { scrollTop: "> 0", pointerType: "touch" },
    );

    const tap = await surface.run("tc-tap", { moveMs: 60 });
    const clicks = tap.events.filter((e) => e.type === "click");
    recorder.assertCase(
        "TI-02 a tap clicks once",
        clicks.length === 1 && clicks[0].pointerType === "touch" && tap.events.filter((e) => e.type === "mousedown").length === 1,
        tap.events, { clicks: 1, mousedown: 1 },
    );

    const press = await surface.run("tc-tap", { holdMs: 1200, moveMs: 0 });
    recorder.assertCase(
        "TI-03 a long press opens the context menu event",
        press.events.some((e) => e.type === "contextmenu"),
        press.events, { type: "contextmenu" },
    );

    const held = await surface.run("tc-drag", { dy: -100, holdMs: 1200, moveMs: 300 });
    const next = await surface.run("tc-tap", { moveMs: 60 });
    recorder.assertCase(
        "TI-04 holding a draggable element starts no drag, and the page keeps receiving input",
        !held.events.some((e) => e.type === "dragstart") && next.events.some((e) => e.type === "click"),
        { held: held.events, next: next.events }, { dragstart: false, thenClick: true },
    );

    // The browser skips history entries on which the user has done nothing, hence a tap on each.
    for (const step of [1, 2]) {
        await surface.evaluate(`history.pushState({ touchCheck: ${step} }, "")`);
        await surface.run("tc-tap", { moveMs: 60 });
    }
    // The browser navigates only after a long swipe, which is why the popup is this wide.
    const sideways = await surface.run("tc-tap", { startDx: -400 * scale, dx: 800 * scale, moveMs: 200 });
    await sleep(500);
    const historyState = await surface.evaluate("history.state?.touchCheck ?? null");
    recorder.assertCase(
        "TI-05 a sideways swipe does not navigate back",
        historyState === 2, { historyState, events: sideways.events }, { historyState: 2 },
    );

    // Uses the copy the page registered, if any, instead of the one built here.
    await surface.evaluate(`customElements.get("fb-resizable-header") || (0, eval)(${JSON.stringify(readFileSync(SDK_COMPONENTS, "utf8"))}), true`);
    await surface.evaluate(HEADER_SETUP);
    const column = await surface.run("tc-header", { dx: 170 * scale, moveMs: 300 });
    const columns = await surface.evaluate("window.__touchColumns");
    recorder.assertCase(
        "TI-06 a finger reorders the columns of fb-resizable-header",
        columns.reordered?.join() === "b,a" && !column.events.some((e) => e.type === "pointercancel"),
        { columns, events: column.events }, { reordered: ["b", "a"], pointercancel: false },
    );
    const heldColumn = await surface.run("tc-header", { holdMs: 1200, moveMs: 0 });
    const sorted = await surface.evaluate("window.__touchColumns.sorted ?? null");
    recorder.assertCase(
        "TI-07 a long press on a column header does not sort",
        sorted === null && heldColumn.events.some((e) => e.type === "contextmenu"),
        { sorted, events: heldColumn.events }, { sorted: null, type: "contextmenu" },
    );

    await checkDragging(recorder, "TI-POPUP", surface);

    if ((await page.invoke("window.getMode", {}))?.panelMode === true) {
        recorder.addCase("TI-MAIN-01..04 dragging the main window", true, { skipped: "the page runs in a panel" }, {});
    } else {
        mainRestore = {
            bounds: await page.invoke("window.getBounds", {}),
            top: (await page.invoke("window.isAlwaysOnTop", {})).enabled,
        };
        await popup.invokeRaw("window.setAlwaysOnTop", { enabled: false });
        await page.invoke("window.closePopup", { windowId: popupId });
        popupId = undefined;
        await page.invoke("window.setAlwaysOnTop", { enabled: true });
        const main = createSurface(client.Runtime, page, injector);
        await main.evaluate(SETUP);
        await checkDragging(recorder, "TI-MAIN", main);
        await main.evaluate('document.getElementById("touch-check").remove()');
    }
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
    console.error(`${blocked ? "BLOCKED" : "ERROR"}: ${error?.message || error}`);
} finally {
    injector?.stop();
    if (mainRestore) {
        const { x, y, width, height } = mainRestore.bounds;
        await page.invokeRaw("window.setBounds", { x, y, width, height }).catch(() => undefined);
        await page.invokeRaw("window.setAlwaysOnTop", { enabled: mainRestore.top }).catch(() => undefined);
    }
    await closeClient(popupClient);
    if (popupId) await page.invokeRaw("window.closePopup", { windowId: popupId }).catch(() => undefined);
    await closeClient(client);
}

process.exit(report({ recorder, blocked, fatalError, extra: { targetPort: port } }));
