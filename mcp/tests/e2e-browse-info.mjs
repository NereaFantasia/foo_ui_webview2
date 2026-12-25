/**
 * metadata.setBrowseInfo on URLs served by a local HTTP server that counts the requests it gets,
 * and the queue paths that do or do not make foobar2000 open a URL.
 *
 * - Fields reach title formatting without the URL being requested.
 * - A path with `|subsong:0` is queued without a request; a plain path is opened.
 * - Host track rows carry the file's own information only.
 * - Once the file is opened, its own tags win and browse info fills the fields they lack.
 * - Setting a track again replaces all of its fields; an invalid field name changes nothing.
 *
 * Usage: node mcp/tests/e2e-browse-info.mjs
 * Environment: FB2K_CDP_PORT, FB2K_E2E_TIMEOUT_MS.
 */
import http from "node:http";

import { closeClient, connectBridgePage, createBridge, createRecorder, envInt, report } from "./lib/e2e-harness.mjs";

const recorder = createRecorder();
const runId = `browse-info-${Date.now()}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let client, bridge, server, fatalError;
let port = 0;

/** One second of 16-bit mono silence, with a RIFF INFO title when `title` is given. */
function wav(title) {
    const rate = 8000;
    const data = Buffer.alloc(rate * 2);
    const chunk = (id, body) => {
        const padded = body.length % 2 ? Buffer.concat([body, Buffer.alloc(1)]) : body;
        const head = Buffer.alloc(8);
        head.write(id, 0, "ascii");
        head.writeUInt32LE(body.length, 4);
        return Buffer.concat([head, padded]);
    };
    const fmt = Buffer.alloc(16);
    fmt.writeUInt16LE(1, 0); fmt.writeUInt16LE(1, 2); fmt.writeUInt32LE(rate, 4);
    fmt.writeUInt32LE(rate * 2, 8); fmt.writeUInt16LE(2, 12); fmt.writeUInt16LE(16, 14);
    const parts = [Buffer.from("WAVE", "ascii"), chunk("fmt ", fmt)];
    if (title) {
        const info = Buffer.concat([Buffer.from("INFO", "ascii"), chunk("INAM", Buffer.from(`${title}\0`, "ascii"))]);
        parts.push(chunk("LIST", info));
    }
    parts.push(chunk("data", data));
    const body = Buffer.concat(parts);
    const head = Buffer.alloc(8);
    head.write("RIFF", 0, "ascii");
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body]);
}

const files = new Map([["/plain.wav", wav(null)], ["/tagged.wav", wav("File title")]]);
const hits = new Map();
const url = (name) => `http://127.0.0.1:${port}/${runId}/${name}.wav`;
const requests = (name) => hits.get(`/${name}.wav`) ?? 0;

try {
    server = http.createServer((req, res) => {
        const name = `/${req.url.split("?")[0].split("/").pop()}`;
        hits.set(name, (hits.get(name) ?? 0) + 1);
        const body = files.get(name.startsWith("/tagged") ? "/tagged.wav" : "/plain.wav");
        const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
        const start = range ? Number(range[1]) : 0;
        const end = range && range[2] ? Number(range[2]) : body.length - 1;
        const headers = { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Content-Length": end - start + 1 };
        if (range) headers["Content-Range"] = `bytes ${start}-${end}/${body.length}`;
        res.writeHead(range ? 206 : 200, headers);
        res.end(req.method === "HEAD" ? undefined : body.subarray(start, end + 1));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = server.address().port;

    ({ client } = await connectBridgePage());
    bridge = createBridge(client.Runtime, { invokeTimeoutMs: envInt("FB2K_E2E_TIMEOUT_MS", 10000) });
    const format = async (name) => (await bridge.invoke("titleformat.eval", {
        path: url(name), pattern: "%title%|%artist%|%length_seconds%",
    })).result;

    const set = await bridge.invoke("metadata.setBrowseInfo", {
        tracks: [{ path: url("plain-a"), fields: { title: "Browse title", ARTIST: "Browse artist", empty: "" }, duration: 215 }],
    });
    const shown = await format("plain-a");
    recorder.assertCase("BI-01 fields reach title formatting without a request",
        set.success && shown === "Browse title|Browse artist|215" && requests("plain-a") === 0,
        { set, shown, requests: requests("plain-a") }, { shown: "Browse title|Browse artist|215", requests: 0 });

    const before = await bridge.invoke("queue.get", {});
    await bridge.invoke("queue.insertNext", { paths: [`${url("plain-a")}|subsong:0`], position: before.count });
    await sleep(3000);
    const queued = await bridge.invoke("queue.get", {});
    const row = queued.items?.find((item) => String(item.path).includes(`/${runId}/plain-a.wav`));
    recorder.assertCase("BI-02 a |subsong:0 path is queued unopened, and the host row has no browse fields",
        Boolean(row) && row.title === "" && requests("plain-a") === 0,
        { row, requests: requests("plain-a") }, { title: "", requests: 0 });

    await bridge.invoke("metadata.setBrowseInfo", {
        tracks: [{ path: url("tagged-b"), fields: { title: "Browse title", artist: "Browse artist" }, duration: 215 }],
    });
    await bridge.invoke("queue.insertNext", { paths: [url("tagged-b")], position: queued.count });
    await sleep(3000);
    const opened = await format("tagged-b");
    recorder.assertCase("BI-03 a plain path is opened; the file's tags win and browse info fills the rest",
        requests("tagged-b") > 0 && opened === "File title|Browse artist|1",
        { opened, requests: requests("tagged-b") }, { opened: "File title|Browse artist|1", opened_requests: ">0" });

    await bridge.invoke("metadata.setBrowseInfo", { tracks: [{ path: url("plain-a"), fields: { title: "Second" } }] });
    const replaced = await format("plain-a");
    recorder.assertCase("BI-04 setting a track again replaces all of its fields",
        replaced === "Second|?|?", replaced, "Second|?|?");

    const invalid = await bridge.invoke("metadata.setBrowseInfo", {
        tracks: [{ path: url("plain-a"), fields: { title: "Changed" } }, { path: url("plain-c"), fields: { "a%b": "x" } }],
    });
    const unchanged = await format("plain-a");
    recorder.assertCase("BI-05 an invalid field name fails the call before any track changes",
        invalid.success === false && invalid.code === "INVALID_PARAMS" &&
        invalid.details?.param === "tracks[1].fields" && unchanged.startsWith("Second|"),
        { invalid, unchanged }, { code: "INVALID_PARAMS", param: "tracks[1].fields", title: "Second" });
} catch (error) {
    fatalError = error;
} finally {
    try {
        if (bridge) {
            const queue = await bridge.invoke("queue.get", {});
            const mine = (queue.items ?? []).filter((item) => String(item.path).includes(`/${runId}/`)).map((item) => item.queueIndex);
            if (mine.length) await bridge.invoke("queue.remove", { indices: mine });
        }
    } catch (error) {
        fatalError ??= error;
    }
    await closeClient(client);
    server?.close();
}
process.exit(report({ recorder, fatalError, extra: { runId, port } }));
