import { toMinorUnits } from "@zaimu/finance/money";
import {
	getNextRecurrenceDate,
	recurrenceDateKey,
	recurrenceDates,
	type RecurrenceDefinition,
	recurrenceNeedsConfiguration,
	shiftRecurrenceDate,
	validateRecurrenceInstallments,
	validateRecurrenceSchedule,
} from "@zaimu/finance/recurrence";
import { businessNow } from "@zaimu/finance/time-zone";
import { resolveTransactionMoneySides } from "@zaimu/finance/transaction-money";
import { assertFiatHolding, resolveAccountAsset } from "~/modules/accounts/application/account-assets";
import {
	assertBalanceAccountOwnership,
	assertCreditCardOwnership,
	assertNotCryptoAccount,
} from "~/modules/auth/ownership";
import type { ViewContext } from "~/modules/auth/view-context";
import { rewardSnapshot } from "~/modules/creditCards/application/cashback-snapshot";
import { mutateCreditBook, newBookPurchase } from "~/modules/creditCards/application/normalized-credit-book";
import { recalculateStatementPayments } from "~/modules/creditCards/application/statement-payments";
import { assertSupportedCurrency, defaultCurrency } from "~/modules/currencies/application/currency-defaults";
import { creditCardCurrency, resolveFinancialMoney } from "~/modules/currencies/application/financial-money";
import { getCurrencyRate } from "~/modules/currencies/infra/currency-exchange";
import {
	getDebtSplitInput,
	getDebtSplitReturn,
	getDebtSplitReturns,
	linkTransactionToDebt,
	replaceDebtSplit,
} from "~/modules/debts/application";
import { payLinkedLoans } from "~/modules/loans/application/loan-recurrence";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { accessSql, recurrenceScopeSql, scopeValues } from "~/modules/sharing/application/shared-scope";
import { resolveStore } from "~/modules/stores/application/resolve-store";
import {
	getTagsByEntity,
	normalizeTags,
	replaceEntityTags,
	tagEntityType,
} from "~/modules/tags/application/tag-assignments";
import { deleteLinkedTransactions } from "~/modules/transactions/application/delete-linked-transactions";
import { financialDate, userFinancialDate } from "~/shared/application/financial-date";
import { HttpException } from "~/shared/errors";
import { queryRaw, withRawTransaction, withTransaction } from "~/shared/infra/sql";
import type { RecurrenceBody, UpdateRecurrenceBody } from "../infra/elysia/RecurrenceDTO";
import { adoptSyncedTransaction } from "./adopt-synced-transaction";
import { deleteLinkedRecurrencePurchases } from "./delete-linked-recurrence-purchases";
import { getRecurrencePeriodOccurrence } from "./recurrence-period-occurrence";

export type StoredRecurrence = RecurrenceDefinition;
export const recurrenceToday = () => financialDate();
export function normalizeRecurrence(row: Record<string, unknown>): StoredRecurrence {
	const result = { ...row };
	for (const field of ["startDate", "endDate", "materializedThrough"])
		if (result[field]) result[field] = recurrenceDateKey(result[field] as string | Date);
	for (const field of ["createdAt", "updatedAt"])
		if (result[field] instanceof Date) result[field] = (result[field] as Date).toISOString();
	result.amount = Number(result.amount);
	result.installments = Number(result.installments ?? 1);
	return result as unknown as StoredRecurrence;
}
export async function getStoredRecurrence(userId: string, id: string, lock = false) {
	const [row] = await queryRaw(
		`SELECT * FROM "Recurrence" WHERE "id"=$1 AND "userId"=$2${lock ? " FOR UPDATE" : ""}`,
		[id, userId],
	);
	if (!row) throw new HttpException("Recorrência não encontrada", 404);
	return normalizeRecurrence(row);
}
export async function presentRecurrence(recurrence: StoredRecurrence) {
	const tags = (await getTagsByEntity("RECURRENCE", [recurrence.id])).get(recurrence.id) ?? [];
	return {
		...recurrence,
		currency: recurrence.currency ?? "BRL",
		debtSplit: await getDebtSplitReturn({ recurrenceId: recurrence.id }, recurrence.amount),
		needsConfiguration: recurrenceNeedsConfiguration(recurrence),
		tags,
	};
}
export async function listRecurrenceSummaries(userId: string, isActive?: boolean) {
	const parameters: unknown[] = [userId];
	const conditions = ['"userId"=$1'];
	if (isActive !== undefined) {
		parameters.push(isActive);
		conditions.push(`"isActive"=$${parameters.length}`);
	}
	const rows = await queryRaw(
		`SELECT * FROM "Recurrence" WHERE ${conditions.join(" AND ")} ORDER BY "name","id"`,
		parameters,
	);
	return summarizeRecurrences(rows);
}
const summarizeRecurrences = async (rows: Record<string, unknown>[]) => {
	const tagsById = await getTagsByEntity(
		"RECURRENCE",
		rows.map(row => String(row.id)),
	);
	return rows.map(row => {
		const recurrence = normalizeRecurrence(row),
			tags = tagsById.get(recurrence.id) ?? [];
		return {
			...recurrence,
			currency: recurrence.currency ?? "BRL",
			needsConfiguration: recurrenceNeedsConfiguration(recurrence),
			tags,
		};
	});
};
/** Recurrences visible in the view (own plus shared) with owner and the viewer's access level. */
export async function listViewRecurrenceSummaries(view: ViewContext, isActive?: boolean) {
	const params = { actor: "$1", owners: "$2" };
	const parameters: unknown[] = [...scopeValues(view)];
	let filter = "";
	if (isActive !== undefined) {
		parameters.push(isActive);
		filter = ` AND recurrence."isActive"=$${parameters.length}`;
	}
	const rows = await queryRaw(
		`SELECT recurrence.*, recurrence."userId" AS "ownerId", ${accessSql("recurrence", "Recurrence", params)} AS "access" FROM "Recurrence" recurrence WHERE ${recurrenceScopeSql(view, "recurrence", params)}${filter} ORDER BY recurrence."name",recurrence."id"`,
		parameters,
	);
	const summaries = await summarizeRecurrences(rows);
	return summaries.map((summary, index) => ({
		...summary,
		access: rows[index]!.access as "OWNER" | "EDIT" | "VIEW",
		ownerId: String(rows[index]!.ownerId),
	}));
}
/** Recurrence visible in the view, presented with owner and access; 404 when missing or not visible. */
export async function getViewRecurrence(view: ViewContext, id: string) {
	const params = { actor: "$1", owners: "$3" };
	const [row] = await queryRaw(
		`SELECT recurrence.*, recurrence."userId" AS "ownerId", ${accessSql("recurrence", "Recurrence", params)} AS "access" FROM "Recurrence" recurrence WHERE recurrence."id"=$2 AND ${recurrenceScopeSql(view, "recurrence", params)}`,
		[view.actorId, id, view.ownerIds],
	);
	if (!row) throw new HttpException("Recorrência não encontrada", 404);
	const { access, ownerId, ...stored } = row;
	return {
		...(await presentRecurrence(normalizeRecurrence(stored))),
		access: access as "OWNER" | "EDIT" | "VIEW",
		ownerId: String(ownerId),
	};
}
/** Full snapshots are reserved for sync; load associations once for the whole set. */
export async function listRecurrences(userId: string, isActive?: boolean) {
	const rows = await listRecurrenceSummaries(userId, isActive);
	const splits = await getDebtSplitReturns(
		"recurrenceId",
		rows.map(row => ({ amount: row.amount, id: row.id })),
	);
	return rows.map(row => ({ ...row, debtSplit: splits.get(row.id) ?? null }));
}
export async function validateRecurrence(userId: string, input: RecurrenceBody, allowMissing = false) {
	try {
		validateRecurrenceSchedule(input);
		validateRecurrenceInstallments(input);
		toMinorUnits(input.amount, input.currency ?? "BRL", 1);
	} catch (error) {
		throw new HttpException((error as Error).message, 400);
	}
	if (!["INCOME", "EXPENSE", "TRANSFER", "CARD_PURCHASE", "CARD_PAYMENT"].includes(input.movement))
		throw new HttpException("Movimentação inválida.", 400);
	if (
		!input.name?.trim() ||
		!Number.isFinite(input.amount) ||
		input.amount <= 0 ||
		input.amount > 9999999999.99
	)
		throw new HttpException("Informe descrição e valor positivo.", 400);
	if (!allowMissing && recurrenceNeedsConfiguration(input))
		throw new HttpException("Selecione contas ou cartão compatíveis.", 400);
	const forbiddenDebt = input.movement === "TRANSFER" || input.movement === "CARD_PAYMENT";
	if (forbiddenDebt && input.debtSplit)
		throw new HttpException("Esta movimentação não aceita vínculo de dívida.", 400);
	for (const accountId of [input.originFinancialAccountId, input.destinationFinancialAccountId])
		if (accountId) {
			await assertBalanceAccountOwnership(accountId, userId);
			await assertFiatHolding(accountId, input.currency ?? "BRL", userId);
			const [account] = await queryRaw<{ type: string }>(
				'SELECT "type" FROM "FinancialAccount" WHERE "id"=$1 AND "userId"=$2',
				[accountId, userId],
			);
			if (!account || !["CHECKING", "SAVINGS", "CASH"].includes(account.type))
				throw new HttpException("Selecione conta corrente, poupança ou dinheiro.", 400);
		}
	if (input.creditCardId) await assertCreditCardOwnership(input.creditCardId, userId);
	if (
		(input.movement === "INCOME" && (input.originFinancialAccountId || input.creditCardId)) ||
		(input.movement === "EXPENSE" && (input.destinationFinancialAccountId || input.creditCardId)) ||
		(input.movement === "TRANSFER" && input.creditCardId) ||
		(input.movement === "CARD_PURCHASE" &&
			(input.originFinancialAccountId || input.destinationFinancialAccountId)) ||
		(input.movement === "CARD_PAYMENT" && input.destinationFinancialAccountId)
	)
		throw new HttpException("Contas incompatíveis com movimentação.", 400);
	if (input.tags) normalizeTags(input.tags);
	if (input.storeName) await resolveStore(userId, input.storeName);
}
const writable = [
	"currency",
	"name",
	"amount",
	"installments",
	"movement",
	"unit",
	"interval",
	"startDate",
	"endDate",
	"dayOfMonth",
	"dayOfWeek",
	"originFinancialAccountId",
	"destinationFinancialAccountId",
	"creditCardId",
	"storeName",
	"isActive",
] as const;
export async function saveRecurrence(
	userId: string,
	input: RecurrenceBody | UpdateRecurrenceBody,
	id?: string,
	identity?: { id?: string },
	allowMissing = false,
	preserveEligibility = false,
) {
	return withRawTransaction(async query => {
		const existing = id ? await getStoredRecurrence(userId, id, true) : undefined;
		const existingSplit = existing ? await getDebtSplitInput({ recurrenceId: existing.id }) : undefined;
		const next = {
			...existing,
			...input,
			debtSplit: input.debtSplit === undefined ? existingSplit : input.debtSplit,
		} as RecurrenceBody;
		await assertNotCryptoAccount(next.originFinancialAccountId);
		await assertNotCryptoAccount(next.destinationFinancialAccountId);
		const accountId =
			next.movement === "INCOME" ? next.destinationFinancialAccountId : next.originFinancialAccountId;
		const linkedCurrency =
			next.movement === "CARD_PURCHASE" && next.creditCardId
				? await creditCardCurrency(next.creditCardId)
				: accountId
					? (
							await resolveAccountAsset(accountId, next.currency, {
								create: true,
								fiatOnly: true,
								userId,
							})
						).assetCode
					: await defaultCurrency(userId);
		next.currency = await assertSupportedCurrency(next.currency ?? linkedCurrency);
		next.name = next.name?.trim();
		next.installments ??= 1;
		if (next.movement === "TRANSFER" || next.movement === "CARD_PAYMENT")
			next.debtSplit = input.debtSplit ?? null;
		await validateRecurrence(
			userId,
			next,
			allowMissing ||
				Boolean(
					existing &&
					recurrenceNeedsConfiguration(existing) &&
					Object.keys(input).every(key => key === "isActive"),
				),
		);
		const recurrenceId = existing?.id ?? identity?.id ?? crypto.randomUUID();
		const today = await userFinancialDate(userId);
		const values = writable.map(field =>
			field === "isActive" ? (next[field] ?? true) : (next[field] ?? null),
		);
		if (existing) {
			for (const field of writable)
				if (String(existing[field] ?? "") !== String(next[field] ?? ""))
					await query(
						'INSERT INTO "RecurrenceHistory" ("recurrenceId","field","oldValue","newValue") VALUES ($1,$2,$3,$4)',
						[
							recurrenceId,
							field,
							existing[field] == null ? null : String(existing[field]),
							next[field] == null ? null : String(next[field]),
						],
					);
			await query(
				`UPDATE "Recurrence" SET ${writable.map((field, index) => `"${field}"=$${index + 1}`).join(",")},"materializedThrough"=GREATEST("materializedThrough",$${values.length + 1}::date),"updatedAt"=CURRENT_TIMESTAMP WHERE "id"=$${values.length + 2} AND "userId"=$${values.length + 3}`,
				[
					...values,
					preserveEligibility ? existing.materializedThrough : shiftRecurrenceDate(today, -1),
					recurrenceId,
					userId,
				],
			);
		} else
			await query(
				`INSERT INTO "Recurrence" ("id","userId",${writable.map(field => `"${field}"`).join(",")},"materializedThrough") VALUES (${Array.from({ length: values.length + 3 }, (_, index) => `$${index + 1}`).join(",")})`,
				[recurrenceId, userId, ...values, shiftRecurrenceDate(today, -1)],
			);
		if (input.tags !== undefined)
			await replaceEntityTags({
				entityIds: [recurrenceId],
				entityType: "RECURRENCE",
				tags: input.tags,
				userId,
			});
		if (
			input.debtSplit !== undefined ||
			(existingSplit &&
				(next.amount !== existing?.amount ||
					next.movement === "TRANSFER" ||
					next.movement === "CARD_PAYMENT"))
		)
			await replaceDebtSplit({
				amount: next.amount,
				split:
					next.movement === "TRANSFER" || next.movement === "CARD_PAYMENT"
						? null
						: (next.debtSplit ?? null),
				target: { recurrenceId },
				userId,
			});
		return presentRecurrence(await getStoredRecurrence(userId, recurrenceId));
	});
}
export async function materializeRecurrence(
	userId: string,
	id: string,
	through?: string,
	replay?: { from: string; through: string },
	advance?: { time?: string | null },
) {
	return withRawTransaction(async query => {
		const recurrence = await getStoredRecurrence(userId, id, true);
		if (recurrenceNeedsConfiguration(recurrence) || (!replay && !recurrence.isActive)) {
			if (advance) throw new HttpException("Ative e configure a recorrência antes de adiantar.", 400);
			return 0;
		}
		const today = await userFinancialDate(userId);
		through ??= today;
		if (through > today || (replay && replay.through > today))
			throw new HttpException("Ocorrências futuras são somente previsões.", 400);
		const from = replay?.from ?? shiftRecurrenceDate(recurrence.materializedThrough, 1);
		const nextDate = advance ? getNextRecurrenceDate(recurrence, today) : undefined;
		if (advance && !nextDate) throw new HttpException("Não há ocorrência futura para adiantar.", 400);
		const dates = nextDate ? [nextDate] : recurrenceDates(recurrence, from, replay?.through ?? through);
		const tags = (await getTagsByEntity("RECURRENCE", [id])).get(id) ?? [];
		const debtSplit = await getDebtSplitInput({ recurrenceId: id });
		let created = 0;
		for (const date of dates) {
			if (await getRecurrencePeriodOccurrence(recurrence, date)) {
				if (advance) throw new HttpException("A próxima ocorrência já foi adiantada.", 409);
				continue;
			}
			const [reserved] = await query(
				'INSERT INTO "RecurrenceOccurrence" ("recurrenceId","date") VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING "recurrenceId"',
				[id, date],
			);
			if (!reserved) {
				if (advance) throw new HttpException("A próxima ocorrência já foi adiantada.", 409);
				continue;
			}
			const financialDate = advance ? today : date;
			if (recurrence.movement === "CARD_PURCHASE") {
				await mutateCreditBook(
					userId,
					recurrence.creditCardId!,
					async book => {
						const money = await resolveFinancialMoney({
							amount: recurrence.amount,
							currency: recurrence.currency,
							date: financialDate,
							targetCurrency: book.card.currency ?? "BRL",
						});
						const purchase = newBookPurchase(
							book,
							{
								...(await rewardSnapshot(
									{ id: recurrence.creditCardId! },
									money.amount,
									book.card.currency ?? "BRL",
									financialDate,
									userId,
								)),
								currency: money.currency,
								debtSplitRule: debtSplit ?? null,
								description: recurrence.name,
								exchangeRate: money.exchangeRate,
								installments: recurrence.installments ?? 1,
								originalAmount: money.originalAmount,
								purchaseDate: financialDate,
								recurrenceId: id,
								recurrenceOccurrenceDate: date,
								storeName: recurrence.storeName ?? null,
								tags,
								time: advance?.time ?? null,
								totalAmount: money.amount,
							},
							undefined,
							{ materialize: false },
						);
						await query(
							'UPDATE "RecurrenceOccurrence" SET "purchaseId"=$1 WHERE "recurrenceId"=$2 AND "date"=$3',
							[purchase.id, id, date],
						);
					},
					through,
				);
			} else {
				// A record the bank already reported for this occurrence is that occurrence: no second entry.
				if (!advance && (await adoptSyncedTransaction(userId, recurrence, date, tags, debtSplit))) {
					created++;
					continue;
				}
				const type = recurrence.movement === "CARD_PAYMENT" ? "EXPENSE" : recurrence.movement;
				const accountId =
					recurrence.movement === "INCOME"
						? recurrence.destinationFinancialAccountId
						: recurrence.originFinancialAccountId;
				const targetCurrency = (
					await assertFiatHolding(accountId!, recurrence.currency ?? "BRL", userId)
				).assetCode;
				const money = await resolveFinancialMoney({
					amount: recurrence.amount,
					currency: recurrence.currency,
					date: financialDate,
					targetCurrency,
				});
				const sides = await resolveTransactionMoneySides(
					{
						amount: money.amount,
						currency: targetCurrency,
						destinationCurrency:
							recurrence.movement === "TRANSFER"
								? (
										await assertFiatHolding(
											recurrence.destinationFinancialAccountId!,
											recurrence.currency ?? "BRL",
											userId,
										)
									).assetCode
								: null,
						paymentCurrency:
							recurrence.movement === "CARD_PAYMENT"
								? await creditCardCurrency(recurrence.creditCardId!)
								: null,
					},
					(from, to) => getCurrencyRate(financialDate, from, to),
				);

				// Income/transfer occurrences are standalone records: no association with the recurrence.
				const associated =
					recurrence.movement === "EXPENSE" || recurrence.movement === "CARD_PAYMENT";
				const [transaction] = await query<{ id: string }>(
					'INSERT INTO "Transaction" ("userId","amount","date","description","storeName","type","originFinancialAccountId","destinationFinancialAccountId","paymentCreditCardId","recurrenceId","recurrenceOccurrenceDate","time","currency","bookingCurrency","originalAmount","exchangeRate","destinationAmount","destinationCurrency","paymentAmount","paymentCurrency","conversionSource") VALUES ($1,$2,$3,$4,$5,$6::"TransactionType",$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING "id"',
					[
						userId,
						money.amount,
						financialDate,
						recurrence.name,
						recurrence.storeName ?? null,
						type,
						recurrence.originFinancialAccountId ?? null,
						recurrence.destinationFinancialAccountId ?? null,
						recurrence.movement === "CARD_PAYMENT" ? recurrence.creditCardId : null,
						associated ? id : null,
						associated ? date : null,
						advance?.time ?? null,
						money.currency,
						money.bookingCurrency,
						money.originalAmount,
						money.exchangeRate,
						sides.destinationAmount,
						sides.destinationCurrency,
						sides.paymentAmount,
						sides.paymentCurrency,
						sides.conversionSource,
					],
				);
				await replaceEntityTags({
					entityIds: [transaction!.id],
					entityType: tagEntityType.transaction,
					tags,
					userId,
				});
				if (debtSplit && type !== "TRANSFER" && recurrence.movement !== "CARD_PAYMENT")
					await linkTransactionToDebt({
						amount: money.amount,
						date: financialDate,
						debtSplit,
						description: recurrence.name,
						transactionId: transaction!.id,
						type: type as "INCOME" | "EXPENSE",
						userId,
					});
				if (associated)
					await query(
						'UPDATE "RecurrenceOccurrence" SET "transactionId"=$1 WHERE "recurrenceId"=$2 AND "date"=$3',
						[transaction!.id, id, date],
					);
				// Payroll-deducted loans linked to this income are paid from the account that receives it.
				if (recurrence.movement === "INCOME" && !advance)
					await payLinkedLoans(
						userId,
						id,
						recurrence.destinationFinancialAccountId!,
						financialDate,
						transaction!.id,
					);
				if (recurrence.movement === "CARD_PAYMENT")
					await withTransaction(executor =>
						recalculateStatementPayments(executor, [recurrence.creditCardId!]),
					);
				for (const accountId of [
					recurrence.originFinancialAccountId,
					recurrence.destinationFinancialAccountId,
				])
					if (accountId)
						await enqueueAccountYieldRecalculation(
							accountId,
							new Date(`${financialDate}T12:00:00`),
							"recurrence-materialized",
						);
			}
			created++;
		}
		if (!replay && !advance)
			await query(
				'UPDATE "Recurrence" SET "materializedThrough"=GREATEST("materializedThrough",$1::date) WHERE "id"=$2',
				[through, id],
			);
		return created;
	});
}
export async function materializeAllRecurrences(asOf = businessNow(), userIds?: string[]) {
	if (userIds && !userIds.length) return { transactions: 0, userIds: [] };
	const rows = await queryRaw<{
		id: string;
		userId: string;
		preferredCountry: string | null;
		preferredTimeZone: string | null;
		materializedThrough: string | Date;
	}>(
		'SELECT r."id",r."userId",r."materializedThrough",u."preferredCountry",u."preferredTimeZone" FROM "Recurrence" r JOIN "user" u ON u."id"=r."userId" WHERE r."isActive"=true AND r."materializedThrough"<$2::date AND ($1::varchar[] IS NULL OR r."userId"=ANY($1)) ORDER BY r."id"',
		[userIds ?? null, new Date(asOf.valueOf() + 86400000).toISOString().slice(0, 10)],
	);
	let transactions = 0;
	const changed = new Set<string>();
	for (const row of rows) {
		const through = financialDate(asOf, row.preferredCountry, row.preferredTimeZone);
		if (recurrenceDateKey(row.materializedThrough) >= through) continue;
		const created = await materializeRecurrence(row.userId, row.id, through);
		transactions += created;
		if (created) changed.add(row.userId);
	}
	return { transactions, userIds: [...changed] };
}
export async function deleteRecurrence(userId: string, id: string, deleteTransactions = false) {
	await withRawTransaction(async query => {
		const recurrence = await getStoredRecurrence(userId, id, true);
		if (deleteTransactions) {
			await deleteLinkedTransactions("recurrenceId", id, userId);
			await deleteLinkedRecurrencePurchases(id, userId);
			if (recurrence.creditCardId)
				await withTransaction(executor =>
					recalculateStatementPayments(executor, [recurrence.creditCardId!]),
				);
		}
		await replaceEntityTags({ entityIds: [id], entityType: "RECURRENCE", tags: [], userId });
		await query('DELETE FROM "DebtSplit" WHERE "recurrenceId"=$1', [id]);
		await query('DELETE FROM "RecurrenceHistory" WHERE "recurrenceId"=$1', [id]);
		await query('DELETE FROM "RecurrenceOccurrence" WHERE "recurrenceId"=$1', [id]);
		await query('DELETE FROM "Recurrence" WHERE "id"=$1 AND "userId"=$2', [id, userId]);
	});
	return { success: true as const };
}
