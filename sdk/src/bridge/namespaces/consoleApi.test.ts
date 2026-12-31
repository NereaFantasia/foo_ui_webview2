import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function makeNative() {
    return {
        invoke: vi.fn().mockResolvedValue({ success: true }),
        on: vi.fn(),
        off: vi.fn(),
        _handleResponse: () => {
            /* dummy */
        },
    };
}

describe('consoleApi args', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('reads from the oldest retained line or after the given sequence', async () => {
        const native = makeNative();
        vi.stubGlobal('window', { fb2k: native });
        const { consoleApi } = await import('./consoleApi.js');
        const result = { success: true, lines: [{ seq: 7, text: 'ready' }], lastSeq: 7 };
        native.invoke.mockResolvedValueOnce(result);

        expect(await consoleApi.read()).toEqual(result);
        await consoleApi.read({ after: result.lastSeq });
        expect(native.invoke.mock.calls).toEqual([
            ['console.read', {}],
            ['console.read', { after: 7 }],
        ]);
    });

    it('subscribes without reading and detaches the same handler', async () => {
        const native = makeNative();
        vi.stubGlobal('window', { fb2k: native });
        const { consoleApi } = await import('./consoleApi.js');
        const handler = vi.fn();
        const off = consoleApi.onLines(handler);

        expect(native.invoke).not.toHaveBeenCalled();
        expect(native.on).toHaveBeenCalledWith('console:lines', handler);
        off();
        expect(native.off).toHaveBeenCalledWith('console:lines', handler);
    });

    it.each(['log', 'warn', 'error'] as const)(
        '%s sends a lone message as `message`',
        async (level) => {
            const native = makeNative();
            vi.stubGlobal('window', { fb2k: native });
            const { consoleApi } = await import('./consoleApi.js');

            await consoleApi[level]('hello');

            expect(native.invoke).toHaveBeenCalledWith(`console.${level}`, { message: 'hello' });
        },
    );

    // The host reads `args` only when `message` is absent, so extra values
    // must travel with the message inside `args`, not beside it.
    it.each(['log', 'warn', 'error'] as const)(
        '%s sends the message and extra values together as `args`',
        async (level) => {
            const native = makeNative();
            vi.stubGlobal('window', { fb2k: native });
            const { consoleApi } = await import('./consoleApi.js');

            await consoleApi[level]('count', 3, { a: [1] }, null);

            expect(native.invoke).toHaveBeenCalledWith(`console.${level}`, {
                args: ['count', 3, { a: [1] }, null],
            });
            expect(native.invoke.mock.calls[0][1]).not.toHaveProperty('message');
        },
    );
});
