import { call } from '../call.js';
import type { CredentialCreateParams } from '../../types/generated/params.js';

/**
 * `credential` — API keys, tokens and passwords saved for this page.
 *
 * Each template, development server and URL page has its own credentials,
 * encrypted for the current Windows user. A page reads the credentials saved
 * for it, and can send them anywhere: do not write them to logs or into prompts
 * for a language model. In Mock mode the console shows every call's parameters,
 * including credential values.
 */
export const credential = {
    /**
     * Ask the user to enter a credential in a host dialog, and save it under
     * `name`. Resolves with `{ saved }` after the user saves or cancels.
     */
    create: (opts: CredentialCreateParams) =>
        call('credential.create', opts),
    /**
     * Save a credential without asking the user, such as a token that a
     * sign-in request returned. Replaces a credential with the same name.
     */
    store: (name: string, fields: Record<string, string>) =>
        call('credential.store', { name, fields }),
    /**
     * Resolves with `{ found, fields, updatedAt }`. `found` is `false` when the
     * credential is not saved or cannot be decrypted.
     */
    get: (name: string) =>
        call('credential.get', { name }),
    /** Resolves with `{ credentials }`: each saved name with its `updatedAt`, without values. */
    list: () =>
        call('credential.list'),
    /** Delete a credential. Deleting one that is not saved succeeds. */
    remove: (name: string) =>
        call('credential.remove', { name }),
};
