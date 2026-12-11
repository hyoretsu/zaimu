import { HttpException } from "~/shared/errors";
import { db, executeRaw, nullableNumeric, queryFirst, queryRaw } from "~/shared/infra/sql";
export async function createTransactionBatch(input: {
	id?: string;
	userId: string;
	financialAccountId: string;
	provider:
		| "BANK_SYNC"
		| "MERCADO_PAGO"
		| "NUBANK"
		| "GENERIC"
		| "BANCO_DO_BRASIL"
		| "INTER"
		| "PICPAY"
		| "BANCO_PAN"
		| "BTG_PACTUAL";
	fileName: string;
	periodStart?: Date | null;
	periodEnd?: Date | null;
}) {
	const row = await queryFirst(
		db.sql.public.TransactionImport.insert([
			{
				...input,
				periodEnd:
					input.periodEnd == null ? input.periodEnd : input.periodEnd.toISOString().slice(0, 10),
				periodStart:
					input.periodStart == null
						? input.periodStart
						: input.periodStart.toISOString().slice(0, 10),
				updatedAt: new Date(),
			},
		])
			.returning("id")
			.build(),
	);
	if (!row) throw new HttpException("Não foi possível criar a importação", 500);
	return row;
}
export async function createCreditCardBatch(input: {
	userId: string;
	creditCardId: string;
	provider: "BANK_SYNC" | "MERCADO_PAGO" | "NUBANK" | "BRADESCO" | "INTER" | "PICPAY" | "WILL_BANK";
	fileName: string;
	statementDate: Date;
	dueDate: Date;
	reportedPreviousBalance?: string | null;
}) {
	const row = await queryFirst(
		db.sql.public.CreditCardImport.insert([
			{
				...input,
				dueDate: input.dueDate.toISOString().slice(0, 10),
				reportedPreviousBalance:
					input.reportedPreviousBalance === undefined
						? undefined
						: nullableNumeric(input.reportedPreviousBalance),
				statementDate: input.statementDate.toISOString().slice(0, 10),
				updatedAt: new Date(),
			},
		])
			.returning("id")
			.build(),
	);
	if (!row) throw new HttpException("Não foi possível criar a importação", 500);
	return row;
}

/** Bank sync keeps one pending review batch per account, so every synced record lands in the same review. */
export async function findOrCreateBankSyncTransactionBatch(input: {
	financialAccountId: string;
	fileName: string;
	userId: string;
}) {
	await queryRaw("SELECT pg_advisory_xact_lock(hashtext($1))", [
		`bank-sync-batch:${input.financialAccountId}`,
	]);
	const pending = await queryRaw<{ id: string }>(
		`SELECT "id" FROM "TransactionImport" WHERE "userId"=$1 AND "financialAccountId"=$2 AND "provider"='BANK_SYNC' AND "status"='PENDING' ORDER BY "createdAt", "id"`,
		[input.userId, input.financialAccountId],
	);
	const [target, ...fragments] = pending;
	if (!target) return createTransactionBatch({ ...input, provider: "BANK_SYNC" });
	await mergeFragments(
		"TransactionImport",
		"TransactionImportItem",
		"transactionImportId",
		target.id,
		fragments,
	);
	return target;
}
/** Bank sync keeps one pending review batch per card statement (same closing and due dates). */
export async function findOrCreateBankSyncCardBatch(input: {
	creditCardId: string;
	dueDate: Date;
	fileName: string;
	/** Without the bank's closing and due dates every record would open its own batch by purchase date. */
	calendarKnown: boolean;
	statementDate: Date;
	userId: string;
}) {
	const dueDate = input.dueDate.toISOString().slice(0, 10);
	const statementDate = input.statementDate.toISOString().slice(0, 10);
	await queryRaw("SELECT pg_advisory_xact_lock(hashtext($1))", [`bank-sync-batch:${input.creditCardId}`]);
	const pending = await queryRaw<{ id: string }>(
		`SELECT "id" FROM "CreditCardImport" WHERE "userId"=$1 AND "creditCardId"=$2 AND "provider"='BANK_SYNC' AND "status"='PENDING' AND ($5::boolean = false OR ("statementDate"=$3::date AND "dueDate"=$4::date)) AND "fileName"=$6 ORDER BY "createdAt", "id"`,
		[input.userId, input.creditCardId, statementDate, dueDate, input.calendarKnown, input.fileName],
	);
	const [target, ...fragments] = pending;
	if (!target) {
		const { calendarKnown: _calendarKnown, ...batch } = input;
		return createCreditCardBatch({ ...batch, provider: "BANK_SYNC" });
	}
	await mergeFragments(
		"CreditCardImport",
		"CreditCardImportItem",
		"creditCardImportId",
		target.id,
		fragments,
	);
	return target;
}

/** Folds batches created before reuse existed (one per record) into the surviving batch. */
async function mergeFragments(
	batchTable: "CreditCardImport" | "TransactionImport",
	itemTable: "CreditCardImportItem" | "TransactionImportItem",
	itemColumn: "creditCardImportId" | "transactionImportId",
	targetId: string,
	fragments: { id: string }[],
) {
	if (fragments.length === 0) return;
	const ids = fragments.map(fragment => fragment.id);
	await executeRaw(`UPDATE "${itemTable}" SET "${itemColumn}"=$1 WHERE "${itemColumn}"=ANY($2::text[])`, [
		targetId,
		ids,
	]);
	await executeRaw(`UPDATE "BankSyncRecord" SET "importId"=$1 WHERE "importId"=ANY($2::text[])`, [
		targetId,
		ids,
	]);
	await executeRaw(`DELETE FROM "${batchTable}" WHERE "id"=ANY($1::text[])`, [ids]);
}
