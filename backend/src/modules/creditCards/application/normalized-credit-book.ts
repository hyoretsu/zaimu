import {
	type BookPurchase,
	bookPurchase,
	bookRefinancingLinks,
	changeBookCalendar,
	type CreditBook,
	creditBookEntries,
	materializeBookInstallments,
	moneyCents,
	moveBookPurchase,
	newBookPurchase,
	removeRedundantStatementAmounts,
	replayCreditBook,
	resolveBookInstallment,
	synchronizeBookRefinancing,
} from "@zaimu/finance/credit-book";
import { currentDateKey, recalculateStatementDueDate } from "@zaimu/finance/credit-card";
import { assertPurchase, distributePurchaseCents } from "@zaimu/finance/credit-purchase";
import { currencyScale } from "@zaimu/finance/money";
import { legacyPurchaseFees, purchaseFeeLabel, purchaseFeeTotal } from "@zaimu/finance/purchase-fees";
import { cardPaymentAmount } from "@zaimu/finance/transaction-money";
import { measureOperation } from "sql";
import { workingDueDateSql } from "~/modules/accounts/application/institution-card-rules";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { ensureCurrencyRates } from "~/modules/currencies/infra/currency-exchange";
import {
	deleteCreatorDebtEventForPurchase,
	getDebtSplitInput,
	getDebtSplitInputs,
	getDebtSplitReturns,
	replaceDebtSplit,
	syncPurchaseDebtEvent,
} from "~/modules/debts/application";
import {
	getTagsByEntity,
	normalizeTags,
	replaceEntityTags,
	tagEntityType,
} from "~/modules/tags/application/tag-assignments";
import { userFinancialDate } from "~/shared/application/financial-date";
import { HttpException } from "~/shared/errors";
import { queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { resolveCardOwner } from "./card-visibility";
import { creditBookDelta, equalBookValue } from "./credit-book-delta";
import { syncRefundDebtEvents } from "./normalized-refund-debts";
import type { RawQuery } from "./normalized-statement-replay";
import { restoreRefinancingDebtSplits } from "./refinancing-debt-restoration";
import { transferRefinancingDebtSplits } from "./refinancing-debt-splits";

type Row = Record<string, unknown>;
const date = (value: unknown): string =>
	value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
const timestamp = (value: unknown): string => (value instanceof Date ? value.toISOString() : String(value));

/** All writers lock the card before loading. Raw and ORM helpers share this transaction. */
export async function loadCreditBook(
	query: RawQuery,
	userId: string,
	cardId: string,
	lock = false,
	metadata = true,
	debtUserId = userId,
	/** Restricts purchases, plans, installments and refunds to these purchases (statements stay complete). */
	onlyPurchaseIds?: readonly string[],
): Promise<CreditBook> {
	// Queries keep their exact text and parameters unless a purchase restriction is requested.
	const only = onlyPurchaseIds ? [...onlyPurchaseIds] : null;
	const scope = (position: number) => (only ? ` AND p."id" = ANY($${position})` : "");
	const [card] = await query<CreditBook["card"]>(
		`SELECT c."id", c."currency", a."userId", c."statementDay", c."calendarHistory", c."dueDay", ${workingDueDateSql("a")} AS "workingDueDate", c."ignoreStatementsBefore"::text AS "ignoreStatementsBefore", a."institutionId", i."creditRefundSameStatementPolicy" AS "sameStatementRefundPolicy", i."creditRefundLaterStatementPolicy" AS "laterStatementRefundPolicy", COALESCE(i."creditInstallmentRemainderOnFirst", false) AS "installmentRemainderOnFirst", COALESCE(i."creditStatementClosingInclusive", false) AS "statementClosingInclusive" FROM "CreditCard" c JOIN "FinancialAccount" a ON a."id" = c."financialAccountId" LEFT JOIN "FinancialInstitution" i ON i."id" = a."institutionId" WHERE c."id" = $1 AND a."userId" = $2 ${lock ? "FOR UPDATE OF c" : ""}`,
		[cardId, userId],
	);
	if (!card) throw new HttpException("Cartão não encontrado", 404);
	const [purchases, plans, installments, refunds, charges, statements, payments, tombstones] =
		await Promise.all([
			query<Row>(
				`SELECT p.*, p."cashbackAmount"::text AS "cashbackAmount" FROM "CreditPurchaseRecord" p WHERE p."creditCardId" = $1 AND p."userId" = $2${scope(3)} ORDER BY p."id"`,
				only ? [cardId, userId, only] : [cardId, userId],
			),
			query<Row>(
				`SELECT plan.* FROM "CreditInstallmentPlan" plan JOIN "CreditPurchaseRecord" p ON p."id" = plan."purchaseId" WHERE p."creditCardId" = $1${scope(2)} ORDER BY plan."number"`,
				only ? [cardId, only] : [cardId],
			),
			query<Row>(
				`SELECT i.* FROM "CreditInstallmentRecord" i JOIN "CreditPurchaseRecord" p ON p."id" = i."purchaseId" WHERE p."creditCardId" = $1${scope(2)}`,
				only ? [cardId, only] : [cardId],
			),
			query<Row>(
				`SELECT r.* FROM "CreditRefundRecord" r JOIN "CreditPurchaseRecord" p ON p."id" = r."purchaseId" WHERE p."creditCardId" = $1${scope(2)} ORDER BY r."createdAt", r."id"`,
				only ? [cardId, only] : [cardId],
			),
			query<Row>(
				`SELECT ch.* FROM "CreditStatementCharge" ch JOIN "CreditCardStatement" s ON s."id" = ch."statementId" WHERE s."creditCardId" = $1`,
				[cardId],
			),
			query<Row>(`SELECT * FROM "CreditCardStatement" WHERE "creditCardId" = $1`, [cardId]),
			query<Row>(
				`SELECT "id", "amount", "paymentAmount", "bookingCurrency", "conversionSource", "paymentCurrency", "date" FROM "Transaction" WHERE "paymentCreditCardId" = $1 AND "userId" = $2`,
				[cardId, userId],
			),
			query<{ id: string; entryKind: string }>(
				`SELECT "id","entryKind" FROM "CreditBookTombstone" WHERE "creditCardId"=$1 AND "userId"=$2`,
				[cardId, userId],
			),
		]);
	const purchaseIds = purchases.map(p => String(p.id));
	const [splits, tags] = metadata
		? await Promise.all([
				getDebtSplitInputs(
					"creditPurchaseId",
					[...purchaseIds, ...refunds.map(r => String(r.id))],
					debtUserId,
				),
				getTagsByEntity(tagEntityType.creditPurchase, purchaseIds),
			])
		: [new Map<string, NonNullable<BookPurchase["debtSplitRule"]>>(), new Map<string, string[]>()];
	const plansByPurchase = Map.groupBy(plans, plan => String(plan.purchaseId));
	return {
		card,
		charges: charges.map(row => ({
			amountCents: moneyCents(Number(row.amount), 1, card.currency),
			chargeDate: date(row.chargeDate),
			description: String(row.description),
			externalId: row.externalId as string | null,
			id: String(row.id),
			isSettled: Boolean(row.isSettled),
			settledByPurchaseId: row.settledByPurchaseId as string | null,
			statementId: String(row.statementId),
			time: row.time as string | null,
		})),
		debtUserId,
		deletedChargeIds: tombstones.filter(t => t.entryKind === "CHARGE").map(t => t.id),
		deletedPurchaseIds: tombstones.filter(t => t.entryKind === "PURCHASE").map(t => t.id),
		installments: installments.map(row => ({
			amountCents: moneyCents(Number(row.amount), 1, card.currency),
			hasImportedAmount: Boolean(row.hasImportedAmount),
			id: String(row.id),
			isSettled: Boolean(row.isSettled),
			number: Number(row.number),
			occurrenceDate: date(row.occurrenceDate),
			purchaseId: String(row.purchaseId),
			settledByPurchaseId: row.settledByPurchaseId as string | null,
			statementId: String(row.statementId),
		})),
		payments: payments.map(row => ({
			amount: cardPaymentAmount(
				{
					amount: Number(row.amount),
					bookingCurrency: row.bookingCurrency as string | null,
					conversionSource: row.conversionSource as string | null,
					paymentAmount: row.paymentAmount == null ? null : Number(row.paymentAmount),
				},
				card.currency,
			),
			date: date(row.date),
			id: String(row.id),
		})),
		purchases: purchases.map(({ feeAmount, feeDescription, ...p }) => {
			const plan = plansByPurchase.get(String(p.id)) ?? [];
			return {
				...p,
				bookingCurrency: String(p.bookingCurrency ?? card.currency ?? "BRL"),
				cashbackCurrency: p.cashbackCurrency ? String(p.cashbackCurrency) : undefined,
				createdAt: timestamp(p.createdAt),
				debtSplitRule: splits.get(String(p.id)) ?? null,
				exchangeRate: p.exchangeRate == null ? null : Number(p.exchangeRate),
				// `feeAmount`/`feeDescription` only mirror `fees`; rows from before `fees` existed hold their one fee there.
				fees: legacyPurchaseFees({
					feeAmount: feeAmount as number | string | null,
					feeDescription: feeDescription as string | null,
					fees: p.fees as string | null,
				}),
				installmentAmountsCents: plan.map(row => moneyCents(Number(row.amount), 1, card.currency)),
				installmentImportedNumbers: plan
					.filter(row => row.hasImportedAmount)
					.map(row => Number(row.number)),
				installmentStatementDates: plan.map(row =>
					row.statementDate
						? { dueDate: date(row.dueDate), statementDate: date(row.statementDate) }
						: null,
				),
				originalAmount: p.originalAmount == null ? null : Number(p.originalAmount),
				purchaseDate: date(p.purchaseDate),
				recurrenceOccurrenceDate: p.recurrenceOccurrenceDate
					? date(p.recurrenceOccurrenceDate)
					: null,
				tags: tags.get(String(p.id)) ?? [],
				totalAmountCents: moneyCents(Number(p.totalAmount), 1, card.currency),
				updatedAt: timestamp(p.updatedAt),
			} as unknown as BookPurchase;
		}),
		refunds: refunds.map(row => ({
			amountCents: moneyCents(Number(row.amount), 1, card.currency),
			canceledInstallmentNumbers: (row.canceledInstallmentNumbers as number[] | undefined) ?? undefined,
			cancellationEligible: Boolean(row.cancellationEligible),
			createdAt: timestamp(row.createdAt),
			creditDate: date(row.creditDate),
			creditStatementId: String(row.statementId),
			debtSplitRule: splits.get(String(row.id)) ?? null,
			deletedAt: row.deletedAt ? timestamp(row.deletedAt) : null,
			externalId: row.externalId as string | null,
			id: String(row.id),
			policy: row.policy as CreditBook["refunds"][number]["policy"],
			purchaseId: String(row.purchaseId),
			time: row.time as string | null,
			updatedAt: timestamp(row.updatedAt),
		})),
		statements: statements.map(
			row =>
				({
					...row,
					// The column defaults to BRL, but a statement always uses its card's currency.
					currency: card.currency ?? "BRL",
					dueDate: date(row.dueDate),
					manualTotalAmount: row.manualTotalAmount == null ? null : Number(row.manualTotalAmount),
					paidAmount: Number(row.paidAmount),
					statementDate: date(row.statementDate),
					totalAmount: Number(row.totalAmount),
				}) as unknown as CreditBook["statements"][number],
		),
	};
}

const purchaseColumns = [
	"id",
	"userId",
	"creditCardId",
	"description",
	"storeName",
	"purchaseDate",
	"time",
	"totalAmount",
	"feeDescription",
	"feeAmount",
	"currency",
	"bookingCurrency",
	"originalAmount",
	"exchangeRate",
	"fees",
	"refinancingFeeAmount",
	"cashbackAccountId",
	"cashbackCurrency",
	"cashbackAmount",
	"cashbackYieldReferenceRate",
	"cashbackYieldReferencePercentage",
	"cashbackYieldPeriod",
	"recurrenceId",
	"recurrenceOccurrenceDate",
	"externalId",
	"createdAt",
	"updatedAt",
] as const;
async function upsertMany(
	query: RawQuery,
	table: string,
	columns: readonly string[],
	rows: unknown[][],
	key: readonly string[] = ["id"],
) {
	const quote = (value: string) => `"${value}"`;
	for (let offset = 0; offset < rows.length; offset += 500) {
		const batch = rows.slice(offset, offset + 500);
		await query(
			`INSERT INTO "${table}" (${columns.map(quote).join(",")}) VALUES ${batch.map((values, row) => `(${values.map((_, column) => `$${row * columns.length + column + 1}`).join(",")})`).join(",")} ON CONFLICT (${key.map(quote).join(",")}) DO UPDATE SET ${columns
				.filter(column => !key.includes(column) && column !== "createdAt")
				.map(column => `${quote(column)} = EXCLUDED.${quote(column)}`)
				.join(",")}`,
			batch.flat(),
		);
	}
}
async function upsert(
	query: RawQuery,
	table: string,
	columns: readonly string[],
	values: unknown[],
	key: readonly string[] = ["id"],
) {
	return upsertMany(query, table, columns, [values], key);
}

/**
 * In-memory statement normalization every save applies before diffing: drops redundant manual
 * totals and statements that are plain projections of the card calendar. Idempotent, so a caller
 * that keeps several mutations in memory can apply it between them exactly as repeated saves would.
 */
export function normalizeBookStatements(book: CreditBook) {
	removeRedundantStatementAmounts(book);
	// Empty statements are projections: they are derived from the card calendar, never stored.
	const occupied = new Set([
		...book.installments.map(item => item.statementId),
		...book.refunds.map(item => item.creditStatementId),
		...book.charges.map(item => item.statementId),
	]);
	book.statements = book.statements.filter(
		item =>
			item.isFullySynced ||
			item.isPaid ||
			item.paidAmount > 0 ||
			item.manualTotalAmount != null ||
			occupied.has(item.id),
	);
}

export async function saveCreditBook(
	query: RawQuery,
	book: CreditBook,
	previous: CreditBook,
	transferredPurchaseIds: ReadonlySet<string> = new Set(),
) {
	if (JSON.stringify(book.card.calendarHistory) !== JSON.stringify(previous?.card.calendarHistory))
		await query(`UPDATE "CreditCard" SET "calendarHistory"=$2::json WHERE id=$1`, [
			book.card.id,
			JSON.stringify(book.card.calendarHistory ?? null),
		]);
	synchronizeBookRefinancing(book, previous);
	restoreRefinancingDebtSplits(book, previous);
	transferRefinancingDebtSplits(book, previous);
	book.card.currency ??= previous.card.currency ?? "BRL";
	if (book.card.currency !== (previous.card.currency ?? "BRL"))
		throw new HttpException("Moeda do livro não pode ser alterada pelo sync", 409);
	normalizeBookStatements(book);
	const delta = creditBookDelta(book, previous);
	const purchasesById = new Map(book.purchases.map(p => [p.id, p]));
	const previousPurchases = new Map(previous.purchases.map(p => [p.id, p]));
	const previousInstallments = new Map(previous.installments.map(i => [i.id, i]));
	const previousRefunds = new Map(previous.refunds.map(r => [r.id, r]));
	const statementsById = new Map(book.statements.map(s => [s.id, s]));
	const statementIds = new Set(statementsById.keys());
	const chargeIds = new Set(book.charges.map(ch => ch.id));
	const refundsByPurchase = Map.groupBy(book.refunds, r => r.purchaseId);

	const upsertMoneyMany = async (
		executor: RawQuery,
		table: string,
		columns: readonly string[],
		rows: unknown[][],
		key?: readonly string[],
	) => {
		if (
			[
				"CreditCardStatement",
				"CreditInstallmentPlan",
				"CreditInstallmentRecord",
				"CreditRefundRecord",
				"CreditStatementCharge",
			].includes(table)
		)
			return upsertMany(
				executor,
				table,
				[...columns, "currency"],
				rows.map(values => [...values, book.card.currency]),
				key,
			);
		return upsertMany(executor, table, columns, rows, key);
	};
	const upsertMoney = async (...args: Parameters<typeof upsert>) => {
		const [executor, table, columns, values, key] = args;
		return upsertMoneyMany(executor, table, columns, [values], key);
	};
	const deletedPurchases = [
		...new Set([
			...(book.deletedPurchaseIds ?? []),
			...previous.purchases
				.filter(p => !transferredPurchaseIds.has(p.id) && !purchasesById.has(p.id))
				.map(p => p.id),
		]),
	];
	const deletedCharges = [
		...new Set([
			...(book.deletedChargeIds ?? []),
			...previous.charges.filter(ch => !chargeIds.has(ch.id)).map(ch => ch.id),
		]),
	];
	const ids = [
		...book.purchases.map(p => p.id),
		...book.charges.map(ch => ch.id),
		...book.refunds.filter(r => !r.deletedAt).map(r => r.id),
	];
	if ((await query(`SELECT "id" FROM "CreditBookTombstone" WHERE "id"=ANY($1)`, [ids])).length)
		throw new HttpException("Registro excluído não pode ser restaurado pelo sync", 409);
	for (const [entryKind, deletedIds, table, scope] of [
		["PURCHASE", deletedPurchases, "CreditPurchaseRecord", '"creditCardId"'],
		[
			"CHARGE",
			deletedCharges,
			"CreditStatementCharge",
			'(SELECT "creditCardId" FROM "CreditCardStatement" WHERE "id"=target."statementId")',
		],
	] as const) {
		if (
			(
				await query(`SELECT "id" FROM "${table}" target WHERE "id"=ANY($1) AND ${scope}<>$2`, [
					deletedIds,
					book.card.id,
				])
			).length
		)
			throw new HttpException("Exclusão pertence a outro cartão", 403);
		for (const id of deletedIds.filter(
			id =>
				!(
					entryKind === "PURCHASE" ? previous.deletedPurchaseIds : previous.deletedChargeIds
				)?.includes(id),
		)) {
			const old = await query(
				`SELECT "id" FROM "CreditBookTombstone" WHERE "id"=$1 AND ("userId"<>$2 OR "creditCardId"<>$3)`,
				[id, book.card.userId, book.card.id],
			);
			if (old.length) throw new HttpException("Exclusão pertence a outro usuário", 403);
			await query(
				`INSERT INTO "CreditBookTombstone" ("id","userId","creditCardId","entryKind") VALUES ($1,$2,$3,$4) ON CONFLICT ("id") DO NOTHING`,
				[id, book.card.userId, book.card.id, entryKind],
			);
		}
	}
	book.deletedPurchaseIds = deletedPurchases;
	book.deletedChargeIds = deletedCharges;

	const scopes: [string, string[], string][] = [
		["CreditPurchaseRecord", book.purchases.map(p => p.id), `"creditCardId"`],
		["CreditCardStatement", book.statements.map(s => s.id), `"creditCardId"`],
		[
			"CreditInstallmentRecord",
			book.installments.map(i => i.id),
			`(SELECT "creditCardId" FROM "CreditPurchaseRecord" WHERE "id"=target."purchaseId")`,
		],
		[
			"CreditRefundRecord",
			book.refunds.map(r => r.id),
			`(SELECT "creditCardId" FROM "CreditPurchaseRecord" WHERE "id"=target."purchaseId")`,
		],
		[
			"CreditStatementCharge",
			book.charges.map(ch => ch.id),
			`(SELECT "creditCardId" FROM "CreditCardStatement" WHERE "id"=target."statementId")`,
		],
	];
	for (const [table, ids, scope] of scopes) {
		if (
			(
				await query(`SELECT "id" FROM "${table}" target WHERE "id"=ANY($1) AND ${scope}<>$2`, [
					ids,
					book.card.id,
				])
			).length
		)
			throw new HttpException("Identidade pertence a outro cartão", 403);
	}
	for (const i of book.installments) {
		const p = purchasesById.get(i.purchaseId);
		if (
			!p ||
			p.installmentAmountsCents[i.number - 1] !== i.amountCents ||
			!statementIds.has(i.statementId)
		)
			throw new HttpException("Parcela não corresponde à compra e fatura", 400);
	}

	for (const p of book.purchases) {
		assertPurchase(p);
		if (p.userId !== book.card.userId || p.creditCardId !== book.card.id)
			throw new HttpException("Titularidade da compra inválida", 403);
	}
	for (const p of delta.purchases) normalizeTags(p.tags);
	for (const [table, field] of [
		["FinancialAccount", "cashbackAccountId"],
		["Recurrence", "recurrenceId"],
	] as const) {
		const ids = [...new Set(delta.purchases.flatMap(p => (p[field] ? [p[field]!] : [])))];
		if (
			ids.length &&
			(
				await query(`SELECT "id" FROM "${table}" WHERE "id"=ANY($1::text[]) AND "userId"=$2`, [
					ids,
					book.card.userId,
				])
			).length !== ids.length
		)
			throw new HttpException("Vínculo pertence a outro usuário", 403);
	}

	for (const r of book.refunds)
		if (!purchasesById.has(r.purchaseId) || !statementIds.has(r.creditStatementId))
			throw new HttpException("Vínculo do reembolso inválido", 400);
	if (new Set(book.statements.map(s => s.statementDate)).size !== book.statements.length)
		throw new HttpException("Calendário contém faturas duplicadas", 409);
	for (const p of previous.purchases.filter(
		p => !transferredPurchaseIds.has(p.id) && !purchasesById.has(p.id),
	)) {
		await deleteCreatorDebtEventForPurchase(p.id, book.card.userId);
		for (const r of previous.refunds.filter(r => r.purchaseId === p.id))
			await deleteCreatorDebtEventForPurchase(r.id, book.card.userId);
		// Debts other users created on the purchase go with it.
		await query(
			`DELETE FROM "DebtEvent" WHERE "id" IN (SELECT "eventId" FROM "DebtPurchaseLink" WHERE "isCreator" AND "creditPurchaseId" = ANY($1::text[]))`,
			[[p.id, ...previous.refunds.filter(r => r.purchaseId === p.id).map(r => r.id)]],
		);
		await query(`DELETE FROM "CreditPurchaseRecord" WHERE "id" = $1 AND "userId" = $2`, [
			p.id,
			book.card.userId,
		]);
	}
	const installmentIds = new Set(book.installments.map(i => i.id));
	const removedInstallmentIds = previous.installments
		.filter(i => purchasesById.has(i.purchaseId) && !installmentIds.has(i.id))
		.map(i => i.id);
	if (removedInstallmentIds.length)
		await query(`DELETE FROM "CreditInstallmentRecord" WHERE "id"=ANY($1)`, [removedInstallmentIds]);
	for (const s of delta.statements)
		await upsertMoney(
			query,
			"CreditCardStatement",
			[
				"id",
				"creditCardId",
				"statementDate",
				"dueDate",
				"totalAmount",
				"manualTotalAmount",
				"paidAmount",
				"isPaid",
				"isFullySynced",
			],
			[
				s.id,
				book.card.id,
				s.statementDate,
				s.dueDate,
				s.totalAmount,
				s.manualTotalAmount ?? null,
				s.paidAmount,
				s.isPaid,
				s.isFullySynced,
			],
		);
	const purchaseRows: unknown[][] = [];
	const planRows: unknown[][] = [];
	const truncatePlans: { id: string; length: number }[] = [];
	const tagGroups = new Map<string, { ids: string[]; tags: string[] }>();
	for (const p of delta.purchases) {
		const row = {
			...p,
			bookingCurrency: book.card.currency ?? "BRL",
			currency: p.currency ?? book.card.currency ?? "BRL",
			exchangeRate: p.exchangeRate ?? 1,
			// The legacy columns stay as a derived mirror of `fees` until the views stop exposing them.
			feeAmount: purchaseFeeTotal({ ...p, bookingCurrency: book.card.currency ?? "BRL" }) || null,
			feeDescription: purchaseFeeLabel(p.fees)?.slice(0, 100) ?? null,
			fees: JSON.stringify(p.fees ?? []),
			originalAmount:
				p.originalAmount ??
				p.totalAmountCents / currencyScale(book.card.currency) -
					purchaseFeeTotal({
						...p,
						bookingCurrency: book.card.currency ?? "BRL",
						originalAmount: null,
					}),
			totalAmount: p.totalAmountCents / currencyScale(book.card.currency),
		};
		purchaseRows.push(purchaseColumns.map(column => row[column]));
		const old = previousPurchases.get(p.id);
		if (!old || old.installmentAmountsCents.length > p.installmentAmountsCents.length)
			truncatePlans.push({ id: p.id, length: p.installmentAmountsCents.length });
		for (const [index, amount] of p.installmentAmountsCents.entries()) {
			const calendar = p.installmentStatementDates?.[index];
			if (
				old &&
				old.installmentAmountsCents[index] === amount &&
				equalBookValue(old.installmentStatementDates?.[index] ?? null, calendar ?? null) &&
				Boolean(old.installmentImportedNumbers?.includes(index + 1)) ===
					Boolean(p.installmentImportedNumbers?.includes(index + 1))
			)
				continue;
			planRows.push([
				p.id,
				index + 1,
				amount / currencyScale(book.card.currency),
				p.installmentImportedNumbers?.includes(index + 1) ?? false,
				calendar?.statementDate ?? null,
				calendar?.dueDate ?? null,
			]);
		}
		if (!old || !equalBookValue(old.tags, p.tags)) {
			const key = JSON.stringify(p.tags);
			const group = tagGroups.get(key) ?? { ids: [], tags: [...p.tags] };
			group.ids.push(p.id);
			tagGroups.set(key, group);
		}
	}
	await upsertMoneyMany(query, "CreditPurchaseRecord", purchaseColumns, purchaseRows);
	if (truncatePlans.length)
		await query(
			`DELETE FROM "CreditInstallmentPlan" plan USING unnest($1::text[],$2::int[]) AS target(id,length) WHERE plan."purchaseId"=target.id AND plan."number">target.length`,
			[truncatePlans.map(row => row.id), truncatePlans.map(row => row.length)],
		);
	await upsertMoneyMany(
		query,
		"CreditInstallmentPlan",
		["purchaseId", "number", "amount", "hasImportedAmount", "statementDate", "dueDate"],
		planRows,
		["purchaseId", "number"],
	);
	if (delta.purchases.length)
		await query(
			`INSERT INTO "CreditEntryReference" ("id","purchaseId") SELECT id,id FROM unnest($1::text[]) AS source(id) ON CONFLICT ("id") DO NOTHING`,
			[delta.purchases.map(p => p.id)],
		);
	for (const group of tagGroups.values())
		await replaceEntityTags({
			entityIds: group.ids,
			entityType: tagEntityType.creditPurchase,
			tags: group.tags,
			userId: book.card.userId,
		});
	const installmentRows: unknown[][] = [];

	for (const i of delta.installments)
		installmentRows.push([
			i.id,
			i.purchaseId,
			i.statementId,
			i.number,
			i.amountCents / currencyScale(book.card.currency),
			i.occurrenceDate,
			i.hasImportedAmount,
			i.settledByPurchaseId,
			i.isSettled ?? false,
		]);
	await upsertMoneyMany(
		query,
		"CreditInstallmentRecord",
		[
			"id",
			"purchaseId",
			"statementId",
			"number",
			"amount",
			"occurrenceDate",
			"hasImportedAmount",
			"settledByPurchaseId",
			"isSettled",
		],
		installmentRows,
	);
	await upsertMoneyMany(
		query,
		"CreditEntryReference",
		["id", "purchaseId", "installmentId"],
		delta.installments.map(i => [i.id, i.purchaseId, i.id]),
	);

	const deletedRefundIds = book.refunds.filter(r => r.deletedAt).map(r => r.id);
	if (deletedRefundIds.length) {
		await query(
			`INSERT INTO "CreditBookTombstone" ("id","userId","creditCardId","entryKind")
			 SELECT r."id", p."userId", p."creditCardId", 'REFUND' FROM "CreditRefundRecord" r
			 JOIN "CreditPurchaseRecord" p ON p."id"=r."purchaseId"
			 WHERE r."id"=ANY($1) AND p."creditCardId"=$2 ON CONFLICT ("id") DO NOTHING`,
			[deletedRefundIds, book.card.id],
		);
		await query(
			`UPDATE "DebtEvent" e SET "effect"=0, "updatedAt"=CURRENT_TIMESTAMP
			 FROM "DebtPurchaseLink" l JOIN "CreditRefundRecord" r ON r."id"=l."creditPurchaseId"
			 JOIN "CreditPurchaseRecord" p ON p."id"=r."purchaseId"
			 WHERE e."id"=l."eventId" AND r."id"=ANY($1) AND p."creditCardId"=$2`,
			[deletedRefundIds, book.card.id],
		);
		await query(
			`DELETE FROM "CreditRefundRecord" r USING "CreditPurchaseRecord" p
			 WHERE r."purchaseId"=p."id" AND p."creditCardId"=$2 AND r."id"=ANY($1)`,
			[deletedRefundIds, book.card.id],
		);
	}
	for (const r of delta.refunds) {
		if (r.deletedAt) continue;
		await upsertMoney(
			query,
			"CreditRefundRecord",
			[
				"id",
				"purchaseId",
				"statementId",
				"amount",
				"creditDate",
				"policy",
				"cancellationEligible",
				"canceledInstallmentNumbers",
				"deletedAt",
				"createdAt",
				"updatedAt",
				"externalId",
				"time",
			],
			[
				r.id,
				r.purchaseId,
				r.creditStatementId,
				r.amountCents / currencyScale(book.card.currency),
				r.creditDate,
				r.policy,
				r.cancellationEligible,
				r.canceledInstallmentNumbers === undefined
					? null
					: JSON.stringify(r.canceledInstallmentNumbers),
				r.deletedAt,
				r.createdAt,
				r.updatedAt,
				r.externalId ?? null,
				r.time ?? null,
			],
		);
		await upsertMoney(
			query,
			"CreditEntryReference",
			["id", "purchaseId", "refundId", "requiresRefundReview"],
			[r.id, r.purchaseId, r.id, false],
		);
		const oldRule = previousRefunds.get(r.id)?.debtSplitRule ?? null;
		const nextRule = r.debtSplitRule ?? null;
		if (
			JSON.stringify(oldRule) !== JSON.stringify(nextRule) ||
			(nextRule && previousRefunds.get(r.id)?.amountCents !== r.amountCents)
		)
			await replaceDebtSplit({
				amount: r.amountCents / currencyScale(book.card.currency),
				currency: book.card.currency ?? "BRL",
				split: nextRule,
				target: { creditPurchaseId: r.id },
				userId: book.debtUserId ?? book.card.userId,
			});
	}
	for (const ch of delta.charges) {
		await upsertMoney(
			query,
			"CreditStatementCharge",
			[
				"id",
				"statementId",
				"description",
				"amount",
				"chargeDate",
				"time",
				"externalId",
				"isSettled",
				"settledByPurchaseId",
			],
			[
				ch.id,
				ch.statementId,
				ch.description,
				ch.amountCents / currencyScale(book.card.currency),
				ch.chargeDate,
				ch.time,
				ch.externalId,
				ch.isSettled,
				ch.settledByPurchaseId,
			],
		);
		await upsertMoney(query, "CreditEntryReference", ["id", "chargeId"], [ch.id, ch.id]);
	}
	for (const ch of previous.charges.filter(ch => !chargeIds.has(ch.id)))
		await query(`DELETE FROM "CreditStatementCharge" WHERE "id" = $1`, [ch.id]);
	const history = async (id: string, field: string, before: unknown, after: unknown) => {
		if (JSON.stringify(before) === JSON.stringify(after)) return;
		await query(
			`INSERT INTO "CreditPurchaseHistory" ("creditPurchaseId","field","oldValue","newValue") VALUES ($1,$2,$3,$4)`,
			[
				id,
				field,
				before === null || before === undefined
					? null
					: typeof before === "object"
						? JSON.stringify(before)
						: String(before),
				after === null || after === undefined
					? null
					: typeof after === "object"
						? JSON.stringify(after)
						: String(after),
			],
		);
	};
	for (const p of delta.purchases) {
		const old = previousPurchases.get(p.id);
		if (!old) continue;
		for (const field of [
			"description",
			"storeName",
			"purchaseDate",
			"time",
			"tags",
			"currency",
			"originalAmount",
			"fees",
			"exchangeRate",
			"debtSplitRule",
			"cashbackAmount",
		] as const)
			await history(p.id, field, old[field], p[field]);
		await history(
			p.id,
			"totalAmount",
			old.totalAmountCents / currencyScale(book.card.currency),
			p.totalAmountCents / currencyScale(book.card.currency),
		);
		await history(
			p.id,
			"installments",
			old.installmentAmountsCents.length,
			p.installmentAmountsCents.length,
		);
	}
	for (const i of delta.installments) {
		const old = previousInstallments.get(i.id);
		if (old)
			await history(
				i.id,
				"installmentAmount",
				old.amountCents / currencyScale(book.card.currency),
				i.amountCents / currencyScale(book.card.currency),
			);
	}
	for (const r of delta.refunds) {
		if (r.deletedAt) continue;
		const old = previousRefunds.get(r.id);
		if (!old) continue;
		await history(
			r.id,
			"refundAmount",
			old.amountCents / currencyScale(book.card.currency),
			r.amountCents / currencyScale(book.card.currency),
		);
		await history(r.id, "refundDate", old.creditDate, r.creditDate);
		await history(r.id, "deletedAt", old.deletedAt, r.deletedAt);
	}
	const debtUserId = book.debtUserId ?? book.card.userId;
	const newPurchaseIds = delta.purchases.filter(p => !previousPurchases.has(p.id)).map(p => p.id);
	const existingDebtTargets = new Set(
		newPurchaseIds.length
			? (
					await query<{ id: string }>(
						`SELECT "creditPurchaseId" AS id FROM "DebtSplit" WHERE "creditPurchaseId"=ANY($1::text[]) AND "userId"=$2 UNION SELECT "creditPurchaseId" AS id FROM "DebtPurchaseLink" WHERE "creditPurchaseId"=ANY($1::text[]) AND "userId"=$2`,
						[newPurchaseIds, debtUserId],
					)
				).map(row => row.id)
			: [],
	);
	for (const p of book.purchases.filter(p => delta.debtPurchaseIds.has(p.id))) {
		if (
			!previousPurchases.has(p.id) &&
			!p.debtSplitRule &&
			!existingDebtTargets.has(p.id) &&
			!refundsByPurchase.has(p.id)
		)
			continue;
		if (
			JSON.stringify(previousPurchases.get(p.id)?.debtSplitRule) !== JSON.stringify(p.debtSplitRule) ||
			previousPurchases.get(p.id)?.totalAmountCents !== p.totalAmountCents
		)
			await replaceDebtSplit({
				amount: p.totalAmountCents / currencyScale(book.card.currency),
				currency: book.card.currency ?? "BRL",
				split: p.debtSplitRule ?? null,
				target: { creditPurchaseId: p.id },
				userId: debtUserId,
			});
		if (p.purchaseDate <= currentDateKey())
			await syncPurchaseDebtEvent({
				creditPurchaseId: p.id,
				date: p.purchaseDate,
				description: p.description,
				purchaseOwnerId: book.card.userId,
				totalAmount: p.totalAmountCents / currencyScale(book.card.currency),
				userId: debtUserId,
			});
		if (previousPurchases.get(p.id)?.totalAmountCents !== p.totalAmountCents)
			await resyncOtherUsersDebts(query, book, p);
		if (refundsByPurchase.has(p.id)) await syncRefundDebtEvents(query, book, p);
	}
	const retiredStatements = previous.statements
		.filter(item => !book.statements.some(next => next.id === item.id))
		.map(item => item.id);
	if (retiredStatements.length)
		await query(`DELETE FROM "CreditCardStatement" WHERE "creditCardId"=$1 AND id=ANY($2::varchar[])`, [
			book.card.id,
			retiredStatements,
		]);

	const replay = replayCreditBook(book);
	for (const s of replay.statements.filter(s => statementIds.has(s.id))) {
		const stored = statementsById.get(s.id)!;
		if (
			stored.totalAmount === Number(s.totalAmount) + s.chargesAmount &&
			stored.paidAmount === s.paidAmount &&
			stored.isPaid === s.isPaid
		)
			continue;
		await query(
			`UPDATE "CreditCardStatement" SET "totalAmount" = $1, "paidAmount" = $2, "isPaid" = $3, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $4`,
			[Number(s.totalAmount) + s.chargesAmount, s.paidAmount, s.isPaid, s.id],
		);
	}
}

/** Rules other users keep on a purchase follow its new total. */
async function resyncOtherUsersDebts(query: RawQuery, book: CreditBook, purchase: BookPurchase) {
	const others = await query<{ userId: string }>(
		`SELECT "userId" FROM "DebtSplit" WHERE "creditPurchaseId"=$1 AND "userId"<>$2`,
		[purchase.id, book.debtUserId ?? book.card.userId],
	);
	for (const { userId } of others) {
		const split = await getDebtSplitInput({ creditPurchaseId: purchase.id }, userId);
		if (!split) continue;
		const amount = purchase.totalAmountCents / currencyScale(book.card.currency);
		await replaceDebtSplit({
			amount,
			currency: book.card.currency ?? "BRL",
			split,
			target: { creditPurchaseId: purchase.id },
			userId,
		});
		if (purchase.purchaseDate <= currentDateKey())
			await syncPurchaseDebtEvent({
				creditPurchaseId: purchase.id,
				date: purchase.purchaseDate,
				description: purchase.description,
				purchaseOwnerId: book.card.userId,
				totalAmount: amount,
				userId,
			});
	}
}

export async function mutateCreditBook<T>(
	userId: string,
	cardId: string,
	mutation: (book: CreditBook, query: RawQuery) => T | Promise<T>,
	asOf?: string,
	debtUserId = userId,
) {
	asOf ??= await userFinancialDate(userId);
	return withRawTransaction(async query => {
		const book = await measureOperation("credit-book:load", () =>
			loadCreditBook(query, userId, cardId, true, true, debtUserId),
		);
		const previous = structuredClone(book);
		try {
			const result = await mutation(book, query);
			materializeBookInstallments(book, asOf);
			await measureOperation("credit-book:persist", () => saveCreditBook(query, book, previous));
			return result;
		} catch (error) {
			if (error instanceof RangeError) throw new HttpException(error.message, 400);
			throw error;
		}
	});
}

export async function recalculateCreditCardDueDates(
	userId: string,
	cardId: string,
	previousCard: { dueDay: number; statementDay: number; workingDueDate: boolean },
	period?: import("@zaimu/finance/credit-card").CardCalendarPeriod,
) {
	await mutateCreditBook(userId, cardId, book => {
		if (period) {
			changeBookCalendar(book, previousCard, period);
			return;
		}
		for (const statement of book.statements)
			statement.dueDate = recalculateStatementDueDate(
				book.card,
				statement.statementDate,
				statement.dueDate,
				previousCard,
			);
	});
}

export async function transferCreditBookPurchase<T>(
	userId: string,
	sourceCardId: string,
	destinationCardId: string,
	purchaseId: string,
	mutation: (book: CreditBook, query: RawQuery) => T | Promise<T>,
	debtUserId = userId,
) {
	return withRawTransaction(async query => {
		const asOf = await userFinancialDate(userId);
		const ids = [sourceCardId, destinationCardId].sort();
		const books: CreditBook[] = [];
		for (const id of ids) books.push(await loadCreditBook(query, userId, id, true, true, debtUserId));
		const source = books[ids.indexOf(sourceCardId)]!;
		const destination = books[ids.indexOf(destinationCardId)]!;
		const sourceBefore = structuredClone(source);
		const destinationBefore = structuredClone(destination);
		try {
			const purchase = moveBookPurchase(source, destination, purchaseId);
			const result = await mutation(destination, query);
			materializeBookInstallments(source, asOf);
			materializeBookInstallments(destination, asOf);
			await query(
				`UPDATE "CreditPurchaseRecord" SET "creditCardId"=$1 WHERE "id"=$2 AND "userId"=$3 AND "creditCardId"=$4`,
				[destinationCardId, purchase.id, userId, sourceCardId],
			);
			await saveCreditBook(query, source, sourceBefore, new Set([purchase.id]));
			await saveCreditBook(query, destination, destinationBefore);
			await query(
				`INSERT INTO "CreditPurchaseHistory" ("creditPurchaseId","field","oldValue","newValue") VALUES ($1,'creditCardId',$2,$3)`,
				[purchase.id, sourceCardId, destinationCardId],
			);
			return result;
		} catch (error) {
			if (error instanceof RangeError) throw new HttpException(error.message, 400);
			throw error;
		}
	});
}

export async function readCreditBook(
	userId: string,
	cardId: string,
	metadata = true,
	view: ViewContext = ownView(userId),
	debtUserId?: string,
) {
	const owner = await resolveCardOwner(view, cardId);
	return withRawTransaction(query =>
		loadCreditBook(query, owner, cardId, false, metadata, debtUserId ?? owner),
	);
}
export async function presentCreditBook(
	book: CreditBook,
	statementId?: string,
	entryId?: string | readonly string[],
	refundPlacement?: ReadonlyMap<string, string>,
) {
	const targetCurrency = book.card.currency ?? "BRL";
	const requestedIds = entryId ? new Set(typeof entryId === "string" ? [entryId] : entryId) : undefined;
	if (requestedIds) {
		const selectedPurchaseIds = new Set([
			...requestedIds,
			...book.installments.filter(i => requestedIds.has(i.id)).map(i => i.purchaseId),
			...book.refunds.filter(r => requestedIds.has(r.id)).map(r => r.purchaseId),
		]);
		const relations = bookRefinancingLinks(book);
		const families = new Set(
			[...selectedPurchaseIds].map(id => relations.get(id)?.refinancingOriginalPurchaseId ?? id),
		);
		for (const p of book.purchases) {
			if (families.has(relations.get(p.id)?.refinancingOriginalPurchaseId ?? p.id))
				selectedPurchaseIds.add(p.id);
		}
		book = {
			...book,
			charges: book.charges.filter(ch => requestedIds.has(ch.id)),
			installments: book.installments.filter(i => selectedPurchaseIds.has(i.purchaseId)),
			purchases: book.purchases.filter(p => selectedPurchaseIds.has(p.id)),
			refunds: book.refunds.filter(r => selectedPurchaseIds.has(r.purchaseId)),
		};
	}
	await Promise.all(
		book.purchases
			.filter(p => p.currency && p.currency !== targetCurrency)
			.map(p => ensureCurrencyRates(p.purchaseDate, p.currency!, targetCurrency)),
	);
	const entries = creditBookEntries(book).filter(
		row =>
			// Canceled installments never reach an invoice; the purchase's refund history keeps them.
			!(statementId && row.isReimbursed) &&
			(!statementId ||
				(row.isRefund && refundPlacement?.has(row.id)
					? refundPlacement.get(row.id)
					: row.statementId) === statementId) &&
			(!requestedIds || requestedIds.has(row.purchaseId ?? "") || requestedIds.has(row.id)),
	);
	const purchasesById = new Map(book.purchases.map(p => [p.id, p]));
	const purchaseIds = [...new Set(entries.flatMap(row => (row.purchaseId ? [row.purchaseId] : [])))];
	const purchaseIdsSet = new Set(purchaseIds);
	const tags = await getTagsByEntity(tagEntityType.creditPurchase, purchaseIds);
	const splits = await getDebtSplitReturns(
		"creditPurchaseId",
		book.purchases
			.filter(p => purchaseIdsSet.has(p.id))
			.map(p => ({ amount: p.totalAmountCents / currencyScale(book.card.currency), id: p.id })),
		book.debtUserId ?? book.card.userId,
	);
	return entries.map(row => ({
		...row,
		...(() => {
			const p = purchasesById.get(row.purchaseId ?? "");
			return {
				bookingCurrency: book.card.currency ?? "BRL",
				currency: p?.currency ?? book.card.currency ?? "BRL",
				exchangeRate: p?.exchangeRate ?? 1,
				fees: p?.fees ?? [],
				originalAmount: p?.originalAmount ?? null,
			};
		})(),
		debtSplit: row.purchaseId ? (splits.get(row.purchaseId) ?? null) : null,
		tags: row.purchaseId ? (tags.get(row.purchaseId) ?? []) : [],
	}));
}
export function resolveBookPurchase(book: CreditBook, id: string) {
	return bookPurchase(book, resolveBookInstallment(book, id)?.purchaseId ?? id);
}
export { distributePurchaseCents, newBookPurchase, queryRaw };
