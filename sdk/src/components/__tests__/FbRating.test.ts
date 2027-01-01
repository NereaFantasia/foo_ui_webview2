import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetFbCacheForTests } from '../runtime.js';
import { FakeElement, settle } from './playlistViewHarness.js';

async function rating() {
    const set = vi.fn().mockResolvedValue({ success: true });
    vi.stubGlobal('window', { fb: { on: vi.fn(), invoke: vi.fn(), rating: { set } } });
    const { FbRating } = await import('../FbRating.js');
    const element = new FbRating();
    const dispatch = vi.spyOn(element, 'dispatchEvent');
    element.setAttribute('max', '7');
    const stars = Array.from({ length: 7 }, (_, i) => ({
        dataset: { value: String(i + 1) }, setAttribute: vi.fn(),
    }));
    let target = stars[0];
    const container = Object.assign(new EventTarget(), { closest: () => target });
    Object.assign(element.shadowRoot!, { querySelector: () => container, querySelectorAll: () => stars });
    Object.assign(element, { _currentPath: 'track', _currentRating: 2, hasAttribute: () => false });
    const widget = element as unknown as { _buildDOM(): void; _setupEvents(): void; _updateStars(): void };
    widget._buildDOM();
    widget._setupEvents();
    widget._updateStars();
    const gesture = async (value: number, type: string, key?: string) => {
        target = stars[value - 1];
        container.dispatchEvent(Object.assign(new Event(type), { key }));
        await settle();
    };
    return { element, set, dispatch, stars, gesture };
}

describe('FbRating', () => {
    beforeEach(() => vi.stubGlobal('HTMLElement', FakeElement));
    afterEach(() => {
        _resetFbCacheForTests();
        vi.unstubAllGlobals();
    });

    it.each(['failure', 'rejection'])('keeps the committed rating on %s', async (outcome) => {
        const { element, set, dispatch, gesture } = await rating();
        if (outcome === 'failure') set.mockResolvedValueOnce({ success: false, error: 'Refused' });
        else set.mockRejectedValueOnce(new Error('Unavailable'));
        await gesture(5, 'click');
        expect(set).toHaveBeenCalledWith('track', 5);
        expect(element.getAttribute('value')).toBe('2');
        expect(dispatch).not.toHaveBeenCalled();
    });

    it.each([['click', undefined], ['keydown', 'Enter'], ['keydown', ' ']])(
        'renders all stars but ignores ratings above five on %s (%s)', async (type, key) => {
            const { element, set, dispatch, gesture } = await rating();
            expect(element.shadowRoot!.innerHTML.match(/part="star"/g)).toHaveLength(7);
            await gesture(6, type!, key);
            expect(set).not.toHaveBeenCalled();
            expect(dispatch).not.toHaveBeenCalled();
            expect(element.getAttribute('value')).toBe('2');
            await gesture(5, type!, key);
            await gesture(5, type!, key);
            expect(set.mock.calls).toEqual([['track', 5], ['track', 0]]);
            expect(dispatch.mock.calls.map(([e]) => (e as CustomEvent).detail.value)).toEqual([5, 0]);
        },
    );

    it('previews a rating without writing it and restores the committed stars on leave', async () => {
        const { stars, set, gesture, dispatch } = await rating();
        await gesture(4, 'mouseover');
        expect(stars[3].dataset).toHaveProperty('filled');
        await gesture(4, 'mouseleave');
        expect(stars[3].dataset).not.toHaveProperty('filled');
        expect(stars[1].dataset).toHaveProperty('filled');
        expect(set).not.toHaveBeenCalled();
        expect(dispatch).not.toHaveBeenCalled();
    });
});
