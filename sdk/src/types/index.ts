/**
 * `foo-webview-sdk` — Aggregated type re-export.
 *
 * The package root re-exports everything here, so consumers import the types
 * from `foo-webview-sdk` itself:
 *
 * ```ts
 * import type { TrackInfo, FBEventName, FBEventPayloadMap } from
 *     'foo-webview-sdk';
 * ```
 *
 * Sub-modules:
 *
 * - {@link "./responses"} — domain models, response shapes, error envelope.
 * - {@link "./events"}    — event names, per-event payload shapes, the
 *                           master {@link "./events".FBEventPayloadMap}.
 * - {@link "./native"}    — `window.fb2k` ambient declaration. Imported here
 *                           for its global side effect (it augments
 *                           `interface Window`); no value re-export.
 *
 * SMP-compatibility types (`SmpEventName`, `SmpCompatApi`, the `declare
 * global` SMP classes) live in `src/smp/types.ts` and are not
 * re-exported here.
 */

// Side-effect import — installs `window.fb2k` typing onto the global
// `Window` interface for every module that depends on this barrel.
import './native.js';

export type * from './responses.js';
export type * from './events.js';
// Every declared method's `XxxParams`, `ApiParamsMap` (method name to params) and
// `ApiMethodMap` (method name to `[params, response]`).
export type * from './generated/params.js';
export type { ApiMethodMap } from './generated/index.js';
export type { NativeFb2k } from './native.js';
// Playback events add a playlist location or the time a play was counted to the track row.
export type { LocatedTrack, PlayedTrack, Track, TrackPartial } from './generated/schema-types.js';
export type { LibraryListDirectory, LibrarySortKey } from './generated/schema-types.js';
export type { PrefsValues, PrefsValuesPartial } from './generated/schema-types.js';
export type { TitleformatListPage } from './generated/schema-types.js';
// Colours of the Default UI or Columns UI host that holds a panel.
export type { HostColours, HostColourScheme } from './generated/schema-types.js';
export type {
    JitSessionSnapshot, JitSessionOperation, JitSessionAttempt,
    JitSessionNextEntry, JitSessionDiscovery,
} from './generated/schema-types.js';
export type {
    JitSessionCreateResponse, JitSessionClaimControlResponse, JitSessionDiscoverResponse,
    JitSessionGetCapabilitiesResponse, JitSessionGetStateResponse, JitSessionGetOperationResponse,
    JitSessionPlayResponse, JitSessionSetNextResponse, JitSessionSkipResponse,
    JitSessionStopResponse, JitSessionReleaseResponse,
} from './generated/responses.js';
