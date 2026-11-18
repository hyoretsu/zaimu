import {
	getTagsByEntity,
	replaceEntityTags,
	type TagSummary,
} from "~/modules/categories/application/tag-assignments";
import { isInvoicePayment } from "~/modules/credit-card-imports/domain/invoice-payment";
import {
	getDebtSplitInput,
	type getDebtSplitReturn,
	getDebtSplitReturns,
	replaceDebtSplit,
} from "~/modules/debts/application";
import { db, executeStatement, numeric, queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { matchesDuplicateTransactionShape, uniqueTransactionMatches } from "../domain/import-reconciliation";
import { indexDuplicateCandidates } from "./duplicate-candidate-index";

export const importItemTagEntityType = "TRANSACTION_IMPORT_ITEM";
export const transactionTypes = ["INCOME", "EXPENSE", "TRANSFER"] as const;
export const importItemTypes = [...transactionTypes, "YIELD"] as const;
export type TransactionType = (typeof transactionTypes)[number];
export type ImportItemType = (typeof importItemTypes)[number];

export const toDateKey = (value: Date | string) => new Date(value).toISOString().slice(0, 10);

export interface DuplicateCandidate {
	amount: number;
	createdAt: Date;
	paymentCreditCardId: string | null;
	date: Date;
	description: string | null;
	destinationFinancialAccountId: string | null;
	externalIds: string[];
	externalId?: string | null;
	id: string;
	isHidden: boolean;
	originFinancialAccountId: string | null;
	source: "IMPORT_ITEM" | "TRANSACTION";
	sourceImportId: string | null;
	storeName: string | null;
	time: string | null;
	tagIds: string[];
	tags: TagSummary[];
	debtSplit?: Awaited<ReturnType<typeof getDebtSplitReturn>>;
	type: ImportItemType;
}

export interface PotentialDuplicates {
	candidates: DuplicateCandidate[];
	reason: "DATE_AMOUNT" | "EXTERNAL_ID";
}

interface TransactionRow {
	amount: string;
	createdAt: Date;
	date: Date;
	description: string | null;
	destinationFinancialAccountId: string | null;
	id: string;
	isHidden: boolean;
	originFinancialAccountId: string | null;
	paymentCreditCardId: string | null;
	storeName: string | null;
	time: string | null;
	type: string;
}

type PendingItemRow = Omit<TransactionRow, "type"> & {
	externalId: string | null;
	isDuplicateIgnored: boolean;
	isReconciled: boolean;
	transactionImportId: string;
	type: string;
};

const transactionColumns = `t."id", t."amount", t."createdAt", t."paymentCreditCardId", t."date", t."description", t."isHidden", t."storeName", t."time", t."type", t."originFinancialAccountId", t."destinationFinancialAccountId"`;

/**
 * Looks up the possible duplicates of `items` among the account's transactions, the invoice payments
 * and the account's other pending import items. Only candidates sharing a date or an external id with
 * one of `items` are loaded, and tags/debt splits are fetched only for the candidates that matched.
 */
export async function getPotentialDuplicates(
	financialAccountId: string,
	items: Array<{
		amount: number | string;
		date: Date;
		description?: string | null;
		destinationFinancialAccountId: string | null;
		externalId: string | null;
		id: string;
		isDuplicateIgnored?: boolean;
		isReconciled?: boolean;
		originFinancialAccountId: string | null;
		type: ImportItemType;
	}>,
) {
	const checkable = items.filter(item => !item.isDuplicateIgnored && !item.isReconciled);
	const none = () =>
		new Map<string, PotentialDuplicates | null>(items.map(item => [item.id, null] as const));
	if (!checkable.length) return none();

	const dates = [...new Set(checkable.map(item => toDateKey(item.date)))];
	const externalIds = [...new Set(checkable.flatMap(item => (item.externalId ? [item.externalId] : [])))];
	const [accountTransactions, cardPayments, pendingItems] = await Promise.all([
		queryRaw<Record<string, unknown> & TransactionRow>(
			`SELECT ${transactionColumns}
			 FROM "Transaction" t
			 WHERE (t."originFinancialAccountId"=$1 OR t."destinationFinancialAccountId"=$1)
			   AND (t."date"=ANY($2::date[]) OR EXISTS (
			     SELECT 1 FROM "TransactionExternalReference" r
			     WHERE r."transactionId"=t."id" AND r."externalId"=ANY($3::varchar[])))`,
			[financialAccountId, dates, externalIds],
		),
		// Invoice payments are usually paid from another account of the user (e.g. a dedicated savings pot).
		queryRaw<Record<string, unknown> & TransactionRow>(
			`SELECT ${transactionColumns}
			 FROM "Transaction" t
			 JOIN "FinancialAccount" o ON o."id"=t."originFinancialAccountId"
			 WHERE t."paymentCreditCardId" IS NOT NULL AND t."originFinancialAccountId"<>$1
			   AND o."userId"=(SELECT "userId" FROM "FinancialAccount" WHERE "id"=$1)
			   AND (t."date"=ANY($2::date[]) OR EXISTS (
			     SELECT 1 FROM "TransactionExternalReference" r
			     WHERE r."transactionId"=t."id" AND r."externalId"=ANY($3::varchar[])))`,
			[financialAccountId, dates, externalIds],
		),
		queryRaw<PendingItemRow>(
			`SELECT i."id", i."amount", i."createdAt", i."paymentCreditCardId", i."date", i."description", i."isHidden",
			        i."storeName", i."time", i."type", i."originFinancialAccountId", i."destinationFinancialAccountId",
			        i."externalId", i."isDuplicateIgnored", i."isReconciled", i."transactionImportId"
			 FROM "TransactionImportItem" i
			 JOIN "TransactionImport" b ON b."id"=i."transactionImportId"
			 WHERE b."status"='PENDING' AND b."financialAccountId"=$1 AND NOT i."isReconciled"
			   AND (i."date"=ANY($2::date[]) OR i."externalId"=ANY($3::varchar[]))`,
			[financialAccountId, dates, externalIds],
		),
	]);

	const transactions = [...accountTransactions, ...cardPayments];
	const cardPaymentIds = new Set(cardPayments.map(payment => payment.id));
	const externalReferences = transactions.length
		? await queryRaw<{ externalId: string; transactionId: string }>(
				`SELECT "transactionId", "externalId" FROM "TransactionExternalReference" WHERE "transactionId"=ANY($1::text[])`,
				[transactions.map(transaction => transaction.id)],
			)
		: [];
	const externalIdsByTransaction = new Map<string, string[]>();
	for (const reference of externalReferences) {
		const ids = externalIdsByTransaction.get(reference.transactionId) ?? [];
		ids.push(reference.externalId);
		externalIdsByTransaction.set(reference.transactionId, ids);
	}

	const candidates: DuplicateCandidate[] = [
		...transactions.map(transaction => ({
			...transaction,
			amount: Number(transaction.amount), // Statement import is fiat-only.
			date: new Date(transaction.date),
			externalIds: externalIdsByTransaction.get(transaction.id) ?? [],
			source: "TRANSACTION" as const,
			sourceImportId: null,
			tagIds: [],
			tags: [],
			type: transaction.type as TransactionType,
		})),
		...pendingItems.map(item => ({
			...item,
			amount: Number(item.amount),
			date: new Date(item.date),
			externalIds: item.externalId ? [item.externalId] : [],
			source: "IMPORT_ITEM" as const,
			sourceImportId: item.transactionImportId,
			tagIds: [],
			tags: [],
			type: item.type as ImportItemType,
		})),
	];
	const candidateIndex = indexDuplicateCandidates(candidates);

	const matches = new Map<string, PotentialDuplicates | null>(
		items.map(item => {
			if (item.isDuplicateIgnored || item.isReconciled) return [item.id, null] as const;
			const isInvoice =
				item.type === "EXPENSE" && !!item.description && isInvoicePayment(item.description);
			const isSameAccount = (candidate: {
				destinationFinancialAccountId: string | null;
				id: string;
				originFinancialAccountId: string | null;
			}) =>
				candidate.originFinancialAccountId === financialAccountId ||
				candidate.destinationFinancialAccountId === financialAccountId ||
				(isInvoice && cardPaymentIds.has(candidate.id));
			const externalDuplicates = item.externalId
				? candidateIndex
						.external(item.externalId)
						.filter(
							candidate =>
								candidate.id !== item.id &&
								isSameAccount(candidate) &&
								candidate.externalIds.includes(item.externalId!),
						)
				: [];
			const dateAmountDuplicates = candidateIndex
				.dated(item)
				.filter(
					candidate =>
						candidate.id !== item.id &&
						isSameAccount(candidate) &&
						matchesDuplicateTransactionShape(item, candidate, financialAccountId) &&
						Number(candidate.amount) === Number(item.amount) &&
						toDateKey(candidate.date) === toDateKey(item.date),
				);
			const hasExternalDuplicates = externalDuplicates.length > 0;
			const duplicateCandidates = hasExternalDuplicates ? externalDuplicates : dateAmountDuplicates;
			return [
				item.id,
				duplicateCandidates.length
					? {
							candidates: duplicateCandidates,
							reason: hasExternalDuplicates ? "EXTERNAL_ID" : "DATE_AMOUNT",
						}
					: null,
			] as const;
		}),
	);

	// Tags and debt splits are only shown for the candidates that actually matched an item.
	const matched = new Map<string, DuplicateCandidate>();
	for (const duplicate of matches.values())
		for (const candidate of duplicate?.candidates ?? [])
			matched.set(`${candidate.source}:${candidate.id}`, candidate);
	const matchedCandidates = [...matched.values()];
	const transactionIds = matchedCandidates.filter(candidate => candidate.source === "TRANSACTION");
	const importItemIds = matchedCandidates.filter(candidate => candidate.source === "IMPORT_ITEM");
	if (!matchedCandidates.length) return matches;
	const [transactionTags, importItemTags, transactionDebtSplits, importItemDebtSplits] = await Promise.all([
		getTagsByEntity(
			"TRANSACTION",
			transactionIds.map(candidate => candidate.id),
		),
		getTagsByEntity(
			importItemTagEntityType,
			importItemIds.map(candidate => candidate.id),
		),
		getDebtSplitReturns(
			"transactionId",
			transactionIds.map(candidate => ({ amount: candidate.amount, id: candidate.id })),
		),
		getDebtSplitReturns(
			"transactionImportItemId",
			importItemIds.map(candidate => ({ amount: candidate.amount, id: candidate.id })),
		),
	]);
	for (const candidate of matchedCandidates) {
		const isTransaction = candidate.source === "TRANSACTION";
		const tags = (isTransaction ? transactionTags : importItemTags).get(candidate.id) ?? [];
		candidate.tags = tags;
		candidate.tagIds = tags.map(tag => tag.id);
		candidate.debtSplit =
			(isTransaction ? transactionDebtSplits : importItemDebtSplits).get(candidate.id) ?? null;
	}
	return matches;
}

/**
 * Links the pending items of an import that have exactly one unclaimed matching transaction, copying the
 * transaction's data onto the item. Runs once, when the import is created.
 */
export async function reconcileUniqueTransactions(
	userId: string,
	importId: string,
	financialAccountId: string,
) {
	await withRawTransaction(async () => {
		await queryRaw(`SELECT "id" FROM "FinancialAccount" WHERE "id"=$1 FOR UPDATE`, [financialAccountId]);
		const [pendingImport] = await queryRaw<{ id: string }>(
			`SELECT "id" FROM "TransactionImport" WHERE "id"=$1 AND "userId"=$2 AND "status"='PENDING' FOR UPDATE`,
			[importId, userId],
		);
		if (!pendingImport) return;
		const items = await queryRaw<Parameters<typeof getPotentialDuplicates>[1][number]>(
			`SELECT * FROM "TransactionImportItem" WHERE "transactionImportId"=$1`,
			[importId],
		);
		const reserved = await queryRaw<{ reconciledTransactionId: string }>(
			`SELECT i."reconciledTransactionId" FROM "TransactionImportItem" i
			 JOIN "TransactionImport" b ON b."id"=i."transactionImportId"
			 WHERE b."financialAccountId"=$1 AND b."status"='PENDING' AND i."reconciledTransactionId" IS NOT NULL`,
			[financialAccountId],
		);
		const duplicates = await getPotentialDuplicates(financialAccountId, items);
		for (const [itemId, original] of uniqueTransactionMatches(
			duplicates,
			new Set(reserved.map(item => item.reconciledTransactionId)),
		)) {
			await executeStatement(
				db.sql.public.TransactionImportItem.update({
					amount: numeric(original.amount),
					date: toDateKey(original.date),
					description: original.description,
					destinationFinancialAccountId: original.destinationFinancialAccountId,
					isHidden: original.isHidden,
					isReconciled: true,
					originFinancialAccountId: original.originFinancialAccountId,
					paymentCreditCardId: original.paymentCreditCardId,
					reconciledTransactionId: original.id,
					storeName: original.storeName,
					time: original.time,
					type: original.type,
					updatedAt: new Date(),
				})
					.where((fields, functions) => functions.eq(fields.id, itemId))
					.build(),
			);
			await replaceEntityTags({
				entityIds: [itemId],
				entityType: importItemTagEntityType,
				tagIds: original.tagIds,
			});
			await replaceDebtSplit({
				amount: Number(original.amount),
				split: (await getDebtSplitInput({ transactionId: original.id })) ?? null,
				target: { transactionImportItemId: itemId },
				userId,
			});
		}
	});
}
