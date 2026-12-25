import { subscribe } from '../subscribe.js';

/** Options for {@link openChildWindow}. Sizes and positions are CSS pixels. */
export interface ChildWindowOptions {
    /** Outer width, frame included. Defaults to 400. */
    width?: number;
    /** Outer height, frame included. Defaults to 300. */
    height?: number;
    /** Left edge in screen coordinates. Omit `left` and `top` to center the window on its owner. */
    left?: number;
    /** Top edge in screen coordinates. */
    top?: number;
    /** Draw the native frame and caption. Defaults to `true`; frameless windows drag through CSS `app-region: drag`. */
    frame?: boolean;
    /** Backdrop material. Omitted, the popup default applies. */
    backdrop?: 'mica' | 'acrylic' | 'none';
    /** Let the user resize the window. Defaults to `true`. */
    resizable?: boolean;
    /** Disable the owner window while this window is shown. Defaults to `false`. */
    modal?: boolean;
    /** Window title. */
    title?: string;
}

/** A child window opened by {@link openChildWindow}. */
export interface ChildWindowHandle {
    /**
     * The child window. It starts as an empty document of the calling page's origin; render into
     * `window.document`. Elements created there belong to the child's JavaScript realm, so
     * `instanceof HTMLElement` checks from the calling page fail for them.
     */
    window: Window;
    /** Id for `window.*` methods that take `windowId`, such as `ui.setBounds` and `ui.closePopup`. */
    windowId: string;
    /** Settles once the window has closed, whoever closed it. */
    closed: Promise<void>;
}

/** How long {@link openChildWindow} waits for the host to create the window. */
export const OPEN_CHILD_WINDOW_TIMEOUT_MS = 10_000;

/** Build the request address the host parses; exported for tests. */
export function buildChildWindowUrl(token: string, options: ChildWindowOptions): string {
    const parts = [`token=${token}`];
    if (options.frame === false) parts.push('frame=0');
    if (options.backdrop) parts.push(`backdrop=${options.backdrop}`);
    if (options.resizable === false) parts.push('resizable=0');
    if (options.modal) parts.push('modal=1');
    if (options.title) parts.push(`title=${encodeURIComponent(options.title)}`);
    return `about:blank#fb2k-child?${parts.join('&')}`;
}

function windowFeatures(options: ChildWindowOptions): string {
    const features = ['popup=yes'];
    const add = (key: string, value: number | undefined) => {
        if (value !== undefined && Number.isFinite(value)) features.push(`${key}=${Math.round(value)}`);
    };
    add('width', options.width);
    add('height', options.height);
    add('left', options.left);
    add('top', options.top);
    return features.join(',');
}

function randomToken(): string {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Open a native window whose content the calling page renders directly, sharing its state: no
 * messages pass between the two. The host owns the frame, backdrop and owner window; the window
 * stays above the calling page's window and closes when that page navigates or reloads.
 *
 * Rejects when the host has not created the window within {@link OPEN_CHILD_WINDOW_TIMEOUT_MS},
 * for example when 8 popups are already open.
 */
export function openChildWindow(options: ChildWindowOptions = {}): Promise<ChildWindowHandle> {
    const url = buildChildWindowUrl(randomToken(), options);
    return new Promise<ChildWindowHandle>((resolve, reject) => {
        let child: Window | null = null;
        const timer = setTimeout(() => {
            offOpened();
            child?.close();
            reject(new Error('The host did not open the child window'));
        }, OPEN_CHILD_WINDOW_TIMEOUT_MS);

        const offOpened = subscribe('window:popupOpened', (payload) => {
            if (payload.url !== url || !child) return;
            offOpened();
            clearTimeout(timer);
            const windowId = payload.windowId;
            const closed = new Promise<void>((done) => {
                const offClosed = subscribe('window:popupClosed', (closedPayload) => {
                    if (closedPayload.windowId !== windowId) return;
                    offClosed();
                    done();
                });
            });
            resolve({ window: child, windowId, closed });
        });

        child = window.open(url, '', windowFeatures(options));
        if (!child) {
            offOpened();
            clearTimeout(timer);
            reject(new Error('window.open returned null'));
        }
    });
}
