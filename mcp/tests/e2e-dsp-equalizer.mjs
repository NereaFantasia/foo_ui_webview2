/**
 * Covers the built-in equalizer (dsp.getEqualizer, dsp.setEqualizer) and the
 * settings-dialog entry point (dsp.showConfig).
 *
 * The equalizer cases write the live chain. The suite records the equalizer's
 * state and chain position on entry and puts both back at the end; every other
 * entry keeps its own settings because the suite never calls setChain.
 *
 * The dialog cases drive the native settings dialog of the equalizer through
 * window messages: they find the dialog among the top-level windows of the
 * foobar2000 process started from FB2K_LIVE_DIR, click its "Zero all" button
 * (found by control id, since foobar2000 translates the label),
 * and close it with OK or Cancel. Without FB2K_LIVE_DIR those cases are
 * recorded as skipped, so the suite never touches another instance's windows.
 *
 * Usage: node mcp/tests/e2e-dsp-equalizer.mjs
 * Environment: FB2K_CDP_PORT, FB2K_E2E_TIMEOUT_MS, FB2K_LIVE_DIR.
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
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

const invokeTimeoutMs = envInt("FB2K_E2E_TIMEOUT_MS", 20000);
const EQ_GUID = "{82AEF845-DCC3-4DA5-9D80-E9A972B2140D}";
const BANDS = 18;
const FREQUENCIES = [55, 77, 110, 156, 220, 311, 440, 622, 880, 1200, 1800, 2500, 3500, 5000, 7000, 10000, 14000, 20000];
const PATTERN = [6, 5, 4, 3, 2, 1, 0, -1, -2, -3, -4, -5, -6, 20, -20, 0, 3, -3];
const FLAT = Array(BANDS).fill(0);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function refused(response, code, pattern) {
    return response?.success === false && response.code === code && (!pattern || pattern.test(response.error ?? ""));
}

// ---------------------------------------------------------------------------
// Native dialog driver (Win32 messages through PowerShell)
// ---------------------------------------------------------------------------

const DRIVER_CS = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class EqDialogDriver {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    static string Cls(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, 256); return sb.ToString(); }
    // "Zero all" has id 2 inside the embedded settings page. The outer dialog's Cancel button
    // has the same id, so only buttons below the page count.
    static IntPtr FindZeroAll(IntPtr dlg) {
        IntPtr found = IntPtr.Zero;
        EnumChildWindows(dlg, (h, l) => { if (Cls(h) == "Button" && GetDlgCtrlID(h) == 2 && GetParent(h) != dlg) { found = h; return false; } return true; }, IntPtr.Zero);
        return found;
    }
    // First visible dialog of the given processes that holds a "Zero all" button.
    public static IntPtr Find(uint[] pids) {
        IntPtr found = IntPtr.Zero;
        var set = new HashSet<uint>(pids);
        EnumWindows((h, l) => {
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (set.Contains(pid) && IsWindowVisible(h) && Cls(h) == "#32770" && FindZeroAll(h) != IntPtr.Zero) { found = h; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }
    public static bool ClickZeroAll(IntPtr dlg) {
        IntPtr b = FindZeroAll(dlg);
        if (b == IntPtr.Zero) return false;
        SendMessage(b, 0x00F5, IntPtr.Zero, IntPtr.Zero);
        return true;
    }
    public static bool Close(IntPtr dlg, int id) { return PostMessage(dlg, 0x0111, (IntPtr)id, IntPtr.Zero); }
}`;

function runDriver(body) {
    const liveDir = process.env.FB2K_LIVE_DIR;
    const exe = path.resolve(liveDir, "foobar2000.exe").replace(/'/g, "''");
    const script = [
        "$ErrorActionPreference = 'Stop'",
        `Add-Type -TypeDefinition @'\n${DRIVER_CS}\n'@`,
        `$pids = [uint32[]]@(Get-Process foobar2000 -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${exe}' } | ForEach-Object { [uint32]$_.Id })`,
        "if ($pids.Count -eq 0) { 'NOPROC'; exit 0 }",
        body,
    ].join("\n");
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    const run = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
        encoding: "utf8",
        timeout: 30000,
    });
    return (run.stdout ?? "").trim() || (run.stderr ?? "").trim();
}

/** Probes for the equalizer dialog, clicks its "Zero all" button, or closes it with IDOK (1) or IDCANCEL (2). */
function dialogAction(action) {
    const find = "$dlg = [EqDialogDriver]::Find($pids); if ($dlg -eq [IntPtr]::Zero) { 'NODIALOG'; exit 0 }";
    if (action === "probe") return runDriver(`${find}\n'FOUND'`);
    if (action === "zero") return runDriver(`${find}\nif ([EqDialogDriver]::ClickZeroAll($dlg)) { 'CLICKED' } else { 'NOBUTTON' }`);
    const id = action === "ok" ? 1 : 2;
    return runDriver(`${find}\nif ([EqDialogDriver]::Close($dlg, ${id})) { 'CLOSED' } else { 'FAILED' }`);
}

async function waitForDialog(timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const state = dialogAction("probe");
        if (state === "FOUND" || Date.now() >= deadline) return state;
        await sleep(200);
    }
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

async function eqIndex(bridge) {
    const chain = await bridge.invoke("dsp.getChain", {});
    return (chain?.dsps ?? []).findIndex((entry) => entry.guid.toUpperCase() === EQ_GUID);
}

async function runReadCases(bridge, recorder) {
    const state = await bridge.invoke("dsp.getEqualizer", {});
    recorder.assertCase(
        "EQ-01 getEqualizer reports availability, whether the chain holds the equalizer, 18 frequencies from 55 Hz to 20 kHz, and gains only while enabled",
        state?.success === true &&
            typeof state.available === "boolean" &&
            typeof state.enabled === "boolean" &&
            same(state.frequencies, FREQUENCIES) &&
            (state.enabled && state.available ? Array.isArray(state.gains) && state.gains.length === BANDS : state.gains === null),
        state,
        { frequencies: FREQUENCIES, gains: "18 values while enabled, otherwise null" },
    );
    return state;
}

async function runRefusalCases(bridge, recorder) {
    const invoke = (params) => bridge.invoke("dsp.setEqualizer", params);
    const [neither, short, long, high, fraction, offWithGains] = await Promise.all([
        invoke({}),
        invoke({ gains: FLAT.slice(1) }),
        invoke({ gains: [...FLAT, 0] }),
        invoke({ gains: [21, ...FLAT.slice(1)] }),
        invoke({ gains: [0.5, ...FLAT.slice(1)] }),
        invoke({ enabled: false, gains: FLAT }),
    ]);
    recorder.assertCase(
        "EQ-02 setEqualizer refuses an empty call, a gains array without exactly 18 values, a value outside -20..20 or not an integer, and gains together with enabled: false",
        refused(neither, "INVALID_PARAMS", /gains or enabled is required/) &&
            refused(short, "INVALID_PARAMS", /exactly 18/) &&
            refused(long, "INVALID_PARAMS", /exactly 18/) &&
            refused(high, "INVALID_PARAMS", /gains\[0\]/) &&
            refused(fraction, "INVALID_PARAMS", /gains\[0\]/) &&
            refused(offWithGains, "INVALID_PARAMS", /enabled: false/),
        { neither, short, long, high, fraction, offWithGains },
        { code: "INVALID_PARAMS" },
    );

    const [badIndex, badGuid, staleGuid] = await Promise.all([
        bridge.invoke("dsp.showConfig", { index: 9999 }),
        bridge.invoke("dsp.showConfig", { index: 0, guid: "not-a-guid" }),
        bridge.invoke("dsp.showConfig", { index: 0, guid: "{DEADBEEF-0000-4000-8000-000000000000}" }),
    ]);
    const chain = await bridge.invoke("dsp.getChain", {});
    const hasEntry = (chain?.dsps ?? []).length > 0;
    recorder.assertCase(
        "EQ-03 showConfig refuses an index past the chain, a malformed guid, and a guid other than the entry's",
        refused(badIndex, "INVALID_INDEX") &&
            (hasEntry
                ? refused(badGuid, "INVALID_PARAMS", /GUID/) && refused(staleGuid, "STALE_TARGET")
                : refused(badGuid, "INVALID_INDEX") && refused(staleGuid, "INVALID_INDEX")),
        { badIndex, badGuid, staleGuid, chainLength: chain?.dsps?.length },
        { badIndex: "INVALID_INDEX", badGuid: "INVALID_PARAMS", staleGuid: "STALE_TARGET" },
    );
}

async function runWriteCases(bridge, recorder) {
    const set = (params) => bridge.invoke("dsp.setEqualizer", params);

    const off = await set({ enabled: false });
    const gainsWhileOff = await set({ gains: PATTERN });
    const onFlat = await set({ enabled: true });
    const headIndex = await eqIndex(bridge);
    recorder.assertCase(
        "EQ-04 turning off removes the equalizer, gains alone then fail with NOT_FOUND, and turning on without gains inserts it at the head with every band at 0 dB",
        off?.success === true && off.enabled === false && off.gains === null &&
            refused(gainsWhileOff, "NOT_FOUND") &&
            onFlat?.success === true && onFlat.enabled === true && same(onFlat.gains, FLAT) &&
            headIndex === 0,
        { off, gainsWhileOff, onFlat, headIndex },
        { off: { enabled: false, gains: null }, gainsWhileOff: "NOT_FOUND", onFlat: { gains: FLAT }, headIndex: 0 },
    );

    const events = await createEventCollector(bridge, ["audio:dspPresetChanged"], { collectorId: "eq" });
    try {
        const written = await set({ gains: PATTERN });
        const read = await bridge.invoke("dsp.getEqualizer", {});
        const afterWrite = await events.waitFor((list) => list.length > 0, { timeoutMs: 2000 });
        const countAfterWrite = afterWrite.length;
        const repeated = await set({ gains: PATTERN });
        await sleep(600);
        const afterRepeat = await events.waitFor(null);
        recorder.assertCase(
            "EQ-05 gains write through, read back unchanged, and send audio:dspPresetChanged; writing the same gains again sends nothing",
            written?.success === true && same(written.gains, PATTERN) &&
                same(read?.gains, PATTERN) &&
                countAfterWrite >= 1 &&
                repeated?.success === true && afterRepeat.length === countAfterWrite,
            { written: written?.gains, read: read?.gains, countAfterWrite, countAfterRepeat: afterRepeat.length },
            { gains: PATTERN, eventsAfterWrite: ">= 1", eventsAfterRepeat: "unchanged" },
        );
    } finally {
        await events.stop();
    }

    const both = await set({ enabled: true, gains: FLAT });
    recorder.assertCase(
        "EQ-06 enabled: true with gains replaces the gains of an equalizer already in the chain",
        both?.success === true && both.enabled === true && same(both.gains, FLAT) && (await eqIndex(bridge)) === 0,
        both,
        { gains: FLAT },
    );
}

async function runNoDialogCase(bridge, recorder, available, cleanup) {
    const inChain = new Set((await bridge.invoke("dsp.getChain", {}))?.dsps?.map((entry) => entry.guid) ?? []);
    const candidate = (available?.dsps ?? []).find((dsp) => !dsp.hasConfig && !inChain.has(dsp.guid));
    if (!candidate) {
        recorder.addCase("EQ-07 showConfig refuses a DSP without a settings dialog", true, { skipped: "no installed DSP without a dialog" }, {});
        return;
    }
    const added = await bridge.invoke("dsp.addDsp", { guid: candidate.guid });
    cleanup.addedGuid = candidate.guid;
    const result = await bridge.invoke("dsp.showConfig", { index: added.position, guid: candidate.guid });
    await bridge.invoke("dsp.removeDsp", { index: added.position });
    cleanup.addedGuid = null;
    recorder.assertCase(
        "EQ-07 showConfig refuses a DSP without a settings dialog with NOT_SUPPORTED",
        refused(result, "NOT_SUPPORTED"),
        { dsp: candidate.name, result },
        { code: "NOT_SUPPORTED" },
    );
}

async function openEqDialog(bridge) {
    const index = await eqIndex(bridge);
    const pending = bridge.invokeRaw("dsp.showConfig", { index, guid: EQ_GUID }, 120000);
    const state = await waitForDialog();
    return { index, pending, state };
}

async function runDialogCases(bridge, recorder) {
    if (!process.env.FB2K_LIVE_DIR) {
        recorder.addCase("EQ-08..EQ-11 settings dialog cases", true, { skipped: "FB2K_LIVE_DIR is not set" }, {});
        return;
    }
    const set = (params) => bridge.invoke("dsp.setEqualizer", params);

    // Cancel: live writes while open, a second call is BUSY, Cancel restores the gains.
    await set({ enabled: true, gains: PATTERN });
    {
        const { pending, state } = await openEqDialog(bridge);
        const busy = await bridge.invoke("dsp.showConfig", { index: 0 });
        const clicked = dialogAction("zero");
        await sleep(300);
        const whileOpen = await bridge.invoke("dsp.getEqualizer", {});
        const closed = dialogAction("cancel");
        const outcome = await pending;
        const after = await bridge.invoke("dsp.getEqualizer", {});
        recorder.assertCase(
            "EQ-08 while the dialog is open the bridge keeps answering, a second showConfig is BUSY, and a dialog change is written at once; Cancel restores the earlier gains and reports changed: false",
            state === "FOUND" && refused(busy, "BUSY") && clicked === "CLICKED" &&
                same(whileOpen?.gains, FLAT) && closed === "CLOSED" &&
                outcome?.kind === "result" && outcome.value?.success === true &&
                outcome.value.changed === false && outcome.value.targetGone === false &&
                same(after?.gains, PATTERN),
            { state, busy, clicked, whileOpen: whileOpen?.gains, closed, outcome, after: after?.gains },
            { whileOpen: FLAT, outcome: { changed: false, targetGone: false }, after: PATTERN },
        );
    }

    // OK: the change stays and the result reports it.
    await set({ enabled: true, gains: PATTERN });
    {
        const { pending, state } = await openEqDialog(bridge);
        const clicked = dialogAction("zero");
        await sleep(300);
        const closed = dialogAction("ok");
        const outcome = await pending;
        const after = await bridge.invoke("dsp.getEqualizer", {});
        recorder.assertCase(
            "EQ-09 OK keeps the change made in the dialog and reports changed: true",
            state === "FOUND" && clicked === "CLICKED" && closed === "CLOSED" &&
                outcome?.value?.success === true && outcome.value.changed === true && outcome.value.targetGone === false &&
                same(after?.gains, FLAT),
            { state, clicked, closed, outcome, after: after?.gains },
            { outcome: { changed: true, targetGone: false }, after: FLAT },
        );
    }

    // Closed without changes.
    {
        const { pending, state } = await openEqDialog(bridge);
        const closed = dialogAction("ok");
        const outcome = await pending;
        recorder.assertCase(
            "EQ-10 closing the dialog without a change reports changed: false",
            state === "FOUND" && closed === "CLOSED" && outcome?.value?.success === true &&
                outcome.value.changed === false && outcome.value.targetGone === false,
            { state, closed, outcome },
            { changed: false, targetGone: false },
        );
    }

    // The entry leaves the chain while its dialog is open.
    await set({ enabled: true, gains: PATTERN });
    {
        const { pending, state } = await openEqDialog(bridge);
        const removed = await set({ enabled: false });
        const clicked = dialogAction("zero");
        await sleep(300);
        const closed = dialogAction("cancel");
        const outcome = await pending;
        const after = await bridge.invoke("dsp.getEqualizer", {});
        recorder.assertCase(
            "EQ-11 when the entry leaves the chain while its dialog is open, later dialog changes are discarded and the result reports targetGone: true",
            state === "FOUND" && removed?.enabled === false && clicked === "CLICKED" && closed === "CLOSED" &&
                outcome?.value?.success === true && outcome.value.targetGone === true &&
                after?.enabled === false && (await eqIndex(bridge)) === -1,
            { state, removed: removed?.enabled, clicked, closed, outcome, after },
            { targetGone: true, after: { enabled: false } },
        );
    }
}

// ---------------------------------------------------------------------------

const recorder = createRecorder();
let client;
let bridge;
let blocked = false;
let fatalError;
let entry;
const cleanup = { addedGuid: null };

try {
    const connection = await connectBridgePage();
    client = connection.client;
    console.log(`Target: ${connection.page.title} ${connection.page.url}`);
    bridge = createBridge(client.Runtime, { invokeTimeoutMs });
    await requireResponsiveBridge(bridge, { probeId: "dsp-equalizer" });

    const state = await runReadCases(bridge, recorder);
    entry = { enabled: state.enabled, gains: state.gains, index: await eqIndex(bridge) };
    if (!state.available) {
        const error = new Error("the built-in equalizer is not available on this instance");
        error.blocked = true;
        throw error;
    }
    const available = await bridge.invoke("dsp.getAvailable", {});

    await runRefusalCases(bridge, recorder);
    await runWriteCases(bridge, recorder);
    await runNoDialogCase(bridge, recorder, available, cleanup);
    await runDialogCases(bridge, recorder);
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
    console.error(`${blocked ? "BLOCKED" : "ERROR"}: ${error?.message || error}`);
} finally {
    if (bridge) {
        const quiet = (method, params) => bridge.invokeRaw(method, params).catch(() => undefined);
        if (process.env.FB2K_LIVE_DIR && dialogAction("probe") === "FOUND") dialogAction("cancel");
        if (cleanup.addedGuid) {
            const chain = await bridge.invoke("dsp.getChain", {}).catch(() => undefined);
            const index = (chain?.dsps ?? []).findIndex((dsp) => dsp.guid === cleanup.addedGuid);
            if (index >= 0) await quiet("dsp.removeDsp", { index });
        }
        if (entry && entry.index >= 0) {
            await quiet("dsp.setEqualizer", { enabled: true, gains: entry.gains ?? FLAT });
            const now = await eqIndex(bridge).catch(() => -1);
            if (now >= 0 && now !== entry.index) await quiet("dsp.moveDsp", { from: now, to: entry.index });
        } else if (entry) {
            await quiet("dsp.setEqualizer", { enabled: false });
        }
    }
    await closeClient(client);
}

process.exit(
    report({
        recorder,
        blocked,
        fatalError,
        extra: { targetPort: resolvePort(), invokeTimeoutMs, entryState: entry },
    }),
);
