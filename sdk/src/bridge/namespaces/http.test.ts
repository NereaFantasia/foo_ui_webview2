// sdk/src/bridge/namespaces/http.test.ts
//
// Covers the core `http` wrapper contracts:
//
//   - the eight verbs map 1:1 to registered host handler names
//     (http.{get,post,put,delete,patch,head,download,abort})
//   - http.request implements the legacy event-wrapped behaviour:
//       * synchronous host response (`async: false`) → resolves immediately
//       * asynchronous host response (`async: true`) → resolves on the
//         matching `http:response` event
//       * any failure rejects, so the resolved type is the success branch
//   - hallucinated APIs (cancel / clearCache / getCacheStats) are absent

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectSuccess } from './__tests__/expectEnvelope.js';
import type { HttpGetSuccess } from '../../types/generated/responses.js';
import type { HttpBinarySuccess } from './http.js';

interface MockNative {
    invoke: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
    _handleResponse: () => void;
}

function makeNative(): MockNative {
    return {
        invoke: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
        _handleResponse: () => {
            /* dummy */
        },
    };
}

describe('http namespace', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('http.get invokes the registered http.get handler with url + opts', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ status: 200, body: 'ok' });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await http.get('https://example.com', { timeout: 5000 });

        expect(native.invoke).toHaveBeenCalledWith('http.get', {
            url: 'https://example.com',
            timeout: 5000,
        });
    });

    it('http verbs cover exactly the registered surface (no hallucinated keys)', async () => {
        vi.stubGlobal('window', { fb2k: makeNative() });
        const { http } = await import('./http.js');

        const expectedKeys = [
            'get',
            'post',
            'put',
            'delete',
            'patch',
            'head',
            'download',
            'abort',
            'request',
            'fetch',
            'requestLocalAccess',
            // Opt-out for the default `http:downloadComplete` failure
            // logger installed at module load.
            'disableDefaultDownloadLogger',
        ].sort();

        expect(Object.keys(http).sort()).toEqual(expectedKeys);
        // These methods do not exist on the host and must stay absent.
        expect(http).not.toHaveProperty('cancel');
        expect(http).not.toHaveProperty('clearCache');
        expect(http).not.toHaveProperty('getCacheStats');
    });

    it('http.request resolves synchronously on async: false', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            async: false,
            status: 200,
            body: 'sync-body',
        });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        // Module load installs the default `http:downloadComplete` logger.
        // Snapshot how many native.on calls existed before http.request runs
        // so the assertion below targets only the request-induced listener.
        const onCallsBefore = native.on.mock.calls.length;
        expect(
            native.on.mock.calls.some((c) => c[0] === 'http:downloadComplete'),
        ).toBe(true);

        const r = await http.request('https://example.com');

        expect(native.invoke).toHaveBeenCalledTimes(1);
        expect(native.invoke).toHaveBeenCalledWith(
            'http.get',
            expect.objectContaining({ url: 'https://example.com' }),
        );
        expect((r as { body?: string }).body).toBe('sync-body');
        // No additional listener (e.g. for `http:response`) must be
        // installed when the host returns synchronously.
        expect(native.on.mock.calls.length).toBe(onCallsBefore);
    });

    it('http.request forwards the complete registered http.get payload', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            async: false,
            status: 200,
            body: 'ok',
        });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await http.request('https://example.com/data', {
            headers: { Accept: 'application/json' },
            timeout: 1234,
            async: false,
            redirect: 'manual',
            responseType: 'text',
            insecureTls: true,
        });

        expect(native.invoke).toHaveBeenCalledWith('http.get', {
            url: 'https://example.com/data',
            headers: { Accept: 'application/json' },
            timeout: 1234,
            async: false,
            redirect: 'manual',
            responseType: 'text',
            insecureTls: true,
        });
    });

    it('http.request resolves on matching http:response when async: true', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            async: true,
            requestId: 'req-42',
        });

        let registeredHandler: ((payload: unknown) => void) | null = null;
        native.on.mockImplementation(
            (event: string, h: (payload: unknown) => void) => {
                if (event === 'http:response') registeredHandler = h;
            },
        );

        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        const promise = http.request('https://example.com');

        // _httpRequest chains: native.invoke -> .then(init) -> bridge.on.
        // That's two awaits inside the SDK plus the test's own await,
        // which microtask flushing alone isn't guaranteed to drain. Wait
        // for a macrotask so every queued microtask has settled.
        await vi.waitFor(() => {
            expect(registeredHandler).not.toBeNull();
        });

        expect(native.on).toHaveBeenCalledWith(
            'http:response',
            expect.any(Function),
        );

        // Stray response with a different requestId — must be ignored.
        registeredHandler!({
            requestId: 'unrelated-99',
            success: true,
            body: 'stray',
        });

        // Real response — must resolve the original promise.
        registeredHandler!({
            requestId: 'req-42',
            success: true,
            body: 'async-body',
        });

        const r = await promise;
        expect((r as { body?: string }).body).toBe('async-body');
        // listener must be detached after delivery (cleanup contract)
        expect(native.off).toHaveBeenCalled();
    });

    it('http.request rejects when async response carries success: false', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            async: true,
            requestId: 'req-err',
        });

        let registeredHandler: ((payload: unknown) => void) | null = null;
        native.on.mockImplementation(
            (event: string, h: (payload: unknown) => void) => {
                if (event === 'http:response') registeredHandler = h;
            },
        );

        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        const promise = http.request('https://example.com');
        await vi.waitFor(() => {
            expect(registeredHandler).not.toBeNull();
        });

        registeredHandler!({
            requestId: 'req-err',
            success: false,
            error: 'remote 500',
        });

        await expect(promise).rejects.toThrow('remote 500');
    });

    it('http.request rejects when the synchronous reply is a failure', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: false,
            error: 'only http and https URLs are allowed',
            code: 'INVALID_PARAMS',
        });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await expect(http.request('ftp://example.com/', { async: false })).rejects.toThrow(
            'only http and https URLs are allowed',
        );
    });

    it('http.request resolves with the success branch, text or binary', async () => {
        const native = makeNative();
        native.invoke
            .mockResolvedValueOnce({ success: true, async: false, status: 200, body: 'text-body', responseType: 'text' })
            .mockResolvedValueOnce({ success: true, async: false, status: 200, body: 'AGFzbQ==', responseType: 'base64' });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        // The annotations compile only while the resolved types exclude ApiFailure.
        const text: HttpGetSuccess = await http.request('https://example.com/', { async: false });
        expect(text.body).toBe('text-body');
        const binary: HttpBinarySuccess = await http.request('https://example.com/m.wasm', {
            async: false,
            responseType: 'arraybuffer',
        });
        expect(Array.from(new Uint8Array(binary.body as ArrayBuffer))).toEqual([0x00, 0x61, 0x73, 0x6d]);
    });

    // Regression guard for the binary-response decoding path. The host
    // transports binary payloads as base64 and the SDK decodes them
    // transparently into an ArrayBuffer when the caller passes
    // `responseType: 'arraybuffer'` or `'binary'`.
    it('http.get with responseType: arraybuffer decodes base64 body into an ArrayBuffer', async () => {
        const native = makeNative();
        // 0x00 0x61 0x73 0x6D 0x01 0x00 0x00 0x00 — the WASM magic header
        // including the leading null byte that breaks UTF-8 strict mode.
        const wasmBase64 = 'AGFzbQEAAAA=';
        native.invoke.mockResolvedValue({
            success: true,
            status: 200,
            body: wasmBase64,
            responseType: 'base64',
            headers: { 'content-type': 'application/wasm' },
        });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        const r = await http.get('https://example.com/m.wasm', {
            responseType: 'arraybuffer',
        });
        expectSuccess(r);

        expect(native.invoke).toHaveBeenCalledWith('http.get', {
            url: 'https://example.com/m.wasm',
            responseType: 'arraybuffer',
        });
        expect(r.body).toBeInstanceOf(ArrayBuffer);
        const bytes = new Uint8Array(r.body as ArrayBuffer);
        expect(Array.from(bytes)).toEqual([
            0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
        ]);
        // status / headers must survive the body-only rewrite.
        expect(r.status).toBe(200);
        expect(r.headers).toEqual({ 'content-type': 'application/wasm' });
    });

    it('http.get with responseType: binary is treated as an arraybuffer alias', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            status: 200,
            body: '/v7+',  // 0xFE 0xFE 0xFE — illegal in UTF-8 strict mode.
            responseType: 'base64',
        });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        const r = await http.get('https://example.com/blob', {
            responseType: 'binary',
        });
        expectSuccess(r);

        expect(r.body).toBeInstanceOf(ArrayBuffer);
        const bytes = new Uint8Array(r.body as ArrayBuffer);
        expect(Array.from(bytes)).toEqual([0xfe, 0xfe, 0xfe]);
    });

    it('http.get with responseType: text leaves body untouched', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            status: 200,
            body: 'hello world',
            responseType: 'text',
        });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        const r = await http.get('https://example.com/page', {
            responseType: 'text',
        });
        expectSuccess(r);

        expect(typeof r.body).toBe('string');
        expect(r.body).toBe('hello world');
    });

    it('http.get with responseType: base64 keeps the body as a base64 string', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            status: 200,
            body: 'AGFzbQEAAAA=',
            responseType: 'base64',
        });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        const r = await http.get('https://example.com/m.wasm', {
            responseType: 'base64',
        });
        expectSuccess(r);

        // 'base64' callers opted out of auto-decoding; body stays a string
        // so existing call sites keep working.
        expect(typeof r.body).toBe('string');
        expect(r.body).toBe('AGFzbQEAAAA=');
    });

    // Per-request TLS opt-in: callers can ask the host to skip TLS
    // validation by passing `insecureTls: true`. The host applies the
    // skip only when its global advanced setting is also enabled; from
    // the SDK side we just verify the flag is forwarded verbatim.
    it('http.get forwards insecureTls: true verbatim to the host handler', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, status: 200, body: 'ok' });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await http.get('https://self-signed.example/', {
            insecureTls: true,
            timeout: 5000,
        });

        expect(native.invoke).toHaveBeenCalledWith('http.get', {
            url: 'https://self-signed.example/',
            insecureTls: true,
            timeout: 5000,
        });
    });

    it('http.post forwards insecureTls along with body and headers', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, status: 201, body: '{}' });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await http.post('https://nas.local/api', { id: 1 }, {
            insecureTls: true,
            headers: { 'X-Token': 'abc' },
        });

        expect(native.invoke).toHaveBeenCalledWith('http.post', {
            url: 'https://nas.local/api',
            body: { id: 1 },
            insecureTls: true,
            headers: { 'X-Token': 'abc' },
        });
    });

    it('http.download forwards insecureTls when downloading from self-signed host', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, savedTo: 'C:\\out\\f.bin' });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await http.download('https://192.168.1.10/file.bin', 'C:\\out\\f.bin', {
            insecureTls: true,
        });

        expect(native.invoke).toHaveBeenCalledWith('http.download', {
            url: 'https://192.168.1.10/file.bin',
            saveTo: 'C:\\out\\f.bin',
            insecureTls: true,
            async: true,
        });
    });

    describe('http.download without async', () => {
        function nativeWithDownloadEvents(): { native: MockNative; emit: (payload: unknown) => void } {
            const native = makeNative();
            const handlers = new Set<(payload: unknown) => void>();
            native.on.mockImplementation((event: string, h: (payload: unknown) => void) => {
                if (event === 'http:downloadComplete') handlers.add(h);
            });
            native.off.mockImplementation((event: string, h: (payload: unknown) => void) => {
                if (event === 'http:downloadComplete') handlers.delete(h);
            });
            return { native, emit: (payload) => handlers.forEach((h) => h(payload)) };
        }

        it('downloads asynchronously and resolves with the outcome, as a blocking download does', async () => {
            const { native, emit } = nativeWithDownloadEvents();
            native.invoke.mockResolvedValue({ success: true, async: true, requestId: 'dl-1', message: 'Download started' });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            const promise = http.download('https://example.com/f.bin', 'C:\\out\\f.bin');
            // A macrotask lets the receipt reach the wrapper first.
            await new Promise((resolve) => setTimeout(resolve, 0));
            emit({ requestId: 'other', success: true, status: 200, bytesWritten: 1, path: 'C:\\x' });
            emit({ requestId: 'dl-1', success: true, status: 200, bytesWritten: 42, path: 'C:\\out\\f.bin' });

            await expect(promise).resolves.toEqual({ success: true, status: 200, bytesWritten: 42, path: 'C:\\out\\f.bin' });
            expect(native.invoke).toHaveBeenCalledWith('http.download', {
                url: 'https://example.com/f.bin',
                saveTo: 'C:\\out\\f.bin',
                async: true,
            });
            expect(warn).not.toHaveBeenCalled();
            warn.mockRestore();
        });

        it('resolves a failed download with its error and leaves it out of the default logger', async () => {
            const { native, emit } = nativeWithDownloadEvents();
            native.invoke.mockResolvedValue({ success: true, async: true, requestId: 'dl-2' });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            const promise = http.download('https://example.com/f.bin', 'C:\\out\\f.bin');
            // A macrotask lets the receipt reach the wrapper first.
            await new Promise((resolve) => setTimeout(resolve, 0));
            emit({ requestId: 'dl-2', success: false, error: 'HTTP 500', code: 'OPERATION_FAILED' });

            await expect(promise).resolves.toEqual({ success: false, error: 'HTTP 500', code: 'OPERATION_FAILED' });
            expect(warn).not.toHaveBeenCalled();
            warn.mockRestore();
        });

        it('uses an outcome that arrives before the receipt', async () => {
            const { native, emit } = nativeWithDownloadEvents();
            native.invoke.mockImplementation(async () => {
                emit({ requestId: 'dl-3', success: true, status: 200, bytesWritten: 7, path: 'C:\\out\\f.bin' });
                return { success: true, async: true, requestId: 'dl-3' };
            });
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            await expect(http.download('https://example.com/f.bin', 'C:\\out\\f.bin')).resolves.toEqual({
                success: true, status: 200, bytesWritten: 7, path: 'C:\\out\\f.bin',
            });
        });

        it('returns a refused receipt without retrying as a blocking download', async () => {
            const { native } = nativeWithDownloadEvents();
            native.invoke.mockResolvedValueOnce({
                success: false, error: 'Too many concurrent requests', code: 'OPERATION_FAILED',
            });
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            await expect(http.download('https://example.com/f.bin', 'C:\\out\\f.bin')).resolves.toEqual({
                success: false, error: 'Too many concurrent requests', code: 'OPERATION_FAILED',
            });
            expect(native.invoke).toHaveBeenCalledTimes(1);
        });

        it('passes an explicit async: false through unchanged', async () => {
            const native = makeNative();
            native.invoke.mockResolvedValue({ success: true, status: 200, bytesWritten: 3, path: 'C:\\out\\f.bin' });
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            await http.download('https://example.com/f.bin', 'C:\\out\\f.bin', { async: false });

            expect(native.invoke).toHaveBeenCalledTimes(1);
            expect(native.invoke).toHaveBeenCalledWith('http.download', {
                url: 'https://example.com/f.bin',
                saveTo: 'C:\\out\\f.bin',
                async: false,
            });
        });
    });

    it('http.get omits insecureTls from the wire when not specified', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, status: 200, body: 'ok' });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await http.get('https://example.com/');

        // Strict equality — must not leak an undefined `insecureTls` key.
        expect(native.invoke).toHaveBeenCalledWith('http.get', {
            url: 'https://example.com/',
        });
    });

    // The host rejects parameters it does not declare, so the deprecated
    // options must never reach the wire.
    it('http.get and http.request drop the deprecated verifyTls and sync options', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, async: false, status: 200, body: 'ok' });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await http.get('https://example.com/', { verifyTls: false, sync: true, timeout: 1000 });
        await http.request('https://example.com/', { verifyTls: true, sync: true, async: false });

        expect(native.invoke).toHaveBeenNthCalledWith(1, 'http.get', {
            url: 'https://example.com/',
            timeout: 1000,
        });
        expect(native.invoke).toHaveBeenNthCalledWith(2, 'http.get', {
            url: 'https://example.com/',
            async: false,
        });
    });

    it('http.download drops the deprecated requestId and verifyTls options', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({ success: true, requestId: 'http_1', async: true });
        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        await http.download('https://example.com/f.bin', 'C:\\out\\f.bin', {
            requestId: 'mine',
            verifyTls: false,
            async: true,
        });

        expect(native.invoke).toHaveBeenCalledWith('http.download', {
            url: 'https://example.com/f.bin',
            saveTo: 'C:\\out\\f.bin',
            async: true,
        });
    });

    it('http.request with responseType: arraybuffer decodes the async http:response payload', async () => {
        const native = makeNative();
        native.invoke.mockResolvedValue({
            success: true,
            async: true,
            requestId: 'req-bin',
        });

        let registeredHandler: ((payload: unknown) => void) | null = null;
        native.on.mockImplementation(
            (event: string, h: (payload: unknown) => void) => {
                if (event === 'http:response') registeredHandler = h;
            },
        );

        vi.stubGlobal('window', { fb2k: native });
        const { http } = await import('./http.js');

        const promise = http.request('https://example.com/m.wasm', {
            responseType: 'arraybuffer',
        });
        await vi.waitFor(() => {
            expect(registeredHandler).not.toBeNull();
        });

        registeredHandler!({
            requestId: 'req-bin',
            success: true,
            status: 200,
            body: 'AGFzbQEAAAA=',
            responseType: 'base64',
            headers: {},
        });

        const r = await promise;
        expectSuccess(r);
        expect(r.body).toBeInstanceOf(ArrayBuffer);
        const bytes = new Uint8Array(r.body as ArrayBuffer);
        expect(Array.from(bytes)).toEqual([
            0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
        ]);
    });
    describe('http.request and its signal', () => {
        function nativeWithResponses(): { native: MockNative; emit: (payload: unknown) => void } {
            const native = makeNative();
            const handlers = new Set<(payload: unknown) => void>();
            native.on.mockImplementation((event: string, h: (payload: unknown) => void) => {
                if (event === 'http:response') handlers.add(h);
            });
            native.off.mockImplementation((event: string, h: (payload: unknown) => void) => {
                if (event === 'http:response') handlers.delete(h);
            });
            return { native, emit: (payload) => handlers.forEach((h) => h(payload)) };
        }
        const receipt = { success: true, async: true, requestId: 'req-7' };

        it('cancels the host request after timeout + 5 s when no signal is given', async () => {
            vi.useFakeTimers();
            try {
                const { native } = nativeWithResponses();
                native.invoke.mockResolvedValue(receipt);
                vi.stubGlobal('window', { fb2k: native });
                const { http } = await import('./http.js');

                let rejected = false;
                const promise = http.request('https://example.com/big', { timeout: 1000 });
                const outcome = expect(promise).rejects.toThrow(/clientTimeout=6000ms/);
                promise.catch(() => { rejected = true; });
                await vi.advanceTimersByTimeAsync(5999);
                expect(rejected).toBe(false);
                await vi.advanceTimersByTimeAsync(1);

                await outcome;
                expect(native.invoke).toHaveBeenCalledWith('http.abort', { requestId: 'req-7' });
            } finally {
                vi.useRealTimers();
            }
        });

        it('waits past the client timeout when a signal is given', async () => {
            vi.useFakeTimers();
            try {
                const { native, emit } = nativeWithResponses();
                native.invoke.mockResolvedValue(receipt);
                vi.stubGlobal('window', { fb2k: native });
                const { http } = await import('./http.js');

                const promise = http.request('https://example.com/big', {
                    timeout: 1000,
                    signal: new AbortController().signal,
                });
                await vi.advanceTimersByTimeAsync(120000);
                emit({ requestId: 'req-7', success: true, status: 200, body: 'late' });

                await expect(promise).resolves.toMatchObject({ body: 'late' });
                expect(native.invoke.mock.calls.some((c) => c[0] === 'http.abort')).toBe(false);
            } finally {
                vi.useRealTimers();
            }
        });

        it('cancels the host request and rejects with the reason when the signal aborts', async () => {
            const { native } = nativeWithResponses();
            native.invoke.mockImplementation(async (method: string) =>
                method === 'http.abort' ? { success: true, cancelled: true } : receipt);
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');
            const controller = new AbortController();

            const promise = http.request('https://example.com/big', { signal: controller.signal });
            await new Promise((resolve) => setTimeout(resolve, 0));
            const reason = new Error('stop');
            controller.abort(reason);

            await expect(promise).rejects.toBe(reason);
            expect(native.invoke).toHaveBeenCalledWith('http.abort', { requestId: 'req-7' });
            expect(native.invoke).toHaveBeenCalledWith('http.get', { url: 'https://example.com/big' });
        });

        it('cancels the host request when the signal aborts before the receipt arrives', async () => {
            const { native } = nativeWithResponses();
            let answer: (value: unknown) => void = () => {};
            native.invoke.mockImplementation((method: string) =>
                method === 'http.abort'
                    ? Promise.resolve({ success: true, cancelled: true })
                    : new Promise((resolve) => { answer = resolve; }));
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');
            const controller = new AbortController();

            const promise = http.request('https://example.com/big', { signal: controller.signal });
            controller.abort();
            await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
            answer(receipt);
            await vi.waitFor(() =>
                expect(native.invoke).toHaveBeenCalledWith('http.abort', { requestId: 'req-7' }));
        });

        it('rejects at once for a signal that has already aborted', async () => {
            const native = makeNative();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            await expect(http.request('https://example.com/', { signal: AbortSignal.abort() }))
                .rejects.toMatchObject({ name: 'AbortError' });
            expect(native.invoke).not.toHaveBeenCalled();
        });
    });

    describe('http.fetch', () => {
        type Handler = (payload: unknown) => void;

        function nativeWithEvents(receipt: unknown = { success: true, requestId: 'f-1' }) {
            const native = makeNative();
            const handlers = new Map<string, Handler[]>();
            native.on.mockImplementation((event: string, h: Handler) => {
                handlers.set(event, [...(handlers.get(event) ?? []), h]);
            });
            native.invoke.mockImplementation((method: string) =>
                Promise.resolve(method === 'http.abort' ? { success: true, cancelled: true } : receipt));
            const emit = (event: string, payload: unknown) => {
                for (const h of handlers.get(event) ?? []) h(payload);
            };
            const bytes = (text: string) => btoa(text);
            return { native, emit, bytes };
        }

        it('streams the body and forwards the request', async () => {
            const { native, emit, bytes } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            const promise = http.fetch('https://api.example/v1/chat', {
                method: 'post',
                headers: { Authorization: 'Bearer k', 'X-Trace': '1' },
                body: '{"a":1}',
                fb2k: { idleTimeout: 1000 },
            });
            await vi.waitFor(() => expect(native.invoke).toHaveBeenCalled());
            expect(native.invoke).toHaveBeenCalledWith('http.fetch', {
                idleTimeout: 1000,
                url: 'https://api.example/v1/chat',
                method: 'POST',
                headers: {
                    authorization: 'Bearer k',
                    'x-trace': '1',
                    'content-type': 'text/plain;charset=UTF-8',
                },
                redirect: 'follow',
                body: '{"a":1}',
            });

            await Promise.resolve();
            emit('http:fetchHead', {
                requestId: 'f-1', status: 200, headers: { 'content-type': 'text/event-stream' },
                setCookie: ['sid=1'], url: 'https://api.example/v1/chat2', redirected: true, protocol: 'h2',
            });
            const response = await promise;
            emit('http:fetchChunk', { requestId: 'f-other', seq: 0, data: bytes('stray') });
            emit('http:fetchChunk', { requestId: 'f-1', seq: 0, data: bytes('hel') });
            emit('http:fetchChunk', { requestId: 'f-1', seq: 1, data: bytes('lo') });
            emit('http:fetchEnd', { requestId: 'f-1', success: true, bytes: 5 });

            expect(response.status).toBe(200);
            expect(response.url).toBe('https://api.example/v1/chat2');
            expect(response.redirected).toBe(true);
            expect(response.headers.get('content-type')).toBe('text/event-stream');
            expect(response.headers.getSetCookie()).toEqual(['sid=1']);
            expect(await response.text()).toBe('hello');
        });

        it('sends binary and FormData bodies as Base64 with their content type', async () => {
            const { native } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            void http.fetch('https://x.example/', { method: 'PUT', body: new Uint8Array([1, 2, 255]) });
            const form = new FormData();
            form.append('field', 'v');
            void http.fetch('https://x.example/', { method: 'POST', body: form });
            await vi.waitFor(() => expect(native.invoke).toHaveBeenCalledTimes(2));

            const [binary, multipart] = native.invoke.mock.calls.map((c) => c[1]);
            expect(binary.bodyBase64).toBe('AQL/');
            expect(binary.body).toBeUndefined();
            expect(multipart.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
            expect(atob(multipart.bodyBase64)).toContain('name="field"');
        });

        it('rejects requests the browser fetch also rejects, without calling the host', async () => {
            const { native } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            await expect(http.fetch('https://x.example/', { body: 'x' })).rejects.toBeInstanceOf(TypeError);
            await expect(http.fetch('https://x.example/', { method: 'TRACE' })).rejects.toBeInstanceOf(TypeError);
            await expect(http.fetch('https://x.example/', {
                method: 'POST', body: new ReadableStream(), duplex: 'half',
            } as RequestInit)).rejects.toBeInstanceOf(TypeError);
            expect(native.invoke).not.toHaveBeenCalled();
        });

        it.each([
            { kind: 'string', body: 'payload' },
            { kind: 'Blob', body: new Blob(['payload']) },
        ])('does not send a POST aborted while preparing a $kind body', async ({ body }) => {
            const { native } = nativeWithEvents({ success: false, error: 'Unexpected request' });
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');
            const controller = new AbortController();
            const reason = new Error('Upload cancelled');

            const promise = http.fetch('https://x.example/', { method: 'POST', body, signal: controller.signal });
            controller.abort(reason);

            await expect(promise).rejects.toBe(reason);
            expect(native.invoke).not.toHaveBeenCalled();
            expect(native.on).not.toHaveBeenCalledWith(expect.stringMatching(/^http:fetch/), expect.any(Function));
        });

        it('sends any method token, uppercasing only the standard methods and PATCH', async () => {
            const { native } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            void http.fetch('https://dav.example/', { method: 'PROPFIND' });
            void http.fetch('https://dav.example/', { method: 'mkcol' });
            void http.fetch('https://dav.example/', { method: 'patch', body: 'x' });
            await vi.waitFor(() => expect(native.invoke).toHaveBeenCalledTimes(3));
            expect(native.invoke.mock.calls.map((c) => c[1].method)).toEqual(['PROPFIND', 'mkcol', 'PATCH']);

            await expect(http.fetch('https://x.example/', { method: 'track' })).rejects.toBeInstanceOf(TypeError);
            await expect(http.fetch('https://x.example/', { method: 'GET /' })).rejects.toBeInstanceOf(TypeError);
            expect(native.invoke).toHaveBeenCalledTimes(3);
        });

        it('rejects a bodyFile together with a body or on GET', async () => {
            const { native } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            await expect(http.fetch('https://x.example/', {
                method: 'PUT', body: 'x', fb2k: { bodyFile: 'C:\\a.bin' },
            })).rejects.toBeInstanceOf(TypeError);
            await expect(http.fetch('https://x.example/', { fb2k: { bodyFile: 'C:\\a.bin' } }))
                .rejects.toBeInstanceOf(TypeError);
            expect(native.invoke).not.toHaveBeenCalled();
        });

        it('reports progress and ends the empty body once the file is saved', async () => {
            const { native, emit } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');
            const onProgress = vi.fn();

            const promise = http.fetch('https://x.example/big.flac', {
                fb2k: { saveTo: 'C:\\Music\\big.flac', onProgress },
            });
            await vi.waitFor(() => expect(native.invoke).toHaveBeenCalled());
            expect(native.invoke).toHaveBeenCalledWith('http.fetch', {
                saveTo: 'C:\\Music\\big.flac',
                url: 'https://x.example/big.flac',
                method: 'GET',
                headers: {},
                redirect: 'follow',
            });
            await Promise.resolve();
            emit('http:fetchHead', {
                requestId: 'f-1', status: 200, headers: { 'content-length': '10' }, url: 'https://x.example/big.flac',
                redirected: false, protocol: 'h2',
            });
            const response = await promise;
            emit('http:fetchProgress', { requestId: 'f-other', phase: 'receive', bytes: 1 });
            emit('http:fetchProgress', { requestId: 'f-1', phase: 'receive', bytes: 10, total: 10 });
            emit('http:fetchEnd', { requestId: 'f-1', success: true, bytes: 10, path: 'C:\\Music\\big.flac' });

            expect(await response.arrayBuffer()).toHaveProperty('byteLength', 0);
            expect(onProgress).toHaveBeenCalledTimes(1);
            expect(onProgress).toHaveBeenCalledWith({ phase: 'receive', bytes: 10, total: 10 });
            expect(native.off).toHaveBeenCalledTimes(4);
        });

        async function receiveHeaders(status: number, saveTo?: string) {
            const { native, emit } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');
            const url = 'https://x.example/empty';
            const promise = http.fetch(url, { fb2k: { saveTo } });
            emit('http:fetchHead', { requestId: 'f-1', status, headers: {}, url, redirected: false, protocol: 'h2' });
            return { native, emit, promise };
        }

        it.each([
            { status: 204, saveTo: undefined },
            { status: 304, saveTo: 'C:\\Music\\empty.txt' },
        ])('resolves a $status response at the headers when no file will be written', async ({ status, saveTo }) => {
            const { emit, promise } = await receiveHeaders(status, saveTo);
            const response = await promise;
            expect(response.status).toBe(status);
            expect(response.body).toBeNull();
            emit('http:fetchEnd', { requestId: 'f-1', success: true, bytes: 0 });
        });

        it.each([204, 205])('waits for saveTo to finish before resolving a %i response', async (status) => {
            const saveTo = 'C:\\Music\\empty.txt';
            const { native, emit, promise } = await receiveHeaders(status, saveTo);
            const resolved = vi.fn();
            void promise.then(resolved);
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
            expect(resolved).not.toHaveBeenCalled();

            emit('http:fetchEnd', { requestId: 'f-1', success: true, bytes: 0, path: saveTo });
            const response = await promise;
            expect(response.status).toBe(status);
            expect(response.body).toBeNull();
            expect(native.off).toHaveBeenCalledTimes(3);
        });

        it.each([204, 205])('rejects a %i response if saveTo fails after the headers', async (status) => {
            const { native, emit, promise } = await receiveHeaders(status, 'C:\\Music\\empty.txt');
            const end = { requestId: 'f-1', success: false, bytes: 0, error: 'Commit failed', code: 'OPERATION_FAILED' };
            emit('http:fetchEnd', end);

            await expect(promise).rejects.toMatchObject({ name: 'TypeError', cause: end });
            expect(native.off).toHaveBeenCalledTimes(3);
        });

        it('rejects with TypeError whose cause is the end payload', async () => {
            const { native, emit } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            const promise = http.fetch('https://x.example/');
            await vi.waitFor(() => expect(native.invoke).toHaveBeenCalled());
            await Promise.resolve();
            const end = { requestId: 'f-1', success: false, bytes: 0, error: 'Address not allowed', code: 'PERMISSION_DENIED' };
            emit('http:fetchEnd', end);
            await expect(promise).rejects.toMatchObject({ name: 'TypeError', message: 'Address not allowed', cause: end });
            expect(native.off).toHaveBeenCalledTimes(3);
        });

        it('replays events that arrive before the receipt', async () => {
            const native = makeNative();
            const handlers = new Map<string, Handler>();
            native.on.mockImplementation((event: string, h: Handler) => { handlers.set(event, h); });
            let answer: (value: unknown) => void = () => {};
            native.invoke.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');

            const promise = http.fetch('https://x.example/', { method: 'HEAD' });
            await vi.waitFor(() => expect(handlers.has('http:fetchEnd')).toBe(true));
            handlers.get('http:fetchHead')!({
                requestId: 'f-9', status: 204, headers: {}, url: 'https://x.example/', redirected: false,
                protocol: 'http/1.1',
            });
            handlers.get('http:fetchEnd')!({ requestId: 'f-9', success: true, bytes: 0 });
            answer({ success: true, requestId: 'f-9' });

            const response = await promise;
            expect(response.status).toBe(204);
            expect(response.body).toBeNull();
        });

        it('cancels the host request when the signal aborts', async () => {
            const { native, emit } = nativeWithEvents();
            vi.stubGlobal('window', { fb2k: native });
            const { http } = await import('./http.js');
            const controller = new AbortController();

            const promise = http.fetch('https://x.example/', { signal: controller.signal });
            await vi.waitFor(() => expect(native.invoke).toHaveBeenCalled());
            await Promise.resolve();
            emit('http:fetchHead', {
                requestId: 'f-1', status: 200, headers: {}, url: 'https://x.example/', redirected: false,
                protocol: 'http/1.1',
            });
            const response = await promise;
            controller.abort();
            await expect(response.text()).rejects.toMatchObject({ name: 'AbortError' });
            expect(native.invoke).toHaveBeenCalledWith('http.abort', { requestId: 'f-1' });
        });
    });
});
