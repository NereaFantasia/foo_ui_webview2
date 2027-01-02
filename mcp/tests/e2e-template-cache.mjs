/**
 * Checks that a page loads its own files after the template or its files changed.
 *
 * Every template is served from the same virtual host without a Cache-Control header, so the
 * browser may keep a script, style or image for a time that grows with the age of the file.
 * The suite writes two templates with files at the same paths and a modification time far in
 * the past, then checks where each file came from after webview.setTemplate in both
 * directions, and after window.reload with the files replaced in place. It also checks which
 * window state each page change clears: the hidden cursor always, the size limits only when the
 * template changes.
 *
 * It writes to the templates folder reported by the host, so it must run on the computer that
 * runs foobar2000. It is skipped when the main window does not show the active template, for
 * example while it shows a development server page, which setTemplate leaves in place.
 *
 * Usage: node mcp/tests/e2e-template-cache.mjs
 */

import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
    closeClient,
    connectBridgePage,
    createBridge,
    createRecorder,
    report,
    requireResponsiveBridge,
} from "./lib/e2e-harness.mjs";

const LOAD_BUDGET_MS = 10000;
const OLD_FILE_TIME = new Date("2020-01-01T00:00:00Z");
const TEMPLATES = ["e2e-cache-a", "e2e-cache-b"];
const SOURCES = ["html", "script", "style", "image", "chunk"];

const PAGE = (id, width) => ({
    "index.html": `<!doctype html><meta charset="utf-8"><title>${id}</title>
<link rel="stylesheet" href="style.css"><img id="image" src="image.svg">
<script>window.__e2eLoaded = { html: "${id}" };</script><script src="app.js"></script>
<script type="module">
if (document.readyState !== "complete") await new Promise((r) => addEventListener("load", r));
const loaded = window.__e2eLoaded;
loaded.style = getComputedStyle(document.documentElement).getPropertyValue("--id").trim();
loaded.image = document.getElementById("image").naturalWidth;
loaded.chunk = (await import("./chunk.js")).id;
loaded.done = true;
</script>`,
    "app.js": `window.__e2eLoaded.script = "${id}";`,
    "chunk.js": `export const id = "${id}";`,
    "style.css": `:root { --id: ${id}; }`,
    "image.svg": `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}"/>`,
});

function writeTemplate(root, name, id, width) {
    const directory = join(root, name);
    mkdirSync(directory, { recursive: true });
    for (const [file, content] of Object.entries(PAGE(id, width))) {
        const path = join(directory, file);
        writeFileSync(path, content);
        utimesSync(path, OLD_FILE_TIME, OLD_FILE_TIME);
    }
}

const recorder = createRecorder();
let client;
let blocked = false;
let fatalError;
let original;
let templatesDirectory;

try {
    ({ client } = await connectBridgePage());
    const bridge = createBridge(client.Runtime);
    await requireResponsiveBridge(bridge);
    const { invoke, invokeRaw, evaluateValue } = bridge;

    /** Marks the current document, runs the action and returns what the next one loaded. */
    const loadedAfter = async (method, params) => {
        await evaluateValue("window.__e2ePrevious = true", false, 2000);
        await invokeRaw(method, params);
        const deadline = Date.now() + LOAD_BUDGET_MS;
        let loaded = null;
        while (Date.now() < deadline) {
            // The execution context is replaced during the navigation, so an evaluate may fail
            loaded = await evaluateValue(
                "window.__e2ePrevious ? null : window.__e2eLoaded ?? null", false, 2000,
            ).catch(() => null);
            if (loaded?.done) break;
            await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return loaded;
    };
    const check = (name, loaded, id, width) => {
        const expected = { html: id, script: id, style: id, image: width, chunk: id };
        recorder.assertCase(name, SOURCES.every((key) => loaded?.[key] === expected[key]), loaded, expected);
    };

    const source = await invoke("webview.getSource", {});
    if (source.source !== "activeTemplate") {
        recorder.assertCase(
            "TC-01 skipped: the page does not come from the active template",
            true,
            { source: source.source },
            { skipped: true, reason: "setTemplate would not replace this page" },
        );
    } else {
        templatesDirectory = source.templatesDirectory;
        original = source.activeTemplateName;
        const [a, b] = TEMPLATES;
        writeTemplate(templatesDirectory, a, "a", 3);
        writeTemplate(templatesDirectory, b, "b", 5);

        check("TC-01 the first template loads its own files",
            await loadedAfter("webview.setTemplate", { name: a }), "a", 3);
        check("TC-02 switching templates loads the files of the new template",
            await loadedAfter("webview.setTemplate", { name: b }), "b", 5);
        check("TC-03 switching back loads the files of the first template",
            await loadedAfter("webview.setTemplate", { name: a }), "a", 3);

        const windowState = async () => {
            const min = await invoke("window.getMinSize", {});
            const max = await invoke("window.getMaxSize", {});
            return {
                min: [min.width, min.height],
                max: [max.width, max.height],
                resizable: (await invoke("window.isResizable", {})).resizable,
                cursorHidden: (await invoke("cursor.isHidden", {})).hidden,
            };
        };
        const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);
        const defaults = await windowState();
        await invoke("window.setMinSize", { width: 480, height: 360 });
        await invoke("window.setMaxSize", { width: 3000, height: 2000 });
        await invoke("window.setResizable", { resizable: false });
        await invoke("cursor.setHidden", { hidden: true });
        const limited = await windowState();
        recorder.assertCase("TC-05 the page changes the window state",
            limited.cursorHidden && !limited.resizable && !same(limited.min, defaults.min), limited, defaults);
        await loadedAfter("window.reload", {});
        const reloaded = await windowState();
        recorder.assertCase("TC-06 a reload shows the cursor and keeps the size limits",
            same(reloaded, { ...limited, cursorHidden: false }), reloaded, limited);
        await invoke("cursor.setHidden", { hidden: true });
        await loadedAfter("webview.setTemplate", { name: b });
        const switched = await windowState();
        recorder.assertCase("TC-07 another template starts with the default window state",
            same(switched, defaults), switched, defaults);
        await loadedAfter("webview.setTemplate", { name: a });

        writeTemplate(templatesDirectory, a, "updated", 7);
        check("TC-04 window.reload loads files replaced in place",
            await loadedAfter("window.reload", {}), "updated", 7);
    }
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
    console.error(`${blocked ? "BLOCKED" : "ERROR"}: ${error?.message || error}`);
} finally {
    if (original && client) {
        await createBridge(client.Runtime).invokeRaw("webview.setTemplate", { name: original }).catch(() => undefined);
    }
    await closeClient(client);
    if (templatesDirectory) {
        for (const name of TEMPLATES) rmSync(join(templatesDirectory, name), { recursive: true, force: true });
    }
}

process.exit(report({ recorder, blocked, fatalError }));
