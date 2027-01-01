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

const settings = [
    ['fb-shuffle-button', '_handleClick', 'setOrder', 4, 'fb-shuffle-toggle'],
    ['fb-repeat-button', '_handleClick', 'setOrder', 1, 'fb-repeat-change'],
    ['fb-stop-after-current', '_handleClick', 'setStopAfterCurrent', true, 'fb-stop-after-current-toggle'],
    ['fb-playback-order', '_selectOrder', 'setOrder', 3, 'fb-order-change'],
    ['fb-playback-order', '_cycleOrder', 'setOrder', 1, 'fb-order-change'],
    ['fb-volume-control', '_toggleMute', 'toggleMute', undefined, 'fb-mute-toggle'],
    ['fb-volume-control', '_applyVolume', 'setVolume', 75, 'fb-volume-change'],
    ['fb-seek-bar', '_seekTo', 'seek', 75, 'fb-seek'],
] as const;

describe.each(settings)('%s · %s', (tag, action, method, value, event) => {
    const write = vi.fn();
    beforeEach(() => {
        vi.stubGlobal('HTMLElement', FakeElement);
        const player = {
            getOrder: async () => ({ success: true, order: 0 }),
            getStopAfterCurrent: async () => ({ success: true, enabled: false }),
            [method]: write,
        };
        vi.stubGlobal('window', { fb: { on: vi.fn(), invoke: vi.fn(), player } });
    });
    afterEach(() => {
        write.mockReset();
        _resetFbCacheForTests();
        vi.unstubAllGlobals();
    });

    it.each(['success', 'failure', 'rejection'])('reports only an accepted write (%s)', async (outcome) => {
        if (outcome === 'rejection') write.mockRejectedValue(new Error('Host unavailable'));
        else write.mockResolvedValue(outcome === 'success'
            ? { success: true }
            : { success: false, code: 'OPERATION_FAILED', error: 'Command failed' });
        const { defaultComponents } = await import('../register.js');
        const control = new defaultComponents[tag]();
        const dispatch = vi.spyOn(control, 'dispatchEvent');
        const update = vi.fn();
        Object.assign(control, { _select: { value: '3' }, _volume: 75, _updateVisual: update });
        const actions = control as unknown as Record<typeof action, (position: number) => Promise<void>>;
        await actions[action](75);

        expect(write.mock.calls).toEqual([value === undefined ? [] : [value]]);
        if (method === 'seek' || method === 'setVolume') expect(update).toHaveBeenCalledOnce();
        expect(dispatch.mock.calls.map(([e]) => e.type)).toEqual(outcome === 'success' ? [event] : []);
    });
});
