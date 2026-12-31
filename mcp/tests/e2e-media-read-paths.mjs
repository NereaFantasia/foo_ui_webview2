/** 只读 API 的容器、便携路径与落点拒绝回归；媒体内容来自隔离的 FLAC 副本。 */
import { linkSync, readFileSync, realpathSync, writeFileSync, symlinkSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { isIPv4 } from "node:net";
import { dirname, join, resolve, win32 } from "node:path";
import { blockedError, closeClient, connectBridgePage, createBridge, createRecorder, report } from "./lib/e2e-harness.mjs";
import { resolveFixtureArea, waitForLibraryEntry } from "./lib/fixture-area.mjs";
import { storedZip, unpackPath } from "./lib/archive-fixture.mjs";
import { makeSolidPng, parseFlac, PICTURE_TYPE_FRONT_COVER } from "./lib/flac-fixture.mjs";

const recorder = createRecorder();
const runId = `media-read-paths-${Date.now()}`;
let client, bridge, area, junction, fatalError;
let blocked = false;
let context;

function withoutPath(rows) {
    return rows?.map(({ path, ...row }) => row);
}

async function checkBatchReads(first, second, portable) {
    const ordered = [second, portable(first), first, portable(second), first + "|subsong:abc"];
    const pattern = "%title%|%codec%|%length%|%play_count%|%rating%";
    const fields = { title: "%title%", codec: "%codec%", length: "%length%", plays: "%play_count%", rating: "%rating%" };
    const replies = [
        await bridge.invoke("titleformat.evalBatch", { paths: ordered, pattern }),
        await bridge.invoke("titleformat.evalFieldsBatch", { paths: ordered, fields }),
        await bridge.invoke("playcount.get", { paths: ordered }),
        await bridge.invoke("playcount.getBatch", { paths: ordered }),
    ];
    const sameRows = (reply) => {
        if (!reply.success || reply.results?.length !== ordered.length ||
            !reply.results.every((r, i) => r.success && r.path === ordered[i])) return false;
        const values = withoutPath(reply.results).map((row) => JSON.stringify(row));
        return values[0] === values[3] && values[1] === values[2] && values[2] === values[4];
    };
    const tracks = await bridge.invoke("library.getTracks", { handles: ordered, fields: ["handle"] });
    recorder.assertCase("MRP-10 便携路径与原生路径等价，重复行和错误轨号保留请求顺序与原文",
        replies.every(sameRows) && replies[0].results.every((r) => r.infoAvailable) &&
        replies[1].results.every((r) => r.infoAvailable) && tracks.success && !tracks.missing.length &&
        JSON.stringify(tracks.tracks.map((t) => t.handle)) === JSON.stringify([second, first, first, second, first]),
        { replies, tracks }, { sameValues: true, ordered: true });

    const protectedPath = join(process.env.SystemRoot, "win.ini");
    const paths = [first, protectedPath];
    const denied = [
        await bridge.invoke("titleformat.eval", { path: protectedPath, pattern }),
        await bridge.invoke("titleformat.evalFields", { path: protectedPath, fields }),
        await bridge.invoke("titleformat.evalBatch", { paths, pattern }),
        await bridge.invoke("titleformat.evalFieldsBatch", { paths, fields }),
        await bridge.invoke("playcount.get", { paths }),
        await bridge.invoke("playcount.getBatch", { paths }),
        await bridge.invoke("titleformat.evalBatch", { paths, pattern, list: { listId: "missing" } }),
    ];
    recorder.assertCase("MRP-11 单曲和批量读取拒绝系统文件，路径授权先于来源冲突检查",
        denied.every((r, i) => !r.success && r.code === "PERMISSION_DENIED" &&
            r.error?.includes(i < 2 ? "'path'" : "paths[1]")), denied, { code: "PERMISSION_DENIED" });
}

// 在页面内计时，避免把 CDP 往返算进宿主响应时间
async function measurePending(request, start) {
    let elapsedMs;
    const pending = request.finally(() => { elapsedMs = performance.now() - start; });
    let pings = 0;
    let maxPingMs = 0;
    do {
        const sent = performance.now();
        const pong = await window.fb2k.invoke("library.isEnabled", {});
        if (!pong.success) throw new Error("library.isEnabled 调用失败");
        maxPingMs = Math.max(maxPingMs, performance.now() - sent);
        ++pings;
        if (elapsedMs === undefined) await new Promise((resolve) => setTimeout(resolve, 1));
    } while (elapsedMs === undefined);
    return { elapsedMs, pings, maxPingMs, result: await pending };
}

async function measureRead(measure, method, params, concurrent) {
    const start = performance.now();
    const pending = window.fb2k.invoke(method, params);
    const others = concurrent.map(async (args) => {
        const result = await window.fb2k.invoke("titleformat.evalBatch", args);
        return { elapsedMs: performance.now() - start, success: result.success, rows: result.successCount };
    });
    const { elapsedMs, pings, maxPingMs, result } = await measure(pending, start);
    return {
        elapsedMs, pings, maxPingMs, concurrent: await Promise.all(others),
        success: result.success, code: result.code, error: result.error,
        rows: result.results?.length ?? result.tracks?.length + result.missing?.length,
        missing: result.missing?.length,
        failed: result.results?.filter((r) => !r.success).length,
        unavailable: result.results?.filter((r) => r.infoAvailable === false).length,
    };
}

function timeOnPage(task, ...args) {
    return bridge.evaluateValue(`(${task})(${measurePending}, ...${JSON.stringify(args)})`, true, 60000);
}

function timedRead(method, paths, concurrent = []) {
    let params = { paths };
    if (method === "titleformat.evalBatch") params.pattern = "%title%|%codec%|%length%|%play_count%|%rating%";
    if (method === "titleformat.evalFieldsBatch") params.fields = { title: "%title%", codec: "%codec%" };
    if (method === "library.getTracks") params = { handles: paths, fields: ["handle"] };
    return timeOnPage(measureRead, method, params, concurrent);
}

// 只向显式指定且没有链路层地址的内网目标发送离线读取请求
function checkOfflineHost(host) {
    if (!isIPv4(host) || !/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)) {
        throw blockedError("离线测试需要同网段的空闲 IPv4 地址");
    }
    const ping = spawnSync("ping.exe", ["-4", "-n", "2", "-w", "1000", host], { windowsHide: true });
    const check = [
        "$n = @(Get-NetNeighbor -AddressFamily IPv4 -IPAddress $env:FB2K_E2E_OFFLINE_HOST -ErrorAction Stop)",
        "if ($n.Count -ne 1 -or $n[0].State -notin 'Incomplete','Unreachable' -or",
        "$n[0].LinkLayerAddress -ne '00-00-00-00-00-00') { exit 1 }",
    ].join("\n");
    const neighbor = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", check],
        { windowsHide: true, env: { ...process.env, PSModulePath: undefined } });
    if (ping.status !== 1 || neighbor.status !== 0) throw blockedError("无法确认目标主机离线，未访问共享");
}

async function checkBatchResponsiveness(first, second) {
    const source = await bridge.invoke("library.query", { query: "ALL", limit: 500, fields: ["absolutePath", "subsong"] });
    const local = [first, second, ...source.tracks.filter((t) => !t.subsong && /^[A-Za-z]:\\/.test(t.absolutePath))
        .map((t) => t.absolutePath)];
    const loopback = Array.from({ length: 200 }, (_, i) => {
        const path = local[i % local.length];
        return "\\\\localhost\\" + path[0] + "$" + path.slice(2);
    });
    const timings = {};
    for (const method of ["titleformat.evalBatch", "titleformat.evalFieldsBatch", "library.getTracks", "playcount.get", "playcount.getBatch"]) {
        timings[method] = await timedRead(method, loopback);
    }
    recorder.assertCase("MRP-12 回环共享批量读取期间持续查询媒体库状态",
        Object.values(timings).every((r) => r.success && r.rows === 200 && !r.failed && r.pings > 1 && r.maxPingMs <= 20),
        timings, { rows: 200, maxPingMs: 20 });

    const host = process.env.FB2K_E2E_OFFLINE_HOST;
    if (!host) return;
    checkOfflineHost(host);
    const offline = Array.from({ length: 200 }, (_, i) => `\\\\${host}\\music\\dir\\t${i}.flac`);
    const pattern = "%title%|%codec%|%length%|%play_count%|%rating%";
    const list = await bridge.invoke("library.createList", { query: "ALL" });
    if (!list.success) throw new Error(list.error);
    let cold, warm, missing, counts;
    try {
        const concurrent = [{ paths: [first], pattern }, { list: { listId: list.listId, limit: 1 }, pattern }];
        cold = await timedRead("titleformat.evalBatch", offline, concurrent);
        warm = await timedRead("titleformat.evalBatch", offline);
        missing = await timedRead("library.getTracks", offline);
        counts = await timedRead("playcount.getBatch", offline);
    } finally {
        await bridge.invoke("library.releaseList", { listId: list.listId });
    }
    recorder.assertCase("MRP-13 离线共享只探测一次，普通路径与列表求值不等待慢队列",
        [cold, warm, missing, counts].every((r) => r.success && r.rows === 200 && !r.failed && r.maxPingMs <= 20) &&
        cold.unavailable === 200 && warm.unavailable === 200 && missing.missing === 200 && warm.elapsedMs < 1000 &&
        cold.concurrent.every((r) => r.success && r.rows === 1 && r.elapsedMs < 1000),
        { cold, warm, missing, counts }, { rows: 200, maxPingMs: 20, unavailable: 200 });
}

async function measureArtwork(measure, paths, localPath) {
    const start = performance.now();
    const read = async (path) => {
        const url = "https://fb2k-routes.invalid/fb2k-artwork/?path=" + encodeURIComponent(path) + "&type=front&maxSize=256";
        const response = await fetch(url, { cache: "no-store" });
        const bytes = (await response.arrayBuffer()).byteLength;
        return { status: response.status, reason: response.statusText, bytes, elapsedMs: performance.now() - start };
    };
    const batch = Promise.all(paths.map(read));
    const local = localPath && read(localPath);
    const { result, ...timing } = await measure(batch, start);
    return { ...timing, rows: result, local: await local };
}

async function measureArtworkUrls(measure, paths) {
    const { result: [single, batch], ...timing } = await measure(Promise.all([
        window.fb2k.invoke("artwork.getFb2kUrlByPath", { path: paths[0] }),
        window.fb2k.invoke("artwork.getFb2kUrlByPathBatch", { paths }),
    ]), performance.now());
    return { ...timing, single: single.available, batch: batch.artworks?.filter((row) => row.available).length };
}

async function checkArtworkAccess(bare, protectedPath, portable) {
    const size = { width: 48, height: 32 };
    const data = makeSolidPng(size);
    const cover = area.taggedAudio("cover.flac", [["TITLE", runId]], [
        { ...size, type: PICTURE_TYPE_FRONT_COVER, data },
    ]).targetPath;
    const paths = [cover, bare, join(process.env.SystemRoot, "win.ini"), protectedPath, portable(protectedPath)];
    const { rows } = await timeOnPage(measureArtwork, paths);
    const expected = [200, 404, 403, 403, 403];
    recorder.assertCase("MRP-14 封面地址区分有图、缺图和无权读取，原生与便携路径都检查 junction 落点",
        rows.length === expected.length && rows.every((r, i) =>
            r.status === expected[i] && r.bytes === (i === 0 ? data.length : 0) &&
            (r.status !== 403 || r.reason === "Forbidden")),
        rows, { status: expected, coverBytes: data.length });
    return { cover, bytes: data.length };
}

async function checkArtworkResponsiveness({ cover, bytes }) {
    // 每个地址对应独立路径，避免请求合并。硬链接共用夹具的音频数据
    const loopback = Array.from({ length: 200 }, (_, i) => {
        const path = join(area.dir, "front-" + i + ".flac");
        linkSync(cover, path);
        return "\\\\localhost\\" + path[0] + "$" + path.slice(2);
    });
    const batch = await timeOnPage(measureArtwork, loopback);
    recorder.assertCase("MRP-15 回环共享并发读取 200 张封面时，窗口持续响应",
        batch.rows.length === 200 && batch.rows.every((r) => r.status === 200 && r.bytes === bytes) &&
        batch.pings > 1 && batch.maxPingMs <= 20,
        batch, { covers: 200, bytes, maxPingMs: 20 });

    const host = process.env.FB2K_E2E_OFFLINE_HOST;
    if (!host) return;
    checkOfflineHost(host);
    // 每项检查各用新的共享根，避免命中上一次探测的缓存
    const urls = await timeOnPage(measureArtworkUrls,
        Array.from({ length: 50 }, (_, i) => `\\\\${host}\\${runId}-url\\t${i}.flac`));
    recorder.assertCase("MRP-18 共享离线时生成封面地址不占用窗口，单个与批量都返回地址",
        urls.single === true && urls.batch === 50 && urls.pings > 1 && urls.maxPingMs <= 20,
        urls, { single: true, batch: 50, maxPingMs: 20 });

    const offline = Array.from({ length: 50 }, (_, i) => `\\\\${host}\\${runId}\\t${i}.flac`);
    const local = join(area.dir, "concurrent.flac");
    linkSync(cover, local);
    const cold = await timeOnPage(measureArtwork, offline, local);
    const warm = await timeOnPage(measureArtwork, offline);
    recorder.assertCase("MRP-16 共享离线时封面返回 503，普通封面不等待共享，重试复用探测结果",
        [cold, warm].every((r) => r.rows.length === 50 && r.rows.every((row) => row.status === 503 && !row.bytes) &&
            r.pings > 0 && r.maxPingMs <= 20) && cold.pings > 1 && warm.elapsedMs < 1000 &&
        cold.local.status === 200 && cold.local.bytes === bytes && cold.local.elapsedMs < 1000,
        { cold, warm }, { status: 503, perBatch: 50, maxPingMs: 20, localAndRetryMs: 1000 });
}

// FB2K_E2E_SYSTEM_ARTWORK 指向系统盘读白名单之外、已入库且含正面封面的曲目
async function checkSystemArtwork() {
    const path = process.env.FB2K_E2E_SYSTEM_ARTWORK;
    if (!path) return;
    const physical = realpathSync.native(path);
    const entry = await bridge.invoke("library.getByPath", { path });
    if (!entry.found || win32.parse(physical).root.toLowerCase() !== win32.parse(process.env.SystemRoot).root.toLowerCase()) {
        throw blockedError("封面夹具须位于系统盘且已入库");
    }
    const { rows } = await timeOnPage(measureArtwork, [path]);
    recorder.assertCase("MRP-17 系统盘上依赖媒体库授权的曲目仍可读取封面",
        rows[0].status === 200 && rows[0].bytes > 0, rows, { status: 200, hasBytes: true });
}

try {
    ({ client } = await connectBridgePage());
    bridge = createBridge(client.Runtime, { invokeTimeoutMs: 10000 });
    const version = await bridge.invoke("config.getVersionInfo", {});
    if (!version.isPortable || !version.profilePath) throw new Error("需要便携实例的 profile 路径");
    const instance = dirname(version.profilePath);
    const resolved = await resolveFixtureArea(bridge, { runId });
    area = resolved.area;
    context = { profilePath: version.profilePath, fixtureDir: area.dir };
    const portable = (path) => {
        const relative = win32.relative(instance, path);
        if (win32.isAbsolute(relative)) throw new Error("夹具与便携实例必须位于同一卷");
        return `file-relative://${relative}`;
    };
    const firstTitle = `${runId}-first`;
    const secondTitle = `${runId}-second`;
    const first = area.taggedAudio("first.flac", [["TITLE", firstTitle], ["ARTIST", runId]]).targetPath;
    const second = area.taggedAudio("second.flac", [["TITLE", secondTitle], ["ARTIST", runId]]).targetPath;
    const blocks = parseFlac(readFileSync(first)).blocks;
    if (blocks.some((block) => block.type === 5)) throw blockedError("需要没有 CUESHEET 块的单轨 FLAC 作为源文件");
    const streamInfo = blocks.find((block) => block.type === 0).payload;
    const packed = streamInfo.readBigUInt64BE(10);
    const seconds = Number(packed & ((1n << 36n) - 1n)) / Number(packed >> 44n);
    const frame = Math.floor(seconds * 75 / 2);
    if (frame < 1) throw blockedError("源音频太短，无法分成两个 CUE 子曲目");
    const position = [Math.floor(frame / 4500), Math.floor(frame / 75) % 60, frame % 75]
        .map((part) => String(part).padStart(2, "0")).join(":");
    const cueText = `PERFORMER "${runId}"\nTITLE "chapters"\nFILE "cue.flac" WAVE\n` +
        `  TRACK 01 AUDIO\n    TITLE "first chapter"\n    INDEX 01 00:00:00\n` +
        `  TRACK 02 AUDIO\n    TITLE "second chapter"\n    INDEX 01 ${position}\n`;
    const cue = area.taggedAudio("cue.flac", [["TITLE", runId], ["CUESHEET", cueText]]).targetPath;
    const zip = storedZip([["第一首.flac", readFileSync(first)], ["second.flac", readFileSync(second)], ["cue.flac", readFileSync(cue)]]);
    const archive = join(area.dir, "专辑.zip");
    const outer = join(area.dir, "outer.zip");
    writeFileSync(archive, zip);
    writeFileSync(outer, storedZip([["inner.zip", zip]]));
    const native = unpackPath(`file://${archive}`, "第一首.flac");
    const relative = unpackPath(portable(archive), "第一首.flac");
    const next = unpackPath(portable(archive), "second.flac");
    const nested = unpackPath(unpackPath(portable(outer), "inner.zip"), "第一首.flac");
    const paths = [native, relative, next, nested];
    if (!await waitForLibraryEntry(bridge, native, { rescan: false, timeoutMs: 15000, pollMs: 100 })) {
        throw blockedError("压缩包夹具尚未进入媒体库");
    }

    const formatted = await bridge.invoke("titleformat.evalBatch", { paths, pattern: "%title%" });
    recorder.assertCase("MRP-01 原生、便携、不同条目与嵌套容器保留曲目身份",
        formatted.success && formatted.results?.every((r) => r.success && r.infoAvailable) &&
        JSON.stringify(formatted.results.map((r) => r.result)) === JSON.stringify([firstTitle, firstTitle, secondTitle, firstTitle]),
        formatted, { titles: [firstTitle, firstTitle, secondTitle, firstTitle] });

    const get = await bridge.invoke("playcount.get", { paths });
    const batch = await bridge.invoke("playcount.getBatch", { paths });
    recorder.assertCase("MRP-02 两个统计入口一致，并按原请求路径逐行回显",
        get.success && batch.success && get.count === paths.length &&
        JSON.stringify(get) === JSON.stringify(batch) && batch.results?.every((r, i) => r.success && r.path === paths[i] && Number.isInteger(r.playCount)),
        { get, batch }, { success: true, count: paths.length, sameResults: true });
    recorder.assertCase("MRP-03 同一包内曲目的两种容器拼写给出相同统计",
        batch.success && batch.results?.length === paths.length &&
        JSON.stringify(withoutPath(batch.results.slice(0, 1))) === JSON.stringify(withoutPath(batch.results.slice(1, 2))),
        batch.results?.slice(0, 2), { sameStatistics: true });

    const single = await bridge.invoke("titleformat.eval", { path: relative, pattern: "%title%" });
    const fields = await bridge.invoke("titleformat.evalFields", { path: relative, fields: { title: "%title%" } });
    const fieldsBatch = await bridge.invoke("titleformat.evalFieldsBatch", { paths: [relative, next], fields: { title: "%title%" } });
    recorder.assertCase("MRP-04 其它 titleformat 入口也接受原始便携容器",
        single.success && single.result === firstTitle && fields.success && fields.title === firstTitle &&
        fieldsBatch.success && fieldsBatch.results?.[0]?.title === firstTitle && fieldsBatch.results?.[1]?.title === secondTitle,
        { single, fields, fieldsBatch }, { firstTitle, secondTitle });

    const metadata = await bridge.invoke("metadata.read", { path: relative });
    const replaygain = await bridge.invoke("replaygain.get", { paths: [relative] });
    const lyrics = await bridge.invoke("lyrics.get", { path: relative, source: "embedded" });
    const artwork = await bridge.invoke("artwork.getByPath", { path: relative });
    recorder.assertCase("MRP-05 同类读取到达处理器，空内容不伪装成权限拒绝",
        metadata.success && replaygain.success && replaygain.results?.[0]?.success &&
        lyrics.success && artwork.success,
        { metadata, replaygain, lyrics, artwork }, { authorizationPassed: true });

    const plain = await bridge.invoke("titleformat.evalBatch", { paths: [first, portable(first), portable(first) + "|subsong:abc"], pattern: "%title%" });
    recorder.assertCase("MRP-06 普通便携路径与既有无效轨号回退保持一致",
        plain.success && plain.results?.length === 3 && plain.results.every((r) => r.success && r.result === firstTitle),
        plain, { title: firstTitle, rows: 3 });

    const cuePaths = [cue, unpackPath(portable(archive), "cue.flac")]
        .flatMap((path) => [path + "|subsong:1", path + "|subsong:2"]);
    const chapters = await bridge.invoke("titleformat.evalBatch", { paths: cuePaths, pattern: "%title%" });
    const chapterTitles = ["first chapter", "second chapter", "first chapter", "second chapter"];
    recorder.assertCase("MRP-09 同文件的两个 CUE 子曲目在包内外都保留轨号",
        chapters.success && chapters.results?.length === 4 &&
        chapters.results.every((r, i) => r.success && r.infoAvailable && r.result === chapterTitles[i]),
        chapters, { titles: chapterTitles });

    const invalid = await bridge.invoke("playcount.getBatch", { paths: ["unpack://zip|999999|file-relative://bad|a"] });
    const suffix = await bridge.invoke("playcount.getBatch", { paths: [portable(first) + "|subsong:1/../secret"] });
    recorder.assertCase("MRP-07 损坏容器与后缀遍历仍被授权层拒绝",
        invalid.code === "PERMISSION_DENIED" && suffix.code === "PERMISSION_DENIED",
        { invalid, suffix }, { code: "PERMISSION_DENIED" });

    const link = join(area.dir, "system-link");
    symlinkSync(process.env.SystemRoot, link, "junction");
    junction = link;
    const protectedPath = join(junction, "win.ini");
    const denied = await bridge.invoke("titleformat.evalBatch", { paths: [portable(protectedPath)], pattern: "%title%" });
    const nativeDenied = await bridge.invoke("titleformat.evalBatch", { paths: [protectedPath], pattern: "%title%" });
    recorder.assertCase("MRP-08 监视目录中的便携路径不能绕过 junction 实际落点检查",
        denied.code === "PERMISSION_DENIED" && nativeDenied.code === "PERMISSION_DENIED",
        { denied, nativeDenied }, { code: "PERMISSION_DENIED" });
    const picture = await checkArtworkAccess(first, protectedPath, portable);
    unlinkSync(junction);
    junction = undefined;
    await checkBatchReads(first, second, portable);
    await checkBatchResponsiveness(first, second);
    await checkArtworkResponsiveness(picture);
    await checkSystemArtwork();
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
} finally {
    if (junction) {
        try { unlinkSync(junction); junction = undefined; } catch (error) { fatalError ??= error; }
    }
    if (area && !junction) {
        const base = resolve(area.base) + "\\";
        if (!resolve(area.dir).startsWith(base)) fatalError = new Error("夹具清理路径越界");
        else context.cleanup = area.remove();
    }
    await closeClient(client);
}
process.exit(report({ recorder, fatalError, blocked, extra: { runId, context } }));
