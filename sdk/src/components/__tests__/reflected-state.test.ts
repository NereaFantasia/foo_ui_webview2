import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { _resetFbCacheForTests } from '../runtime.js';
import { FakeElement, makeFb, playingAt } from './playlistViewHarness.js';

beforeEach(() => {
    vi.stubGlobal('HTMLElement', FakeElement);
});
afterEach(() => {
    vi.useRealTimers();
    _resetFbCacheForTests();
    vi.unstubAllGlobals();
});

it('clears both popup attributes only when the matching window closes', async () => {
    const host = makeFb(playingAt(0, 0));
    const ui = {
        createPopup: async () => ({ success: true, windowId: 'own' }),
        closePopup: async () => ({ success: true }),
    };
    vi.stubGlobal('window', { fb: { ...host.fb, ui } });
    const { FbPopupPanel } = await import('../FbPopupPanel.js');
    const panel = new FbPopupPanel();
    Object.assign(panel, { hasAttribute: () => false });
    (panel as unknown as { _subscribe(): void })._subscribe();
    expect(await panel.open()).toBe('own');
    await panel.close();
    host.emit('window:popupClosed', { windowId: 'other' });
    expect(panel.getAttribute('window-id')).toBe('own');
    expect(panel.getAttribute('open')).toBe('');

    const dispatch = vi.spyOn(panel, 'dispatchEvent');
    host.emit('window:popupClosed', { windowId: 'own' });
    expect(panel.windowId).toBeNull();
    expect(panel.getAttribute('open')).toBeNull();
    expect(panel.getAttribute('window-id')).toBeNull();
    expect(dispatch.mock.calls[0][0]).toMatchObject({ type: 'fb-popup-close', detail: { windowId: 'own' } });
});

it('clears the old waveform error as soon as the next load starts', async () => {
    const generateFullWaveform = vi.fn()
        .mockRejectedValueOnce({ error: 'Decode failed' })
        .mockResolvedValueOnce({ success: true, waveform: [0.1, 0.2] });
    vi.stubGlobal('window', { fb: { on: vi.fn(), invoke: vi.fn(), audio: { generateFullWaveform } } });
    const { FbWaveform } = await import('../FbWaveform.js');
    const waveform = new FbWaveform();
    waveform.setAttribute('src', 'track');
    Object.assign(waveform, { isConnected: true, _drawWaveform: vi.fn() });
    const load = () => (waveform as unknown as { _loadWaveform(): Promise<void> })._loadWaveform();
    await load();
    expect(waveform.getAttribute('status')).toBe('failed');
    expect(waveform.getAttribute('error')).toBe('Decode failed');

    const retry = load();
    expect(waveform.getAttribute('status')).toBe('pending');
    expect.soft(waveform.getAttribute('error')).toBeNull();
    await retry;
    expect(waveform.getAttribute('status')).toBe('ready');
    expect(waveform.getAttribute('error')).toBeNull();
});

async function lyricsPanel() {
    vi.useFakeTimers();
    const host = makeFb(playingAt(0, 0));
    const getCurrentTrack = vi.fn().mockResolvedValue({ success: true, track: { path: 'first' } });
    const get = vi.fn().mockResolvedValue({ success: true, available: true, lyrics: 'one\ntwo', synced: false });
    vi.stubGlobal('window', { fb: { ...host.fb, player: { getCurrentTrack }, lyrics: { get } } });
    const { FbLyricsPanel } = await import('../FbLyricsPanel.js');
    const panel = new FbLyricsPanel();
    const row = () => ({ classList: { add: vi.fn(), remove: vi.fn() }, scrollIntoView: vi.fn() });
    Object.assign(panel, { _container: { innerHTML: '' }, _$$: () => [row(), row()] });
    (panel as unknown as { _subscribe(): void })._subscribe();
    await vi.advanceTimersByTimeAsync(0);
    return { panel, getCurrentTrack, get, emit: host.emit };
}

it('reflects -1 before the first timed lyric and when seeking before it', async () => {
    const { panel, emit } = await lyricsPanel();
    expect(panel.getAttribute('current-line')).toBe('-1');
    emit('playback:time', { position: 1 });
    expect(panel.getAttribute('current-line')).toBe('1');
    emit('playback:time', { position: -1 });
    expect(panel.getAttribute('current-line')).toBe('-1');
});

it.each(['loaded', 'unavailable', 'rejected', 'no track', 'failed track read'])(
    'resets the highlighted line across a track change (%s)', async (outcome) => {
        const { panel, getCurrentTrack, get, emit } = await lyricsPanel();
        emit('playback:time', { position: 1 });
        expect(panel.getAttribute('current-line')).toBe('1');
        getCurrentTrack.mockResolvedValue({ success: true, track: { path: 'next' } });
        if (outcome === 'unavailable') get.mockResolvedValueOnce({ success: true, available: false });
        if (outcome === 'rejected') get.mockRejectedValueOnce(new Error('Read failed'));
        if (outcome === 'no track') getCurrentTrack.mockResolvedValueOnce({ success: true, found: false });
        if (outcome === 'failed track read') getCurrentTrack.mockResolvedValueOnce({ success: false });

        emit('playback:trackChanged', { path: 'next' });
        emit('playback:time', { position: 0 });
        expect.soft(panel.getAttribute('current-line')).toBe('-1');
        await vi.advanceTimersByTimeAsync(350);
        expect(panel.getAttribute('current-line')).toBe('-1');
        expect(panel.getAttribute('has-lyrics')).toBe(outcome === 'loaded' ? '' : null);
        emit('playback:time', { position: 0 });
        expect(panel.getAttribute('current-line')).toBe(outcome === 'loaded' ? '0' : '-1');
    },
);
