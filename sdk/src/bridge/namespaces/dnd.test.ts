import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('dnd resolution', () => {
    beforeEach(() => vi.resetModules());
    afterEach(() => vi.unstubAllGlobals());

    function setup() {
        const native = { invoke: vi.fn(), on: vi.fn(), off: vi.fn(), _handleResponse: vi.fn() };
        vi.stubGlobal('window', { fb2k: native });
        native.invoke.mockResolvedValue({ success: true, operationId: 'one', status: 'pending' });
        return native;
    }

    it('queries only an explicit hover session and preserves pending or unavailable results', async () => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        for (const state of ['pending', 'unavailable']) {
            const reply = { success: true, sessionId: 'drag', state, addability: 'unknown', basis: 'enter-file-list' };
            native.invoke.mockResolvedValue(reply);
            expect(await dnd.getHoverSummary('drag')).toEqual(reply);
            expect(native.invoke).toHaveBeenLastCalledWith('dnd.getHoverSummary', { sessionId: 'drag' });
        }
    });

    it('keeps region requests and revocation bound to the original receive session', async () => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        await dnd.setReceiveEnabled(true);
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.setReceiveEnabled', { enabled: true });
        const options = {
            sessionId: 'gesture', requestId: 'query', layoutVersion: 2, targetId: 'playlist',
            rect: { left: 10, top: 20, right: 110, bottom: 120 },
            viewport: { width: 800, height: 600, devicePixelRatio: 1.25, scale: 1,
                offsetX: 0, offsetY: 0, scrollX: 0, scrollY: 0 },
        };
        await dnd.setReceiveRegion(options);
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.setReceiveRegion', options);
        await dnd.revokeReceiveRegion('gesture', 2);
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.revokeReceiveRegion', { sessionId: 'gesture', layoutVersion: 2 });
        const snapshot = { success: true, enabled: true, status: 'accepted', operationId: 'owned' };
        native.invoke.mockResolvedValue(snapshot);
        expect(await dnd.getReceiveState()).toEqual(snapshot);
        const listener = vi.fn();
        const off = dnd.onReceiveChanged(listener);
        expect(native.on).toHaveBeenCalledWith('dnd:receiveChanged', listener);
        off();
        expect(native.off).toHaveBeenCalledWith('dnd:receiveChanged', listener);
    });

    it('passes COPY intent and IDs without rewriting the target or source', async () => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        await dnd.getPlaylistSnapshot('target', 2, 16);
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.getPlaylistSnapshot', { playlistGuid: 'target', start: 2, count: 16 });
        const intent = { resolveOperationId: 'source', playlistGuid: 'target', placement: 'insert' as const,
            position: 2, contentVersion: 'snapshot', clearSelection: true, selectInserted: true, focusInserted: false };
        await dnd.prepareCopy(intent);
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.prepareCopy', intent);
        for (const method of ['commitCopy', 'getCopyState', 'cancelCopy', 'releaseCopy'] as const) {
            await dnd[method]('ticket');
            expect(native.invoke).toHaveBeenLastCalledWith(`dnd.${method}`, { copyId: 'ticket' });
        }
    });

    it('subscribes to the declared COPY event and preserves partial outcomes', async () => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        const listener = vi.fn();
        const off = dnd.onCopyCompleted(listener);
        expect(native.on).toHaveBeenCalledWith('dnd:copyCompleted', listener);
        const result = { success: true, copyId: 'ticket', status: 'partial', insertedCount: 2,
            selectionApplied: false, failureCode: 'STALE_TARGET', undoHistoryMayHaveChanged: true };
        native.invoke.mockResolvedValue(result);
        expect(await dnd.getCopyState('ticket')).toEqual(result);
        off();
        expect(native.off).toHaveBeenCalledWith('dnd:copyCompleted', listener);
    });

    it('normalizes handles without interpreting a hash as a subsong', async () => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        await dnd.resolveAsync({ handles: ['E:\\a#2.wav', 'E:\\a.cue|subsong:2', { path: 'E:\\b.wav' }] });
        expect(native.invoke).toHaveBeenCalledWith('dnd.resolveAsync', { handles: [
            { path: 'E:\\a#2.wav', subsong: 0 }, { path: 'E:\\a.cue', subsong: 2 },
            { path: 'E:\\b.wav', subsong: 0 },
        ] });
    });

    it.each(['', '|subsong:2', 'E:\\a|subsong:-1', 'E:\\a|subsong:1.5', 'E:\\a|subsong:4294967296',
        'E:\\a|subsong:abc', 'E:\\a|subsong:', 'E:\\a\0.wav'])('rejects malformed handle %j without invoking', async handle => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        const result = await dnd.resolveAsync({ handles: [handle] });
        expect(result).toMatchObject({ success: false, code: 'INVALID_PARAMS' });
        expect(native.invoke).not.toHaveBeenCalled();
    });

    it.each([{ path: '' }, { path: 'E:\\a|subsong:2' }, { path: 'E:\\a', subsong: -1 },
        { path: 'E:\\a', subsong: 1.5 }, { path: 'E:\\a', subsong: 4294967296 }])('rejects malformed object %j', async handle => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        expect(await dnd.resolveAsync({ handles: [handle] })).toMatchObject({ success: false, code: 'INVALID_PARAMS' });
        expect(native.invoke).not.toHaveBeenCalled();
    });

    it('preserves empty arrays, noFilter, maximum subsong and business errors', async () => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        await dnd.resolveAsync({ paths: [], noFilter: true });
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.resolveAsync', { paths: [], noFilter: true });
        await dnd.resolveAsync({ handles: ['E:\\a|subsong:4294967295'] });
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.resolveAsync', { handles: [{ path: 'E:\\a', subsong: 4294967295 }] });
        const failure = { success: false, code: 'BUSY', error: 'busy' };
        native.invoke.mockResolvedValue(failure);
        expect(await dnd.resolveAsync({ handles: [] })).toEqual(failure);
    });

    it('receives completion before receipt and exposes the state recovery path', async () => {
        const native = setup();
        const listeners = new Set<(value: unknown) => void>();
        native.on.mockImplementation((_name, callback) => listeners.add(callback));
        native.off.mockImplementation((_name, callback) => listeners.delete(callback));
        const { dnd } = await import('./dnd.js');
        const callback = vi.fn();
        const off = dnd.onResolveCompleted(callback);
        const event = { operationId: 'one', status: 'ready', count: 0 };
        native.invoke.mockImplementation(async method => {
            if (method === 'dnd.resolveAsync') {
                for (const listener of listeners) listener(event);
                return { success: true, operationId: 'one', status: 'pending' };
            }
            return { success: true, status: 'ready', cancellationRequested: false, nativePending: false, count: 0 };
        });
        const receipt = await dnd.resolveAsync({ handles: [] });
        expect(receipt.success).toBe(true);
        expect(callback).toHaveBeenCalledWith(event);
        expect(await dnd.getResolveState('one')).toMatchObject({ status: 'ready', count: 0 });
        off();
        expect(listeners.size).toBe(0);
    });

    it('prepares a new playlist with its exact name and COPY options', async () => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        const options = { resolveOperationId: 'one', name: '', selectInserted: true, focusInserted: true };
        await dnd.prepareNewPlaylistCopy(options);
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.prepareNewPlaylistCopy', options);
    });

    it('passes operation IDs and paging fields to their declared methods', async () => {
        const native = setup();
        const { dnd } = await import('./dnd.js');
        await dnd.getResolvedItems('one', 10, 20);
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.getResolvedItems', { operationId: 'one', start: 10, count: 20 });
        await dnd.cancelResolve('one');
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.cancelResolve', { operationId: 'one' });
        await dnd.releaseResolved('one');
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.releaseResolved', { operationId: 'one' });
        await dnd.suggestPlaylistName('one');
        expect(native.invoke).toHaveBeenLastCalledWith('dnd.suggestPlaylistName', { operationId: 'one' });
    });
});

describe('dnd drag-out', () => {
    beforeEach(() => vi.resetModules());
    afterEach(() => vi.unstubAllGlobals());

    it('writes the token carrier and allows only copy', async () => {
        vi.stubGlobal('window', {});
        const { dnd } = await import('./dnd.js');
        const dataTransfer = { setData: vi.fn(), effectAllowed: 'all' };
        dnd.applyDragToken(dataTransfer as unknown as DataTransfer, 'token');
        expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'fb2k-dnd-token/1:token');
        expect(dataTransfer.effectAllowed).toBe('copy');
    });

    it('delivers refusals and outcomes to separate subscribers', async () => {
        const handlers = new Map<string, (payload: unknown) => void>();
        const native = {
            invoke: vi.fn(), off: vi.fn(), _handleResponse: vi.fn(),
            on: vi.fn((event: string, handler: (payload: unknown) => void) => handlers.set(event, handler)),
        };
        vi.stubGlobal('window', { fb2k: native });
        const { dnd } = await import('./dnd.js');
        const refused = vi.fn();
        const completed = vi.fn();
        dnd.onDragEnded(refused);
        dnd.onDragCompleted(completed);
        handlers.get('dnd:dragCompleted')?.({ result: 'copy' });
        expect(completed).toHaveBeenCalledWith({ result: 'copy' });
        expect(refused).not.toHaveBeenCalled();
    });
});
