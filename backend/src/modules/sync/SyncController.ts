import { Value } from "@sinclair/typebox/value";
import { cardRuleValues } from "@zaimu/finance/institution-card-rules";
import { type LoanContractBook, sameLoanContract, validateLoanTerms } from "@zaimu/finance/loan-contract";
import { toMinorUnits } from "@zaimu/finance/money";
import { businessNow } from "@zaimu/finance/time-zone";
import Elysia from "elysia";
import { fiatHoldingCodes } from "~/modules/accounts/application/account-assets";
import { accountHoldings, saveAccountHoldings } from "~/modules/accounts/application/account-holdings";
import { getFinancialInstitutionYieldPolicies } from "~/modules/accounts/application/get-financial-institution-yield-policies";
import { getInstitutionProfileContext } from "~/modules/accounts/application/get-institution-profile-context";
import { accountCardRules } from "~/modules/accounts/application/institution-card-rules";
import { saveAccountDefaults } from "~/modules/accounts/application/payment-preferences";
import { resolveFinancialInstitution } from "~/modules/accounts/application/resolve-financial-institution";
import {
	ensureInstitutionLink,
	visibleInstitution,
} from "~/modules/accounts/application/universal-institutions";
import { assertCashbackSettings } from "~/modules/accounts/domain/assert-cashback-settings";
import { assertRewardsAccountDetails } from "~/modules/accounts/domain/assert-rewards-account-details";
import { HistoricalYieldSettingsDTO } from "~/modules/accounts/domain/historical-yield-settings-schema";
import { requireUserId } from "~/modules/auth";
import {
	getTagsByEntity,
	normalizeTagIds,
	replaceEntityTags,
	tagEntityType,
} from "~/modules/categories/application/tag-assignments";
import { readCreditBook } from "~/modules/creditCards/application/normalized-credit-book";
import { recalculateStatementPayments } from "~/modules/creditCards/application/statement-payments";
import { syncCreditBook } from "~/modules/creditCards/application/sync-credit-book";
import { assertSupportedCurrency } from "~/modules/currencies/application/currency-defaults";
import {
	type AssetFinancialFee,
	financialAccountCurrency,
	resolveAssetFinancialMoney,
	resolveAssetTransactionMoneySides,
} from "~/modules/currencies/application/financial-money";
import {
	getDebtSplitReturns,
	normalizeDebtPersonName,
	syncTransactionDebtEvent,
} from "~/modules/debts/application";
import {
	listManualDebtEvents,
	syncManualDebtEvent,
} from "~/modules/debts/application/sync-manual-debt-events";
import type { DebtSplitInput } from "~/modules/debts/domain";
import { saveLoanBook } from "~/modules/loans/application/loan-contracts";
import { listMonthlyBudgets, syncMonthlyBudget } from "~/modules/monthly-budgets/application/monthly-budgets";
import { getRecurrencePeriodOccurrence } from "~/modules/recurring/application/recurrence-period-occurrence";
import {
	getStoredRecurrence,
	listRecurrences,
	presentRecurrence,
	saveRecurrence,
} from "~/modules/recurring/application/recurrences";
import type { RecurrenceBody } from "~/modules/recurring/infra/elysia/RecurrenceDTO";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { resolveTransactionNetworks } from "~/modules/transactions/application/transaction-networks";
import { loadCurrencyHolidayRows } from "~/modules/yield-calendar/catalog";
import { ensureAccountCoverage } from "~/modules/yield-calendar/ensure-coverage";
import { rejectLegacyFinancialFields, strictJsonBody } from "~/shared/infra/elysia/strict-json-body";
import { PostgresOutbox } from "~/shared/infra/outbox";
import {
	db,
	executeRaw,
	executeStatement,
	nullableNumeric,
	queryFirst,
	queryRaw,
	queryRawDecimal,
	queryRows,
	withRawTransaction,
	withTransaction,
} from "~/shared/infra/sql";
import { syncEvents } from "./sync-events";
import { syncTaxSettings } from "./sync-tax-settings";
import { serializeSyncReturn, SyncBody, SyncReturn } from "./SyncDTO";

type InputEntity = Record<string, unknown>;
interface SyncGroup {
	errors: string[];
	synced: number;
}

const syncLocks = new Map<string, Promise<void>>();

async function serializeUserSync<Result>(userId: string, operation: () => Promise<Result>) {
	const previous = syncLocks.get(userId) ?? Promise.resolve();
	let release: () => void;
	const current = new Promise<void>(resolve => {
		release = resolve;
	});
	const queued = previous.then(() => current);
	syncLocks.set(userId, queued);
	await previous;
	try {
		return await operation();
	} finally {
		release!();
		if (syncLocks.get(userId) === queued) syncLocks.delete(userId);
	}
}

const value = <T>(entity: InputEntity, field: string) => entity[field] as T;
const optionalDate = (entity: InputEntity, field: string) => {
	const input = value<null | string | undefined>(entity, field);
	return input ? new Date(input) : null;
};
const syncRevision = (entity: InputEntity) =>
	value<string | undefined>(entity, "updatedAt") ??
	value<string | undefined>(entity, "createdAt") ??
	String(Date.now());
const entityTagIds = (entity: InputEntity) =>
	normalizeTagIds(value<string[] | undefined>(entity, "tagIds") ?? []);

const accountColumns = [
	"yieldCurrency",
	"countryCode",
	"id",
	"userId",
	"isHidden",
	"isPrimary",
	"isDefaultCard",
	"isDefaultForStatements",
	"name",
	"type",
	"institutionId",
	"yieldFixedRate",
	"yieldPeriod",
	"yieldReferencePercentage",
	"yieldReferenceType",
	"yieldTaxIds",
	"yieldTaxRate",
	"yieldTaxMode",
	"yieldTaxModes",
	"createdAt",
	"updatedAt",
] as const;
const categoryColumns = [
	"id",
	"userId",
	"name",
	"color",
	"icon",
	"parentId",
	"createdAt",
	"updatedAt",
] as const;
const cardColumns = [
	"paymentAccountId",
	"paymentSuggestionsEnabled",
	"id",
	"financialAccountId",
	"cashbackAccountId",
	"cashbackRate",
	"cashbackYieldPeriod",
	"cashbackYieldReferencePercentage",
	"cashbackYieldReferenceRate",
	"creditLimit",
	"securityDeposit",
	"excludeFromTotals",
	"calendarHistory",
	"statementDay",
	"dueDay",
	"workingDueDate",
	"createdAt",
	"updatedAt",
] as const;
const statementColumns = [
	"id",
	"creditCardId",
	"statementDate",
	"dueDate",
	"totalAmount",
	"paidAmount",
	"isPaid",
	"isFullySynced",
	"createdAt",
	"updatedAt",
] as const;
const purchaseColumns = [
	"isStatementCharge",
	"id",
	"statementId",
	"cashbackAccountId",
	"cashbackAmount",
	"cashbackYieldPeriod",
	"cashbackYieldReferencePercentage",
	"cashbackYieldReferenceRate",
	"description",
	"storeName",
	"totalAmount",
	"installments",
	"currentInstallment",
	"installmentAmount",
	"purchaseDate",
	"parentId",
	"refundOfPurchaseId",
	"isRefund",
	"createdAt",
	"updatedAt",
] as const;
const transactionColumns = [
	"bookingCurrency",
	"destinationCurrency",
	"destinationAmount",
	"paymentCurrency",
	"paymentAmount",
	"conversionSource",
	"currency",
	"originalAmount",
	"fees",
	"exchangeRate",
	"id",
	"amount",
	"date",
	"description",
	"storeName",
	"type",
	"paymentCreditCardId",
	"recurrenceId",
	"recurrenceOccurrenceDate",
	"originFinancialAccountId",
	"destinationFinancialAccountId",
	"originNetworkId",
	"destinationNetworkId",
	"createdAt",
	"updatedAt",
] as const;

export const SyncController = new Elysia({ prefix: "/sync" })
	.onTransform(({ body }) => {
		rejectLegacyFinancialFields(body);
		strictJsonBody(body, SyncBody);
	})
	.post(
		"/",
		async ({ body, request }): Promise<SyncReturn> => {
			const userId = await requireUserId(request);
			return serializeUserSync(userId, () =>
				withRawTransaction(async () => {
					const syncResults: Record<string, SyncGroup> = {};
					const accountIds = new Set<string>();
					const categoryIds = new Set<string>();
					const recurringIds = new Set<string>();
					const cardIds = new Set<string>();
					const statementIds = new Set<string>();
					const debtPersonIds = new Set<string>();
					const syncedCreditPurchaseIds = new Map<string, string>();

					const sync = async (
						group: string,
						entities: InputEntity[] | undefined,
						operation: (entity: InputEntity) => Promise<void>,
					) => {
						const result = { errors: [] as string[], synced: 0 };
						for (const entity of entities ?? []) {
							try {
								await operation(entity);
								result.synced++;
							} catch (error) {
								result.errors.push(
									error instanceof Error ? error.message : `Falha ao sincronizar ${group}`,
								);
							}
						}
						syncResults[group] = result;
					};

					await sync("financialAccounts", body.financialAccounts, async entity => {
						const id = value<string>(entity, "id");
						const type =
							value<
								| "CASH"
								| "CHECKING"
								| "CREDIT_CARD"
								| "CRYPTO"
								| "INVESTMENT"
								| "REWARDS"
								| "SAVINGS"
							>(entity, "type") ?? "CHECKING";
						const existing = await queryFirst(
							db.sql.public.FinancialAccount.select(
								"id",
								"userId",
								"yieldCurrency",
								"countryCode",
								"yieldTaxIds",
								"yieldTaxModes",
							)
								.where((f, fn) => fn.eq(f.id, id))
								.limit(1)
								.build(),
						);
						if (existing && existing.userId !== userId)
							throw new Error(`Conta financeira ${id} pertence a outro usuário`);
						// Server-derived from fiat holdings after saving them; an existing value is never overwritten here.
						const requestedYieldCurrency = existing
							? existing.yieldCurrency
							: "yieldCurrency" in entity
								? value<string | null>(entity, "yieldCurrency")
								: null;
						const currency = requestedYieldCurrency
							? await assertSupportedCurrency(requestedYieldCurrency)
							: null;
						const institutionInput = value<{ id?: string; name?: string } | null | undefined>(
							entity,
							"institution",
						);
						const institutionId =
							value<string | null | undefined>(entity, "institutionId") ?? institutionInput?.id;
						const institution = institutionId
							? await visibleInstitution(userId, institutionId)
							: await resolveFinancialInstitution(
									userId,
									value<string | undefined>(entity, "institutionName") ??
										institutionInput?.name,
								);
						if (institution) await ensureInstitutionLink(userId, institution.id);
						const countryCode =
							value<string | null | undefined>(entity, "countryCode") ??
							(existing as { countryCode?: string | null } | undefined)?.countryCode;
						if (currency) await ensureAccountCoverage(currency, countryCode);
						const historicalYieldSettings = value<unknown>(entity, "historicalYieldSettings");
						if (
							historicalYieldSettings != null &&
							(!Value.Check(HistoricalYieldSettingsDTO, historicalYieldSettings) ||
								type === "CREDIT_CARD" ||
								type === "CRYPTO" ||
								historicalYieldSettings.throughDate >
									businessNow().toLocaleDateString("sv-SE"))
						)
							throw new Error("Regra histórica de rendimento inválida");
						const values = {
							...(historicalYieldSettings !== undefined
								? {
										historicalYieldSettings:
											historicalYieldSettings as HistoricalYieldSettingsDTO | null,
									}
								: {}),
							countryCode,
							institutionId: institution?.id,
							isHidden: value<boolean | undefined>(entity, "isHidden") ?? false,
							name: value<string>(entity, "name"),
							type,
							updatedAt: new Date(),
							userId,
							yieldCurrency: currency,
							yieldFixedRate: nullableNumeric<7, 4>(
								value<number | null | undefined>(entity, "yieldFixedRate") ?? null,
							),
							yieldPeriod: value<"MONTHLY" | "YEARLY" | null | undefined>(
								entity,
								"yieldPeriod",
							) as never,
							yieldReferencePercentage: nullableNumeric<7, 4>(
								value<number | null | undefined>(entity, "yieldReferencePercentage") ?? null,
							),
							yieldReferenceType:
								value<"CDI" | "SELIC" | "IPCA" | "TR" | null | undefined>(
									entity,
									"yieldReferenceType",
								) ?? null,
							...syncTaxSettings(
								{
									yieldTaxIds: value<string[] | null | undefined>(entity, "yieldTaxIds"),
									yieldTaxModes: value<Record<string, string> | null | undefined>(
										entity,
										"yieldTaxModes",
									),
								},
								existing
									? {
											yieldTaxIds: existing.yieldTaxIds,
											yieldTaxModes: existing.yieldTaxModes as Record<
												string,
												string
											> | null,
										}
									: undefined,
							),
							yieldTaxMode: (value<"DAILY" | "ON_REDEMPTION" | null | undefined>(
								entity,
								"yieldTaxMode",
							) ?? "DAILY") as never,
							yieldTaxRate: nullableNumeric<5, 2>(
								value<number | null | undefined>(entity, "yieldTaxRate") ?? null,
							),
						};
						if (existing)
							await executeStatement(
								db.sql.public.FinancialAccount.update(values)
									.where((f, fn) => fn.and(fn.eq(f.id, id), fn.eq(f.userId, userId)))
									.build(),
							);
						else
							await executeStatement(
								// The builder writes an explicit `undefined` as NULL; yieldTaxIds is NOT NULL with a `[]` default.
								db.sql.public.FinancialAccount.insert([
									{ ...values, id, userId, yieldTaxIds: values.yieldTaxIds ?? [] },
								]).build(),
							);
						const assets =
							value<Array<{ assetCode: string; balance: string }>>(entity, "assets") ?? [];
						await saveAccountHoldings(id, assets);
						await saveAccountDefaults(
							userId,
							id,
							{
								isDefaultCard: value<boolean | undefined>(entity, "isDefaultCard"),
								isDefaultForStatements: value<boolean | undefined>(
									entity,
									"isDefaultForStatements",
								),
								isPrimary: value<boolean | undefined>(entity, "isPrimary"),
							},
							!existing,
						);
						const yieldRateHistories = value<
							Array<{
								effectiveDate?: string;
								yieldPeriod?: "MONTHLY" | "YEARLY" | null;
								yieldFixedRate?: number | null;
								yieldReferencePercentage?: number | null;
								yieldReferenceType?: "CDI" | "SELIC" | "IPCA" | "TR" | null;
								yieldTaxIds?: string[] | null;
								yieldTaxMode?: null | string;
								yieldTaxModes?: unknown;
								yieldTaxRate?: number | null;
							}>
						>(entity, "yieldRateHistories");
						for (const history of yieldRateHistories ?? []) {
							if (!history.effectiveDate) continue;
							const effectiveDate = history.effectiveDate.slice(0, 10);
							if (Number.isNaN(new Date(`${effectiveDate}T00:00:00`).getTime())) continue;
							const existingHistory = await queryFirst(
								db.sql.public.FinancialAccountYieldRateHistory.select("id")
									.where((fields, functions) =>
										functions.and(
											functions.eq(fields.financialAccountId, id),
											functions.eq(fields.effectiveDate, effectiveDate),
										),
									)
									.limit(1)
									.build(),
							);
							if (!currency) throw new Error("Regra de rendimento exige ativo fiat");
							const historyValues = {
								currency,
								effectiveDate,
								updatedAt: new Date(),
								yieldFixedRate: nullableNumeric<7, 4>(history.yieldFixedRate ?? null),
								yieldPeriod: history.yieldPeriod as never,
								yieldReferencePercentage: nullableNumeric<7, 4>(
									history.yieldReferencePercentage ?? null,
								),
								yieldReferenceType: history.yieldReferenceType ?? null,
								yieldTaxIds: history.yieldTaxIds ?? [],
								yieldTaxMode: (history.yieldTaxMode ?? "DAILY") as never,
								yieldTaxModes: (history.yieldTaxModes ?? null) as never,
								yieldTaxRate: nullableNumeric<5, 2>(history.yieldTaxRate ?? null),
							};
							if (existingHistory)
								await executeStatement(
									db.sql.public.FinancialAccountYieldRateHistory.update(historyValues)
										.where((fields, functions) =>
											functions.eq(fields.id, existingHistory.id),
										)
										.build(),
								);
							else
								await executeStatement(
									db.sql.public.FinancialAccountYieldRateHistory.insert([
										{ ...historyValues, financialAccountId: id },
									]).build(),
								);
						}
						if (type === "REWARDS") {
							const rewardsInput = value<
								| {
										conversionAmount?: null | number;
										conversionPoints?: null | number;
										initialBalance?: number;
										kind?: "CASHBACK" | "POINTS";
								  }
								| undefined
							>(entity, "rewardsAccount");
							if (!rewardsInput?.kind)
								throw new Error("Informe os dados da conta de pontos ou cashback");
							const details = {
								conversionAmount: rewardsInput.conversionAmount,
								conversionPoints: rewardsInput.conversionPoints,
								initialBalance: rewardsInput.initialBalance ?? 0,
								kind: rewardsInput.kind,
							};
							if (!currency) throw new Error("Conta de recompensas exige moeda fiat");
							assertRewardsAccountDetails(details, currency);
							const existingRewards = await queryFirst(
								db.sql.public.RewardsAccount.select("id")
									.where((fields, functions) => functions.eq(fields.financialAccountId, id))
									.limit(1)
									.build(),
							);
							const rewardsValues = {
								assetCode:
									value<string | undefined>(rewardsInput as InputEntity, "assetCode") ??
									currency,
								conversionAmount: nullableNumeric<12, 2>(details.conversionAmount ?? null),
								conversionPoints: nullableNumeric<18, 4>(details.conversionPoints ?? null),
								initialBalance: String(details.initialBalance),
								kind: details.kind,
								updatedAt: new Date(),
							};
							if (existingRewards)
								await executeStatement(
									db.sql.public.RewardsAccount.update(rewardsValues)
										.where((fields, functions) =>
											functions.eq(fields.financialAccountId, id),
										)
										.build(),
								);
							else
								await executeStatement(
									db.sql.public.RewardsAccount.insert([
										{ ...rewardsValues, financialAccountId: id },
									]).build(),
								);
						}
						if (type !== "CREDIT_CARD" && type !== "CRYPTO") {
							const recalculationDates = [
								optionalDate(entity, "createdAt"),
								...(yieldRateHistories ?? []).map(history =>
									history.effectiveDate
										? new Date(`${history.effectiveDate.slice(0, 10)}T00:00:00`)
										: null,
								),
							].filter((date): date is Date => Boolean(date && !Number.isNaN(date.valueOf())));
							await enqueueAccountYieldRecalculation(
								id,
								recalculationDates.toSorted(
									(left, right) => left.valueOf() - right.valueOf(),
								)[0] ?? businessNow(),
								`sync-account:${id}:${syncRevision(entity)}`,
							);
						}
						accountIds.add(id);
					});

					await sync("financialAccountYields", body.financialAccountYields, async entity => {
						const id = value<string>(entity, "id");
						const financialAccountId = value<string>(entity, "financialAccountId");
						const date = optionalDate(entity, "date");
						const kind = value<"AUTOMATIC" | "MANUAL">(entity, "kind");
						if (!date || !kind) throw new Error("Informe os dados do rendimento");
						const account = await queryFirst(
							db.sql.public.FinancialAccount.select("id", "type", "yieldCurrency")
								.where((fields, functions) =>
									functions.and(
										functions.eq(fields.id, financialAccountId),
										functions.eq(fields.userId, userId),
									),
								)
								.limit(1)
								.build(),
						);
						if (!account || account.type === "CREDIT_CARD" || account.type === "CRYPTO")
							throw new Error("Conta de rendimento indisponível");
						const fiatCodes = await fiatHoldingCodes(financialAccountId);
						const assetCode =
							value<string | null | undefined>(entity, "assetCode") ??
							(fiatCodes.includes(account.yieldCurrency ?? "")
								? account.yieldCurrency
								: fiatCodes[0]);
						if (!assetCode || !fiatCodes.includes(assetCode))
							throw new Error("Conta de rendimento indisponível");
						const existing = await queryFirst(
							db.sql.public.FinancialAccountYield.select(
								"id",
								"financialAccountId",
								"origin",
								"externalId",
							)
								.where((fields, functions) =>
									functions.or(
										functions.eq(fields.id, id),
										functions.and(
											functions.eq(fields.financialAccountId, financialAccountId),
											functions.eq(fields.assetCode, assetCode),
											functions.eq(fields.date, date.toISOString().slice(0, 10)),
										),
									),
								)
								.limit(1)
								.build(),
						);
						if (existing && existing.financialAccountId !== financialAccountId)
							throw new Error(`Rendimento ${id} pertence a outra conta`);
						if (existing?.externalId) return;
						const values = {
							amount: nullableNumeric<12, 4>(
								value<number | null | undefined>(entity, "amount") ?? null,
							),
							assetCode,
							date: date.toISOString().slice(0, 10),
							isExcluded: value<boolean | undefined>(entity, "isExcluded") ?? false,
							kind,
							origin: "USER" as const,
							updatedAt: new Date(),
						};
						if (existing)
							await executeStatement(
								db.sql.public.FinancialAccountYield.update(values)
									.where((fields, functions) => functions.eq(fields.id, existing.id))
									.build(),
							);
						else
							await executeStatement(
								db.sql.public.FinancialAccountYield.insert([
									{ ...values, financialAccountId, id },
								]).build(),
							);
						await enqueueAccountYieldRecalculation(
							financialAccountId,
							date,
							`sync-yield:${id}:${syncRevision(entity)}`,
						);
					});

					await sync(
						"financialAccountYieldHolidays",
						body.financialAccountYieldHolidays,
						async () => {
							throw new Error("Feriados são gerenciados exclusivamente por administradores");
						},
					);

					await sync("categories", body.categories, async entity => {
						const id = value<string>(entity, "id");
						const existing = await queryFirst(
							db.sql.public.Category.select("id", "userId")
								.where((f, fn) => fn.eq(f.id, id))
								.limit(1)
								.build(),
						);
						if (existing && existing.userId !== userId)
							throw new Error(`Categoria ${id} pertence a outro usuário`);
						const values = {
							color: value<string | undefined>(entity, "color"),
							icon: value<string | undefined>(entity, "icon"),
							name: value<string>(entity, "name"),
							updatedAt: new Date(),
						};
						if (existing)
							await executeStatement(
								db.sql.public.Category.update(values)
									.where((f, fn) => fn.and(fn.eq(f.id, id), fn.eq(f.userId, userId)))
									.build(),
							);
						else
							await executeStatement(
								db.sql.public.Category.insert([{ ...values, id, userId }]).build(),
							);
						categoryIds.add(id);
					});

					const budgetDepth = (entity: InputEntity) => {
						const seen = new Set<string>();
						let parentId = value<string | null | undefined>(entity, "parentBudgetId");
						while (parentId && !seen.has(parentId)) {
							seen.add(parentId);
							const parent = body.monthlyBudgets?.find(
								row => value<string>(row, "id") === parentId,
							);
							parentId = parent
								? value<string | null | undefined>(parent, "parentBudgetId")
								: null;
						}
						return seen.size;
					};
					const orderedBudgets = body.monthlyBudgets?.slice().sort((a, b) => {
						const deletingA = !!value<string | null | undefined>(a, "deletedAt");
						const deletingB = !!value<string | null | undefined>(b, "deletedAt");
						if (deletingA !== deletingB) return deletingA ? 1 : -1;
						return deletingA ? budgetDepth(b) - budgetDepth(a) : budgetDepth(a) - budgetDepth(b);
					});
					await sync("monthlyBudgets", orderedBudgets, async entity => {
						await syncMonthlyBudget(
							userId,
							entity as unknown as typeof import("~/modules/monthly-budgets/infra/MonthlyBudgetsDTO").SyncMonthlyBudget.static,
						);
					});

					await sync("debtPeople", body.debtPeople, async entity => {
						const id = value<string>(entity, "id");
						const name = value<string>(entity, "name")?.trim();
						if (!name) throw new Error("Informe o nome da pessoa");
						const existing = await queryFirst(
							db.sql.public.DebtPerson.select("id", "userId")
								.where((fields, functions) => functions.eq(fields.id, id))
								.limit(1)
								.build(),
						);
						if (existing && existing.userId !== userId)
							throw new Error(`Pessoa da dívida ${id} pertence a outro usuário`);
						const values = {
							hiddenAt: entity.hiddenAt ? new Date(String(entity.hiddenAt)) : undefined,
							name,
							normalizedName: normalizeDebtPersonName(name),
							updatedAt: new Date(),
						};
						if (existing)
							await executeStatement(
								db.sql.public.DebtPerson.update(values)
									.where((fields, functions) =>
										functions.and(
											functions.eq(fields.id, id),
											functions.eq(fields.userId, userId),
										),
									)
									.build(),
							);
						else
							await executeStatement(
								db.sql.public.DebtPerson.insert([{ ...values, id, userId }]).build(),
							);
						debtPersonIds.add(id);
					});
					const existingDebtPeople = await queryRows(
						db.sql.public.DebtPerson.select("id")
							.where((fields, functions) => functions.eq(fields.userId, userId))
							.build(),
					);
					for (const person of existingDebtPeople) debtPersonIds.add(person.id);

					await sync("creditCards", body.creditCards, async entity => {
						const id = value<string>(entity, "id");
						const financialAccountId = value<string>(entity, "financialAccountId");
						if (!accountIds.has(financialAccountId))
							throw new Error(`Conta financeira ${financialAccountId} indisponível`);
						const existing = await queryFirst(
							db.sql.public.CreditCard.select("id", "financialAccountId", "currency")
								.where((f, fn) => fn.eq(f.id, id))
								.limit(1)
								.build(),
						);
						if (existing && !accountIds.has(existing.financialAccountId))
							throw new Error("Cartão pertence a outro proprietário");
						const cardCurrency = await assertSupportedCurrency(
							value<string | undefined>(entity, "currency") ??
								existing?.currency ??
								(await financialAccountCurrency(financialAccountId)),
						);
						if (existing && existing.currency !== cardCurrency)
							throw new Error("Moeda do cartão existente não pode mudar pela sincronização");
						const cashbackAccountId =
							value<null | string | undefined>(entity, "cashbackAccountId") ?? null;
						const paymentAccountId = value<string | null | undefined>(entity, "paymentAccountId");
						if (paymentAccountId) {
							const [payer] = await queryRaw(
								`SELECT "id" FROM "FinancialAccount" WHERE "id"=$1 AND "userId"=$2 AND NOT "isHidden" AND "type" IN ('CHECKING','CASH','SAVINGS','INVESTMENT')`,
								[paymentAccountId, userId],
							);
							if (!payer) throw new Error("Conta pagadora indisponível");
						}
						const managedRules = await accountCardRules(financialAccountId);
						const cashbackSettings = {
							cashbackAccountId,
							cashbackRate: value<null | number | undefined>(entity, "cashbackRate") ?? null,
							cashbackYieldPeriod:
								value<"MONTHLY" | "YEARLY" | null | undefined>(
									entity,
									"cashbackYieldPeriod",
								) ?? null,
							cashbackYieldReferencePercentage:
								value<null | number | undefined>(
									entity,
									"cashbackYieldReferencePercentage",
								) ?? null,
							cashbackYieldReferenceRate:
								value<null | number | undefined>(entity, "cashbackYieldReferenceRate") ??
								null,
						};
						Object.assign(cashbackSettings, cardRuleValues({ ...managedRules, cashback: null }));
						assertCashbackSettings(cashbackSettings);
						if (cashbackAccountId && !accountIds.has(cashbackAccountId))
							throw new Error(`Conta de cashback ${cashbackAccountId} indisponível`);
						const values = {
							currency: cardCurrency,
							...(paymentAccountId !== undefined && {
								paymentAccountId: paymentAccountId as never,
							}),
							calendarHistory:
								value<import("@zaimu/finance/credit-card").CardCalendarPeriod[] | null>(
									entity,
									"calendarHistory",
								) ?? null,
							cashbackAccountId,
							cashbackRate: nullableNumeric<5, 2>(cashbackSettings.cashbackRate),
							cashbackYieldPeriod: cashbackSettings.cashbackYieldPeriod,
							cashbackYieldReferencePercentage: nullableNumeric<7, 4>(
								cashbackSettings.cashbackYieldReferencePercentage,
							),
							cashbackYieldReferenceRate: nullableNumeric<7, 4>(
								cashbackSettings.cashbackYieldReferenceRate,
							),
							creditLimit: String(value<number>(entity, "creditLimit")),
							dueDay: Number(value<number>(entity, "dueDay")),
							excludeFromTotals: value<boolean>(entity, "excludeFromTotals") ?? false,
							financialAccountId,
							paymentSuggestionsEnabled:
								value<boolean | undefined>(entity, "paymentSuggestionsEnabled") ?? true,
							securityDeposit: nullableNumeric<12, 2>(
								value<number | null | undefined>(entity, "securityDeposit") ?? null,
							),
							statementDay: Number(value<number>(entity, "statementDay")),
							updatedAt: new Date(),
							workingDueDate: managedRules.workingDueDate,
						};
						if (existing)
							await executeStatement(
								db.sql.public.CreditCard.update(values)
									.where((f, fn) =>
										fn.and(fn.eq(f.id, id), fn.in(f.financialAccountId, [...accountIds])),
									)
									.build(),
							);
						else
							await executeStatement(
								db.sql.public.CreditCard.insert([{ ...values, id }]).build(),
							);
						cardIds.add(id);
					});

					await sync("creditCardStatements", body.creditCardStatements, async entity => {
						const id = value<string>(entity, "id");
						const creditCardId = value<string>(entity, "creditCardId");
						if (!cardIds.has(creditCardId))
							throw new Error(`Cartão ${creditCardId} indisponível`);
						const existing = await queryFirst(
							db.sql.public.CreditCardStatement.select("id", "isFullySynced")
								.where((f, fn) => fn.eq(f.id, id))
								.limit(1)
								.build(),
						);
						const values = {
							creditCardId,
							dueDate: value<string>(entity, "dueDate").slice(0, 10),
							isFullySynced:
								value<boolean>(entity, "isFullySynced") ?? existing?.isFullySynced ?? false,
							isPaid: value<boolean>(entity, "isPaid") ?? false,
							paidAmount: String(value<number>(entity, "paidAmount") ?? 0),
							statementDate: value<string>(entity, "statementDate").slice(0, 10),
							totalAmount: String(value<number>(entity, "totalAmount") ?? 0),
							updatedAt: new Date(),
						};
						if (existing)
							await executeStatement(
								db.sql.public.CreditCardStatement.update(values)
									.where((f, fn) =>
										fn.and(fn.eq(f.id, id), fn.in(f.creditCardId, [...cardIds])),
									)
									.build(),
							);
						else
							await executeStatement(
								db.sql.public.CreditCardStatement.insert([{ ...values, id }]).build(),
							);
						statementIds.add(id);
					});

					await sync("debtEvents", body.debtEvents, entity =>
						syncManualDebtEvent(userId, entity as unknown as import("./SyncDTO").SyncDebtEvent),
					);
					await sync("loans", body.loans, async entity => {
						const id = value<string>(entity, "id");
						const existing = await queryFirst(
							db.sql.public.Loan.select("id", "userId", "currency", "contractBook")
								.where((f, fn) => fn.eq(f.id, id))
								.limit(1)
								.build(),
						);
						if (existing && existing.userId !== userId)
							throw new Error(`Empréstimo ${id} pertence a outro usuário`);

						const book = entity.contractBook as LoanContractBook | undefined;
						if (entity.institutionId)
							await visibleInstitution(userId, String(entity.institutionId));
						if (existing?.contractBook) {
							if (!sameLoanContract(existing.contractBook, book))
								throw new Error("Contrato mudou; use operações versionadas");
							return;
						}
						if (existing && book)
							throw new Error("Revise contrato existente antes de importar versões");
						if (book) {
							if (book.loanId !== id || !book.institutionId)
								throw new Error("Contrato e instituição inválidos");
							await visibleInstitution(userId, book.institutionId);
							for (const version of book.versions) validateLoanTerms(version.terms);
							for (const receipt of book.receipts)
								if (receipt.accountId && !accountIds.has(receipt.accountId))
									throw new Error("Conta de pagamento inválida");
						}
						if (entity.amortization !== "PRICE" && entity.amortization !== "SAC")
							throw new Error("Amortização inválida");
						const currency = await assertSupportedCurrency(
							value<string | undefined>(entity, "currency") ?? existing?.currency ?? "BRL",
						);
						if (existing && existing.currency !== currency)
							throw new Error("Moeda do empréstimo com histórico não pode ser alterada");
						const values = {
							amortization: value<"PRICE" | "SAC">(entity, "amortization") ?? "PRICE",
							currency,
							description: value<string | undefined>(entity, "description"),
							dueDay: Number(value<number>(entity, "dueDay")),
							firstDueDate: value<string>(entity, "firstDueDate").slice(0, 10),
							installmentAmount: String(value<number>(entity, "installmentAmount")),
							institutionId: value<string | undefined>(entity, "institutionId"),
							interestRate: String(value<number>(entity, "interestRate")),
							lender: value<string>(entity, "lender"),
							principalAmount: String(value<number>(entity, "principalAmount")),
							startDate: value<string>(entity, "startDate").slice(0, 10),
							totalInstallments: Number(value<number>(entity, "totalInstallments")),
							updatedAt: new Date(),
						};
						if (existing)
							await executeStatement(
								db.sql.public.Loan.update(values)
									.where((f, fn) => fn.and(fn.eq(f.id, id), fn.eq(f.userId, userId)))
									.build(),
							);
						else
							await executeStatement(
								db.sql.public.Loan.insert([{ ...values, id, userId }]).build(),
							);
						if (book) await saveLoanBook(userId, book);
					});

					await sync("loanScenarios", body.loanScenarios, async entity => {
						const [row] = await queryRaw(
							'INSERT INTO "LoanScenario" ("id","userId","name","parameters","summary","updatedAt") VALUES ($1,$2,$3,$4::json,$5::json,NOW()) ON CONFLICT ("id") DO UPDATE SET "id"=EXCLUDED."id" WHERE "LoanScenario"."userId"=$2 RETURNING "id"',
							[
								entity.id,
								userId,
								entity.name,
								JSON.stringify(entity.parameters),
								JSON.stringify(entity.summary),
							],
						);
						if (!row) throw new Error("Cenário pertence a outro usuário");
					});

					await sync("loanPayments", body.loanPayments, async entity => {
						const id = value<string>(entity, "id");
						const loanId = value<string>(entity, "loanId");
						const number = Number(entity.installmentNumber);
						const loan = await queryFirst(
							db.sql.public.Loan.select("id", "totalInstallments", "currency", "contractBook")
								.where((f, fn) => fn.and(fn.eq(f.id, loanId), fn.eq(f.userId, userId)))
								.limit(1)
								.build(),
						);
						if (loan?.contractBook) return;
						if (
							!loan ||
							!Number.isInteger(number) ||
							number < 1 ||
							number > loan.totalInstallments
						)
							throw new Error("Parcela inválida");
						const currency =
							value<string | undefined>(entity, "currency")?.toUpperCase() ?? loan.currency;
						if (currency !== loan.currency)
							throw new Error("Moeda da parcela diverge do empréstimo");
						const accountId = value<string | undefined>(entity, "financialAccountId");
						if (accountId && !accountIds.has(accountId))
							throw new Error("Conta de pagamento inválida");
						const amounts = ["principalPaid", "interestPaid", "totalPaid"].map(key =>
							Number(entity[key]),
						);
						if (
							amounts.some(amount => !Number.isFinite(amount) || amount < 0) ||
							Math.abs(amounts[0] + amounts[1] - amounts[2]) > 0.01
						)
							throw new Error("Valores de parcela inválidos");
						const existing = await queryFirst(
							db.sql.public.LoanPayment.select("id", "loanId", "paidDate")
								.where((f, fn) => fn.eq(f.id, id))
								.limit(1)
								.build(),
						);
						if (existing && existing.loanId !== loanId)
							throw new Error("Parcela pertence a outro empréstimo");
						if (existing?.paidDate) return;
						const actual = value<number | null | undefined>(entity, "accountAmount");
						const accountCurrency = accountId ? await financialAccountCurrency(accountId) : null;
						if (actual != null) {
							if (!accountCurrency) throw new Error("Débito efetivo exige conta");
							toMinorUnits(actual, accountCurrency);
						}
						if (accountCurrency && currency !== accountCurrency && actual == null)
							throw new Error("Pagamento entre moedas exige débito efetivo");
						if (entity.accountCurrency != null && entity.accountCurrency !== accountCurrency)
							throw new Error("Moeda de débito diverge da conta");
						const fields = {
							accountAmount: actual == null ? null : String(actual),
							accountCurrency,
							advanceType: value<"FRONT" | "BACK" | undefined>(entity, "advanceType") ?? null,
							currency,
							financialAccountId: accountId ?? null,
							isAdvanced: Boolean(entity.isAdvanced),
							paidDate:
								value<string | null | undefined>(entity, "paidDate")?.slice(0, 10) ?? null,
							updatedAt: new Date(),
						};
						if (existing)
							await executeStatement(
								db.sql.public.LoanPayment.update(fields)
									.where((f, fn) => fn.eq(f.id, id))
									.build(),
							);
						else
							await executeStatement(
								db.sql.public.LoanPayment.insert([
									{
										...fields,
										dueDate: value<string>(entity, "dueDate").slice(0, 10),
										id,
										installmentNumber: number,
										interestPaid: String(amounts[1]),
										loanId,
										principalPaid: String(amounts[0]),
										totalPaid: String(amounts[2]),
									},
								]).build(),
							);
						if (accountId && fields.paidDate)
							await enqueueAccountYieldRecalculation(
								accountId,
								new Date(`${fields.paidDate}T00:00:00`),
								`sync-loan:${id}:${syncRevision(entity)}`,
							);
					});

					const recurrenceMappings = new Map<string, string>();
					const newRecurrenceIds = new Set<string>();
					const inputs = body.recurrences ?? [];
					await sync("recurrences", inputs, async entity => {
						const inputId = value<string>(entity, "id");
						const [existing] = await queryRaw<{ id: string; userId: string }>(
							`SELECT "id","userId" FROM "Recurrence" WHERE "id"=$1`,
							[inputId],
						);
						if (existing && existing.userId !== userId)
							throw new Error("Recorrência pertence a outro usuário");
						const id = existing?.id ?? inputId;
						const stored = existing ? await getStoredRecurrence(userId, existing.id) : undefined;
						const unchanged =
							stored &&
							entity.updatedAt &&
							new Date(String(entity.updatedAt)).getTime() <=
								new Date(stored.updatedAt).getTime();
						const record = unchanged
							? await presentRecurrence(stored)
							: await saveRecurrence(
									userId,
									entity as unknown as RecurrenceBody,
									existing?.id,
									existing ? undefined : { id },
									Boolean(entity.needsConfiguration),
								);
						if (!existing) newRecurrenceIds.add(record.id);
						recurringIds.add(record.id);
						recurrenceMappings.set(inputId, record.id);
					});
					for (const row of await queryRaw<{ id: string }>(
						'SELECT "id" FROM "Recurrence" WHERE "userId"=$1',
						[userId],
					))
						recurringIds.add(row.id);
					await sync("transactions", body.transactions, async entity => {
						const id = value<string>(entity, "id");
						const paymentCreditCardId = value<string | undefined>(entity, "paymentCreditCardId");
						const originFinancialAccountId = value<string | undefined>(
							entity,
							"originFinancialAccountId",
						);
						const destinationFinancialAccountId = value<string | undefined>(
							entity,
							"destinationFinancialAccountId",
						);
						const originNetworkId =
							value<string | null | undefined>(entity, "originNetworkId") ?? null;
						const destinationNetworkId =
							value<string | null | undefined>(entity, "destinationNetworkId") ?? null;
						const recurrenceId = value<string | undefined>(entity, "recurrenceId");
						const recurrenceOccurrenceDate = optionalDate(entity, "recurrenceOccurrenceDate");
						if (originFinancialAccountId && !accountIds.has(originFinancialAccountId))
							throw new Error(`Conta de origem ${originFinancialAccountId} indisponível`);
						if (destinationFinancialAccountId && !accountIds.has(destinationFinancialAccountId))
							throw new Error(`Conta de destino ${destinationFinancialAccountId} indisponível`);
						if (paymentCreditCardId && !cardIds.has(paymentCreditCardId))
							throw new Error(`Cartão ${paymentCreditCardId} indisponível`);
						if (paymentCreditCardId)
							await queryRaw(`SELECT "id" FROM "CreditCard" WHERE "id"=$1 FOR UPDATE`, [
								paymentCreditCardId,
							]);
						if (originFinancialAccountId)
							await queryRaw(`SELECT "id" FROM "FinancialAccount" WHERE "id"=$1 FOR UPDATE`, [
								originFinancialAccountId,
							]);
						if (recurrenceId && !recurringIds.has(recurrenceId))
							throw new Error(`Recorrência ${recurrenceId} indisponível`);
						if (recurrenceId && recurrenceOccurrenceDate) {
							const recurrence = await getStoredRecurrence(userId, recurrenceId, true);
							const identity = await getRecurrencePeriodOccurrence(
								recurrence,
								recurrenceOccurrenceDate!,
							);
							if (identity) return; // Existing snapshot and deletion marker remain authoritative.
						}
						let existing = await queryFirst(
							db.sql.public.Transaction.select("id", "userId")
								.where((f, fn) => fn.eq(f.id, id))
								.limit(1)
								.build(),
						);
						if (existing && existing.userId !== userId)
							throw new Error("Lançamento pertence a outro usuário");
						if (!existing && recurrenceId && recurrenceOccurrenceDate)
							existing = (
								await queryRaw<{ id: string; userId: string }>(
									'SELECT "id","userId" FROM "Transaction" WHERE "recurrenceId"=$1 AND "recurrenceOccurrenceDate"=$2 AND "userId"=$3',
									[recurrenceId, recurrenceOccurrenceDate, userId],
								)
							)[0];
						if (!existing && !recurrenceId)
							existing = await queryFirst(
								db.sql.public.Transaction.select("id", "userId")
									.where((f, fn) =>
										fn.and(
											fn.eq(f.userId, userId),
											fn.eq(f.amount, String(value<number>(entity, "amount"))),
											fn.eq(f.date, value<string>(entity, "date").slice(0, 10)),
											fn.eq(
												f.description,
												value<string | null | undefined>(entity, "description") ??
													null,
											),
											fn.eq(
												f.destinationFinancialAccountId,
												destinationFinancialAccountId ?? null,
											),
											fn.eq(
												f.originFinancialAccountId,
												originFinancialAccountId ?? null,
											),
											fn.eq(
												f.storeName,
												value<string | null | undefined>(entity, "storeName") ?? null,
											),
											fn.eq(
												f.type,
												value<"EXPENSE" | "INCOME" | "TRANSFER">(entity, "type") ??
													"EXPENSE",
											),
										),
									)
									.limit(1)
									.build(),
							);
						const type = value<"EXPENSE" | "INCOME" | "TRANSFER">(entity, "type") ?? "EXPENSE";
						const booking =
							type === "INCOME" || !originFinancialAccountId
								? {
										accountId: destinationFinancialAccountId,
										networkId: destinationNetworkId,
									}
								: { accountId: originFinancialAccountId, networkId: originNetworkId };
						const money = await resolveAssetFinancialMoney({
							amount:
								value<string | undefined>(entity, "originalAmount") ??
								value<string>(entity, "amount"),
							currency: value<string | undefined>(entity, "currency"),
							date: value<string>(entity, "date"),
							fees: value<AssetFinancialFee[] | undefined>(entity, "fees"),
							targetCurrency: await financialAccountCurrency(
								booking.accountId ?? destinationFinancialAccountId,
								value<string | undefined>(entity, "bookingCurrency") ??
									value<string | undefined>(entity, "currency"),
								{ networkId: booking.networkId, userId },
							),
						});
						const paymentCard = paymentCreditCardId
							? await queryFirst(
									db.sql.public.CreditCard.select("currency")
										.where((f, fn) => fn.eq(f.id, paymentCreditCardId))
										.limit(1)
										.build(),
								)
							: null;
						const sides = await resolveAssetTransactionMoneySides({
							amount: money.amount,
							currency: money.bookingCurrency,
							date: value<string>(entity, "date"),
							destinationAmount: value<string | undefined>(entity, "destinationAmount"),
							destinationCurrency:
								type === "TRANSFER"
									? await financialAccountCurrency(
											destinationFinancialAccountId,
											value<string | undefined>(entity, "destinationCurrency"),
											{
												defaultAsset: money.bookingCurrency,
												networkId: destinationNetworkId,
												userId,
											},
										)
									: null,
							explicitSides: value<string | undefined>(entity, "conversionSource") === "POINTS",
							paymentAmount: value<string | undefined>(entity, "paymentAmount"),
							paymentCurrency: paymentCard?.currency,
						});
						const networks = await resolveTransactionNetworks({
							bookingCurrency: money.bookingCurrency,
							currency: money.currency,
							destinationAccountId: destinationFinancialAccountId,
							destinationCurrency: sides.destinationCurrency,
							destinationNetworkId,
							fees: money.fees,
							fiatOnly: Boolean(paymentCreditCardId || recurrenceId),
							originAccountId: originFinancialAccountId,
							originNetworkId,
							type,
							userId,
						});
						const bookingAsset = await queryFirst(
							db.sql.public.Asset.select("kind")
								.where((f, fn) => fn.eq(f.code, money.bookingCurrency))
								.limit(1)
								.build(),
						);
						if ((entity.debtSplit || entity.debtPersonId) && bookingAsset?.kind !== "FIAT")
							throw new Error("Rateio de dívida exige moeda fiat");
						const transactionId = existing?.id ?? id;
						const tagIds = entityTagIds(entity).filter(tagId => categoryIds.has(tagId));
						if (!existing) {
							await executeStatement(
								db.sql.public.Transaction.insert([
									{
										...sides,
										amount: money.amount,
										bookingCurrency: money.bookingCurrency,
										currency: money.currency,
										date: value<string>(entity, "date").slice(0, 10),
										description: value<string | undefined>(entity, "description"),
										destinationFinancialAccountId,
										destinationNetworkId: networks.destinationNetworkId,
										exchangeRate: money.exchangeRate,
										fees: money.fees.map(fee => ({ ...fee })),
										id,
										originalAmount: String(money.originalAmount),
										originFinancialAccountId,
										originNetworkId: networks.originNetworkId,
										paymentCreditCardId,
										recurrenceId,
										recurrenceOccurrenceDate:
											recurrenceOccurrenceDate?.toISOString().slice(0, 10) ?? null,
										storeName: value<string | undefined>(entity, "storeName"),
										type:
											value<"EXPENSE" | "INCOME" | "TRANSFER">(entity, "type") ??
											"EXPENSE",
										userId,
									},
								]).build(),
							);
						}
						await replaceEntityTags({
							entityIds: [transactionId],
							entityType: tagEntityType.transaction,
							tagIds,
						});
						const debtPersonId = value<string | undefined>(entity, "debtPersonId");
						if (debtPersonId && !debtPersonIds.has(debtPersonId))
							throw new Error(`Pessoa da dívida ${debtPersonId} indisponível`);
						if (bookingAsset?.kind === "FIAT")
							await syncTransactionDebtEvent({
								amount: Number(money.amount),
								date: value<string>(entity, "date"),
								...("debtSplit" in entity
									? { debtSplit: value<DebtSplitInput | null>(entity, "debtSplit") }
									: "debtPersonId" in entity
										? { debtPersonId: debtPersonId ?? null }
										: {}),
								description: value<string | undefined>(entity, "description"),
								transactionId,
								type: value<"EXPENSE" | "INCOME" | "TRANSFER">(entity, "type") ?? "EXPENSE",
								userId,
							});
						if (recurrenceId && recurrenceOccurrenceDate)
							await executeRaw(
								'INSERT INTO "RecurrenceOccurrence" ("recurrenceId","date","transactionId") VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
								[recurrenceId, recurrenceOccurrenceDate, transactionId],
							);
						const transactionDate = new Date(value<string>(entity, "date"));
						for (const accountId of [originFinancialAccountId, destinationFinancialAccountId]) {
							if (!accountId) continue;
							await enqueueAccountYieldRecalculation(
								accountId,
								transactionDate,
								`sync-transaction:${transactionId}:${syncRevision(entity)}`,
							);
						}
					});

					const creditResult = { errors: [] as string[], synced: 0 };
					for (const book of body.creditBooks ?? []) {
						try {
							await syncCreditBook(userId, book);
							creditResult.synced++;
						} catch (error) {
							creditResult.errors.push(
								error instanceof Error ? error.message : "Falha ao sincronizar cartão",
							);
						}
					}
					syncResults.creditBooks = creditResult;

					const financialAccounts = await queryRows(
						db.sql.public.FinancialAccount.select(...accountColumns)
							.where((f, fn) => fn.eq(f.userId, userId))
							.build(),
					);
					const financialInstitutions = await queryRows(
						db.sql.public.FinancialInstitution.select(
							"id",
							"name",
							"creditInstallmentRemainderOnFirst",
							"creditStatementClosingInclusive",
						)
							.where((f, fn) => fn.or(fn.eq(f.userId, userId), fn.eq(f.status, "APPROVED")))
							.build(),
					);
					const financialAccountYieldHolidays = await loadCurrencyHolidayRows();
					const financialAccountYields = financialAccounts.length
						? await queryRows(
								db.sql.public.FinancialAccountYield.select(
									"assetCode",
									"id",
									"financialAccountId",
									"date",
									"amount",
									"kind",
									"isExcluded",
									"origin",
								)
									.where((fields, functions) =>
										functions.in(
											fields.financialAccountId,
											financialAccounts.map(account => account.id),
										),
									)
									.build(),
							)
						: [];
					const yieldRateHistories = financialAccounts.length
						? await queryRows(
								db.sql.public.FinancialAccountYieldRateHistory.select(
									"effectiveDate",
									"financialAccountId",
									"yieldPeriod",
									"yieldFixedRate",
									"yieldReferencePercentage",
									"yieldReferenceType",
									"yieldTaxIds",
									"yieldTaxRate",
									"yieldTaxMode",
									"yieldTaxModes",
								)
									.where((fields, functions) =>
										functions.in(
											fields.financialAccountId,
											financialAccounts.map(account => account.id),
										),
									)
									.build(),
							)
						: [];
					const yieldRateHistoriesByAccountId = new Map<string, typeof yieldRateHistories>();
					for (const history of yieldRateHistories) {
						const histories = yieldRateHistoriesByAccountId.get(history.financialAccountId) ?? [];
						histories.push(history);
						yieldRateHistoriesByAccountId.set(history.financialAccountId, histories);
					}
					const institutionsById = new Map(
						financialInstitutions.map(institution => [institution.id, institution]),
					);
					const rewardsAccounts = financialAccounts.length
						? await queryRows(
								db.sql.public.RewardsAccount.select(
									"assetCode",
									"conversionCurrency",
									"id",
									"financialAccountId",
									"kind",
									"initialBalance",
									"conversionPoints",
									"conversionAmount",
									"createdAt",
									"updatedAt",
								)
									.where((fields, functions) =>
										functions.in(
											fields.financialAccountId,
											financialAccounts.map(account => account.id),
										),
									)
									.build(),
							)
						: [];
					const rewardsAccountsByFinancialAccountId = new Map(
						rewardsAccounts.map(account => [account.financialAccountId, account]),
					);
					const holdings = new Map(
						await Promise.all(
							financialAccounts.map(
								async account =>
									[account.id, await accountHoldings(userId, account.id)] as const,
							),
						),
					);
					const profileContext = await getInstitutionProfileContext(
						financialAccounts.map(account => account.id),
					);
					const policies = await getFinancialInstitutionYieldPolicies(
						financialInstitutions.map(institution => institution.id),
					);
					const financialAccountsWithInstitutions = financialAccounts.map(account => ({
						...account,
						...profileContext.get(account.id),
						assets: holdings.get(account.id) ?? [],
						balance: null,
						institution: account.institutionId
							? {
									...institutionsById.get(account.institutionId),
									yieldPolicies: policies.get(account.institutionId) ?? [],
								}
							: null,
						yieldRateHistories: yieldRateHistoriesByAccountId.get(account.id) ?? [],
						...(account.type === "REWARDS" && {
							rewardsAccount: rewardsAccountsByFinancialAccountId.get(account.id) ?? null,
						}),
					}));
					const serverAccountIds = financialAccounts.map(account => account.id);
					const creditCards = serverAccountIds.length
						? await queryRows(
								db.sql.public.CreditCard.select(...cardColumns)
									.where((f, fn) => fn.in(f.financialAccountId, serverAccountIds))
									.build(),
							)
						: [];
					const serverCardIds = creditCards.map(card => card.id);
					const creditCardStatements = serverCardIds.length
						? await queryRows(
								db.sql.public.CreditCardStatement.select(...statementColumns)
									.where((f, fn) => fn.in(f.creditCardId, serverCardIds))
									.build(),
							)
						: [];
					const creditBooks: SyncReturn["serverData"]["creditBooks"] = (
						await Promise.all(serverCardIds.map(cardId => readCreditBook(userId, cardId)))
					).map(book => ({
						...book,
						purchases: book.purchases.map(p => ({
							...p,
							installmentAmountsCents: [...p.installmentAmountsCents],
							tagIds: [...p.tagIds],
						})),
					}));
					const transactionQueryBuilder = db.sql.public.Transaction.select(
						...transactionColumns,
					).where((f, fn) => fn.eq(f.userId, userId));
					const transactions = await queryRows(transactionQueryBuilder.build());
					const fiatTransactionIds = new Set(
						(
							await queryRawDecimal<{ id: string }>(
								`SELECT transaction."id" FROM "Transaction" transaction JOIN "Asset" asset ON asset."code"=transaction."bookingCurrency" AND asset."kind"='FIAT' WHERE transaction."userId"=$1`,
								[userId],
							)
						).map(row => row.id),
					);
					await sync("recurrenceOccurrences", body.recurrenceOccurrences, async entity => {
						const recurrenceId =
							recurrenceMappings.get(String(entity.recurrenceId)) ??
							String(entity.recurrenceId);
						const recurrence = await getStoredRecurrence(userId, recurrenceId, true);
						const existingPeriod = await getRecurrencePeriodOccurrence(
							recurrence,
							String(entity.date),
						);
						if (existingPeriod) {
							if (entity.deletedAt)
								await executeRaw(
									'UPDATE "RecurrenceOccurrence" SET "deletedAt"=COALESCE("deletedAt",$3) WHERE "recurrenceId"=$1 AND "date"=$2',
									[recurrenceId, existingPeriod.date, entity.deletedAt],
								);
							return;
						}
						const transaction = (
							await queryRaw(
								'SELECT "id" FROM "Transaction" WHERE "recurrenceId"=$1 AND "recurrenceOccurrenceDate"=$2 AND "userId"=$3',
								[recurrenceId, entity.date, userId],
							)
						)[0];
						const purchase = (
							await queryRaw(
								'SELECT "id" FROM "CreditPurchaseRecord" WHERE "recurrenceId"=$1 AND "recurrenceOccurrenceDate"=$2 AND "userId"=$3',
								[recurrenceId, entity.date, userId],
							)
						)[0];
						const transactionId = transaction?.id ?? null;
						const purchaseId = purchase?.id ?? null;
						if (!entity.deletedAt && !transactionId && !purchaseId)
							throw new Error("Ocorrência sem lançamento financeiro correspondente");
						if (
							transactionId &&
							!(
								await queryRaw(
									'SELECT "id" FROM "Transaction" WHERE "id"=$1 AND "userId"=$2',
									[transactionId, userId],
								)
							).length &&
							!entity.deletedAt
						)
							throw new Error("Lançamento da recorrência indisponível");
						if (
							purchaseId &&
							!(
								await queryRaw(
									'SELECT "id" FROM "CreditPurchaseRecord" WHERE "id"=$1 AND "userId"=$2',
									[purchaseId, userId],
								)
							).length &&
							!entity.deletedAt
						)
							throw new Error("Compra da recorrência indisponível");
						await executeRaw(
							'INSERT INTO "RecurrenceOccurrence" ("recurrenceId","date","transactionId","purchaseId","deletedAt") VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("recurrenceId","date") DO UPDATE SET "deletedAt"=COALESCE("RecurrenceOccurrence"."deletedAt",EXCLUDED."deletedAt")',
							[recurrenceId, entity.date, transactionId, purchaseId, entity.deletedAt ?? null],
						);
					});

					if (inputs.length && Object.values(syncResults).some(result => result.errors.length))
						throw new Error(
							`Sincronização de recorrências incompleta: ${Object.values(syncResults)
								.flatMap(result => result.errors)
								.join("; ")}`,
						);
					// Advance imported cursors only after all concrete effects and identities have succeeded.
					for (const entity of inputs)
						if (entity.materializedThrough) {
							const cursor = String(entity.materializedThrough).slice(0, 10);
							if (cursor > businessNow().toISOString().slice(0, 10))
								throw new Error("Cursor de recorrência futuro");
							const id = recurrenceMappings.get(String(entity.id));
							await executeRaw(
								`UPDATE "Recurrence" SET "materializedThrough"=${newRecurrenceIds.has(id!) ? "$1::date" : 'GREATEST("materializedThrough",$1::date)'} WHERE "id"=$2 AND "userId"=$3`,
								[cursor, id, userId],
							);
						}
					const transactionTags = await getTagsByEntity(
						tagEntityType.transaction,
						transactions.map(transaction => transaction.id),
					);

					const transactionSplits = await getDebtSplitReturns(
						"transactionId",
						transactions
							.filter(transaction => fiatTransactionIds.has(transaction.id))
							.map(transaction => ({
								amount: Number(transaction.amount),
								id: transaction.id,
							})),
					);

					if (cardIds.size)
						await withTransaction(executor =>
							recalculateStatementPayments(executor, [...cardIds]),
						);

					const peers = await queryRaw<{ userId: string }>(
						`SELECT CASE WHEN "requesterId" = $1 THEN "recipientId" ELSE "requesterId" END AS "userId"
					 FROM "DebtConnection" WHERE "status" IN ('PENDING', 'ACCEPTED') AND ("requesterId" = $1 OR "recipientId" = $1)`,
						[userId],
					);
					const outbox = new PostgresOutbox();
					for (const event of syncEvents(
						userId,
						syncResults,
						request.headers.get("x-correlation-id")?.slice(0, 36) || crypto.randomUUID(),
						peers.map(peer => peer.userId),
						body,
					))
						await outbox.append(event);

					return serializeSyncReturn({
						serverData: {
							categories: await queryRows(
								db.sql.public.Category.select(...categoryColumns)
									.where((f, fn) => fn.eq(f.userId, userId))
									.build(),
							),
							creditBooks,
							creditCardStatements: creditCardStatements.map(statement => ({
								...statement,
								balanceAmount: Number(statement.totalAmount) - Number(statement.paidAmount),
							})),
							creditCards,
							debtEvents: await listManualDebtEvents(userId),
							debtPeople: (
								await queryRows(
									db.sql.public.DebtPerson.select(
										"id",
										"name",
										"normalizedName",
										"connectionId",
										"hiddenAt",
									)
										.where((fields, functions) => functions.eq(fields.userId, userId))
										.build(),
								)
							).map(person => ({
								...person,
								accountEmail: null,
								balance: 0,
								connectionStatus: null,
								events: [],
								isZaimuUser: Boolean(person.connectionId),
							})),
							financialAccounts: financialAccountsWithInstitutions,
							financialAccountYieldHolidays,
							financialAccountYields: financialAccountYields.map(yieldEntry => ({
								...yieldEntry,
								amount: yieldEntry.amount === null ? null : Number(yieldEntry.amount),
							})),
							loanPayments: (
								await queryRaw<Record<string, unknown>>(
									`SELECT payment.* FROM "LoanPayment" payment JOIN "Loan" loan ON loan."id" = payment."loanId" WHERE loan."userId" = $1`,
									[userId],
								)
							).map(payment => ({
								...payment,
								accountAmount:
									payment.accountAmount == null ? null : Number(payment.accountAmount),
								interestPaid: Number(payment.interestPaid),
								principalPaid: Number(payment.principalPaid),
								totalPaid: Number(payment.totalPaid),
							})),
							loanScenarios: await queryRaw('SELECT * FROM "LoanScenario" WHERE "userId"=$1', [
								userId,
							]),
							loans: await queryRows(
								db.sql.public.Loan.select(
									"institutionId",
									"contractBook",
									"currency",
									"id",
									"userId",
									"lender",
									"principalAmount",
									"interestRate",
									"totalInstallments",
									"installmentAmount",
									"dueDay",
									"startDate",
									"firstDueDate",
									"description",
									"amortization",
									"createdAt",
									"updatedAt",
								)
									.where((f, fn) => fn.eq(f.userId, userId))
									.build(),
							),
							monthlyBudgets: await listMonthlyBudgets(userId),
							recurrenceOccurrences: (
								await queryRaw(
									'SELECT o.* FROM "RecurrenceOccurrence" o JOIN "Recurrence" r ON r."id"=o."recurrenceId" WHERE r."userId"=$1',
									[userId],
								)
							).map(row => ({
								...row,
								date: (row.date as Date).toISOString().slice(0, 10),
								deletedAt:
									row.deletedAt instanceof Date
										? row.deletedAt.toISOString()
										: typeof row.deletedAt === "string"
											? row.deletedAt
											: undefined,
								id: `${row.recurrenceId}:${(row.date as Date).toISOString().slice(0, 10)}`,
								purchaseId: typeof row.purchaseId === "string" ? row.purchaseId : undefined,
								transactionId:
									typeof row.transactionId === "string" ? row.transactionId : undefined,
							})),
							recurrences: await listRecurrences(userId),

							transactions: transactions.map(transaction => ({
								...transaction,
								debtSplit: transactionSplits.get(transaction.id) ?? null,
								tagIds: (transactionTags.get(transaction.id) ?? []).map(tag => tag.id),
								tags: transactionTags.get(transaction.id) ?? [],
							})),
						},
						syncResults,
					});
				}),
			);
		},
		{ body: SyncBody, detail: { operationId: "postSync", tags: ["Sync"] }, response: SyncReturn },
	);
