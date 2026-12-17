import Elysia, { t } from "elysia";
import { assertBalanceAccountOwnership, requireUserId } from "~/modules/auth";
import {
	discardExternalReviews,
	refreshAppliedSnapshots,
} from "~/modules/bank-sync/application/review-tracking";
import { recalculateStatementPayments } from "~/modules/creditCards/application/statement-payments";
import { calculateFinancialFees } from "~/modules/currencies/application/financial-fees";
import {
	financialAccountCurrency,
	type FinancialFee,
} from "~/modules/currencies/application/financial-money";
import {
	getDebtSplitInput,
	type getDebtSplitReturn,
	getDebtSplitReturns,
	linkTransactionToDebt,
	replaceDebtSplit,
} from "~/modules/debts/application";
import { applyRecurrenceToImportItem } from "~/modules/recurring/application/apply-recurrence-to-import-item";
import { associateRecurrence } from "~/modules/recurring/application/associate-recurrence";
import { getStoredRecurrence } from "~/modules/recurring/application/recurrences";
import { ApproveImportItemBody } from "~/modules/recurring/infra/elysia/RecurrenceDTO";
import { enqueueAccountsYieldRecalculations } from "~/modules/reference-rates/application/reference-rate-jobs";
import { resolveStore } from "~/modules/stores/application/resolve-store";
import {
	getTagsByEntity,
	normalizeTags,
	replaceEntityTags,
	tagEntityType,
} from "~/modules/tags/application/tag-assignments";
import { enqueueImportBatch, getImportBatch } from "~/modules/transaction-imports/application/jobs";
import {
	BatchUploadAccepted,
	BatchUploadReturn,
} from "~/modules/transaction-imports/infra/elysia/BatchUploadDTO";
import { HttpException } from "~/shared/errors";
import { distributedCache } from "~/shared/infra/cache";
import { rejectLegacyFinancialFields } from "~/shared/infra/elysia/strict-json-body";
import {
	db,
	executeStatement,
	nullableNumeric,
	numeric,
	queryFirst,
	queryRaw,
	queryRows,
	withRawTransaction,
	withTransaction,
} from "~/shared/infra/sql";
import {
	getPotentialDuplicates,
	importItemTagEntityType,
	type ImportItemType,
	toDateKey,
	type TransactionType,
} from "../../application/import-duplicates";
import {
	assertCreditCardStatementOwnership,
	assertImportItemIsNotReconciliationTarget,
	finalizeImportWhenEmpty,
	getReconciliationTargetIds,
	type ImportItemToApprove,
	persistImportItem,
	persistReconciledImportItem,
	prepareImportItem,
	type ReconciledImportTarget,
	removeImportItem,
	validateItemAccounts,
} from "../../application/import-service";
import { CreateTransactionImportBody, createUploadedTransactionImport } from "../../application/upload";
import {
	getTransferSuggestions,
	type TransferSuggestion,
	type TransferSuggestionItem,
	transferSuggestionRejectionKey,
} from "../../domain/transfer-suggestions";
import { TransactionImportItemReconcileDTO, TransactionImportItemUpdateDTO } from "./TransactionImportsDTO";

const reconciliationFields = [
	"amount",
	"date",
	"debtSplit",
	"description",
	"destinationFinancialAccountId",
	"originFinancialAccountId",
	"storeName",
	"tags",
	"time",
	"type",
] as const;
const normalizeText = (value: null | string | undefined) => value?.trim() || null;

interface TransferSuggestionCandidate extends TransferSuggestionItem {
	createdAt?: Date;
	debtSplit?: Awaited<ReturnType<typeof getDebtSplitReturn>>;
	description: string | null;
	destinationFinancialAccountId?: string | null;
	isHidden?: boolean;
	originFinancialAccountId?: string | null;
	storeName?: string | null;
	tags?: string[];
	time: string | null;
	transactionImportId: string | null;
}

interface TransferSuggestionRow {
	amount: string;
	createdAt: Date;
	date: Date;
	description: string | null;
	destinationFinancialAccountId: string | null;
	externalId: string;
	financialAccountId: string;
	id: string;
	isHidden: boolean;
	originFinancialAccountId: string | null;
	storeName: string | null;
	time: string | null;
	transactionImportId?: string;
	transferCounterpartExternalId?: string | null;
	type: string;
}

async function getTransferSuggestionPairs(userId: string, itemIds: string[]) {
	const suggestions = new Map<string, TransferSuggestion<TransferSuggestionCandidate>[]>(
		itemIds.map(itemId => [itemId, []]),
	);
	if (!itemIds.length) return suggestions;
	const importItemSelect = `SELECT i."id", i."amount", i."createdAt", i."date", i."description", i."destinationFinancialAccountId",
	        i."externalId", b."financialAccountId", i."isHidden", i."originFinancialAccountId", i."storeName", i."time",
	        i."transactionImportId", i."transferCounterpartExternalId", i."type"
	 FROM "TransactionImportItem" i
	 JOIN "TransactionImport" b ON b."id"=i."transactionImportId"
	 WHERE b."userId"=$1 AND b."status"='PENDING' AND NOT i."isReconciled" AND i."externalId" IS NOT NULL`;
	const toCandidate = (row: TransferSuggestionRow, source: "IMPORT_ITEM" | "TRANSACTION") => ({
		...row,
		amount: Number(row.amount),
		source,
		transactionImportId: row.transactionImportId ?? null,
		type: row.type as ImportItemType,
	});
	const activeRows = await queryRaw<Record<string, unknown> & TransferSuggestionRow>(
		`${importItemSelect} AND i."id"=ANY($2::text[]) AND i."type" IN ('INCOME','EXPENSE')`,
		[userId, itemIds],
	);
	// A pair needs the same amount on the same day, so only those rows can be counterparts.
	if (!activeRows.length) return suggestions;
	const dates = [...new Set(activeRows.map(item => toDateKey(item.date)))];
	const amounts = [...new Set(activeRows.map(item => String(item.amount)))];
	const [pendingRows, transactionRows, rejections] = await Promise.all([
		queryRaw<Record<string, unknown> & TransferSuggestionRow>(
			`${importItemSelect} AND i."date"=ANY($2::date[]) AND i."amount"=ANY($3::numeric[]) AND i."type" IN ('INCOME','EXPENSE')`,
			[userId, dates, amounts],
		),
		queryRaw<Record<string, unknown> & TransferSuggestionRow>(
			`SELECT t."id", t."amount", t."createdAt", t."date", t."description", t."destinationFinancialAccountId",
			        r."externalId", r."financialAccountId", t."isHidden", t."originFinancialAccountId", t."storeName", t."time", t."type"
			 FROM "TransactionExternalReference" r
			 JOIN "Transaction" t ON t."id"=r."transactionId"
			 JOIN "FinancialAccount" a ON a."id"=r."financialAccountId"
			 WHERE a."userId"=$1 AND t."type" IN ('INCOME','EXPENSE')
			   AND t."date"=ANY($2::date[]) AND t."amount"=ANY($3::numeric[])`,
			[userId, dates, amounts],
		),
		queryRows(
			db.sql.public.TransactionImportTransferSuggestionRejection.select(
				"incomingExternalId",
				"incomingFinancialAccountId",
				"outgoingExternalId",
				"outgoingFinancialAccountId",
			)
				.where((fields, functions) => functions.eq(fields.userId, userId))
				.build(),
		),
	]);
	const rejectedPairs = new Set(rejections.map(transferSuggestionRejectionKey));
	const pendingCandidates: TransferSuggestionCandidate[] = pendingRows.map(row =>
		toCandidate(row, "IMPORT_ITEM"),
	);
	const materializedCandidates: TransferSuggestionCandidate[] = transactionRows.map(row => ({
		...toCandidate(row, "TRANSACTION"),
		transactionImportId: null,
		type: row.type as TransactionType,
	}));
	const requestedItemIds = new Set(itemIds);
	const allCandidates = [...materializedCandidates, ...pendingCandidates];
	for (const item of pendingCandidates)
		if (requestedItemIds.has(item.id) && activeRows.some(row => row.id === item.id))
			suggestions.set(item.id, getTransferSuggestions(item, allCandidates, rejectedPairs));

	// Tags and debt splits are only needed for the transactions that ended up in a suggestion.
	const matchedTransactions = new Map<string, TransferSuggestionCandidate>();
	for (const pairs of suggestions.values())
		for (const pair of pairs)
			for (const side of [pair.incoming, pair.outgoing])
				if (side.source === "TRANSACTION") matchedTransactions.set(side.id, side);
	if (matchedTransactions.size) {
		const matched = [...matchedTransactions.values()];
		const [transactionTags, debtSplits] = await Promise.all([
			getTagsByEntity(
				tagEntityType.transaction,
				matched.map(candidate => candidate.id),
			),
			getDebtSplitReturns(
				"transactionId",
				matched.map(candidate => ({ amount: candidate.amount, id: candidate.id })),
			),
		]);
		for (const candidate of matched) {
			const tags = transactionTags.get(candidate.id) ?? [];
			candidate.debtSplit = debtSplits.get(candidate.id) ?? null;
			candidate.tags = tags;
		}
	}
	return suggestions;
}

/** Item fields the schema marks optional: absent and null read the same on the client (`??`/truthiness). */
const optionalItemKeys = [
	"balanceAfter",
	"creditCardName",
	"creditCardStatementDate",
	"debtSplit",
	"destinationAmount",
	"destinationFinancialAccountId",
	"originFinancialAccountId",
	"paymentCreditCardId",
	"storeName",
	"time",
] as const;
function omitNullKeys<Row extends Record<string, unknown>>(row: Row, keys: readonly string[]): Row {
	const result: Record<string, unknown> = { ...row };
	for (const key of keys) if (result[key] === null) delete result[key];
	return result as Row;
}

/**
 * Duplicate candidates are repeated on every item of the page (and can number in the hundreds), so they carry only
 * what the resolution dialog reads: the candidate picker label and the field comparison.
 */
function duplicateReturn(candidate: {
	amount: unknown;
	date: Date;
	debtSplit?: unknown;
	description?: string | null;
	destinationFinancialAccountId: string | null;
	id: string;
	originFinancialAccountId: string | null;
	source: string;
	storeName: string | null;
	tags: string[];
	time: string | null;
	type: string;
}) {
	return omitNullKeys(
		{
			amount: candidate.amount,
			date: candidate.date,
			debtSplit: candidate.debtSplit,
			description: candidate.description,
			destinationFinancialAccountId: candidate.destinationFinancialAccountId,
			id: candidate.id,
			originFinancialAccountId: candidate.originFinancialAccountId,
			source: candidate.source,
			storeName: candidate.storeName,
			tags: candidate.tags,
			time: candidate.time,
			type: candidate.type,
		},
		[
			"debtSplit",
			"description",
			"destinationFinancialAccountId",
			"originFinancialAccountId",
			"storeName",
			"time",
		],
	);
}

async function getImport(userId: string, importId: string) {
	const transactionImport = await queryFirst(
		db.sql.public.TransactionImport.select(
			"id",
			"financialAccountId",
			"provider",
			"status",
			"fileName",
			"periodStart",
			"periodEnd",
			"createdAt",
			"updatedAt",
		)
			.where((fields, functions) =>
				functions.and(functions.eq(fields.id, importId), functions.eq(fields.userId, userId)),
			)
			.limit(1)
			.build(),
	);
	if (!transactionImport) throw new HttpException("Importação não encontrada", 404);
	return transactionImport;
}

interface ImportItemsCursor {
	createdAt: string;
	date: string;
	id: string;
}

const decodeImportItemsCursor = (cursor?: string): ImportItemsCursor | null => {
	if (!cursor) return null;
	try {
		const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as ImportItemsCursor;
		if (!parsed.id || Number.isNaN(Date.parse(parsed.createdAt)) || Number.isNaN(Date.parse(parsed.date)))
			throw new Error("invalid cursor");
		return parsed;
	} catch {
		throw new HttpException("Cursor inválido", 400);
	}
};

function accountDisplayName(imports: { accountName: string | null; institutionName: string | null }[]) {
	const [{ accountName, institutionName }] = imports;
	const account = accountName?.trim() ?? "";
	if (!institutionName) return account || "Conta";
	return !account || account.toLocaleLowerCase("pt-BR") === institutionName.toLocaleLowerCase("pt-BR")
		? institutionName
		: `${institutionName} · ${account}`;
}

const accountImportPrefix = "account:";
/** Review of one account limited to its bank sync batches, as opened from the bank sync screen. */
const bankSyncAccountImportPrefix = "bank-sync:";
const accountIdFromImportId = (importId: string) =>
	importId.startsWith(accountImportPrefix)
		? importId.slice(accountImportPrefix.length)
		: importId.startsWith(bankSyncAccountImportPrefix)
			? importId.slice(bankSyncAccountImportPrefix.length)
			: null;
const isBankSyncOnlyReview = (importId: string) => importId.startsWith(bankSyncAccountImportPrefix);
const reviewedAsAccount = new WeakMap<Request, string>();

async function getPendingImports(userId: string, accountId: string, bankSyncOnly = false) {
	const imports = await queryRaw<{
		accountName: string | null;
		createdAt: Date;
		fileName: string;
		financialAccountId: string;
		id: string;
		institutionName: string | null;
		periodEnd: Date | null;
		periodStart: Date | null;
		provider: string;
		updatedAt: Date;
	}>(
		`SELECT import."id", import."fileName", import."createdAt", import."updatedAt", import."provider",
		        import."periodStart", import."periodEnd", import."financialAccountId",
		        account."name" AS "accountName", COALESCE(account."institutionAlias", institution."name") AS "institutionName"
		 FROM "TransactionImport" import
		 JOIN "FinancialAccount" account ON account."id" = import."financialAccountId"
		 LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
		 WHERE import."userId" = $1 AND import."financialAccountId" = $2 AND import."status" = 'PENDING'
		   AND ($3::boolean = false OR import."provider" = 'BANK_SYNC')
		 ORDER BY import."createdAt" ASC`,
		[userId, accountId, bankSyncOnly],
	);
	if (!imports.length) throw new HttpException("Importação não encontrada", 404);
	return imports;
}

/** Runs an import-level action once per pending import of the account when `importId` is an account review. */
async function forEachReviewedImport<T>(
	userId: string,
	importId: string,
	run: (realImportId: string) => Promise<T>,
	{ bulk = false }: { bulk?: boolean } = {},
): Promise<T[]> {
	const accountId = accountIdFromImportId(importId);
	if (!accountId) return [await run(importId)];
	const results: T[] = [];
	const pendingImports = await getPendingImports(userId, accountId, isBankSyncOnlyReview(importId));
	const eligible = bulk
		? pendingImports.filter(pending => pending.provider !== aiExtractedProvider)
		: pendingImports;
	if (!eligible.length) assertBulkApprovable(aiExtractedProvider);
	for (const pending of eligible) results.push(await run(pending.id));
	return results;
}

async function resolveReviewedItemImport(userId: string, accountId: string, itemId: string) {
	const [row] = await queryRaw<{ id: string }>(
		`SELECT import."id" FROM "TransactionImportItem" item
		 JOIN "TransactionImport" import ON import."id" = item."transactionImportId"
		 WHERE item."id" = $1 AND import."userId" = $2 AND import."financialAccountId" = $3
		   AND import."status" = 'PENDING'`,
		[itemId, userId, accountId],
	);
	if (!row) throw new HttpException("Importação não encontrada", 404);
	return row.id;
}

async function getImportReturn(
	userId: string,
	importId: string,
	page: { cursor?: string; limit?: number } = {},
) {
	const accountId = accountIdFromImportId(importId);
	const pendingImports = accountId
		? await getPendingImports(userId, accountId, isBankSyncOnlyReview(importId))
		: null;
	const transactionImport = pendingImports
		? {
				createdAt: pendingImports[0].createdAt,
				fileName: accountDisplayName(pendingImports),
				financialAccountId: pendingImports[0].financialAccountId,
				id: importId,
				periodEnd: pendingImports.reduce<Date | null>(
					(latest, current) =>
						current.periodEnd && (!latest || current.periodEnd > latest)
							? current.periodEnd
							: latest,
					null,
				),
				periodStart: pendingImports.reduce<Date | null>(
					(earliest, current) =>
						current.periodStart && (!earliest || current.periodStart < earliest)
							? current.periodStart
							: earliest,
					null,
				),
				provider: pendingImports[0].provider as Awaited<ReturnType<typeof getImport>>["provider"],
				status: "PENDING" as const,
				updatedAt: new Date(Math.max(...pendingImports.map(pending => pending.updatedAt.valueOf()))),
			}
		: await getImport(userId, importId);
	const itemImportIds = pendingImports ? pendingImports.map(pending => pending.id) : [importId];
	const limit = Math.min(page.limit ?? 50, 100);
	const cursor = decodeImportItemsCursor(page.cursor);
	const itemPage = await queryRaw<{
		[key: string]: unknown;
		createdAt: Date;
		date: Date;
		id: string;
		totalCount: number;
	}>(
		`SELECT "id", "createdAt", "date", count(*) OVER()::integer AS "totalCount"
		 FROM "TransactionImportItem"
		 WHERE "transactionImportId" = ANY($1::text[])
		   AND ($2::date IS NULL OR ("date", "createdAt", "id") < ($2::date, $3::timestamp, $4::text))
		 ORDER BY "date" DESC, "createdAt" DESC, "id" DESC
		 LIMIT $5`,
		[itemImportIds, cursor?.date ?? null, cursor?.createdAt ?? null, cursor?.id ?? null, limit + 1],
	);
	const pageRows = itemPage.slice(0, limit);
	return {
		...transactionImport,
		hasMore: itemPage.length > limit,
		items: await getImportItemReturns(
			userId,
			transactionImport.financialAccountId,
			pageRows.map(item => item.id),
		),
		nextCursor: (() => {
			const last = pageRows.at(-1);
			return itemPage.length > limit && last
				? Buffer.from(
						JSON.stringify({
							createdAt: last.createdAt.toISOString(),
							date: last.date.toISOString(),
							id: last.id,
						}),
					).toString("base64url")
				: null;
		})(),
		pendingItemCount: itemPage[0]?.totalCount ?? 0,
	};
}

/** The review rows of `itemIds`, in that order, as the detail endpoint returns them. */
async function getImportItemReturns(userId: string, financialAccountId: string, itemIds: string[]) {
	const items = itemIds.length
		? await queryRows(
				db.sql.public.TransactionImportItem.select(
					"id",
					"amount",
					"balanceAfter",
					"paymentCreditCardId",
					"createdAt",
					"date",
					"description",
					"destinationAmount",
					"destinationFinancialAccountId",
					"externalId",
					"fees",
					"isDuplicateIgnored",
					"isHidden",
					"isReconciled",
					"isSelected",
					"originFinancialAccountId",
					"storeName",
					"time",
					"transferCounterpartExternalId",
					"type",
					"updatedAt",
				)
					.where((fields, functions) => functions.in(fields.id, itemIds))
					.build(),
			)
		: [];
	const requiredPaymentItems = new Set(
		(
			await queryRaw<{ reviewItemId: string }>(
				`SELECT "reviewItemId" FROM "BankSyncRecord" WHERE "userId"=$1 AND "reviewItemId"=ANY($2::text[]) AND "state"='REVIEW' AND "snapshot"->>'operation'='PAYMENT'`,
				[userId, itemIds],
			)
		).map(record => record.reviewItemId),
	);
	const itemOrder = new Map(itemIds.map((id, index) => [id, index]));
	items.sort((left, right) => (itemOrder.get(left.id) ?? 0) - (itemOrder.get(right.id) ?? 0));
	const [tagsByItem, duplicates, transferSuggestions, debtSplitsByItem] = await Promise.all([
		getTagsByEntity(
			importItemTagEntityType,
			items.map(item => item.id),
		),
		getPotentialDuplicates(
			financialAccountId,
			items.map(item => ({ ...item, date: new Date(item.date), type: item.type as ImportItemType })),
		),
		getTransferSuggestionPairs(
			userId,
			items.map(item => item.id),
		),
		getDebtSplitReturns(
			"transactionImportItemId",
			items.map(item => ({ amount: Number(item.amount), id: item.id })),
		),
	]);
	const paymentCreditCardIds = items.flatMap(item =>
		item.paymentCreditCardId ? [item.paymentCreditCardId] : [],
	);
	const creditCardStatements = paymentCreditCardIds.length
		? await queryRows(
				db.sql.public.CreditCard.innerJoin(db.sql.public.FinancialAccount, (fields, functions) =>
					functions.eq(fields.CreditCard.financialAccountId, fields.FinancialAccount.id),
				)
					.outerLeftJoin(db.sql.public.FinancialInstitution, (fields, functions) =>
						functions.eq(fields.FinancialAccount.institutionId, fields.FinancialInstitution.id),
					)
					.select((fields, functions) => ({
						creditCardName:
							functions.raw`COALESCE(${fields.FinancialAccount.name}, ${fields.FinancialInstitution.name})`.returns(
								"sql/varchar@1",
							),
						id: fields.CreditCard.id,
						statementDate: functions.raw`NULL::date`.returns("pg/date@1"),
					}))
					.where((fields, functions) =>
						functions.and(
							functions.in(fields.CreditCard.id, paymentCreditCardIds),
							functions.eq(fields.FinancialAccount.userId, userId),
						),
					)
					.build(),
			)
		: [];
	const creditCardStatementsById = new Map(
		creditCardStatements.map(statement => [statement.id, statement]),
	);
	return items.map(item => {
		const { externalId: _, transferCounterpartExternalId: __, ...visibleItem } = item;
		const tags = tagsByItem.get(item.id) ?? [];
		const duplicateCandidates = duplicates.get(item.id)?.candidates ?? [];
		const creditCardStatement = item.paymentCreditCardId
			? creditCardStatementsById.get(item.paymentCreditCardId)
			: undefined;
		return omitNullKeys(
			{
				...visibleItem,
				creditCardName: creditCardStatement?.creditCardName ?? null,
				creditCardStatementDate: creditCardStatement?.statementDate ?? null,
				debtSplit: debtSplitsByItem.get(item.id) ?? null,
				destinationAmount:
					item.destinationAmount === null || item.destinationAmount === undefined
						? null
						: Number(item.destinationAmount),
				duplicateReason: duplicates.get(item.id)?.reason ?? null,
				duplicates: duplicateCandidates.map(duplicateReturn),
				fees: item.fees as FinancialFee[],
				requiresPaymentCard: requiredPaymentItems.has(item.id),
				tags,
				transferSuggestions: (duplicateCandidates.length
					? []
					: (transferSuggestions.get(item.id) ?? [])
				).map(pair => {
					const counterpart = pair.outgoing.id === item.id ? pair.incoming : pair.outgoing;
					return {
						amount: Number(counterpart.amount),
						createdAt: counterpart.createdAt ?? item.createdAt,
						date: counterpart.date,
						debtSplit: counterpart.debtSplit,
						description: counterpart.description,
						destinationFinancialAccountId: counterpart.destinationFinancialAccountId,
						financialAccountId: counterpart.financialAccountId,
						id: counterpart.id,
						isHidden: counterpart.isHidden ?? false,
						originFinancialAccountId: counterpart.originFinancialAccountId,
						source: counterpart.source,
						storeName: counterpart.storeName,
						tags: counterpart.tags ?? [],
						time: counterpart.time,
						type: counterpart.type,
					};
				}),
			},
			optionalItemKeys,
		);
	});
}

/**
 * Rows of the review `reviewedId` an item change can alter: the item itself and the rows whose possible
 * duplicates or suggested transfers may involve it, which always share its old or new date or its external id.
 */
async function getChangedReviewItems(
	userId: string,
	reviewedId: string,
	financialAccountId: string,
	item: { dates: (Date | string)[]; externalId: string | null; id: string },
) {
	const accountId = accountIdFromImportId(reviewedId);
	const importIds = accountId
		? (await getPendingImports(userId, accountId, isBankSyncOnlyReview(reviewedId))).map(
				pending => pending.id,
			)
		: [reviewedId];
	const rows = await queryRaw<{ id: string }>(
		`SELECT "id" FROM "TransactionImportItem"
		 WHERE "transactionImportId" = ANY($1::text[])
		   AND ("id" = $2 OR "date" = ANY($3::date[]) OR ($4::varchar IS NOT NULL AND "externalId" = $4))
		 ORDER BY "date" DESC, "createdAt" DESC, "id" DESC`,
		[importIds, item.id, [...new Set(item.dates.map(toDateKey))], item.externalId],
	);
	return {
		items: await getImportItemReturns(
			userId,
			financialAccountId,
			rows.map(row => row.id),
		),
	};
}

/** Batches read by AI (provider GENERIC) are reviewed item by item and never approved in bulk. */
const aiExtractedProvider = "GENERIC";
function assertBulkApprovable(provider: string) {
	if (provider === aiExtractedProvider)
		throw new HttpException("AI_EXTRACTED_BATCH_NOT_BULK_APPROVABLE", 400);
}

async function approveImport(userId: string, importId: string) {
	const transactionImport = await getImport(userId, importId);
	if (transactionImport.status !== "PENDING")
		throw new HttpException("Esta importação já foi aprovada", 400);
	assertBulkApprovable(transactionImport.provider);
	const items = (
		await queryRows(
			db.sql.public.TransactionImportItem.select(
				"id",
				"amount",
				"paymentCreditCardId",
				"date",
				"description",
				"destinationFinancialAccountId",
				"externalId",
				"transferCounterpartExternalId",
				"isHidden",
				"isReconciled",
				"originFinancialAccountId",
				"destinationAmount",
				"fees",
				"reconciledImportItemId",
				"reconciledTransactionId",
				"storeName",
				"time",
				"type",
			)
				.where((fields, functions) => functions.eq(fields.transactionImportId, transactionImport.id))
				.build(),
		)
	).map(item => ({ ...item, date: new Date(item.date), type: item.type as ImportItemType }));
	const duplicates = await getPotentialDuplicates(transactionImport.financialAccountId, items);
	const reconciliationTargetIds = await getReconciliationTargetIds(items.map(item => item.id));
	const approvableItems = items.filter(
		item => !duplicates.get(item.id) && !reconciliationTargetIds.has(item.id),
	);
	const tagsByItemInput = new Map<string, string[]>();
	const debtSplitsByItem = new Map<string, Awaited<ReturnType<typeof getDebtSplitInput>>>();
	for (const item of approvableItems) {
		tagsByItemInput.set(item.id, await prepareImportItem(item, userId));
		debtSplitsByItem.set(item.id, await getDebtSplitInput({ transactionImportItemId: item.id }));
	}
	const importedTransactions = await withTransaction(async transaction => {
		const results: Array<{
			item: ImportItemToApprove;
			reconciledTarget: ReconciledImportTarget | null;
			transactionId: string | null;
		}> = [];
		for (const item of approvableItems) {
			const reconciledTarget = item.isReconciled
				? await persistReconciledImportItem(
						transaction,
						item,
						tagsByItemInput.get(item.id) ?? [],
						transactionImport.financialAccountId,
					)
				: null;
			const transactionId = reconciledTarget
				? null
				: await persistImportItem(
						transaction,
						item,
						tagsByItemInput.get(item.id) ?? [],
						transactionImport.financialAccountId,
						userId,
					);
			await removeImportItem(transaction, item.id);
			results.push({ item, reconciledTarget, transactionId });
		}
		await recalculateStatementPayments(transaction, [
			...new Set(
				approvableItems.flatMap(item => (item.paymentCreditCardId ? [item.paymentCreditCardId] : [])),
			),
		]);
		const finished = await finalizeImportWhenEmpty(transaction, transactionImport.id);
		return { finished, results };
	});
	for (const { item, reconciledTarget, transactionId } of importedTransactions.results) {
		const debtSplit = debtSplitsByItem.get(item.id);
		if (reconciledTarget) {
			await replaceEntityTags({
				entityIds: [reconciledTarget.entityId],
				entityType: reconciledTarget.entityType,
				tags: tagsByItemInput.get(item.id) ?? [],
				userId,
			});
			await replaceDebtSplit({
				amount: item.amount,
				split: debtSplit ?? null,
				target: reconciledTarget.debtTarget,
				userId,
			});
		} else if (debtSplit && transactionId)
			await linkTransactionToDebt({
				amount: item.amount,
				date: toDateKey(item.date),
				debtSplit,
				description: item.description ?? undefined,
				transactionId,
				type: item.type as TransactionType,
				userId,
			});
	}
	for (const result of importedTransactions.results) {
		const localId =
			result.transactionId ??
			(result.reconciledTarget?.entityType === "TRANSACTION" ? result.reconciledTarget.entityId : null);
		if (localId) await refreshAppliedSnapshots(userId, localId);
	}
	await enqueueAccountsYieldRecalculations(
		userId,
		approvableItems.flatMap(item => [item.originFinancialAccountId, item.destinationFinancialAccountId]),
		new Date(Math.min(...approvableItems.map(item => item.date.valueOf()))),
		`import:${importId}:${crypto.randomUUID()}`,
	);
	return { created: approvableItems.length, finished: importedTransactions.finished };
}

async function approveImportDay(userId: string, importId: string, date: string, skipEmpty = false) {
	const transactionImport = await getImport(userId, importId);
	if (transactionImport.status !== "PENDING")
		throw new HttpException("Esta importação já foi aprovada", 400);
	assertBulkApprovable(transactionImport.provider);
	const items = await queryRows(
		db.sql.public.TransactionImportItem.select(
			"id",
			"amount",
			"paymentCreditCardId",
			"date",
			"description",
			"destinationFinancialAccountId",
			"externalId",
			"isDuplicateIgnored",
			"transferCounterpartExternalId",
			"isHidden",
			"isReconciled",
			"originFinancialAccountId",
			"destinationAmount",
			"fees",
			"reconciledImportItemId",
			"reconciledTransactionId",
			"storeName",
			"time",
			"type",
		)
			.where((fields, functions) =>
				functions.and(
					functions.eq(fields.transactionImportId, transactionImport.id),
					functions.eq(fields.date, date),
				),
			)
			.build(),
	);
	const itemsForDay = items.map(item => ({
		...item,
		date: new Date(item.date),
		type: item.type as ImportItemType,
	}));
	const duplicates = await getPotentialDuplicates(transactionImport.financialAccountId, itemsForDay);
	const reconciliationTargetIds = await getReconciliationTargetIds(itemsForDay.map(item => item.id));
	const approvableItems = itemsForDay.filter(
		item => !duplicates.get(item.id) && !reconciliationTargetIds.has(item.id),
	);
	if (!approvableItems.length) {
		if (skipEmpty) return { approvedItemIds: [], created: 0, finished: false };
		throw new HttpException("Não há transações sem pendências para aprovar neste dia", 400);
	}
	const tagsByItemInput = new Map<string, string[]>();
	const debtSplitsByItem = new Map<string, Awaited<ReturnType<typeof getDebtSplitInput>>>();
	for (const item of approvableItems) {
		tagsByItemInput.set(item.id, await prepareImportItem(item, userId));
		debtSplitsByItem.set(item.id, await getDebtSplitInput({ transactionImportItemId: item.id }));
	}
	const importedTransactions = await withTransaction(async transaction => {
		const results: Array<{
			item: ImportItemToApprove;
			reconciledTarget: ReconciledImportTarget | null;
			transactionId: string | null;
		}> = [];
		for (const item of approvableItems) {
			const reconciledTarget = item.isReconciled
				? await persistReconciledImportItem(
						transaction,
						item,
						tagsByItemInput.get(item.id) ?? [],
						transactionImport.financialAccountId,
					)
				: null;
			const transactionId = reconciledTarget
				? null
				: await persistImportItem(
						transaction,
						item,
						tagsByItemInput.get(item.id) ?? [],
						transactionImport.financialAccountId,
						userId,
					);
			await removeImportItem(transaction, item.id);
			results.push({ item, reconciledTarget, transactionId });
		}
		await recalculateStatementPayments(transaction, [
			...new Set(
				approvableItems.flatMap(item => (item.paymentCreditCardId ? [item.paymentCreditCardId] : [])),
			),
		]);
		const finished = await finalizeImportWhenEmpty(transaction, transactionImport.id);
		return { finished, results };
	});
	for (const { item, reconciledTarget, transactionId } of importedTransactions.results) {
		const debtSplit = debtSplitsByItem.get(item.id);
		if (reconciledTarget) {
			await replaceEntityTags({
				entityIds: [reconciledTarget.entityId],
				entityType: reconciledTarget.entityType,
				tags: tagsByItemInput.get(item.id) ?? [],
				userId,
			});
			await replaceDebtSplit({
				amount: item.amount,
				split: debtSplit ?? null,
				target: reconciledTarget.debtTarget,
				userId,
			});
		} else if (debtSplit && transactionId)
			await linkTransactionToDebt({
				amount: item.amount,
				date: toDateKey(item.date),
				debtSplit,
				description: item.description ?? undefined,
				transactionId,
				type: item.type as TransactionType,
				userId,
			});
	}
	for (const result of importedTransactions.results) {
		const localId =
			result.transactionId ??
			(result.reconciledTarget?.entityType === "TRANSACTION" ? result.reconciledTarget.entityId : null);
		if (localId) await refreshAppliedSnapshots(userId, localId);
	}
	await enqueueAccountsYieldRecalculations(
		userId,
		approvableItems.flatMap(item => [item.originFinancialAccountId, item.destinationFinancialAccountId]),
		new Date(Math.min(...approvableItems.map(item => item.date.valueOf()))),
		`import:${importId}:${crypto.randomUUID()}`,
	);
	return {
		approvedItemIds: approvableItems.map(item => item.id),
		created: approvableItems.length,
		finished: importedTransactions.finished,
	};
}

async function discardImport(userId: string, importId: string) {
	const transactionImport = await getImport(userId, importId);
	if (transactionImport.status !== "PENDING")
		throw new HttpException("Importações aprovadas não podem ser descartadas", 400);
	const discarded = await queryRaw<{ id: string }>(
		'SELECT "id" FROM "TransactionImportItem" WHERE "transactionImportId"=$1',
		[transactionImport.id],
	);
	await discardExternalReviews(discarded.map(item => item.id));
	await executeStatement(
		db.sql.public.TransactionImport.delete()
			.where((fields, functions) => functions.eq(fields.id, transactionImport.id))
			.build(),
	);
	return { success: true };
}

const { file: _fileSchema, ...batchUploadProperties } = CreateTransactionImportBody.properties;

export const TransactionImportsController = new Elysia({ prefix: "/transaction-imports" })
	.onTransform(async ({ body, params, request }) => {
		rejectLegacyFinancialFields(body);
		const { id, itemId } = (params ?? {}) as { id?: string; itemId?: string };
		const accountId = id ? accountIdFromImportId(id) : null;
		if (!id || !accountId || !itemId) return;
		const userId = await requireUserId(request);
		reviewedAsAccount.set(request, id);
		(params as { id: string }).id = await resolveReviewedItemImport(userId, accountId, itemId);
	})
	.get(
		"/",
		async ({ request, set }) => {
			const userId = await requireUserId(request);
			const cached = await distributedCache.remember(
				userId,
				"imports:pending",
				{ domain: "transaction-imports" },
				() =>
					queryRaw<
						{
							accountName: string | null;
							createdAt: Date;
							financialAccountId: string;
							firstDate: string | null;
							institutionName: string | null;
							lastDate: string | null;
							pendingItemCount: number;
						} & Record<string, unknown>
					>(
						`SELECT import."financialAccountId", account."name" AS "accountName", COALESCE(account."institutionAlias", institution."name") AS "institutionName",
						        max(import."createdAt") AS "createdAt", count(item."id")::integer AS "pendingItemCount",
						        to_char(min(item."date"), 'YYYY-MM-DD') AS "firstDate",
						        to_char(max(item."date"), 'YYYY-MM-DD') AS "lastDate"
						 FROM "TransactionImport" import
						 JOIN "FinancialAccount" account ON account."id" = import."financialAccountId"
						 LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
						 LEFT JOIN "TransactionImportItem" item ON item."transactionImportId" = import."id"
						 WHERE import."userId" = $1 AND import."status" = 'PENDING'
						 GROUP BY import."financialAccountId", account."name", account."institutionAlias", institution."name"
						 ORDER BY "pendingItemCount" ASC, max(import."createdAt") DESC`,
						[userId],
					).then(rows =>
						rows.map(row => {
							const name = accountDisplayName([row]);
							return {
								accountName: name,
								createdAt: row.createdAt,
								fileName: name,
								financialAccountId: row.financialAccountId,
								firstDate: row.firstDate,
								id: `${accountImportPrefix}${row.financialAccountId}`,
								lastDate: row.lastDate,
								pendingItemCount: row.pendingItemCount,
							};
						}),
					),
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return cached.value;
		},
		{ detail: { operationId: "getTransactionImports" } },
	)
	.get(
		"/:id",
		async ({ params, query, request, set }) => {
			const userId = await requireUserId(request);
			const cached = await distributedCache.remember(
				userId,
				`imports:detail:${params.id}`,
				{ domain: "transaction-imports", format: 2, ...query },
				() => getImportReturn(userId, params.id, query),
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getTransactionImportsById" },
			// Also accepts the `account:<accountId>` id of an account-wide review or the `bank-sync:<accountId>` id of its bank sync batches only.
			params: t.Object({ id: t.String({ maxLength: 56, minLength: 1 }) }),
			query: t.Object({
				cursor: t.Optional(t.String({ maxLength: 2048, minLength: 1 })),
				limit: t.Optional(t.Number({ maximum: 100, minimum: 1 })),
			}),
		},
	)
	.get(
		"/batch/:batchId",
		async ({ params, request }) => getImportBatch(await requireUserId(request), params.batchId),
		{
			detail: { operationId: "getTransactionImportsBatchByBatchId" },
			params: t.Object({ batchId: t.String({ maxLength: 36, minLength: 1 }) }),
			response: BatchUploadReturn,
		},
	)
	.post(
		"/batch",
		async ({ body, request }) => {
			const userId = await requireUserId(request);
			await assertBalanceAccountOwnership(body.financialAccountId, userId);
			return enqueueImportBatch(userId, "account", body.financialAccountId, body.files, {
				provider: body.provider,
			});
		},
		{
			body: t.Object({ ...batchUploadProperties, files: t.Files({ minItems: 1 }) }),
			detail: { operationId: "postTransactionImportsBatch" },
			parse: "multipart/form-data",
			response: BatchUploadAccepted,
		},
	)

	.post(
		"/",
		async ({ body, request }) => {
			const userId = await requireUserId(request);
			await assertBalanceAccountOwnership(body.financialAccountId, userId);
			const result = await createUploadedTransactionImport(userId, body);
			return {
				...result,
				transactionImport: result.transactionImport
					? await getImportReturn(userId, result.transactionImport.id)
					: null,
			};
		},
		{
			body: CreateTransactionImportBody,
			detail: { operationId: "postTransactionImports" },
			parse: "multipart/form-data",
		},
	)
	.patch(
		"/:id/items/:itemId",
		async ({ body, params, request }) => {
			const userId = await requireUserId(request);
			const transactionImport = await getImport(userId, params.id);
			if (transactionImport.status !== "PENDING")
				throw new HttpException("Esta importação já foi aprovada", 400);
			const current = await queryFirst(
				db.sql.public.TransactionImportItem.select(
					"id",
					"amount",
					"date",
					"paymentCreditCardId",
					"description",
					"destinationAmount",
					"destinationFinancialAccountId",
					"externalId",
					"fees",
					"isDuplicateIgnored",
					"transferCounterpartExternalId",
					"isHidden",
					"isSelected",
					"originFinancialAccountId",
					"storeName",
					"time",
					"type",
				)
					.where((fields, functions) =>
						functions.and(
							functions.eq(fields.id, params.itemId),
							functions.eq(fields.transactionImportId, transactionImport.id),
						),
					)
					.limit(1)
					.build(),
			);
			if (!current) throw new HttpException("Item da importação não encontrado", 404);
			const type = (body.type ?? current.type) as ImportItemType;
			const next = {
				amount: body.amount ?? Number(current.amount),
				date: body.date ?? toDateKey(current.date),
				description:
					body.description === undefined ? current.description : normalizeText(body.description),
				destinationAmount:
					type !== "TRANSFER"
						? null
						: body.destinationAmount === undefined
							? current.destinationAmount === null
								? null
								: Number(current.destinationAmount)
							: body.destinationAmount,
				destinationFinancialAccountId:
					body.destinationFinancialAccountId === undefined
						? current.destinationFinancialAccountId
						: body.destinationFinancialAccountId,
				externalId: current.externalId,
				fees: type === "YIELD" ? [] : (body.fees ?? (current.fees as FinancialFee[])),
				isDuplicateIgnored: body.isDuplicateIgnored ?? current.isDuplicateIgnored,
				isHidden: body.isHidden ?? current.isHidden,
				isSelected: body.isSelected ?? current.isSelected,
				originFinancialAccountId:
					body.originFinancialAccountId === undefined
						? current.originFinancialAccountId
						: body.originFinancialAccountId,
				paymentCreditCardId:
					type === "EXPENSE"
						? body.paymentCreditCardId === undefined
							? current.paymentCreditCardId
							: body.paymentCreditCardId
						: null,
				storeName: body.storeName === undefined ? current.storeName : normalizeText(body.storeName),
				time: body.time === undefined ? current.time : body.time,
				transferCounterpartExternalId: current.transferCounterpartExternalId,
				type,
			};
			if (
				current.transferCounterpartExternalId &&
				(body.type !== undefined ||
					body.destinationFinancialAccountId !== undefined ||
					body.originFinancialAccountId !== undefined)
			)
				throw new HttpException("A transferência combinada não pode mudar de contas ou tipo", 400);
			if (body.debtSplit !== undefined && body.debtSplit !== null && type === "TRANSFER")
				throw new HttpException("Transferências não podem ser vinculadas a dívidas", 400);
			await validateItemAccounts(next, userId);
			if (next.fees.length) {
				const currency = await financialAccountCurrency(
					next.type === "INCOME"
						? next.destinationFinancialAccountId
						: next.originFinancialAccountId,
				);
				if (calculateFinancialFees(next.amount, next.fees, currency) >= next.amount)
					throw new HttpException("As taxas devem ser menores que o valor da transação", 400);
			}
			if (next.paymentCreditCardId)
				await assertCreditCardStatementOwnership(next.paymentCreditCardId, userId);
			if (next.storeName && next.type !== "EXPENSE")
				throw new HttpException("Loja só pode ser informada em saídas", 400);
			if (next.storeName) await resolveStore(userId, next.storeName);
			const tags = body.tags === undefined ? undefined : normalizeTags(body.tags);
			await executeStatement(
				db.sql.public.TransactionImportItem.update({
					...next,
					amount: numeric(next.amount),
					date: toDateKey(next.date),
					destinationAmount: nullableNumeric<38, 18>(next.destinationAmount),
					fees: next.fees.map(fee => ({ ...fee })),
					updatedAt: new Date(),
				})
					.where((fields, functions) => functions.eq(fields.id, current.id))
					.build(),
			);
			if (tags)
				await replaceEntityTags({
					entityIds: [current.id],
					entityType: importItemTagEntityType,
					tags,
					userId,
				});
			if (body.debtSplit !== undefined)
				await replaceDebtSplit({
					amount: next.amount,
					split: body.debtSplit,
					target: { transactionImportItemId: current.id },
					userId,
				});
			return getChangedReviewItems(
				userId,
				reviewedAsAccount.get(request) ?? transactionImport.id,
				transactionImport.financialAccountId,
				{ dates: [current.date, next.date], externalId: current.externalId, id: current.id },
			);
		},
		{
			body: TransactionImportItemUpdateDTO,
			detail: { operationId: "patchTransactionImportsByIdItemsByItemId" },
			params: t.Object({ id: t.String(), itemId: t.String() }),
		},
	)
	.post(
		"/:id/items/:itemId/transfer-suggestions/:counterpartItemId/accept",
		async ({ params, request }) => {
			const userId = await requireUserId(request);
			const transactionImport = await getImport(userId, params.id);
			if (transactionImport.status !== "PENDING")
				throw new HttpException("Esta importação já foi aprovada", 400);
			const pairs = await getTransferSuggestionPairs(userId, [params.itemId]);
			const pair = (pairs.get(params.itemId) ?? []).find(
				candidate =>
					candidate.outgoing.id === params.counterpartItemId ||
					candidate.incoming.id === params.counterpartItemId,
			);
			const requestedItem = pair?.outgoing.id === params.itemId ? pair.outgoing : pair?.incoming;
			if (!pair || !requestedItem || requestedItem.transactionImportId !== transactionImport.id)
				throw new HttpException("Sugestão de transferência não encontrada", 404);
			const savedSide = [pair.outgoing, pair.incoming].find(side => side.source === "TRANSACTION");
			const importSides = [pair.outgoing, pair.incoming].filter(side => side.source === "IMPORT_ITEM");
			const debtSplits = await queryRows(
				db.sql.public.DebtSplit.select("id")
					.where((fields, functions) =>
						functions.or(
							functions.in(
								fields.transactionImportItemId,
								importSides.map(side => side.id),
							),
							functions.in(fields.transactionId, savedSide ? [savedSide.id] : []),
						),
					)
					.build(),
			);
			if (debtSplits.length)
				throw new HttpException("Remova o rateio de dívida antes de combinar a transferência", 400);
			for (const side of importSides) await assertImportItemIsNotReconciliationTarget(side.id);
			const transferAccounts = {
				destinationFinancialAccountId: pair.incoming.financialAccountId,
				originFinancialAccountId: pair.outgoing.financialAccountId,
			};
			const finalizedImportIds = new Set<string>();
			await withTransaction(async transaction => {
				if (savedSide) {
					const importSide = importSides[0]!;
					await transaction.executeStatement(
						transaction.db.sql.public.Transaction.update({
							...transferAccounts,
							description: null,
							paymentCreditCardId: null,
							storeName: null,
							type: "TRANSFER",
							updatedAt: new Date(),
						})
							.where((fields, functions) => functions.eq(fields.id, savedSide.id))
							.build(),
					);
					await transaction.executeStatement(
						transaction.db.sql.public.TransactionExternalReference.insert([
							{
								externalId: importSide.externalId!,
								financialAccountId: importSide.financialAccountId,
								transactionId: savedSide.id,
							},
						]).build(),
					);
					await transaction.executeStatement(
						transaction.db.sql.public.TagAssignment.delete()
							.where((fields, functions) =>
								functions.and(
									functions.eq(fields.entityType, tagEntityType.transaction),
									functions.eq(fields.entityId, savedSide.id),
								),
							)
							.build(),
					);
					await removeImportItem(transaction, importSide.id);
					const importId = (importSide as TransferSuggestionCandidate).transactionImportId!;
					if (await finalizeImportWhenEmpty(transaction, importId))
						finalizedImportIds.add(importId);
					return;
				}
				// Both sides are pending: keep the outgoing item as a single pending transfer carrying the
				// incoming external id, so it stays editable until approval creates the transaction.
				await transaction.executeStatement(
					transaction.db.sql.public.TransactionImportItem.update({
						...transferAccounts,
						description: null,
						isHidden: false,
						paymentCreditCardId: null,
						storeName: null,
						transferCounterpartExternalId: pair.incoming.externalId,
						type: "TRANSFER",
						updatedAt: new Date(),
					})
						.where((fields, functions) => functions.eq(fields.id, pair.outgoing.id))
						.build(),
				);
				await removeImportItem(transaction, pair.incoming.id);
				const importId = (pair.incoming as TransferSuggestionCandidate).transactionImportId!;
				if (await finalizeImportWhenEmpty(transaction, importId)) finalizedImportIds.add(importId);
			});
			return {
				removedImportId: finalizedImportIds.has(transactionImport.id) ? transactionImport.id : null,
				success: true,
			};
		},
		{
			detail: {
				operationId:
					"postTransactionImportsByIdItemsByItemIdTransferSuggestionsByCounterpartItemIdAccept",
			},
			params: t.Object({ counterpartItemId: t.String(), id: t.String(), itemId: t.String() }),
		},
	)
	.post(
		"/:id/items/:itemId/transfer-suggestions/:counterpartItemId/reject",
		async ({ params, request }) => {
			const userId = await requireUserId(request);
			const transactionImport = await getImport(userId, params.id);
			if (transactionImport.status !== "PENDING")
				throw new HttpException("Esta importação já foi aprovada", 400);
			const pairs = await getTransferSuggestionPairs(userId, [params.itemId]);
			const pair = (pairs.get(params.itemId) ?? []).find(
				candidate =>
					candidate.outgoing.id === params.counterpartItemId ||
					candidate.incoming.id === params.counterpartItemId,
			);
			const requestedItem = pair?.outgoing.id === params.itemId ? pair.outgoing : pair?.incoming;
			if (
				!pair ||
				!requestedItem ||
				requestedItem.transactionImportId !== transactionImport.id ||
				!pair.outgoing.externalId ||
				!pair.incoming.externalId
			)
				throw new HttpException("Sugestão de transferência não encontrada", 404);
			await executeStatement(
				db.sql.public.TransactionImportTransferSuggestionRejection.insert([
					{
						incomingExternalId: pair.incoming.externalId,
						incomingFinancialAccountId: pair.incoming.financialAccountId,
						outgoingExternalId: pair.outgoing.externalId,
						outgoingFinancialAccountId: pair.outgoing.financialAccountId,
						userId,
					},
				]).build(),
			);
			return { success: true };
		},
		{
			detail: {
				operationId:
					"postTransactionImportsByIdItemsByItemIdTransferSuggestionsByCounterpartItemIdReject",
			},
			params: t.Object({ counterpartItemId: t.String(), id: t.String(), itemId: t.String() }),
		},
	)
	.post(
		"/:id/items/:itemId/approve",
		async ({ params, request, body }) => {
			const userId = await requireUserId(request);
			return withRawTransaction(async () => {
				if (body?.recurrence) await getStoredRecurrence(userId, body.recurrence.recurrenceId, true);
				await queryRaw(
					'SELECT "id" FROM "TransactionImport" WHERE "id"=$1 AND "userId"=$2 FOR UPDATE',
					[params.id, userId],
				);
				const transactionImport = await getImport(userId, params.id);
				if (transactionImport.status !== "PENDING")
					throw new HttpException("Esta importação já foi aprovada", 400);
				const item = await queryFirst(
					db.sql.public.TransactionImportItem.select(
						"id",
						"amount",
						"paymentCreditCardId",
						"date",
						"description",
						"destinationFinancialAccountId",
						"externalId",
						"isDuplicateIgnored",
						"transferCounterpartExternalId",
						"isHidden",
						"isReconciled",
						"originFinancialAccountId",
						"destinationAmount",
						"fees",
						"reconciledImportItemId",
						"reconciledTransactionId",
						"storeName",
						"time",
						"type",
					)
						.where((fields, functions) =>
							functions.and(
								functions.eq(fields.id, params.itemId),
								functions.eq(fields.transactionImportId, transactionImport.id),
							),
						)
						.limit(1)
						.build(),
				);
				if (!item) throw new HttpException("Item da importação não encontrado", 404);
				if (body?.recurrence)
					Object.assign(
						item,
						await applyRecurrenceToImportItem(
							userId,
							body.recurrence.recurrenceId,
							"TRANSACTION",
							item.id,
						),
					);
				await assertImportItemIsNotReconciliationTarget(item.id);
				const importItem = { ...item, date: new Date(item.date), type: item.type as ImportItemType };
				const duplicates = await getPotentialDuplicates(transactionImport.financialAccountId, [
					importItem,
				]);
				if (duplicates.get(item.id))
					throw new HttpException("Resolva a possível duplicata antes de aprovar", 400);
				const tags = await prepareImportItem(importItem, userId);
				const debtSplit = await getDebtSplitInput({ transactionImportItemId: importItem.id });
				const result = await withTransaction(async transaction => {
					const reconciledTarget = importItem.isReconciled
						? await persistReconciledImportItem(
								transaction,
								importItem,
								tags,
								transactionImport.financialAccountId,
							)
						: null;
					const transactionId = reconciledTarget
						? null
						: await persistImportItem(
								transaction,
								importItem,
								tags,
								transactionImport.financialAccountId,
								userId,
							);
					await removeImportItem(transaction, item.id);
					if (importItem.paymentCreditCardId)
						await recalculateStatementPayments(transaction, [importItem.paymentCreditCardId]);
					const finished = await finalizeImportWhenEmpty(transaction, transactionImport.id);
					return { finished, reconciledTarget, transactionId };
				});
				if (result.reconciledTarget) {
					await replaceEntityTags({
						entityIds: [result.reconciledTarget.entityId],
						entityType: result.reconciledTarget.entityType,
						tags,
						userId,
					});
					await replaceDebtSplit({
						amount: importItem.amount,
						split: debtSplit ?? null,
						target: result.reconciledTarget.debtTarget,
						userId,
					});
				} else if (debtSplit && result.transactionId)
					await linkTransactionToDebt({
						amount: importItem.amount,
						date: toDateKey(importItem.date),
						debtSplit,
						description: importItem.description ?? undefined,
						transactionId: result.transactionId,
						type: importItem.type as TransactionType,
						userId,
					});
				const localId =
					result.transactionId ??
					(result.reconciledTarget?.entityType === "TRANSACTION"
						? result.reconciledTarget.entityId
						: null);
				if (localId) await refreshAppliedSnapshots(userId, localId);
				await enqueueAccountsYieldRecalculations(
					userId,
					[importItem.originFinancialAccountId, importItem.destinationFinancialAccountId],
					importItem.date,
					`import:${params.id}:${crypto.randomUUID()}`,
				);
				if (body?.recurrence) {
					if (!localId)
						throw new HttpException(
							"Este lançamento não pode ser associado a uma recorrência.",
							400,
						);
					await associateRecurrence(userId, body.recurrence.recurrenceId, {
						date: body.recurrence.date,
						kind: "TRANSACTION",
						recordId: localId,
					});
				}
				return { approvedItemIds: [item.id], created: 1, finished: result.finished };
			});
		},
		{
			body: ApproveImportItemBody,
			detail: { operationId: "postTransactionImportsByIdItemsByItemIdApprove" },
			params: t.Object({ id: t.String(), itemId: t.String() }),
		},
	)
	.post(
		"/:id/days/:date/approve",
		async ({ params, request }) => {
			const userId = await requireUserId(request);
			const isAccountReview = accountIdFromImportId(params.id) !== null;
			const results = await forEachReviewedImport(
				userId,
				params.id,
				realId => approveImportDay(userId, realId, params.date, isAccountReview),
				{ bulk: true },
			);
			if (isAccountReview && results.every(result => result.created === 0))
				throw new HttpException("Não há transações sem pendências para aprovar neste dia", 400);
			return {
				approvedItemIds: results.flatMap(result => result.approvedItemIds),
				created: results.reduce((sum, result) => sum + result.created, 0),
				finished: results.every(result => result.finished),
			};
		},
		{
			detail: { operationId: "postTransactionImportsByIdDaysByDateApprove" },
			params: t.Object({
				date: t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
				id: t.String(),
			}),
		},
	)
	.post(
		"/:id/items/:itemId/reconcile",
		async ({ body, params, request }) => {
			const userId = await requireUserId(request);
			const transactionImport = await getImport(userId, params.id);
			if (transactionImport.status !== "PENDING")
				throw new HttpException("Esta importação já foi aprovada", 400);
			const [itemRow] = await queryRows(
				db.sql.public.TransactionImportItem.select(
					"id",
					"amount",
					"paymentCreditCardId",
					"date",
					"description",
					"destinationFinancialAccountId",
					"externalId",
					"isDuplicateIgnored",
					"isHidden",
					"originFinancialAccountId",
					"storeName",
					"time",
					"type",
				)
					.where((fields, functions) =>
						functions.and(
							functions.eq(fields.id, params.itemId),
							functions.eq(fields.transactionImportId, transactionImport.id),
						),
					)
					.limit(1)
					.build(),
			);
			if (!itemRow) throw new HttpException("Item da importação não encontrado", 404);
			const item = { ...itemRow, date: new Date(itemRow.date) };
			const duplicates = await getPotentialDuplicates(transactionImport.financialAccountId, [
				{ ...item, date: new Date(item.date), type: item.type as ImportItemType },
			]);
			const duplicate = duplicates
				.get(item.id)
				?.candidates.find(
					candidate =>
						candidate.id === body.duplicateId && candidate.source === body.duplicateSource,
				);
			if (!duplicate || duplicate.id !== body.duplicateId || duplicate.source !== body.duplicateSource)
				throw new HttpException("Duplicata não encontrada", 404);
			const itemTags = await getTagsByEntity(importItemTagEntityType, [item.id]);
			const source = <T>(field: (typeof reconciliationFields)[number], imported: T, existing: T) =>
				body.sources[field] === "duplicate" ? existing : imported;
			const type = source("type", item.type as ImportItemType, duplicate.type);
			const values = {
				amount: source("amount", item.amount, duplicate.amount),
				date: source("date", item.date, duplicate.date),
				description: source("description", item.description, duplicate.description),
				destinationFinancialAccountId: source(
					"destinationFinancialAccountId",
					item.destinationFinancialAccountId,
					duplicate.destinationFinancialAccountId,
				),
				isHidden: item.isHidden,
				originFinancialAccountId: source(
					"originFinancialAccountId",
					item.originFinancialAccountId,
					duplicate.originFinancialAccountId,
				),
				paymentCreditCardId: type === "EXPENSE" ? duplicate.paymentCreditCardId : null,
				storeName: source("storeName", item.storeName, duplicate.storeName),
				time: source("time", item.time, duplicate.time),
				type,
			};
			await validateItemAccounts(values, userId);
			if (values.storeName && values.type !== "EXPENSE")
				throw new HttpException("Loja só pode ser informada em saídas", 400);
			if (values.storeName) await resolveStore(userId, values.storeName);
			const tags = normalizeTags(source("tags", itemTags.get(item.id) ?? [], duplicate.tags));
			if (values.paymentCreditCardId)
				await assertCreditCardStatementOwnership(values.paymentCreditCardId, userId);
			const duplicateDebtTarget =
				duplicate.source === "TRANSACTION"
					? {
							transactionId: duplicate.id,
						}
					: {
							transactionImportItemId: duplicate.id,
						};
			const debtSplit =
				body.sources.debtSplit === "duplicate"
					? await getDebtSplitInput(duplicateDebtTarget)
					: await getDebtSplitInput({ transactionImportItemId: item.id });
			await withTransaction(async transaction => {
				await transaction.executeStatement(
					transaction.db.sql.public.TransactionImportItem.update({
						...values,
						amount: numeric(values.amount),
						date: toDateKey(values.date),
						isReconciled: true,
						reconciledImportItemId: duplicate.source === "IMPORT_ITEM" ? duplicate.id : null,
						reconciledTransactionId: duplicate.source === "TRANSACTION" ? duplicate.id : null,
						updatedAt: new Date(),
					})
						.where((fields, functions) => functions.eq(fields.id, item.id))
						.build(),
				);
			});
			await replaceEntityTags({
				entityIds: [item.id],
				entityType: importItemTagEntityType,
				tags,
				userId,
			});
			await replaceDebtSplit({
				amount: Number(values.amount),
				split: debtSplit ?? null,
				target: { transactionImportItemId: item.id },
				userId,
			});
			return getChangedReviewItems(
				userId,
				reviewedAsAccount.get(request) ?? transactionImport.id,
				transactionImport.financialAccountId,
				{ dates: [item.date, values.date], externalId: item.externalId, id: item.id },
			);
		},
		{
			body: TransactionImportItemReconcileDTO,
			detail: { operationId: "postTransactionImportsByIdItemsByItemIdReconcile" },
			params: t.Object({ id: t.String(), itemId: t.String() }),
		},
	)
	.post(
		"/:id/approve",
		async ({ params, request }) => {
			const userId = await requireUserId(request);
			const results = await forEachReviewedImport(
				userId,
				params.id,
				realId => approveImport(userId, realId),
				{ bulk: true },
			);
			return {
				created: results.reduce((sum, result) => sum + result.created, 0),
				finished: results.every(result => result.finished),
			};
		},
		{
			detail: { operationId: "postTransactionImportsByIdApprove" },
			params: t.Object({ id: t.String() }),
		},
	)
	.delete(
		"/:id",
		async ({ params, request }) => {
			const userId = await requireUserId(request);
			await forEachReviewedImport(userId, params.id, realId => discardImport(userId, realId));
			return { success: true };
		},
		{ detail: { operationId: "deleteTransactionImportsById" }, params: t.Object({ id: t.String() }) },
	);
