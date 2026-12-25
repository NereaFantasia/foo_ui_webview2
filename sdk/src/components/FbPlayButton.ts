import { FbBaseElement } from './FbBaseElement.js';
import { getFb } from './runtime.js';
import type { FbPauseDetail, FbPlayDetail } from './types.js';

/**
 * `<fb-play-button>` toggles playback and shows the action available on the next click.
 *
 * On connection the button subscribes to `playback:stateChanged` and calls
 * `fb.player.getState()`. It updates on every notification and when the
 * initial read resolves, even if the state repeats. Each update emits a
 * bubbling, composed event.
 *
 * - For `playing`, the button shows `pause-icon` and emits `fb-play`.
 *   The selector `fb-play-button[playing]` matches this state.
 * - For `paused`, `stopped` or a failure response without a state, the
 *   button clears `playing`, shows `play-icon` and emits `fb-pause`.
 *
 * A rejected initial read leaves the display unchanged and emits no event.
 * Activating the button calls `fb.player.toggle()`. The result of that call
 * never triggers either event directly.
 */
export class FbPlayButton extends FbBaseElement {
    private _btn!: HTMLButtonElement;
    private _playSlot!: HTMLSlotElement;
    private _pauseSlot!: HTMLSlotElement;

    protected override _buildDOM(): void {
        const root = this.shadowRoot;
        if (!root) return;
        root.innerHTML =
            `<style>${FbBaseElement.baseCSS}</style>` +
            `<button part="button" role="button" tabindex="0" aria-label="Play">` +
            `<slot name="play-icon">\u25B6</slot>` +
            `<slot name="pause-icon" hidden>\u23F8</slot>` +
            `</button>`;
        this._btn = this._$<HTMLButtonElement>('button')!;
        this._playSlot = this._$<HTMLSlotElement>('slot[name=play-icon]')!;
        this._pauseSlot = this._$<HTMLSlotElement>('slot[name=pause-icon]')!;
    }

    protected override _setupEvents(): void {
        this._listen(this._btn, 'click', () => {
            void this._handleClick();
        });
        this._listen<KeyboardEvent>(this._btn, 'keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                void this._handleClick();
            }
        });
    }

    protected override _subscribe(): void {
        this._sub('playback:stateChanged', (data) => {
            this._update(data?.state === 'playing');
        });
        // Host events can still update the button if the initial state request fails.
        getFb()
            .player.getState()
            .then((s) => {
                this._update((s as { state?: string })?.state === 'playing');
            })
            .catch(() => {
                /* A rejected initial read leaves the current display unchanged. */
            });
    }

    private async _handleClick(): Promise<void> {
        try {
            await getFb().player.toggle();
        } catch {
            /* A rejected toggle does not change the button state here. */
        }
    }

    private _update(isPlaying: boolean): void {
        this._playSlot.hidden = isPlaying;
        this._pauseSlot.hidden = !isPlaying;
        this._btn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
        if (isPlaying) {
            this.setAttribute('playing', '');
            this._emit<FbPlayDetail>('fb-play', {});
        } else {
            this.removeAttribute('playing');
            this._emit<FbPauseDetail>('fb-pause', {});
        }
    }
}
