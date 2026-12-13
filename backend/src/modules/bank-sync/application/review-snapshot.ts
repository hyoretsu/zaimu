import type { CardCalendar } from "@zaimu/finance/credit-card";
import { purchaseStatementDates } from "@zaimu/finance/credit-purchase";
import { findOrCreateBankSyncCardBatch } from "~/modules/transaction-imports/application/import-batches";
import { executeRaw, queryRaw } from "~/shared/infra/sql";
import type { NormalizedRecord } from "../domain/normalize";
import { sameSnapshot } from "./local-snapshot";

export async function reviewSnapshot(itemId: string, card: boolean) {
	const table = card ? "CreditCardImportItem" : "TransactionImportItem";
	const debtColumn = card ? "creditCardImportItemId" : "transactionImportItemId";
	const [row] = await queryRaw<{ snapshot: Record<string, unknown> }>(
		`SELECT jsonb_build_object('review', to_jsonb(i), 'calendar', ${card ? `(SELECT jsonb_build_object('statementDate',b."statementDate",'dueDate',b."dueDate") FROM "CreditCardImport" b WHERE b."id"=i."creditCardImportId")` : `'null'::jsonb`}, 'tags', COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t."id") FROM "TagAssignment" t WHERE t."entityId"=i."id"), '[]'::jsonb), 'debt', COALESCE((SELECT jsonb_agg(to_jsonb(d) ORDER BY d."id") FROM "DebtSplit" d WHERE d."${debtColumn}"=i."id"), '[]'::jsonb)) AS snapshot FROM "${table}" i WHERE i."id"=$1 FOR UPDATE OF i`,
		[itemId],
	);
	return row?.snapshot ?? null;
}
export async function refreshUntouchedReview(
	record: { id: string; reviewItemId: string | null; appliedSnapshot: Record<string, unknown> | null },
	remote: NormalizedRecord,
) {
	if (!record.reviewItemId || !record.appliedSnapshot?.review) return;
	const card = "creditCardImportId" in (record.appliedSnapshot.review as Record<string, unknown>);
	if (!sameSnapshot(await reviewSnapshot(record.reviewItemId, card), record.appliedSnapshot)) return;
	if (card) {
		await executeRaw(
			`UPDATE "CreditCardImportItem" SET "purchaseDate"=$2, "time"=$3, "description"=$4, "totalAmount"=$5, "installments"=$6, "currentInstallment"=$7, "installmentAmount"=$8, "isStatementCharge"=$9, "metadataMissing"=$10::jsonb, "storeName"=$11, "updatedAt"=now() WHERE "id"=$1`,
			[
				record.reviewItemId,
				remote.date,
				remote.time,
				remote.description.slice(0, 500),
				remote.totalAmount ?? 0,
				Math.max(1, remote.installments),
				Math.max(1, remote.installmentNumber),
				remote.amount,
				remote.operation === "CHARGE",
				JSON.stringify(remote.incomplete),
				remote.storeName,
			],
		);
		await moveToStatementBatch(
			record.reviewItemId,
			remote.statementDate ?? remote.date,
			remote.dueDate ?? remote.date,
		);
	} else {
		await executeRaw(
			`UPDATE "TransactionImportItem" SET "amount"=$2, "date"=$3, "time"=$4, "description"=$5, "type"=$6, "originFinancialAccountId"=$7, "destinationFinancialAccountId"=$8, "storeName"=$9, "updatedAt"=now() WHERE "id"=$1`,
			[
				record.reviewItemId,
				Math.abs(remote.amount),
				remote.date,
				remote.time,
				remote.description.slice(0, 1000),
				remote.amount < 0 ? "EXPENSE" : "INCOME",
				remote.amount < 0
					? ((record.appliedSnapshot.review as Record<string, unknown>).originFinancialAccountId ??
						(record.appliedSnapshot.review as Record<string, unknown>)
							.destinationFinancialAccountId)
					: null,
				remote.amount >= 0
					? ((record.appliedSnapshot.review as Record<string, unknown>).originFinancialAccountId ??
						(record.appliedSnapshot.review as Record<string, unknown>)
							.destinationFinancialAccountId)
					: null,
				remote.amount < 0 ? remote.storeName : null,
			],
		);
	}
	await executeRaw(`UPDATE "BankSyncRecord" SET "appliedSnapshot"=$2::jsonb WHERE "id"=$1`, [
		record.id,
		JSON.stringify(await reviewSnapshot(record.reviewItemId, card)),
	]);
}

/** The bank corrected the bill dates: the draft follows them into the batch of its real statement. */
async function moveToStatementBatch(itemId: string, statementDate: string, dueDate: string) {
	const [row] = await queryRaw<{
		batchId: string;
		creditCardId: string;
		dueDate: string;
		provider: string;
		statementDate: string;
		userId: string;
	}>(
		`SELECT b."id" AS "batchId", b."userId", b."creditCardId", b."provider", to_char(b."statementDate",'YYYY-MM-DD') AS "statementDate", to_char(b."dueDate",'YYYY-MM-DD') AS "dueDate" FROM "CreditCardImportItem" i JOIN "CreditCardImport" b ON b."id"=i."creditCardImportId" WHERE i."id"=$1`,
		[itemId],
	);
	if (!row || (row.statementDate === statementDate && row.dueDate === dueDate)) return;
	if (row.provider !== "BANK_SYNC") {
		await executeRaw(`UPDATE "CreditCardImport" SET "statementDate"=$2, "dueDate"=$3 WHERE "id"=$1`, [
			row.batchId,
			statementDate,
			dueDate,
		]);
		return;
	}
	const target = await findOrCreateBankSyncCardBatch({
		calendarKnown: true,
		creditCardId: row.creditCardId,
		dueDate: new Date(`${dueDate}T00:00:00Z`),
		fileName: "Sincronização bancária - revisão",
		statementDate: new Date(`${statementDate}T00:00:00Z`),
		userId: row.userId,
	});
	if (target.id === row.batchId) return;
	await executeRaw(`UPDATE "CreditCardImportItem" SET "creditCardImportId"=$2 WHERE "id"=$1`, [
		itemId,
		target.id,
	]);
	await executeRaw(`UPDATE "BankSyncRecord" SET "importId"=$2 WHERE "reviewItemId"=$1`, [
		itemId,
		target.id,
	]);
	await executeRaw(
		`DELETE FROM "CreditCardImport" b WHERE b."id"=$1 AND NOT EXISTS (SELECT 1 FROM "CreditCardImportItem" i WHERE i."creditCardImportId"=b."id")`,
		[row.batchId],
	);
}

/**
 * Drafts parked in a batch without a statement (the bank had no bill when they were read) move to the statement
 * the card rules put their purchase in. Incremental reads never see them again, so this runs on every sync.
 */
export async function reallocateUnbilledDrafts(creditCardId: string, card: CardCalendar) {
	const drafts = await queryRaw<{
		appliedSnapshot: Record<string, unknown> | null;
		id: string;
		purchaseDate: string;
	}>(
		`SELECT i."id", to_char(i."purchaseDate",'YYYY-MM-DD') AS "purchaseDate", r."appliedSnapshot" FROM "CreditCardImportItem" i JOIN "CreditCardImport" b ON b."id"=i."creditCardImportId" LEFT JOIN "BankSyncRecord" r ON r."reviewItemId"=i."id" WHERE b."creditCardId"=$1 AND b."provider"='BANK_SYNC' AND b."status"='PENDING' AND b."fileName" LIKE '%sem calendário%' ORDER BY i."id"`,
		[creditCardId],
	);
	let moved = 0;
	for (const draft of drafts) {
		let dates: { dueDate: string; statementDate: string };
		try {
			dates = purchaseStatementDates(card, draft.purchaseDate);
		} catch {
			continue;
		}
		const untouched =
			draft.appliedSnapshot !== null &&
			sameSnapshot(await reviewSnapshot(draft.id, true), draft.appliedSnapshot);
		await moveToStatementBatch(draft.id, dates.statementDate, dates.dueDate);
		await executeRaw(
			`UPDATE "CreditCardImportItem" SET "metadataMissing"=COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements("metadataMissing") e WHERE e<>'"calendar"'::jsonb),'[]'::jsonb) WHERE "id"=$1`,
			[draft.id],
		);
		if (untouched)
			await executeRaw(
				`UPDATE "BankSyncRecord" SET "appliedSnapshot"=$2::jsonb WHERE "reviewItemId"=$1`,
				[draft.id, JSON.stringify(await reviewSnapshot(draft.id, true))],
			);
		moved++;
	}
	return moved;
}
