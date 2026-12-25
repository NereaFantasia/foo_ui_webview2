import { call } from '../call.js';
import type {
    DialogConfirmParams,
    DialogOpenFileParams,
    DialogOpenFolderParams,
    DialogSaveFileParams,
} from '../../types/generated/params.js';

/**
 * `dialog` — file/folder pickers + confirm/prompt.
 */
export const dialog = {
    /**
     * Resolves with `{ success: true, canceled, filePaths }`; `filePaths` is empty when
     * cancelled. When the dialog cannot be shown at all it resolves with the failure
     * envelope `{ success: false, error, code }` instead. Until the page navigates or
     * reloads, it can read the chosen files even where path security would refuse them.
     */
    openFile: (opts?: DialogOpenFileParams) =>
        call('dialog.openFile', opts),
    /**
     * Resolves like {@link openFile}, with `filePath` (empty when cancelled) in place of `filePaths`.
     * Until the page navigates or reloads, it can also write and delete the chosen file.
     */
    saveFile: (opts?: DialogSaveFileParams) =>
        call('dialog.saveFile', opts),
    /**
     * Resolves like {@link openFile}, with `folderPath` (empty when cancelled) in place of `filePaths`.
     * Until the page navigates or reloads, it can read, write and delete everything in the chosen folder.
     */
    openFolder: (opts?: DialogOpenFolderParams) =>
        call('dialog.openFolder', opts),
    /**
     * Shows a modal confirmation dialog.
     *
     * Resolves with `{ response }`, the zero-based index of the clicked button
     * in `buttons`. The default button set is `['OK', 'Cancel']`, so `0` means
     * confirmed and `1` means cancelled - there is no `confirmed` flag.
     * The dialog has no close button and Escape does not dismiss it, so every
     * result comes from an actual button click. `-1` appears only when the
     * host could not show the dialog.
     */
    confirm: (opts?: DialogConfirmParams) =>
        call('dialog.confirm', opts),
};
