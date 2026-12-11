import type { TransactionWindow } from "./remote";

/** Overlap re-read before the checkpoint: absorbs clock skew and provider delay between an update and its listing. */
export const INCREMENTAL_OVERLAP_MS = 24 * 60 * 60 * 1000;

/**
 * Window of one binding read: a webhook window wins; a full run or a binding never read completely
 * lists the whole history; otherwise only what the provider changed since the last complete read.
 */
export function incrementalWindow(
	syncedThrough: Date | null,
	full: boolean,
	scopeWindow: TransactionWindow | null,
): TransactionWindow | null {
	if (scopeWindow) return scopeWindow;
	if (full || !syncedThrough) return null;
	return { fromUpdatedAt: new Date(syncedThrough.getTime() - INCREMENTAL_OVERLAP_MS).toISOString() };
}
