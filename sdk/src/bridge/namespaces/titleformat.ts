import { call } from '../call.js';
import type { TitleformatListPage } from '../../types/generated/schema-types.js';

/**
 * `fields` is a `{ fieldName: pattern }` map mirroring the C++
 * `params["fields"]` object. Returned envelope carries one value per
 * field name plus `path` / `success`.
 */
export type TitleformatFieldMap = Record<string, string>;

function batchSource(paths: string[] | TitleformatListPage) {
    return Array.isArray(paths) ? { paths } : { list: paths };
}

/**
 * `titleformat` — title-format script evaluation namespace.
 */
export const titleformat = {
    /**
     * Evaluate a single pattern against one track, or against the playing
     * track when `path` is omitted or empty. Evaluating the playing track
     * also fills dynamic fields such as `%playback_time%` and stream
     * titles; with nothing playing it resolves `success: false` with
     * `code: 'NO_ACTIVE_ITEM'`.
     *
     * `infoAvailable: false` means the host could not get the track's info
     * (a remote path with nothing cached, or an unreadable file), so
     * tag-derived output is untrustworthy. See the SDK docs for what the
     * flag does not cover.
     */
    eval: (pattern: string, path?: string) =>
        call('titleformat.eval', {
            pattern,
            ...(path ? { path } : {}),
        }),
    /**
     * Evaluate a pattern for track paths or a page from `library.createList`.
     * List pages use cached information only. Each successful row reports
     * `infoAvailable`, which is false for missing or incomplete list metadata.
     */
    evalBatch: (pattern: string, paths: string[] | TitleformatListPage) =>
        call('titleformat.evalBatch', {
            pattern,
            ...batchSource(paths),
        }),
    /**
     * Evaluate one or more named patterns against a single track. The
     * `fields` argument maps each output key to a titleformat pattern
     * string (e.g. `{ artist: '%artist%', year: '$year(%date%)' }`).
     *
     * `infoAvailable: false` means tag-derived values are untrustworthy,
     * under the same conditions as {@link eval}. One flag covers the whole
     * merged script and never covers
     * foo_playcount virtual fields — see the SDK docs for the full
     * limitation. Keys of `fields` named `success`, `path` or
     * `infoAvailable` are dropped because the response fields of those
     * names take precedence; keys named `error` or `code` are kept, so
     * check `success` to tell a failure.
     */
    evalFields: (path: string, fields: TitleformatFieldMap) =>
        call('titleformat.evalFields', {
            path,
            fields,
        }),
    /**
     * Evaluate named patterns for track paths or a page from `library.createList`.
     * List pages use cached information only. An empty field map returns
     * no rows after the host checks that the document owns the list.
     *
     * Each successful row has one `infoAvailable` flag for all its fields.
     * It is false for missing or incomplete list metadata. The row's
     * `path`, `success` and `infoAvailable` take precedence over fields of
     * the same name. A field named `error` is kept, so check `success`.
     */
    evalFieldsBatch: (paths: string[] | TitleformatListPage, fields: TitleformatFieldMap) =>
        call(
            'titleformat.evalFieldsBatch',
            { ...batchSource(paths), fields },
        ),
    /** List commonly used title formatting fields, keyed by a readable name. */
    getBuiltinFields: () =>
        call('titleformat.getBuiltinFields'),
};
