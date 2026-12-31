// Writes enough lines to replace the whole console history, so run it on an isolated instance.
// Text written by other components is left out of the results.
import { isDeepStrictEqual } from "node:util";
import {
    closeClient, connectBridgePage, createBridge, createEventCollector, createRecorder,
    report, requireResponsiveBridge,
} from "./lib/e2e-harness.mjs";

const recorder = createRecorder();
const start = Date.now();
const tag = `console-e2e-${start}`;
const burst = `${tag}-burst-`;
const count = 3000;
const contiguous = (lines) => lines.every((line, i) => Number.isSafeInteger(line.seq) &&
    line.seq > 0 && (i === 0 || line.seq === lines[i - 1].seq + 1));
const received = (events) => events.flatMap(({ payload }) => payload.lines);
const own = (line) => line.text.includes(tag);
const fromBurst = (line) => line.text.startsWith(`[WebView] ${burst}`);
let client, events, fatalError;

try {
    ({ client } = await connectBridgePage());
    const bridge = createBridge(client.Runtime);
    await requireResponsiveBridge(bridge);
    events = await createEventCollector(bridge, ["console:lines"]);
    const { invoke } = bridge;
    const initial = await invoke("console.read");
    recorder.assertCase("CO-01 the first read returns the retained lines in sequence order",
        initial.success && initial.lines.length <= 1000 && contiguous(initial.lines) &&
        (initial.lines.length === 0 || initial.lines.at(-1).seq === initial.lastSeq),
        { length: initial.lines.length, lastSeq: initial.lastSeq }, "at most 1000 lines, the last one numbered lastSeq");

    const writes = [
        await invoke("console.log", { message: `${tag} 中文\n${tag} 第二行` }),
        await invoke("console.warn", { args: [tag, 123] }),
        await invoke("console.error", { message: tag }),
    ];
    await events.waitFor((all) => received(all).filter(own).length >= 4);
    const next = await invoke("console.read", { after: initial.lastSeq });
    const lines = next.lines.filter(own);
    const expected = [`[WebView] ${tag} 中文`, `${tag} 第二行`, `[WebView][WARN] ${tag} 123`, `[WebView][ERROR] ${tag}`];
    recorder.assertCase("CO-02 the three levels, Chinese and multi-line text match between the event and a later read",
        writes.every((write) => write.success) && next.success && contiguous(next.lines) &&
        next.lines[0]?.seq === initial.lastSeq + 1 && isDeepStrictEqual(lines.map((line) => line.text), expected) &&
        lines.every((line) => Number.isSafeInteger(line.timestamp) && line.timestamp >= start && line.timestamp <= Date.now()) &&
        isDeepStrictEqual(received(events.received).filter(own), lines),
        { start, lines, eventLines: received(events.received).filter(own) }, expected);

    const ahead = await invoke("console.read", { after: Number.MAX_SAFE_INTEGER });
    const all = await invoke("console.read");
    recorder.assertCase("CO-03 an after beyond lastSeq reads from the oldest retained line",
        ahead.success && ahead.lines.length > 0 && isDeepStrictEqual(ahead.lines, all.lines.filter((line) => line.seq <= ahead.lastSeq)),
        { first: ahead.lines[0]?.seq, last: ahead.lastSeq }, { first: all.lines[0]?.seq });

    const invalid = await Promise.all([-1, 1.5, "1"].map((after) => invoke("console.read", { after })));
    recorder.assertCase("CO-04 a negative, fractional or string after is refused",
        invalid.every((r) => r.success === false && r.code === "INVALID_PARAMS"),
        invalid.map((r) => r.code), "INVALID_PARAMS");

    // Issued from inside the page: CDP round trips would spread the burst over several seconds.
    const ok = await bridge.evaluateValue(`Promise.all(Array.from({ length: ${count} }, (_, i) =>
        window.fb2k.invoke("console.log", { message: ${JSON.stringify(burst)} + i })
    )).then(results => results.every(r => r.success))`, true, 30000);
    await events.waitFor((items) => received(items).filter(fromBurst).length >= count, { timeoutMs: 10000 });
    const batches = events.received.map((event) => event.payload.lines.length);
    const delivered = received(events.received);
    const written = delivered.filter(fromBurst);
    recorder.assertCase("CO-05 3000 single-line writes arrive complete and in order, at most 200 per event",
        ok && batches.every((size) => size > 0 && size <= 200) && contiguous(delivered) &&
        written.length === count && written.every((line, i) => line.text === `[WebView] ${burst}${i}`),
        { batches, written: written.length }, { count, maxBatch: 200 });

    const retained = await invoke("console.read", { after: next.lastSeq });
    const first = retained.lines[0]?.seq;
    const after = first + 416;
    const suffix = await invoke("console.read", { after });
    const bySeq = new Map(delivered.map((line) => [line.seq, line]));
    recorder.assertCase("CO-06 only the newest 1000 lines are kept, and any retained sequence number can be resumed from",
        retained.success && retained.lines.length === 1000 && first > next.lastSeq + 1 &&
        contiguous(retained.lines) && retained.lines.at(-1).seq === retained.lastSeq &&
        retained.lines.every((line) => isDeepStrictEqual(line, bySeq.get(line.seq))) &&
        suffix.success && suffix.lines[0]?.seq === after + 1 && contiguous(suffix.lines) &&
        isDeepStrictEqual(suffix.lines.filter((line) => line.seq <= retained.lastSeq), retained.lines.slice(417)),
        { first, last: retained.lastSeq, count: retained.lines.length, suffix: suffix.lines.length },
        { count: 1000, after });

    const file = await invoke("log.read", { lines: 10 });
    recorder.assertCase("CO-07 console writes do not reach the component log file",
        file.success && !file.content.includes(tag), { success: file.success, lineCount: file.lineCount },
        "the log file does not contain this run's tag");
} catch (error) {
    fatalError = error;
} finally {
    await events?.stop();
    await closeClient(client);
}

process.exitCode = report({ recorder, fatalError, blocked: Boolean(fatalError?.blocked || (!client && fatalError)) });
