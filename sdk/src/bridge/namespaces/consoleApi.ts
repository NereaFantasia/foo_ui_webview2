import { call } from '../call.js';
import { subscribe } from '../subscribe.js';
import type { ConsoleLinesPayload } from '../../types/events.js';
import type {
    ConsoleErrorParams,
    ConsoleLogParams,
    ConsoleReadParams,
    ConsoleWarnParams,
} from '../../types/generated/params.js';

/**
 * Builds the call parameters: the message alone as `message`, or, when extra
 * values follow, everything as `args`, because the host reads `args` only
 * when `message` is absent.
 */
function lineParams(
    message: string,
    args: NonNullable<ConsoleLogParams['args']>,
): ConsoleLogParams & ConsoleWarnParams & ConsoleErrorParams {
    return args.length > 0 ? { args: [message, ...args] } : { message };
}

/**
 * Read and write messages in the foobar2000 console.
 *
 * With only `message`, `log`, `warn` and `error` write the message
 * as it is. With extra values, the line is the message followed by each
 * value, separated by spaces: strings as they are, any other JSON value as
 * its JSON text, like the browser console.
 *
 * NB: file is named `consoleApi.ts` to avoid shadowing the global
 * `console` symbol in this module scope; consumed as `fb.console` on
 * the runtime aggregate object.
 */
export const consoleApi = {
    /**
     * Read the last 1000 lines, optionally starting after a sequence number.
     * The first read enables new-line events for all windows in this session.
     * Lines may contain local paths, URLs and messages from other components.
     */
    read: (options: ConsoleReadParams = {}) => call('console.read', options),
    /**
     * Subscribe to batches of up to 200 lines and return an unsubscribe function.
     * Call `read()` to start delivery. Writing to the console from the handler
     * triggers another event.
     */
    onLines: (handler: (data: ConsoleLinesPayload) => void) =>
        subscribe('console:lines', handler),
    /** Writes a line prefixed with `[WebView]`. */
    log: (message: string, ...args: NonNullable<ConsoleLogParams['args']>) =>
        call('console.log', lineParams(message, args)),
    /** Writes a warning line prefixed with `[WebView][WARN]`. */
    warn: (message: string, ...args: NonNullable<ConsoleWarnParams['args']>) =>
        call('console.warn', lineParams(message, args)),
    /** Writes an error line prefixed with `[WebView][ERROR]`. */
    error: (message: string, ...args: NonNullable<ConsoleErrorParams['args']>) =>
        call('console.error', lineParams(message, args)),
};
