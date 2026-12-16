import { queryRaw } from "~/shared/infra/sql";
import type { Binding } from "./candidates";
import { type ExternalRecord, linkReconciledCardDraft } from "./process-record";

/**
 * Approves, without waiting for the next sync, the bank sync drafts of a card import that the review just matched
 * to a single purchase of the card: each one binds its record to that purchase and leaves the review.
 */
export async function linkReconciledBankSyncDrafts(userId: string, importId: string) {
	const rows = await queryRaw<ExternalRecord & { bindingId: string }>(
		`SELECT r.*, bd."id" AS "bindingId" FROM "BankSyncRecord" r JOIN "CreditCardImportItem" i ON i."id"=r."reviewItemId" JOIN "BankSyncBinding" bd ON bd."remoteAccountId"=r."remoteAccountId" AND bd."creditCardId" IS NOT NULL JOIN "BankSyncConnection" c ON c."id"=bd."connectionId" WHERE i."creditCardImportId"=$1 AND r."userId"=$2 AND c."userId"=$2 AND r."state"='REVIEW' AND i."reconciledCreditPurchaseId" IS NOT NULL`,
		[importId, userId],
	);
	for (const { bindingId, ...record } of rows) {
		const [binding] = await queryRaw<Binding>(`SELECT * FROM "BankSyncBinding" WHERE "id"=$1`, [
			bindingId,
		]);
		await linkReconciledCardDraft(userId, binding, record, record.snapshot);
	}
}
