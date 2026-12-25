import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetFbCacheForTests } from '../runtime.js';
import { FakeElement } from './playlistViewHarness.js';

const commands = [
    { tag: 'fb-next-button', method: 'next', event: 'fb-next' },
    { tag: 'fb-prev-button', method: 'prev', event: 'fb-prev' },
    { tag: 'fb-stop-button', method: 'stop', event: 'fb-stop' },
    { tag: 'fb-queue-view', method: 'remove', event: 'fb-queue-remove' },
];

type CommandElement = HTMLElement & (
    | { _handleClick(): Promise<void> }
    | { _removeItem(index: number): Promise<void> }
);

describe.each(commands)('$tag host command', ({ tag, method, event }) => {
    const remove = method === 'remove';
    const command = vi.fn();

    beforeEach(() => {
        vi.stubGlobal('HTMLElement', FakeElement);
        vi.stubGlobal('window', {
            fb: { on: vi.fn(), invoke: vi.fn(), [remove ? 'queue' : 'player']: { [method]: command } },
        });
    });

    afterEach(() => {
        command.mockReset();
        _resetFbCacheForTests();
        vi.unstubAllGlobals();
    });

    async function activate() {
        const { defaultComponents } = await import('../register.js');
        const element = new defaultComponents[tag]() as CommandElement;
        const dispatch = vi.spyOn(element, 'dispatchEvent');
        if ('_removeItem' in element) await element._removeItem(2);
        else await element._handleClick();
        expect(command.mock.calls).toEqual([remove ? [2] : []]);
        return dispatch.mock.calls.map(([e]) => e);
    }

    it('announces the successful command once', async () => {
        command.mockResolvedValue(remove
            ? { success: true, removedIndex: 2, queueCount: 2, contentVersion: 'v2' }
            : { success: true });
        expect(await activate()).toMatchObject([
            { type: event, detail: remove ? { index: 2 } : {}, bubbles: true, composed: true },
        ]);
    });

    it('emits nothing for a resolved failure envelope', async () => {
        command.mockResolvedValue({
            success: false, code: remove ? 'INVALID_INDEX' : 'OPERATION_FAILED', error: 'Command failed',
        });
        expect(await activate()).toEqual([]);
    });

    it('emits nothing for a rejected command', async () => {
        command.mockRejectedValue(new Error('Host unavailable'));
        expect(await activate()).toEqual([]);
    });

    it('emits nothing when the command throws before returning a promise', async () => {
        command.mockImplementation(() => { throw new Error('Host unavailable'); });
        expect(await activate()).toEqual([]);
    });
});
