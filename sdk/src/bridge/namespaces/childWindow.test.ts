import { afterEach, describe, expect, it, vi } from 'vitest';

type Handler = (payload: { windowId: string; url?: string }) => void;
const handlers = new Map<string, Set<Handler>>();

vi.mock('../subscribe.js', () => ({
    subscribe: (event: string, handler: Handler) => {
        let set = handlers.get(event);
        if (!set) handlers.set(event, (set = new Set()));
        set.add(handler);
        return () => set!.delete(handler);
    },
}));

import { buildChildWindowUrl, openChildWindow } from './childWindow.js';

function emit(event: string, payload: { windowId: string; url?: string }) {
    for (const handler of [...(handlers.get(event) ?? [])]) handler(payload);
}

// The host parses these same addresses in tests/test_child_window_request.cpp.
describe('buildChildWindowUrl', () => {
    it('emits only the token for default options', () => {
        expect(buildChildWindowUrl('abc_123-XYZ', {})).toBe('about:blank#fb2k-child?token=abc_123-XYZ');
    });

    it('emits every option in the order the host sample uses', () => {
        expect(
            buildChildWindowUrl('t1', { frame: false, backdrop: 'mica', resizable: false, modal: true, title: '设置 A' }),
        ).toBe('about:blank#fb2k-child?token=t1&frame=0&backdrop=mica&resizable=0&modal=1&title=%E8%AE%BE%E7%BD%AE%20A');
    });
});

describe('openChildWindow', () => {
    afterEach(() => {
        handlers.clear();
        vi.unstubAllGlobals();
    });

    it('resolves with the window id announced for its own address and settles closed later', async () => {
        const child = { close: vi.fn() } as unknown as Window;
        const open = vi.fn(() => child);
        vi.stubGlobal('window', { open });

        const pending = openChildWindow({ width: 560, height: 640.4, modal: true });
        const [url, target, features] = open.mock.calls[0] as unknown as [string, string, string];
        expect(url).toMatch(/^about:blank#fb2k-child\?token=[0-9a-f]{24}&modal=1$/);
        expect(target).toBe('');
        expect(features).toBe('popup=yes,width=560,height=640');

        emit('window:popupOpened', { windowId: 'popup_9', url: 'about:blank#fb2k-child?token=other' });
        emit('window:popupOpened', { windowId: 'popup_3', url });
        const handle = await pending;
        expect(handle.window).toBe(child);
        expect(handle.windowId).toBe('popup_3');

        let closed = false;
        void handle.closed.then(() => (closed = true));
        emit('window:popupClosed', { windowId: 'popup_9' });
        await Promise.resolve();
        expect(closed).toBe(false);
        emit('window:popupClosed', { windowId: 'popup_3' });
        await handle.closed;
        expect(closed).toBe(true);
    });

    it('rejects when window.open returns null', async () => {
        vi.stubGlobal('window', { open: vi.fn(() => null) });
        await expect(openChildWindow()).rejects.toThrow('window.open returned null');
        expect(handlers.get('window:popupOpened')?.size ?? 0).toBe(0);
    });
});
