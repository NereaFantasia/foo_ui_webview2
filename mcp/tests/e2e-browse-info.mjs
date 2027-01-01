/**
 * metadata.setBrowseInfo on URLs served by a local HTTP server that counts the requests it gets,
 * and the queue paths that do or do not make foobar2000 open a URL.
 *
 * - Fields reach title formatting without the URL being requested.
 * - A path with `|subsong:0` is queued without a request; a plain path is opened.
 * - Host track rows of the queue and of playlists carry the fields too; metadata.readByPath does not.
 * - Once the file is opened, its own tags win and browse info fills the fields they lack.
 * - `artworkUrl` answers every way to read the front cover without the stream being opened. With
 *   local network access off in Advanced Settings the local server must not be asked for it.
 * - A new picture behind the same `artworkUrl` is not answered with 304, and a slow picture server
 *   does not hold up local covers.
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
let client, bridge, server, list, fatalError;
let port = 0;
let slowReleased = false;
const slowWaiting = [];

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

const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const files = new Map([["/plain.wav", wav(null)], ["/tagged.wav", wav("File title")], ["/cover.png", PNG],
    ["/page.png", Buffer.from("<!doctype html><title>Sign in</title>")]]);
const hits = new Map();
const url = (name) => `http://127.0.0.1:${port}/${runId}/${name}.wav`;
const requests = (name) => hits.get(`/${name}.wav`) ?? 0;
const picture = (name) => `http://127.0.0.1:${port}/${runId}/${name}.png`;
const pictureRequests = (name) => hits.get(`/${name}.png`) ?? 0;

try {
    server = http.createServer((req, res) => {
        const name = `/${req.url.split("?")[0].split("/").pop()}`;
        hits.set(name, (hits.get(name) ?? 0) + 1);
        if (name === "/slow.png" && !slowReleased) {
            slowWaiting.push(() => { res.writeHead(200, { "Content-Type": "image/png" }); res.end(PNG); });
            return;
        }
        const body = files.get(name) ?? files.get(name.startsWith("/tagged") ? "/tagged.wav" : "/plain.wav");
        const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
        const start = range ? Number(range[1]) : 0;
        const end = range && range[2] ? Number(range[2]) : body.length - 1;
        const headers = { "Content-Type": name.endsWith(".png") ? "image/png" : "audio/wav", "Accept-Ranges": "bytes", "Content-Length": end - start + 1 };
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

    const known = await bridge.invoke("titleformat.evalBatch", {
        paths: [url("plain-a"), url("plain-unknown")], pattern: "%title%",
    });
    recorder.assertCase("BI-01b infoAvailable is true for a URL with browse info and false for an unknown one",
        known.success && known.results?.[0]?.infoAvailable === true && known.results?.[1]?.infoAvailable === false &&
        requests("plain-a") === 0 && requests("plain-unknown") === 0,
        known, { infoAvailable: [true, false], requests: 0 });

    const before = await bridge.invoke("queue.get", {});
    await bridge.invoke("queue.insertNext", { paths: [`${url("plain-a")}|subsong:0`], position: before.count });
    await sleep(3000);
    const queued = await bridge.invoke("queue.get", {});
    const row = queued.items?.find((item) => String(item.path).includes(`/${runId}/plain-a.wav`));
    recorder.assertCase("BI-02 a |subsong:0 path is queued unopened, and the host row has the browse fields",
        row?.title === "Browse title" && row.artist === "Browse artist" && row.artists.length === 1 &&
        row.duration === 215 && requests("plain-a") === 0,
        { row, requests: requests("plain-a") },
        { title: "Browse title", artist: "Browse artist", duration: 215, requests: 0 });

    await bridge.invoke("metadata.setBrowseInfo", {
        tracks: [{ path: url("tagged-b"), fields: { title: "Browse title", artist: "Browse artist" }, duration: 215 }],
    });
    await bridge.invoke("queue.insertNext", { paths: [url("tagged-b")], position: queued.count });
    await sleep(3000);
    const opened = await format("tagged-b");
    const openedRow = (await bridge.invoke("queue.get", {})).items
        ?.find((item) => String(item.path).includes(`/${runId}/tagged-b.wav`));
    recorder.assertCase("BI-03 a plain path is opened; the file's tags win and browse info fills the rest",
        requests("tagged-b") > 0 && opened === "File title|Browse artist|1" &&
        openedRow?.title === "File title" && openedRow.artist === "Browse artist" && openedRow.duration === 1,
        { opened, openedRow, requests: requests("tagged-b") },
        { opened: "File title|Browse artist|1", row: "the same three values", opened_requests: ">0" });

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

    list = await bridge.invoke("playlist.create", { name: runId });
    await bridge.invoke("metadata.setBrowseInfo", { tracks: [
        { path: url("plain-d"), fields: { title: "Fourth", artist: "Someone" }, duration: 100, artworkUrl: picture("cover") },
        { path: url("plain-e"), fields: { title: "Fifth" }, artworkUrl: picture("page") },
        { path: url("plain-f"), fields: { title: "Sixth" } },
    ] });
    await bridge.invoke("playlist.insertTracks", {
        playlistGuid: list.guid, handles: [`${url("plain-d")}|subsong:0`, `${url("plain-e")}|subsong:0`],
    });
    const full = (await bridge.invoke("playlist.getTracks", { playlistGuid: list.guid })).tracks;
    const projected = (await bridge.invoke("playlist.getTracks", { playlistGuid: list.guid, fields: ["title", "duration"] })).tracks;
    const rowRequests = requests("plain-d");
    // Opens the stream, unlike the rows above.
    const read = await bridge.invoke("metadata.readByPath", { path: url("plain-f") });
    recorder.assertCase("BI-06 playlist rows have the browse fields, metadata.readByPath does not",
        full?.[0]?.title === "Fourth" && full[0].artist === "Someone" && full[0].duration === 100 &&
        projected?.[0]?.title === "Fourth" && projected[0].duration === 100 &&
        read.success && !JSON.stringify(read).includes("Sixth") && rowRequests === 0,
        { full: full?.[0], projected: projected?.[0], read, requests: rowRequests }, { title: "Fourth", artist: "Someone", duration: 100, requests: 0 });

    // "Allow HTTP access to local network"; a page can read it but not write it.
    const setting = await bridge.invoke("config.getAdvancedConfigValue", { guid: "{A1B2C3D6-E5F6-7890-1234-56789ABCDEF2}" });
    const reachable = setting.value === true;
    const byPath = await bridge.invoke("artwork.getByPath", { path: `${url("plain-d")}|subsong:0` });
    const forTrack = await bridge.invoke("artwork.getForTrack", { path: url("plain-d") });
    const batch = await bridge.invoke("artwork.getBatch", { paths: [url("plain-d")] });
    const byRow = await bridge.invoke("artwork.getByPlaylistItem", { playlistGuid: list.guid, index: 0 });
    const image = (await client.Runtime.evaluate({
        expression: `new Promise((done) => { const image = new Image();
            image.onload = () => done(image.naturalWidth); image.onerror = () => done(0);
            image.src = ${JSON.stringify((await bridge.invoke("artwork.getFb2kUrlByPath", { path: url("plain-d") })).dataUrl)}; })`,
        awaitPromise: true, returnByValue: true,
    })).result.value;
    const answers = [byPath.available, forTrack.available, batch.artworks?.[0]?.available, byRow.available, image > 0];
    const back = await bridge.invoke("artwork.getForTrack", { path: url("plain-d"), type: "back" });
    // Without a reachable cover the extractor opens the stream, as it does for any URL.
    recorder.assertCase(`BI-07 artworkUrl is the front cover (local network access ${reachable ? "on" : "off"})`,
        answers.every((answer) => answer === reachable) && back.available === false &&
        (reachable ? pictureRequests("cover") > 0 && requests("plain-d") === 0 && forTrack.size === PNG.length
            : pictureRequests("cover") === 0),
        { answers, back: back.available, size: forTrack.size, picture: pictureRequests("cover"), stream: requests("plain-d") },
        reachable ? { answers: "all true", size: PNG.length, stream: 0 } : { answers: "all false", picture: 0 });

    if (reachable) {
        // The page fetches the cover itself, so the browser cache stays out of the way.
        const fetchCover = async (headers = {}) => (await client.Runtime.evaluate({
            expression: `(async () => {
                const response = await fetch(${JSON.stringify((await bridge.invoke("artwork.getFb2kUrlByPath", { path: url("plain-g") })).dataUrl)},
                    { cache: "no-store", headers: ${JSON.stringify(headers)} });
                return { status: response.status, etag: response.headers.get("ETag"), size: (await response.arrayBuffer()).byteLength };
            })()`,
            awaitPromise: true, returnByValue: true,
        })).result.value;
        files.set("/station.png", PNG);
        await bridge.invoke("metadata.setBrowseInfo", {
            tracks: [{ path: url("plain-g"), fields: { title: "Station" }, artworkUrl: picture("station") }],
        });
        const first = await fetchCover();
        const same = await fetchCover({ "If-None-Match": first.etag });
        files.set("/station.png", Buffer.concat([PNG, Buffer.from("changed")]));
        const changed = await fetchCover({ "If-None-Match": first.etag });
        recorder.assertCase("BI-10 a new picture behind the same artworkUrl is served instead of 304",
            first.status === 200 && first.size === PNG.length && same.status === 304 &&
            changed.status === 200 && changed.size === PNG.length + 7 && changed.etag !== first.etag,
            { first, same, changed }, { status: [200, 304, 200] });

        const local = await bridge.invoke("library.query", { query: "ALL", limit: 1 });
        const localPath = local.tracks?.[0]?.absolutePath;
        await bridge.invoke("metadata.setBrowseInfo", {
            tracks: [{ path: url("plain-h"), fields: { title: "Slow" }, artworkUrl: picture("slow") }],
        });
        const upper = url("plain-h").replace("http://", "HTTP://");
        const pending = [
            bridge.invoke("artwork.getByPath", { path: url("plain-h") }),
            bridge.invoke("artwork.getByPath", { path: upper }),
        ];
        for (let i = 0; i < 100 && !slowWaiting.length; ++i) await sleep(20);
        const started = Date.now();
        const localCover = localPath ? await bridge.invoke("artwork.getByPath", { path: localPath }) : null;
        const waited = Date.now() - started;
        const held = slowWaiting.length;
        slowReleased = true;
        for (const release of slowWaiting) release();
        await Promise.all(pending);
        recorder.assertCase("BI-11 a slow picture server does not hold up the cover of a local file",
            held > 0 && localCover?.success === true && waited < 2000,
            { held, waited, localPath, success: localCover?.success }, { held: ">0", waited: "<2000" });
    }

    const page = await bridge.invoke("artwork.getForTrack", { path: url("plain-e") });
    recorder.assertCase("BI-08 a response that is not a picture is no cover",
        page.success && page.available === false && (pictureRequests("page") > 0) === reachable,
        { page, requests: pictureRequests("page") }, { available: false });

    const badUrl = await bridge.invoke("metadata.setBrowseInfo", {
        tracks: [{ path: url("plain-a"), fields: { title: "Changed" }, artworkUrl: "file:///C:/cover.jpg" }],
    });
    const kept = await format("plain-a");
    recorder.assertCase("BI-09 an artworkUrl that is not a web address fails the call before any track changes",
        badUrl.success === false && badUrl.code === "INVALID_PARAMS" &&
        badUrl.details?.param === "tracks[0].artworkUrl" && kept.startsWith("Second|"),
        { badUrl, kept }, { code: "INVALID_PARAMS", param: "tracks[0].artworkUrl", title: "Second" });
} catch (error) {
    fatalError = error;
} finally {
    try {
        if (bridge) {
            const queue = await bridge.invoke("queue.get", {});
            const mine = (queue.items ?? []).filter((item) => String(item.path).includes(`/${runId}/`)).map((item) => item.queueIndex);
            if (mine.length) await bridge.invoke("queue.remove", { indices: mine });
            if (list?.guid) await bridge.invoke("playlist.remove", { playlistGuid: list.guid });
        }
    } catch (error) {
        fatalError ??= error;
    }
    await closeClient(client);
    server?.close();
}
process.exit(report({ recorder, fatalError, extra: { runId, port } }));
