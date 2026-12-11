import type { TransactionWindow } from "./remote";

/** Overlap re-read before the checkpoint: absorbs clock skew and provider delay between an update and its listing. */
export const INCREMENTAL_OVERLAP_MS = 24 * 60 * 60 * 1000;

/**
 * Window of one binding read, always open-ended up to now so a completed read can advance the checkpoint.
 * A full run, or a binding never read completely, lists the whole history. Otherwise the read starts
 * one overlap before the checkpoint; a webhook hint can only start it earlier, never later, so a
 * transaction whose webhook was lost is recovered by the next one for the same account.
 */
export function incrementalWindow(
	syncedThrough: Date | null,
	full: boolean,
	scopeWindow: TransactionWindow | null,
): TransactionWindow | null {
	if (full || !syncedThrough) return null;
	let from = syncedThrough.getTime() - INCREMENTAL_OVERLAP_MS;
	const hinted = scopeWindow?.fromUpdatedAt ? Date.parse(scopeWindow.fromUpdatedAt) : Number.NaN;
	if (!Number.isNaN(hinted)) from = Math.min(from, hinted);
	return { fromUpdatedAt: new Date(from).toISOString() };
}
