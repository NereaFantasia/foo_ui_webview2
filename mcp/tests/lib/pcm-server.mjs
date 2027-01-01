import { readFileSync } from "node:fs";
import http from "node:http";
import { extname } from "node:path";

export async function openPcmServer() {
    const runId = Date.now().toString(36);
    const routes = new Map();
    const files = new Map();
    const server = http.createServer((req, res) => {
        const route = routes.get(req.url);
        if (!route) return res.writeHead(404).end();
        const { body, type, mode } = route;
        const head = req.method === "HEAD";
        if (!route.sockets.has(req.socket)) {
            route.sockets.add(req.socket);
            req.socket.once("close", () => route.sockets.delete(req.socket));
        }
        if (!head) route.gets++;
        if (typeof mode === "number") return res.writeHead(mode).end();
        // 保留连接，直到客户端等待响应头超时
        if (mode === "no-headers") return;
        const opening = !head && (!req.headers.range || req.headers.range.startsWith("bytes=0-"));
        if (opening) route.opens++;
        if (route.opens > route.failAfter) return res.writeHead(503).end();
        if (mode === "live" || mode === "chunked") {
            res.writeHead(200, { "Content-Type": type, "Accept-Ranges": "none", "Transfer-Encoding": "chunked" });
            if (head) return res.end();
            if (mode === "chunked") {
                res.write(body.subarray(0, 8192));
                return res.end(body.subarray(8192));
            }
            route.liveSockets++;
            req.socket.once("close", () => route.liveSockets--);
            let offset = 0;
            const send = () => {
                if (res.writableNeedDrain) return;
                res.write(body.subarray(offset, offset + 16384));
                offset = offset + 16384 >= body.length ? 0 : offset + 16384;
            };
            send();
            const timer = setInterval(send, 20);
            res.once("close", () => clearInterval(timer));
            return;
        }
        const ranges = mode !== "no-range";
        const range = ranges && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
        const start = range ? Number(range[1]) : 0;
        const end = range && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
        if (start > end) return res.writeHead(416, { "Content-Range": `bytes */${body.length}` }).end();
        const headers = {
            "Content-Type": type, "Accept-Ranges": ranges ? "bytes" : "none", "Content-Length": end - start + 1,
        };
        if (!route.advertiseRanges) delete headers["Accept-Ranges"];
        if (range) headers["Content-Range"] = `bytes ${start}-${end}/${body.length}`;
        const respond = () => {
            res.writeHead(range ? 206 : 200, headers);
            res.end(head ? undefined : body.subarray(start, end + 1));
        };
        // 准备和播放可能先后打开同一地址。只延迟指定的一次打开，后续范围请求照常应答
        if (!head && route.stalled) {
            route.pending.add(respond);
            res.once("close", () => route.pending.delete(respond));
        } else if (!head && ((mode === "slow" && route.gets === 1) || (mode === "slow-decode" && route.opens === 2) ||
            (opening && route.delayMs > 0))) {
            const ms = route.delayMs || 5000;
            route.delayMs = 0;
            route.waiting = true;
            route.waitStarted = performance.now();
            const timer = setTimeout(() => {
                route.waiting = false;
                route.replied = true;
                route.responded = performance.now();
                respond();
            }, ms);
            res.once("close", () => {
                route.waiting = false;
                clearTimeout(timer);
            });
        } else if (!head && mode === "disconnect" && route.opens >= 2) {
            const cut = Math.floor(body.length / 2);
            if (start >= cut) return res.destroy();
            res.writeHead(range ? 206 : 200, headers);
            res.write(body.subarray(start, cut), () => res.destroy());
        } else {
            respond();
        }
    });
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    return {
        track(file, mode = "range") {
            if (!files.has(file)) files.set(file, readFileSync(file));
            const ext = extname(file);
            const type = {
                ".flac": "audio/flac", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".aac": "audio/aac",
                ".m4a": "audio/mp4", ".html": "text/html", ".bin": "application/octet-stream",
            }[ext];
            const name = `/pcm-${runId}/${routes.size}-${mode}${ext}`;
            const path = `http://127.0.0.1:${server.address().port}${name}`;
            const route = {
                path, mode, type, body: files.get(file), gets: 0, opens: 0, liveSockets: 0, sockets: new Set(),
                waiting: false, replied: false, delayMs: 0, failAfter: mode === "fail-open" ? 1 : Infinity,
                advertiseRanges: true, pending: new Set(), stalled: false,
                stall(enabled) {
                    this.stalled = enabled;
                    if (enabled) return;
                    for (const respond of this.pending) respond();
                    this.pending.clear();
                },
            };
            routes.set(name, route);
            return route;
        },
        close() {
            server.close();
            server.closeAllConnections();
        },
    };
}
