// A press followed by FbBaseElement._trackPress ends exactly once, and reports
// whether it ended with a release.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeElement } from './playlistViewHarness.js';

type Tracker = {
    _trackPress(press: Event, onMove: (e: Event) => void, onEnd: (release: Event | null) => void): void;
    disconnectedCallback(): void;
};

const pointer = (type: string, pointerId = 1) => Object.assign(new Event(type), { pointerId });

describe('FbBaseElement._trackPress', () => {
    const onMove = vi.fn();
    const onEnd = vi.fn();
    let component: Tracker;

    beforeEach(async () => {
        onMove.mockReset();
        onEnd.mockReset();
        vi.stubGlobal('HTMLElement', FakeElement);
        vi.stubGlobal('document', new EventTarget());
        vi.resetModules();
        const { FbBaseElement } = await import('../FbBaseElement.js');
        component = new FbBaseElement() as unknown as Tracker;
        component._trackPress(pointer('pointerdown'), onMove, onEnd);
    });

    afterEach(() => vi.unstubAllGlobals());

    it('reports the moves and the release of its own pointer only', () => {
        const move = pointer('pointermove');
        const release = pointer('pointerup');
        for (const e of [pointer('pointermove', 2), pointer('pointerup', 2), move, release]) document.dispatchEvent(e);
        document.dispatchEvent(pointer('pointermove'));
        expect(onMove.mock.calls).toEqual([[move]]);
        expect(onEnd.mock.calls).toEqual([[release]]);
    });

    it.each([
        ['the browser cancels it', () => document.dispatchEvent(pointer('pointercancel'))],
        ['the component is removed', () => component.disconnectedCallback()],
    ])('ends without a release when %s', (_, interrupt) => {
        interrupt();
        document.dispatchEvent(pointer('pointerup'));
        expect(onEnd.mock.calls).toEqual([[null]]);
    });
});
