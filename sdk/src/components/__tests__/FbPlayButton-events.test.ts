import { afterEach, describe, expect, it, vi } from 'vitest';
import { _resetFbCacheForTests } from '../runtime.js';
import { FakeElement, settle } from './playlistViewHarness.js';

type State = 'playing' | 'paused' | 'stopped';

async function mount(getState: () => Promise<unknown>) {
    const toggle = vi.fn();
    const on = vi.fn<(name: string, receive: (data: { state: State }) => void) => void>();
    vi.stubGlobal('HTMLElement', FakeElement);
    vi.stubGlobal('window', { fb: { on, invoke: vi.fn(), player: { getState, toggle } } });
    const { FbPlayButton } = await import('../FbPlayButton.js');
    const element = new FbPlayButton();
    const button = Object.assign(new EventTarget(), { setAttribute: vi.fn() });
    const slots = {
        'slot[name=play-icon]': { hidden: false },
        'slot[name=pause-icon]': { hidden: true },
    };
    Object.assign(element.shadowRoot!, {
        querySelector: (selector: keyof typeof slots | 'button') =>
            selector === 'button' ? button : slots[selector],
    });
    const dispatch = vi.spyOn(element, 'dispatchEvent');
    element.connectedCallback();
    expect(on).toHaveBeenCalledWith('playback:stateChanged', expect.any(Function));
    const receive = on.mock.calls[0]![1];
    return {
        element, button, slots, toggle,
        notify: (state: State) => receive({ state }),
        events: () => dispatch.mock.calls.map(([event]) => event),
    };
}

describe('fb-play-button state notifications', () => {
    afterEach(() => {
        _resetFbCacheForTests();
        vi.unstubAllGlobals();
    });

    it.each([
        { state: 'playing', type: 'fb-play', playing: true },
        { state: 'paused', type: 'fb-pause', playing: false },
        { state: 'stopped', type: 'fb-pause', playing: false },
    ])('announces the initial $state state', async ({ state, type, playing }) => {
        const view = await mount(async () => ({ success: true, state }));
        await settle();
        expect(view.events()).toMatchObject([{ type, detail: {}, bubbles: true, composed: true }]);
        expect(view.element.getAttribute('playing')).toBe(playing ? '' : null);
        expect(view.slots['slot[name=play-icon]'].hidden).toBe(playing);
        expect(view.slots['slot[name=pause-icon]'].hidden).toBe(!playing);
    });

    it('reports every notification even when the displayed state stays the same', async () => {
        const view = await mount(async () => ({ success: true, state: 'playing' }));
        await settle();
        view.notify('playing');
        view.notify('paused');
        view.notify('stopped');
        view.notify('stopped');
        expect(view.events().map(event => event.type)).toEqual([
            'fb-play', 'fb-play', 'fb-pause', 'fb-pause', 'fb-pause',
        ]);
        expect(view.element.getAttribute('playing')).toBeNull();
    });

    it('treats an initial failure envelope without a state as not playing', async () => {
        let resolveRead!: (result: unknown) => void;
        const view = await mount(() => new Promise(resolve => { resolveRead = resolve; }));
        view.notify('playing');
        resolveRead({ success: false, code: 'NOT_SUPPORTED', error: 'Unavailable' });
        await settle();
        expect(view.events().map(event => event.type)).toEqual(['fb-play', 'fb-pause']);
        expect(view.element.getAttribute('playing')).toBeNull();
        view.notify('playing');
        expect(view.element.getAttribute('playing')).toBe('');
    });

    it('keeps a state notification that arrives before the initial read rejects', async () => {
        let rejectRead!: (error: Error) => void;
        const view = await mount(() => new Promise((_, reject) => { rejectRead = reject; }));
        view.notify('playing');
        rejectRead(new Error('Host unavailable'));
        await settle();
        expect(view.events().map(event => event.type)).toEqual(['fb-play']);
        expect(view.element.getAttribute('playing')).toBe('');
    });

    it('waits for a state notification regardless of how the toggle settles', async () => {
        const view = await mount(async () => ({ success: true, state: 'stopped' }));
        await settle();
        view.toggle
            .mockResolvedValueOnce({ success: true, isPlaying: true })
            .mockResolvedValueOnce({ success: false, code: 'OPERATION_FAILED', error: 'Unavailable' })
            .mockRejectedValueOnce(new Error('Host unavailable'));
        for (let i = 0; i < 3; ++i) {
            view.button.dispatchEvent(new Event('click'));
            await settle();
            expect(view.events().map(event => event.type)).toEqual(['fb-pause']);
            expect(view.element.getAttribute('playing')).toBeNull();
        }
        expect(view.toggle).toHaveBeenCalledTimes(3);
        view.notify('playing');
        expect(view.events().map(event => event.type)).toEqual(['fb-pause', 'fb-play']);
    });
});
