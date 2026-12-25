/**
 * Checks which window.* calls a DUI/CUI panel and the popup it opened may make.
 *
 * A popup has a top-level window of its own, so its page can move, size and pin itself even
 * though foobar2000 runs without the standalone main window. The panel has none: its calls are
 * refused unless `windowId` names the popup.
 *
 * Needs an instance whose page runs in a Default UI or Columns UI panel. On the standalone main
 * window the suite records one skipped case. window.startDrag and window.startResize are left
 * out, because they run a modal loop until the mouse button is released.
 *
 * Usage: node mcp/tests/e2e-panel-popup.mjs
 * Environment: FB2K_CDP_PORT, FB2K_E2E_TIMEOUT_MS.
 */
import CDP from "chrome-remote-interface";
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

const invokeTimeoutMs = envInt("FB2K_E2E_TIMEOUT_MS", 8000);
const POPUP_READY_MS = 20000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const refusedAsPanel = (raw) => raw?.value?.success === false && raw.value.code === "PANEL_MODE_UNSUPPORTED";

/** Attaches to the popup's page, found as the first page target that did not exist before. */
async function attachPopup(port, knownIds, popupId) {
    const deadline = Date.now() + POPUP_READY_MS;
    let client;
    while (Date.now() < deadline) {
        if (!client) {
            const page = (await CDP.List({ port })).find((t) => t.type === "page" && !knownIds.has(t.id));
            if (page) client = await CDP({ port, target: page });
        }
        if (client) {
            const bridge = createBridge(client.Runtime, { invokeTimeoutMs });
            // The page may still be replacing its document; a failed probe is retried.
            const id = await bridge.invokeRaw("window.getCurrentWindowId", {}).catch(() => undefined);
            if (id?.value?.windowId === popupId) return { client, bridge };
        }
        await sleep(100);
    }
    await closeClient(client);
    throw new Error(`Popup page did not become ready: ${popupId}`);
}

const recorder = createRecorder();
const port = resolvePort();
let client;
let popup;
let popupId;
let panel;
let blocked = false;
let fatalError;

try {
    ({ client } = await connectBridgePage({ port }));
    panel = createBridge(client.Runtime, { invokeTimeoutMs });
    await requireResponsiveBridge(panel, { probeId: "panel-popup" });

    const mode = await panel.invoke("window.getMode", {});
    if (mode?.panelMode !== true) {
        recorder.addCase("PP-01..PP-04 popups opened by a panel", true, { skipped: "the page does not run in a panel" }, {});
    } else {
        const refusals = {
            "window.setAlwaysOnTop": await panel.invokeRaw("window.setAlwaysOnTop", { enabled: false }),
            "window.setSize": await panel.invokeRaw("window.setSize", { width: 400, height: 300 }),
            "window.setMinSize": await panel.invokeRaw("window.setMinSize", { width: 200, height: 150 }),
            "window.setFullscreen": await panel.invokeRaw("window.setFullscreen", { enabled: false }),
        };
        recorder.assertCase(
            "PP-01 calls that act on the calling window are refused from the panel itself",
            Object.values(refusals).every(refusedAsPanel),
            Object.fromEntries(Object.entries(refusals).map(([name, raw]) => [name, raw?.value ?? raw])),
            { each: { success: false, code: "PANEL_MODE_UNSUPPORTED" } },
        );

        const knownIds = new Set((await CDP.List({ port })).map((target) => target.id));
        const created = await panel.invoke("window.createPopup", {
            title: "Panel popup check",
            width: 420,
            height: 320,
            behavior: { noActivate: true },
        });
        popupId = created?.windowId;
        popup = await attachPopup(port, knownIds, popupId);
        const own = popup.bridge;

        const popupMode = await own.invoke("window.getMode", {});
        const pinned = await own.invokeRaw("window.setAlwaysOnTop", { enabled: true });
        const pinnedState = await own.invoke("window.isAlwaysOnTop", {});
        const unpinned = await own.invokeRaw("window.toggleAlwaysOnTop", {});
        recorder.assertCase(
            "PP-02 a popup opened by the panel is not in panel mode and can pin itself above other windows",
            popupMode?.panelMode === false &&
                pinned?.value?.success === true && pinnedState?.enabled === true &&
                unpinned?.value?.success === true && unpinned.value.enabled === false,
            { popupMode, pinned: pinned?.value, pinnedState, unpinned: unpinned?.value },
            { panelMode: false, pinned: true, unpinned: false },
        );

        const before = await own.invoke("window.getBounds", {});
        const moved = await own.invokeRaw("window.setPosition", { x: before.x + 40, y: before.y + 30 });
        const sized = await own.invokeRaw("window.setSize", { width: 500, height: 380 });
        const after = await own.invoke("window.getBounds", {});
        const titled = await own.invokeRaw("window.setTitle", { title: "Panel popup check 2" });
        recorder.assertCase(
            "PP-03 the popup moves, resizes and renames itself",
            moved?.value?.success === true && sized?.value?.success === true && titled?.value?.success === true &&
                after.x === before.x + 40 && after.y === before.y + 30 && after.width === 500 && after.height === 380,
            { before, moved: moved?.value, sized: sized?.value, titled: titled?.value, after },
            { x: before.x + 40, y: before.y + 30, width: 500, height: 380 },
        );

        const minSize = await panel.invokeRaw("window.setMinSize", { width: 300, height: 200, windowId: popupId });
        const minRead = await panel.invoke("window.getMinSize", { windowId: popupId });
        const ratio = await panel.invokeRaw("window.setAspectRatio", { ratio: 1.5, windowId: popupId });
        const resizable = await panel.invokeRaw("window.setResizable", { resizable: false, windowId: popupId });
        const resizableRead = await panel.invoke("window.isResizable", { windowId: popupId });
        recorder.assertCase(
            "PP-04 the panel sets size limits, aspect ratio and resizability of the popup it names with windowId",
            minSize?.value?.success === true && Math.abs(minRead?.width - 300) <= 1 && Math.abs(minRead?.height - 200) <= 1 &&
                ratio?.value?.success === true && resizable?.value?.success === true && resizableRead?.resizable === false,
            { minSize: minSize?.value, minRead, ratio: ratio?.value, resizable: resizable?.value, resizableRead },
            { minSize: { width: 300, height: 200 }, resizable: false },
        );
    }
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
    console.error(`${blocked ? "BLOCKED" : "ERROR"}: ${error?.message || error}`);
} finally {
    await closeClient(popup?.client);
    if (popupId) await panel.invokeRaw("window.closePopup", { windowId: popupId }).catch(() => undefined);
    await closeClient(client);
}

process.exit(report({ recorder, blocked, fatalError, extra: { targetPort: port } }));
