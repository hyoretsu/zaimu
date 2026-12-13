import { queryRaw } from "~/shared/infra/sql";

/** What a review action left of a pending import, so the client patches its cache instead of re-reading it. */
export interface ImportReviewProgress {
	/** No item is left: the import is approved and the review is over. */
	finished: boolean;
	pendingItemCount: number;
	/** Items the action resolved (approved, discarded or consumed); they are no longer in the import. */
	removedItemIds: string[];
}

/** Counts the import's remaining items; inside a review transaction it sees that action's own result. */
export async function importReviewProgress(
	importId: string,
	removedItemIds: readonly string[],
): Promise<ImportReviewProgress> {
	const [row] = await queryRaw<{ count: number }>(
		`SELECT count(*)::int AS "count" FROM "CreditCardImportItem" WHERE "creditCardImportId"=$1`,
		[importId],
	);
	const pendingItemCount = Number(row?.count ?? 0);
	return {
		finished: pendingItemCount === 0,
		pendingItemCount,
		removedItemIds: [...new Set(removedItemIds)],
	};
}
