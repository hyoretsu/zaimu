import { countryCurrency } from "@zaimu/finance/currency-preference";
import { cardRuleValues } from "@zaimu/finance/institution-card-rules";
import { businessNow } from "@zaimu/finance/time-zone";
import { format } from "date-fns";
import Elysia, { t } from "elysia";
import { getFinancialAccountBalances } from "~/modules/accounts/application/get-financial-account-balances";
import { getFinancialInstitutionYieldPolicies } from "~/modules/accounts/application/get-financial-institution-yield-policies";
import { getInstitutionProfileContext } from "~/modules/accounts/application/get-institution-profile-context";
import {
	resolveInstitutionAlias,
	withInstitutionAlias,
} from "~/modules/accounts/application/institution-alias";
import { listFinancialAccountOptions } from "~/modules/accounts/application/list-financial-account-options";
import {
	getDefaultCard,
	getPrimaryAccount,
	saveAccountDefaults,
	setDefaultCard,
	setPrimaryAccount,
} from "~/modules/accounts/application/payment-preferences";
import {
	HistoricalYieldCustomSettings,
	recalculateHistoricalAccountYields,
} from "~/modules/accounts/application/recalculate-historical-account-yields";
import { resolveFinancialInstitution } from "~/modules/accounts/application/resolve-financial-institution";
import {
	scheduleFinancialAccountYieldRate,
	tomorrow,
} from "~/modules/accounts/application/schedule-financial-account-yield-rate";
import {
	ensureInstitutionLink,
	visibleInstitution,
} from "~/modules/accounts/application/universal-institutions";
import { assertCashbackSettings } from "~/modules/accounts/domain/assert-cashback-settings";
import { assertFinancialAccountYieldSettings } from "~/modules/accounts/domain/assert-financial-account-yield-settings";
import { assertRewardsAccountDetails } from "~/modules/accounts/domain/assert-rewards-account-details";
import type { YieldPeriod } from "~/modules/accounts/domain/calculate-financial-account-yields";
import { requireUserId } from "~/modules/auth";
import { requireEditableOwner, resolveCreateOwner } from "~/modules/auth/ownership";
import { requireViewContext } from "~/modules/auth/view-context";
import { recalculateCreditCardDueDates } from "~/modules/creditCards/application/normalized-credit-book";
import { CardCalendarPeriodDTO } from "~/modules/creditCards/infra/elysia/CardCalendarPeriodDTO";
import { cardIdentityInput } from "~/modules/creditCards/infra/elysia/CardIdentityDTO";
import { supportedCurrencies } from "~/modules/currencies/application/currency-catalog";
import { assertSupportedCurrency, defaultCurrency } from "~/modules/currencies/application/currency-defaults";
import { CurrencyDTO } from "~/modules/currencies/application/financial-money";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import {
	accessSql,
	accountScopeSql,
	scopeValues,
	viewCacheParameters,
} from "~/modules/sharing/application/shared-scope";
import { DataAccess } from "~/modules/sharing/infra/DataSharesDTO";
import { assertOwnedStore } from "~/modules/stores/application/restricted-store";
import { supportedCountryCodes } from "~/modules/yield-calendar/calendar-source";
import { ensureAccountCoverage } from "~/modules/yield-calendar/ensure-coverage";
import { HttpException } from "~/shared/errors";
import { distributedCache } from "~/shared/infra/cache";
import { rejectLegacyFinancialFields } from "~/shared/infra/elysia/strict-json-body";
import {
	db,
	executeStatement,
	nullableNumeric,
	queryFirst,
	queryRaw,
	queryRows,
	withRawTransaction,
} from "~/shared/infra/sql";
import {
	accountHoldings,
	accountHoldingsByAccount,
	accountHoldingsForOwners,
	saveAccountHoldings,
} from "../../application/account-holdings";
import { scopedFinancialAccountContextSql } from "../../application/financial-account-context-sql";
import {
	accountCardRules,
	institutionCardRules,
	rewardAccountForRules,
} from "../../application/institution-card-rules";

const HoldingDTO = t.Object({
	assetCode: t.String({ pattern: "^[A-Z0-9]{2,12}$" }),
	balance: t.Optional(t.String({ pattern: "^-?\\d{1,20}(\\.\\d{1,18})?$" })),
	/** Required for crypto holdings (CRYPTO accounts); absent or null for fiat. */
	networkId: t.Optional(t.Nullable(t.String({ maxLength: 36, minLength: 1 }))),
});
const HoldingReturn = t.Object({
	assetCode: t.String(),
	balance: t.String(),
	networkId: t.Nullable(t.String()),
});
const Id = t.String({ maxLength: 36, minLength: 1 });
const FinancialAccountType = t.Union([
	t.Literal("CHECKING"),
	t.Literal("SAVINGS"),
	t.Literal("INVESTMENT"),
	t.Literal("CASH"),
	t.Literal("CRYPTO"),
	t.Literal("CREDIT_CARD"),
	t.Literal("REWARDS"),
]);

const CashbackYieldPeriod = t.Union([t.Literal("MONTHLY"), t.Literal("YEARLY")]);
const FinancialAccountYieldPeriod = t.Union([t.Literal("MONTHLY"), t.Literal("YEARLY")]);
const ReferenceRateType = t.Union([t.Literal("CDI"), t.Literal("SELIC"), t.Literal("IPCA"), t.Literal("TR")]);
const RewardsAccountKind = t.Union([t.Literal("POINTS"), t.Literal("CASHBACK")]);
const RewardsAccountCreate = t.Object({
	conversionAmount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
	conversionPoints: t.Optional(t.Number({ exclusiveMinimum: 0 })),
	initialBalance: t.Optional(
		t.Union([t.String({ pattern: "^[0-9]{1,20}([.][0-9]{1,18})?$" }), t.Number({ minimum: 0 })]),
	),
	kind: RewardsAccountKind,
});
const CreditCardCreate = t.Object({
	...cardIdentityInput,
	cashbackAccountId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
	cashbackRate: t.Optional(t.Number({ minimum: 0 })),
	cashbackRewards: t.Optional(
		t.Object({
			conversionAmount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
			conversionPoints: t.Optional(t.Number({ exclusiveMinimum: 0 })),
			kind: RewardsAccountKind,
		}),
	),
	cashbackYieldPeriod: t.Optional(t.Nullable(CashbackYieldPeriod)),
	cashbackYieldReferencePercentage: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
	cashbackYieldReferenceRate: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
	creditLimit: t.Number({ minimum: 0 }),
	dueDay: t.Number({ maximum: 31, minimum: 1 }),
	excludeFromTotals: t.Optional(t.Boolean()),
	paymentAccountId: t.Optional(t.Nullable(Id)),
	paymentSuggestionsEnabled: t.Optional(t.Boolean()),
	restrictedStoreId: t.Optional(t.Nullable(Id)),
	securityDeposit: t.Optional(t.Number({ minimum: 0 })),
	statementDay: t.Number({ maximum: 31, minimum: 1 }),
	workingDueDate: t.Optional(t.Boolean()),
});

/** Branch and account numbers are stored trimmed; blank means none. */
const bankIdentity = (value: string | null | undefined) => value?.trim() || null;

async function assertPayerOwnership(accountId: string, userId: string) {
	const [account] = await queryRaw(
		`SELECT "id" FROM "FinancialAccount" WHERE "id"=$1 AND "userId"=$2 AND NOT "isHidden" AND "type" IN ('CHECKING','CASH','SAVINGS','INVESTMENT')`,
		[accountId, userId],
	);
	if (!account) throw new HttpException("Conta pagadora indisponível", 400);
}

async function assertRewardsAccountOwnership(accountId: string, userId: string) {
	const account = await queryFirst(
		db.sql.public.FinancialAccount.select("id")
			.where((fields, functions) =>
				functions.and(
					functions.eq(fields.id, accountId),
					functions.eq(fields.userId, userId),
					functions.eq(fields.type, "REWARDS"),
				),
			)
			.limit(1)
			.build(),
	);
	if (!account) throw new HttpException("Selecione uma conta de pontos ou cashback válida", 400);
}

/** Institution columns the frontend never reads: owner, audit stamps and the search key. */
const INSTITUTION_HIDDEN_COLUMNS = ["createdAt", "normalizedName", "updatedAt", "userId"];
function accountInstitutionPayload<T extends object>(institution: T): T {
	const result = { ...institution } as Record<string, unknown>;
	for (const column of INSTITUTION_HIDDEN_COLUMNS) delete result[column];
	return result as T;
}

/** The per-account context row also carries internal keys (join id, transferred snapshot) the SDK never exposes. */
function accountProfilePayload(context: object | undefined) {
	if (!context) return undefined;
	const {
		accountId: _accountId,
		transferredProfileContext: _transferred,
		...rest
	} = context as Record<string, unknown>;
	return rest;
}

export const AccountsController = new Elysia({ prefix: "/financial-accounts" })
	.onTransform(({ body }) => {
		rejectLegacyFinancialFields(body);
	})
	.post(
		"/:id/recalculate-yields",
		async ({ body, params, request }) =>
			recalculateHistoricalAccountYields(
				await requireEditableOwner(
					"FinancialAccount",
					params.id,
					await requireUserId(request),
					"Conta não encontrada",
				),
				params.id,
				body.profileId,
				body.customSettings,
			),
		{
			body: t.Object({
				customSettings: t.Optional(HistoricalYieldCustomSettings),
				profileId: t.Optional(t.Nullable(Id)),
			}),
			detail: { operationId: "postFinancialAccountsByIdRecalculateYields", tags: ["Accounts"] },
			params: t.Object({ id: Id }),
			response: t.Object({ success: t.Literal(true) }),
		},
	)
	.get(
		"/primary",
		async ({ request, set }) => {
			const userId = await requireUserId(request);
			// Primary flag, visibility and type changes all invalidate `accounts:list`.
			const cached = await distributedCache.remember(
				userId,
				"accounts:list",
				{ view: "primary-v1" },
				() => getPrimaryAccount(userId),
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
			detail: { operationId: "getFinancialAccountsPrimary" },
			response: { 200: t.Object({ financialAccountId: t.Nullable(Id) }), 304: t.Null() },
		},
	)
	.put(
		"/primary",
		async ({ body, request }) => setPrimaryAccount(await requireUserId(request), body.financialAccountId),
		{
			body: t.Object({ financialAccountId: t.Nullable(Id) }),
			detail: { operationId: "putFinancialAccountsPrimary" },
			response: t.Object({ financialAccountId: t.Nullable(Id) }),
		},
	)
	.get(
		"/default-card",
		async ({ request, set }) => {
			const userId = await requireUserId(request);
			// Default-card flag, visibility and type changes all invalidate `accounts:list`.
			const cached = await distributedCache.remember(
				userId,
				"accounts:list",
				{ view: "default-card-v1" },
				() => getDefaultCard(userId),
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
			detail: { operationId: "getFinancialAccountsDefaultCard" },
			response: { 200: t.Object({ financialAccountId: t.Nullable(Id) }), 304: t.Null() },
		},
	)
	.put(
		"/default-card",
		async ({ body, request }) => setDefaultCard(await requireUserId(request), body.financialAccountId),
		{
			body: t.Object({ financialAccountId: t.Nullable(Id) }),
			detail: { operationId: "putFinancialAccountsDefaultCard" },
			response: t.Object({ financialAccountId: t.Nullable(Id) }),
		},
	)
	.get(
		"/options",
		async ({ request, set, query }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				"accounts:list",
				viewCacheParameters(view, { type: query.type, view: "options-v2" }),
				() => listFinancialAccountOptions(userId, query.type, view),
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
			detail: { operationId: "getFinancialAccountsOptions", tags: ["Accounts"] },
			query: t.Object({ type: t.Optional(FinancialAccountType) }),
			response: {
				200: t.Array(
					t.Object({
						access: t.Optional(DataAccess),
						assets: t.Array(HoldingReturn),
						currency: t.Nullable(t.String()),
						id: Id,
						institution: t.Nullable(
							t.Object({ logoUrl: t.Optional(t.Nullable(t.String())), name: t.String() }),
						),
						isHidden: t.Boolean(),
						name: t.Nullable(t.String()),
						ownerId: t.Optional(t.String()),
						type: FinancialAccountType,
						yieldCurrency: t.Nullable(t.String()),
					}),
				),
				304: t.Null(),
			},
		},
	)
	.get(
		"/",
		async ({ request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				"accounts:list",
				viewCacheParameters(view, {}),
				async () => {
					const rows = await queryRaw<{
						account: {
							id: string;
							userId: string;
							type: string;
							institutionId: string | null;
						};
						institution: { id: string; name: string; aliases?: string[] | null } | null;
						card: Record<string, unknown> | null;
						rewards: Record<string, unknown> | null;
					}>(scopedFinancialAccountContextSql(view), [...scopeValues(view)]);
					const accounts = rows.map(row => row.account);
					// Independent reads: issue them together instead of one after another.
					const [policies, profileContext, balances, holdings] = await Promise.all([
						getFinancialInstitutionYieldPolicies([
							...new Set(rows.flatMap(row => (row.institution ? [row.institution.id] : []))),
						]),
						getInstitutionProfileContext(accounts.map(account => account.id)),
						getFinancialAccountBalances(
							rows.filter(row => row.rewards?.kind === "POINTS").map(row => row.account.id),
							businessNow(),
							accounts.filter(account =>
								rows.some(
									row => row.account.id === account.id && row.rewards?.kind === "POINTS",
								),
							),
						),
						view.includeShared
							? accountHoldingsForOwners([...new Set(accounts.map(account => account.userId))])
							: accountHoldingsByAccount(userId),
					]);
					return Promise.all(
						rows.map(async ({ account, institution, card, rewards }) => ({
							...account,
							assets: holdings.get(account.id) ?? [],
							...accountProfilePayload(profileContext.get(account.id)),
							balance:
								account.type === "REWARDS" && rewards?.kind === "POINTS"
									? (balances.get(account.id) ?? 0)
									: null,
							...(account.type === "CREDIT_CARD" ? { creditCard: card } : {}),
							...(account.type === "REWARDS" ? { rewardsAccount: rewards } : {}),
							institution: institution
								? {
										...withInstitutionAlias(
											institution,
											(account as { institutionAlias?: string | null })
												.institutionAlias,
										),
										yieldPolicies: policies.get(institution.id) ?? [],
									}
								: null,
						})),
					);
				},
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
			detail: { operationId: "getFinancialAccounts", tags: ["Accounts"] },
		},
	)
	.get(
		"/:id",
		async ({ params, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				"accounts:detail",
				viewCacheParameters(view, { id: params.id }),
				async () => {
					const found = await queryFirst(
						db.sql.public.FinancialAccount.select(
							"id",
							"userId",
							"isHidden",
							"isPrimary",
							"isDefaultCard",
							"isDefaultForStatements",
							"name",
							"type",
							"institutionId",
							"institutionAlias",
							"branchCode",
							"accountNumber",
							"yieldCurrency",
							"countryCode",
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
						)
							.where((fields, functions) =>
								view.includeShared
									? functions.eq(fields.id, params.id)
									: functions.and(
											functions.eq(fields.id, params.id),
											functions.eq(fields.userId, userId),
										),
							)
							.limit(1)
							.build(),
					);
					if (!found) throw new HttpException("FinancialAccount not found", 404);
					let access: "OWNER" | "EDIT" | "VIEW" = "OWNER";
					if (view.includeShared) {
						const sharing = { actor: "$1", owners: "$2" };
						const [visible] = await queryRaw<{ access: "OWNER" | "EDIT" | "VIEW" }>(
							`SELECT ${accessSql("a", "FinancialAccount", sharing)} AS "access" FROM "FinancialAccount" a WHERE a."id"=$3 AND ${accountScopeSql(view, "a", sharing)}`,
							[...scopeValues(view), params.id],
						);
						if (!visible) throw new HttpException("FinancialAccount not found", 404);
						access = visible.access;
					}
					const account = { ...found, access, ownerId: found.userId };
					// Institution and holdings belong to the account's owner, not the viewer.
					const ownerId = found.userId;

					const loadInstitution = async () => {
						const institution = account.institutionId
							? await visibleInstitution(ownerId, account.institutionId)
							: null;
						return institution
							? {
									...withInstitutionAlias(
										accountInstitutionPayload(institution),
										(account as { institutionAlias?: string | null }).institutionAlias,
									),
									yieldPolicies:
										(await getFinancialInstitutionYieldPolicies([institution.id])).get(
											institution.id,
										) ?? [],
								}
							: null;
					};
					const loadYieldRateHistories = () =>
						queryRows(
							db.sql.public.FinancialAccountYieldRateHistory.select(
								"effectiveDate",
								"yieldFixedRate",
								"yieldPeriod",
								"yieldReferencePercentage",
								"yieldReferenceType",
								"yieldTaxIds",
								"yieldTaxRate",
								"yieldTaxMode",
								"yieldTaxModes",
							)
								.where((fields, functions) =>
									functions.eq(fields.financialAccountId, account.id),
								)
								.orderBy("effectiveDate", { direction: "asc" })
								.build(),
						);

					// The reads below are independent: issue them together instead of one after another.
					const balance = null;
					if (account.type === "CREDIT_CARD") {
						const [
							institutionWithYieldPolicies,
							yieldRateHistories,
							assets,
							profileContext,
							creditCard,
						] = await Promise.all([
							loadInstitution(),
							loadYieldRateHistories(),
							accountHoldings(ownerId, account.id),
							getInstitutionProfileContext([account.id]),
							queryFirst(
								db.sql.public.CreditCard.select(
									"currency",
									"paymentAccountId",
									"paymentSuggestionsEnabled",
									"cashbackAccountId",
									"cashbackRate",
									"cashbackYieldPeriod",
									"cashbackYieldReferencePercentage",
									"cashbackYieldReferenceRate",
									"id",
									"financialAccountId",
									"creditLimit",
									"securityDeposit",
									"excludeFromTotals",
									"calendarHistory",
									"statementDay",
									"dueDay",
									"workingDueDate",
									"cardNetwork",
									"lastFourDigits",
									"restrictedStoreId",
								)
									.where((fields, functions) =>
										functions.eq(fields.financialAccountId, account.id),
									)
									.limit(1)
									.build(),
							),
						]);

						return {
							...account,
							assets,
							...accountProfilePayload(profileContext.get(account.id)),
							balance,
							creditCard,
							institution: institutionWithYieldPolicies,
							yieldRateHistories,
						};
					}
					if (account.type === "REWARDS") {
						const [institutionWithYieldPolicies, yieldRateHistories, assets, rewardsAccount] =
							await Promise.all([
								loadInstitution(),
								loadYieldRateHistories(),
								accountHoldings(ownerId, account.id),
								queryFirst(
									db.sql.public.RewardsAccount.select(
										"id",
										"financialAccountId",
										"kind",
										"initialBalance",
										"conversionPoints",
										"conversionAmount",
									)
										.where((fields, functions) =>
											functions.eq(fields.financialAccountId, account.id),
										)
										.limit(1)
										.build(),
								),
							]);
						return {
							...account,
							assets,
							balance:
								rewardsAccount?.kind === "POINTS"
									? ((await getFinancialAccountBalances([account.id])).get(account.id) ?? 0)
									: null,
							institution: institutionWithYieldPolicies,
							rewardsAccount,
							yieldRateHistories,
						};
					}

					const [institutionWithYieldPolicies, yieldRateHistories, assets] = await Promise.all([
						loadInstitution(),
						loadYieldRateHistories(),
						accountHoldings(ownerId, account.id),
					]);
					return {
						...account,
						assets,
						balance,
						institution: institutionWithYieldPolicies,
						yieldRateHistories,
					};
				},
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
			detail: { operationId: "getFinancialAccountsById", tags: ["Accounts"] },
			params: t.Object({
				id: Id,
			}),
		},
	)
	.post(
		"/",
		async ({ body, request }) =>
			withRawTransaction(async () => {
				const actorId = await requireUserId(request);
				const userId = await resolveCreateOwner(actorId, { ownerId: body.ownerId });
				await queryRaw(`SELECT "id" FROM "user" WHERE "id"=$1 FOR UPDATE`, [userId]);
				const type = body.type ?? "CHECKING";
				const name = body.name?.trim() || null;
				if (type === "CREDIT_CARD" && !body.creditCard)
					throw new HttpException("Informe os dados do cartão de crédito", 400);
				if (type !== "CREDIT_CARD" && body.creditCard)
					throw new HttpException(
						"Dados de cartão exigem uma conta do tipo cartão de crédito",
						400,
					);
				if (type === "REWARDS" && !body.rewardsAccount)
					throw new HttpException("Informe os dados da conta de pontos ou cashback", 400);
				if (type !== "REWARDS" && body.rewardsAccount)
					throw new HttpException(
						"Dados de recompensas exigem uma conta do tipo pontos/cashback",
						400,
					);
				assertFinancialAccountYieldSettings({
					type,
					yieldFixedRate: body.yieldFixedRate,
					yieldPeriod: body.yieldPeriod,
					yieldReferencePercentage: body.yieldReferencePercentage,
					yieldReferenceType: body.yieldReferenceType,
					yieldTaxIds: body.yieldTaxIds,
					yieldTaxMode: body.yieldTaxMode,
					yieldTaxModes: body.yieldTaxModes,
					yieldTaxRate: body.yieldTaxRate,
				});
				if (body.creditCard) {
					if (body.creditCard.paymentAccountId)
						await assertPayerOwnership(body.creditCard.paymentAccountId, userId);
				}
				const effectiveCurrency = await defaultCurrency(userId, request.headers.get("x-currency"));
				// The institution catalogue and the user-institution link belong to whoever acts.
				const institution = body.institutionId
					? await visibleInstitution(actorId, body.institutionId)
					: await resolveFinancialInstitution(actorId, body.institutionName);
				const offeredTypes = (institution as { accountTypes?: string[] } | null)?.accountTypes ?? [];
				if (offeredTypes.length && !offeredTypes.includes(type))
					throw new HttpException("A instituição não oferece esse tipo de conta", 400);
				if (institution && userId === actorId) await ensureInstitutionLink(userId, institution.id);
				const institutionAlias = resolveInstitutionAlias(institution, body.institutionAlias);
				const [countryPreference] = await queryRaw<{ preferredCountry: string | null }>(
					'SELECT "preferredCountry" FROM "user" WHERE "id"=$1',
					[userId],
				);
				const operatingCountries =
					(institution as { operatingCountryCodes?: string[] } | null)?.operatingCountryCodes ?? [];
				const countryCode =
					body.countryCode ??
					(operatingCountries.length === 1
						? operatingCountries[0]
						: countryPreference?.preferredCountry);
				if (!countryCode || !supportedCountryCodes.includes(countryCode))
					throw new HttpException("Selecione o país da conta", 400);
				const currency = body.currency
					? await assertSupportedCurrency(body.currency)
					: (countryCurrency(countryCode, await supportedCurrencies()) ?? effectiveCurrency);
				await ensureAccountCoverage(currency, countryCode);
				if (body.rewardsAccount)
					assertRewardsAccountDetails(
						{
							...body.rewardsAccount,
							initialBalance: body.rewardsAccount.initialBalance ?? 0,
						},
						currency,
					);
				const creditRules = await institutionCardRules(userId, institution?.id);
				if (body.creditCard)
					Object.assign(body.creditCard, {
						cashbackAccountId: undefined,
						cashbackRate: undefined,
						cashbackRewards: undefined,
						cashbackYieldPeriod: undefined,
						cashbackYieldReferencePercentage: undefined,
						cashbackYieldReferenceRate: undefined,
						workingDueDate: creditRules.workingDueDate,
					});

				const existing = await queryFirst(
					db.sql.public.FinancialAccount.select("id")
						.where((fields, functions) =>
							functions.and(
								functions.eq(fields.userId, userId),
								name === null
									? functions.raw`${fields.name} IS NULL`.returns("pg/bool@1")
									: functions.eq(fields.name, name),
								functions.eq(fields.type, type),
								institution
									? functions.eq(fields.institutionId, institution.id)
									: functions.raw`${fields.institutionId} IS NULL`.returns("pg/bool@1"),
								institutionAlias === null
									? functions.raw`${fields.institutionAlias} IS NULL`.returns("pg/bool@1")
									: functions.eq(fields.institutionAlias, institutionAlias),
							),
						)
						.limit(1)
						.build(),
				);

				if (existing) {
					throw new HttpException("Já existe uma conta desse tipo com este nome", 409);
				}

				const account = await queryFirst(
					db.sql.public.FinancialAccount.insert([
						{
							accountNumber: (bankIdentity(body.accountNumber) ?? undefined) as never,
							branchCode: (bankIdentity(body.branchCode) ?? undefined) as never,
							institutionAlias: (institutionAlias ?? undefined) as never,
							institutionId: institution?.id,
							// Prisma 8 currently omits null from nullable varchar write types.
							name: name as never,
							type,
							userId,
							yieldCurrency: currency,
							yieldPeriod: body.yieldPeriod ?? undefined,
							...(body.yieldFixedRate !== undefined &&
								body.yieldFixedRate !== null && {
									yieldFixedRate: String(body.yieldFixedRate),
								}),
							...(body.yieldReferencePercentage !== undefined &&
								body.yieldReferencePercentage !== null && {
									yieldReferencePercentage: String(body.yieldReferencePercentage),
								}),
							...(body.yieldReferenceType !== undefined &&
								body.yieldReferenceType !== null && {
									yieldReferenceType: body.yieldReferenceType,
								}),
							...(body.yieldTaxIds !== undefined && { yieldTaxIds: body.yieldTaxIds ?? [] }),
							...(body.yieldTaxMode && { yieldTaxMode: body.yieldTaxMode }),
							...(body.yieldTaxModes !== undefined && {
								yieldTaxModes: body.yieldTaxModes as never,
							}),
							...(body.yieldTaxRate !== undefined &&
								body.yieldTaxRate !== null && { yieldTaxRate: String(body.yieldTaxRate) }),
						},
					])
						.returning(
							"id",
							"userId",
							"name",
							"type",
							"institutionId",
							"institutionAlias",
							"branchCode",
							"accountNumber",
							"yieldCurrency",
							"countryCode",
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
						)
						.build(),
				);
				if (!account) throw new HttpException("FinancialAccount not created", 500);
				if (type !== "CREDIT_CARD" && body.rewardsAccount?.kind !== "POINTS")
					await saveAccountHoldings(account.id, body.assets ?? []);
				Object.assign(account, { assets: await accountHoldings(userId, account.id) });
				await queryRaw(`UPDATE "FinancialAccount" SET "countryCode"=$2 WHERE "id"=$1`, [
					account.id,
					countryCode,
				]);
				Object.assign(account, { countryCode });
				Object.assign(account, await saveAccountDefaults(userId, account.id, body, true));
				if (type !== "CREDIT_CARD" && (body.yieldFixedRate || body.yieldReferenceType)) {
					await scheduleFinancialAccountYieldRate({
						effectiveDate: businessNow(),
						financialAccountId: account.id,
						yieldFixedRate: body.yieldFixedRate,
						yieldPeriod: body.yieldPeriod,
						yieldReferencePercentage: body.yieldReferencePercentage,
						yieldReferenceType: body.yieldReferenceType,
						yieldTaxIds: body.yieldTaxIds,
						yieldTaxMode: body.yieldTaxMode,
						yieldTaxModes: body.yieldTaxModes,
						yieldTaxRate: body.yieldTaxRate,
					});
				}

				// If it's a credit card, create the credit card details
				if (type === "CREDIT_CARD" && body.creditCard) {
					if (body.creditCard.restrictedStoreId)
						await assertOwnedStore(body.creditCard.restrictedStoreId, userId);
					const cashbackAccountId = await rewardAccountForRules(account.id, creditRules);
					const creditCard = await queryFirst(
						db.sql.public.CreditCard.insert([
							{
								cashbackAccountId: cashbackAccountId ?? undefined,
								currency,
								paymentAccountId: body.creditCard.paymentAccountId ?? undefined,
								paymentSuggestionsEnabled: body.creditCard.paymentSuggestionsEnabled ?? true,
								restrictedStoreId: body.creditCard.restrictedStoreId ?? undefined,
								...(body.creditCard.cashbackRate !== undefined && {
									cashbackRate: String(body.creditCard.cashbackRate),
								}),
								cashbackYieldPeriod: body.creditCard.cashbackYieldPeriod ?? undefined,
								...(body.creditCard.cashbackYieldReferencePercentage !== undefined &&
									body.creditCard.cashbackYieldReferencePercentage !== null && {
										cashbackYieldReferencePercentage: String(
											body.creditCard.cashbackYieldReferencePercentage,
										),
									}),
								...(body.creditCard.cashbackYieldReferenceRate !== undefined &&
									body.creditCard.cashbackYieldReferenceRate !== null && {
										cashbackYieldReferenceRate: String(
											body.creditCard.cashbackYieldReferenceRate,
										),
									}),
								creditLimit: String(body.creditCard.creditLimit),
								dueDay: body.creditCard.dueDay,
								excludeFromTotals: body.creditCard.excludeFromTotals ?? false,
								financialAccountId: account.id,
								...(body.creditCard.securityDeposit !== undefined && {
									securityDeposit: String(body.creditCard.securityDeposit),
								}),
								cardNetwork: body.creditCard.cardNetwork ?? undefined,
								lastFourDigits: body.creditCard.lastFourDigits ?? undefined,
								statementDay: body.creditCard.statementDay,
								workingDueDate: body.creditCard.workingDueDate ?? false,
							},
						])
							.returning(
								"paymentAccountId",
								"paymentSuggestionsEnabled",
								"cashbackAccountId",
								"cashbackRate",
								"cashbackYieldPeriod",
								"cashbackYieldReferencePercentage",
								"cashbackYieldReferenceRate",
								"id",
								"financialAccountId",
								"creditLimit",
								"securityDeposit",
								"excludeFromTotals",
								"calendarHistory",
								"statementDay",
								"dueDay",
								"workingDueDate",
								"cardNetwork",
								"lastFourDigits",
								"restrictedStoreId",
								"createdAt",
								"updatedAt",
							)
							.build(),
					);
					if (!creditCard) throw new HttpException("CreditCard not created", 500);

					return {
						...account,
						assets: await accountHoldings(userId, account.id),
						balance: null,
						creditCard: { ...creditCard, ...cardRuleValues(await accountCardRules(account.id)) },
						institution: withInstitutionAlias(institution, institutionAlias),
					};
				}
				if (type === "REWARDS" && body.rewardsAccount) {
					const rewardsAccount = await queryFirst(
						db.sql.public.RewardsAccount.insert([
							{
								...(body.rewardsAccount.conversionAmount !== undefined && {
									conversionAmount: String(body.rewardsAccount.conversionAmount),
								}),
								...(body.rewardsAccount.conversionPoints !== undefined && {
									conversionPoints: String(body.rewardsAccount.conversionPoints),
								}),
								assetCode: currency,
								financialAccountId: account.id,
								initialBalance: String(body.rewardsAccount.initialBalance ?? 0),
								kind: body.rewardsAccount.kind,
							},
						])
							.returning(
								"id",
								"financialAccountId",
								"kind",
								"initialBalance",
								"conversionPoints",
								"conversionAmount",
								"createdAt",
								"updatedAt",
							)
							.build(),
					);
					if (!rewardsAccount) throw new HttpException("RewardsAccount not created", 500);
					return {
						...account,
						assets: await accountHoldings(userId, account.id),
						balance:
							rewardsAccount.kind === "POINTS" ? Number(rewardsAccount.initialBalance) : null,
						institution: withInstitutionAlias(institution, institutionAlias),
						rewardsAccount,
					};
				}

				return {
					...account,
					assets: await accountHoldings(userId, account.id),
					balance: null,
					institution: withInstitutionAlias(institution, institutionAlias),
				};
			}),
		{
			body: t.Object({
				accountNumber: t.Optional(t.Nullable(t.String({ maxLength: 34 }))),
				assets: t.Optional(t.Array(HoldingDTO, { maxItems: 100 })),
				branchCode: t.Optional(t.Nullable(t.String({ maxLength: 20 }))),
				countryCode: t.Optional(t.String({ pattern: "^[A-Z]{2}$" })),
				creditCard: t.Optional(CreditCardCreate),
				currency: t.Optional(CurrencyDTO),
				institutionAlias: t.Optional(t.Nullable(t.String({ maxLength: 100 }))),
				institutionId: t.Optional(t.Nullable(Id)),
				institutionName: t.Optional(t.String({ maxLength: 100 })),
				isDefaultCard: t.Optional(t.Boolean()),
				isDefaultForStatements: t.Optional(t.Boolean()),
				isPrimary: t.Optional(t.Boolean()),
				name: t.Optional(t.Union([t.String({ maxLength: 70 }), t.Null()])),
				ownerId: t.Optional(t.String({ maxLength: 36 })),
				rewardsAccount: t.Optional(RewardsAccountCreate),
				type: t.Optional(FinancialAccountType),
				/** @deprecated Ignored: the server derives the primary currency from fiat holdings. */
				yieldCurrency: t.Optional(t.Nullable(CurrencyDTO)),
				yieldFixedRate: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
				yieldPeriod: t.Optional(t.Nullable(FinancialAccountYieldPeriod)),
				yieldReferencePercentage: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
				yieldReferenceType: t.Optional(t.Nullable(ReferenceRateType)),
				yieldTaxIds: t.Optional(
					t.Nullable(
						t.Array(t.String({ maxLength: 36, minLength: 1 }), {
							maxItems: 20,
							uniqueItems: true,
						}),
					),
				),
				yieldTaxMode: t.Optional(
					t.Nullable(t.Union([t.Literal("DAILY"), t.Literal("ON_REDEMPTION")])),
				),
				yieldTaxModes: t.Optional(
					t.Nullable(
						t.Record(
							t.String({ maxLength: 36 }),
							t.Union([t.Literal("DAILY"), t.Literal("ON_REDEMPTION")]),
						),
					),
				),
				yieldTaxRate: t.Optional(t.Nullable(t.Number({ maximum: 100, minimum: 0 }))),
			}),
			detail: { operationId: "postFinancialAccounts", tags: ["Accounts"] },
		},
	)
	.patch(
		"/:id",
		async ({ params, body, request }) =>
			withRawTransaction(async () => {
				const actorId = await requireUserId(request);
				const userId = await requireEditableOwner(
					"FinancialAccount",
					params.id,
					actorId,
					"Recurso não encontrado",
				);
				await queryRaw(`SELECT "id" FROM "user" WHERE "id"=$1 FOR UPDATE`, [userId]);
				const existing = await queryFirst(
					db.sql.public.FinancialAccount.select(
						"id",
						"institutionId",
						"institutionAlias",
						"branchCode",
						"accountNumber",
						"name",
						"type",
						"userId",
						"yieldCurrency",
						"countryCode",
						"yieldFixedRate",
						"yieldPeriod",
						"yieldReferencePercentage",
						"yieldReferenceType",
						"yieldTaxIds",
						"yieldTaxRate",
						"yieldTaxMode",
						"yieldTaxModes",
					)
						.where((fields, functions) => functions.eq(fields.id, params.id))
						.limit(1)
						.build(),
				);

				if (!existing) {
					throw new HttpException("FinancialAccount not found", 404);
				}
				if (body.currency) await assertSupportedCurrency(body.currency);
				if (body.countryCode && !supportedCountryCodes.includes(body.countryCode))
					throw new HttpException("País inválido", 400);
				if (body.countryCode || body.currency) {
					const [current] = await queryRaw<{ countryCode: string | null; createdAt: Date }>(
						`SELECT "createdAt","countryCode" FROM "FinancialAccount" WHERE "id"=$1`,
						[params.id],
					);
					if (body.currency ?? existing.yieldCurrency)
						await ensureAccountCoverage(
							(body.currency ?? existing.yieldCurrency)!,
							body.countryCode ?? current?.countryCode,
						);
					if (body.countryCode) {
						await queryRaw(`UPDATE "FinancialAccount" SET "countryCode"=$2 WHERE "id"=$1`, [
							params.id,
							body.countryCode,
						]);
						if (body.countryCode !== current?.countryCode)
							await enqueueAccountYieldRecalculation(
								params.id,
								new Date(current.createdAt),
								`account-country:${crypto.randomUUID()}`,
							);
					}
				}
				if (body.creditCard && existing.type !== "CREDIT_CARD")
					throw new HttpException(
						"Dados de cartão exigem uma conta do tipo cartão de crédito",
						400,
					);
				if (body.rewardsAccount && existing.type !== "REWARDS")
					throw new HttpException(
						"Dados de recompensas exigem uma conta do tipo pontos/cashback",
						400,
					);
				assertFinancialAccountYieldSettings({
					type: existing.type,
					yieldFixedRate:
						body.yieldFixedRate === undefined ? existing.yieldFixedRate : body.yieldFixedRate,
					yieldPeriod: body.yieldPeriod === undefined ? existing.yieldPeriod : body.yieldPeriod,
					yieldReferencePercentage:
						body.yieldReferencePercentage === undefined
							? existing.yieldReferencePercentage
							: body.yieldReferencePercentage,
					yieldReferenceType:
						body.yieldReferenceType === undefined
							? existing.yieldReferenceType
							: body.yieldReferenceType,
					yieldTaxIds: (body.yieldTaxIds === undefined
						? existing.yieldTaxIds
						: body.yieldTaxIds) as string[] | null,
					yieldTaxMode: body.yieldTaxMode === undefined ? existing.yieldTaxMode : body.yieldTaxMode,
					yieldTaxModes: (body.yieldTaxModes === undefined
						? existing.yieldTaxModes
						: body.yieldTaxModes) as Record<string, string> | null,
					yieldTaxRate: body.yieldTaxRate === undefined ? existing.yieldTaxRate : body.yieldTaxRate,
				});
				// The catalogue belongs to whoever acts; the account's current institution stays visible to its owner.
				const institution =
					body.institutionId !== undefined
						? body.institutionId
							? await visibleInstitution(actorId, body.institutionId)
							: null
						: body.institutionName === undefined
							? existing.institutionId
								? await visibleInstitution(userId, existing.institutionId)
								: null
							: await resolveFinancialInstitution(actorId, body.institutionName);
				if (institution && userId === actorId) await ensureInstitutionLink(userId, institution.id);
				const institutionChanged =
					body.institutionName !== undefined || body.institutionId !== undefined;
				const institutionAlias = resolveInstitutionAlias(
					institution,
					body.institutionAlias !== undefined
						? body.institutionAlias
						: institutionChanged
							? null
							: (existing as { institutionAlias?: string | null }).institutionAlias,
				);
				const name = body.name === undefined ? existing.name : body.name?.trim() || null;
				if (body.name !== undefined || institutionChanged || body.institutionAlias !== undefined) {
					const duplicate = await queryFirst(
						db.sql.public.FinancialAccount.select("id")
							.where((fields, functions) =>
								functions.and(
									functions.eq(fields.userId, existing.userId),
									name === null
										? functions.raw`${fields.name} IS NULL`.returns("pg/bool@1")
										: functions.eq(fields.name, name),
									functions.eq(
										fields.type,
										existing.type as typeof FinancialAccountType.static,
									),
									institution
										? functions.eq(fields.institutionId, institution.id)
										: functions.raw`${fields.institutionId} IS NULL`.returns("pg/bool@1"),
									institutionAlias === null
										? functions.raw`${fields.institutionAlias} IS NULL`.returns(
												"pg/bool@1",
											)
										: functions.eq(fields.institutionAlias, institutionAlias),
									functions.raw`${fields.id} <> ${params.id}`.returns("pg/bool@1"),
								),
							)
							.limit(1)
							.build(),
					);
					if (duplicate)
						throw new HttpException("Já existe uma conta desse tipo com este nome", 409);
				}

				if (body.currency && existing.type === "CREDIT_CARD")
					await queryRaw(`UPDATE "CreditCard" SET "currency"=$2 WHERE "financialAccountId"=$1`, [
						params.id,
						body.currency.toUpperCase(),
					]);
				const account = await queryFirst(
					db.sql.public.FinancialAccount.update({
						...(body.currency !== undefined && {
							yieldCurrency: body.currency.toUpperCase() as never,
						}),
						...(institutionChanged && {
							institutionId: (institution?.id ?? null) as never,
						}),
						...((institutionChanged || body.institutionAlias !== undefined) && {
							institutionAlias: institutionAlias as never,
						}),
						...(body.branchCode !== undefined && {
							branchCode: bankIdentity(body.branchCode) as never,
						}),
						...(body.accountNumber !== undefined && {
							accountNumber: bankIdentity(body.accountNumber) as never,
						}),
						// Prisma 8 currently omits null from nullable varchar write types.
						...(body.name !== undefined && { name: name as never }),
						...(body.isHidden !== undefined && { isHidden: body.isHidden }),
						...(body.yieldPeriod !== undefined && { yieldPeriod: body.yieldPeriod }),
						...(body.yieldFixedRate !== undefined && {
							yieldFixedRate: nullableNumeric<7, 4>(body.yieldFixedRate),
						}),
						...(body.yieldReferencePercentage !== undefined && {
							yieldReferencePercentage: nullableNumeric<7, 4>(body.yieldReferencePercentage),
						}),
						...(body.yieldReferenceType !== undefined && {
							yieldReferenceType: body.yieldReferenceType,
						}),
						...(body.yieldTaxIds !== undefined && { yieldTaxIds: body.yieldTaxIds ?? [] }),
						...(body.yieldTaxMode && { yieldTaxMode: body.yieldTaxMode }),
						...(body.yieldTaxModes !== undefined && {
							yieldTaxModes: body.yieldTaxModes as never,
						}),
						...(body.yieldTaxRate !== undefined && {
							yieldTaxRate: nullableNumeric<5, 2>(body.yieldTaxRate),
						}),
						updatedAt: new Date(),
					})
						.where((fields, functions) => functions.eq(fields.id, params.id))
						.returning(
							"id",
							"userId",
							"isHidden",
							"isPrimary",
							"isDefaultCard",
							"isDefaultForStatements",
							"name",
							"type",
							"institutionId",
							"institutionAlias",
							"branchCode",
							"accountNumber",
							"yieldCurrency",
							"countryCode",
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
						)
						.build(),
				);
				if (!account) throw new HttpException("FinancialAccount not found", 404);
				if (body.assets) await saveAccountHoldings(account.id, body.assets);
				Object.assign(account, { assets: await accountHoldings(userId, account.id) });
				Object.assign(account, await saveAccountDefaults(userId, account.id, body));
				const yieldChanged =
					body.yieldPeriod !== undefined ||
					body.yieldFixedRate !== undefined ||
					body.yieldReferencePercentage !== undefined ||
					body.yieldReferenceType !== undefined ||
					body.yieldTaxIds !== undefined ||
					body.yieldTaxMode !== undefined ||
					body.yieldTaxModes !== undefined ||
					body.yieldTaxRate !== undefined;
				if (yieldChanged) {
					await scheduleFinancialAccountYieldRate({
						effectiveDate: body.recalculateCurrentDay ? businessNow() : tomorrow(),
						financialAccountId: account.id,
						yieldFixedRate:
							body.yieldFixedRate === undefined ? existing.yieldFixedRate : body.yieldFixedRate,
						yieldPeriod: (body.yieldPeriod === undefined
							? existing.yieldPeriod
							: body.yieldPeriod) as null | YieldPeriod,
						yieldReferencePercentage:
							body.yieldReferencePercentage === undefined
								? existing.yieldReferencePercentage
								: body.yieldReferencePercentage,
						yieldReferenceType:
							body.yieldReferenceType === undefined
								? (existing.yieldReferenceType as "CDI" | "SELIC" | "IPCA" | "TR" | null)
								: body.yieldReferenceType,
						yieldTaxIds: (body.yieldTaxIds === undefined
							? existing.yieldTaxIds
							: body.yieldTaxIds) as string[] | null,
						yieldTaxMode:
							body.yieldTaxMode === undefined ? existing.yieldTaxMode : body.yieldTaxMode,
						yieldTaxModes: (body.yieldTaxModes === undefined
							? existing.yieldTaxModes
							: body.yieldTaxModes) as Record<string, string> | null,
						yieldTaxRate:
							body.yieldTaxRate === undefined ? existing.yieldTaxRate : body.yieldTaxRate,
					});
					if (body.recalculateCurrentDay)
						await executeStatement(
							db.sql.public.FinancialAccountYield.delete()
								.where((fields, functions) =>
									functions.and(
										functions.eq(fields.financialAccountId, account.id),
										functions.eq(fields.date, format(businessNow(), "yyyy-MM-dd")),
										functions.eq(fields.kind, "AUTOMATIC"),
									),
								)
								.build(),
						);
				}

				// Update credit card if provided
				if (body.creditCard && existing.type === "CREDIT_CARD") {
					if (body.creditCard.paymentAccountId)
						await assertPayerOwnership(body.creditCard.paymentAccountId, userId);
					const existingCreditCard = await queryFirst(
						db.sql.public.CreditCard.select(
							"currency",
							"paymentAccountId",
							"paymentSuggestionsEnabled",
							"cashbackAccountId",
							"cashbackRate",
							"cashbackYieldPeriod",
							"cashbackYieldReferencePercentage",
							"cashbackYieldReferenceRate",
							"calendarHistory",
							"statementDay",
							"dueDay",
							"workingDueDate",
							"cardNetwork",
							"lastFourDigits",
							"restrictedStoreId",
						)
							.where((fields, functions) => functions.eq(fields.financialAccountId, params.id))
							.limit(1)
							.build(),
					);
					if (!existingCreditCard) throw new HttpException("CreditCard not found", 404);
					const calendarChanged =
						(body.creditCard.statementDay !== undefined &&
							body.creditCard.statementDay !== existingCreditCard.statementDay) ||
						(body.creditCard.dueDay !== undefined &&
							body.creditCard.dueDay !== existingCreditCard.dueDay);
					if (calendarChanged && !body.creditCard.calendarTransition)
						throw new HttpException("Informe a vigência e as datas da transição", 400);
					if (
						body.creditCard.calendarTransition &&
						(body.creditCard.calendarTransition.statementDay !==
							(body.creditCard.statementDay ?? existingCreditCard.statementDay) ||
							body.creditCard.calendarTransition.dueDay !==
								(body.creditCard.dueDay ?? existingCreditCard.dueDay))
					)
						throw new HttpException("Calendário da transição difere dos dias informados", 400);

					const nextCashback = {
						cashbackAccountId:
							body.creditCard.cashbackAccountId === undefined
								? existingCreditCard.cashbackAccountId
								: body.creditCard.cashbackAccountId,
						cashbackRate:
							body.creditCard.cashbackRate === undefined
								? existingCreditCard.cashbackRate
								: body.creditCard.cashbackRate,
						cashbackYieldPeriod:
							body.creditCard.cashbackYieldPeriod === undefined
								? existingCreditCard.cashbackYieldPeriod
								: body.creditCard.cashbackYieldPeriod,
						cashbackYieldReferencePercentage:
							body.creditCard.cashbackYieldReferencePercentage === undefined
								? existingCreditCard.cashbackYieldReferencePercentage
								: body.creditCard.cashbackYieldReferencePercentage,
						cashbackYieldReferenceRate:
							body.creditCard.cashbackYieldReferenceRate === undefined
								? existingCreditCard.cashbackYieldReferenceRate
								: body.creditCard.cashbackYieldReferenceRate,
					};
					assertCashbackSettings(nextCashback);
					if (body.creditCard.restrictedStoreId)
						await assertOwnedStore(body.creditCard.restrictedStoreId, userId);
					if (nextCashback.cashbackAccountId)
						await assertRewardsAccountOwnership(nextCashback.cashbackAccountId, userId);
					const creditCard = await queryFirst(
						db.sql.public.CreditCard.update({
							...(body.creditCard.paymentAccountId !== undefined && {
								paymentAccountId: body.creditCard.paymentAccountId as never,
							}),
							...(body.creditCard.paymentSuggestionsEnabled !== undefined && {
								paymentSuggestionsEnabled: body.creditCard.paymentSuggestionsEnabled,
							}),
							...(body.creditCard.restrictedStoreId !== undefined && {
								restrictedStoreId: body.creditCard.restrictedStoreId,
							}),
							...(body.creditCard.cashbackAccountId !== undefined && {
								cashbackAccountId: body.creditCard.cashbackAccountId,
							}),
							...(body.creditCard.cashbackRate !== undefined && {
								cashbackRate: nullableNumeric<5, 2>(body.creditCard.cashbackRate),
							}),
							...(body.creditCard.cashbackYieldPeriod !== undefined && {
								cashbackYieldPeriod: body.creditCard.cashbackYieldPeriod,
							}),
							...(body.creditCard.cashbackYieldReferenceRate !== undefined && {
								cashbackYieldReferenceRate: nullableNumeric<7, 4>(
									body.creditCard.cashbackYieldReferenceRate,
								),
							}),
							...(body.creditCard.cashbackYieldReferencePercentage !== undefined && {
								cashbackYieldReferencePercentage: nullableNumeric<7, 4>(
									body.creditCard.cashbackYieldReferencePercentage,
								),
							}),
							...(body.creditCard.creditLimit !== undefined && {
								creditLimit: String(body.creditCard.creditLimit),
							}),
							...(body.creditCard.statementDay !== undefined && {
								statementDay: body.creditCard.statementDay,
							}),
							...(body.creditCard.dueDay !== undefined && {
								dueDay: body.creditCard.dueDay,
							}),
							...(body.creditCard.excludeFromTotals !== undefined && {
								excludeFromTotals: body.creditCard.excludeFromTotals,
							}),
							...(body.creditCard.workingDueDate !== undefined && {
								workingDueDate: body.creditCard.workingDueDate,
							}),
							...(body.creditCard.cardNetwork !== undefined && {
								cardNetwork: body.creditCard.cardNetwork,
							}),
							...(body.creditCard.lastFourDigits !== undefined && {
								lastFourDigits: body.creditCard.lastFourDigits,
							}),
							...(body.creditCard.securityDeposit !== undefined && {
								securityDeposit: String(body.creditCard.securityDeposit),
							}),
							updatedAt: new Date(),
						})
							.where((fields, functions) => functions.eq(fields.financialAccountId, params.id))
							.returning(
								"paymentAccountId",
								"paymentSuggestionsEnabled",
								"cashbackAccountId",
								"cashbackRate",
								"cashbackYieldPeriod",
								"cashbackYieldReferencePercentage",
								"cashbackYieldReferenceRate",
								"id",
								"financialAccountId",
								"creditLimit",
								"securityDeposit",
								"excludeFromTotals",
								"calendarHistory",
								"statementDay",
								"dueDay",
								"workingDueDate",
								"cardNetwork",
								"lastFourDigits",
								"restrictedStoreId",
								"createdAt",
								"updatedAt",
							)
							.build(),
					);
					if (!creditCard) throw new HttpException("CreditCard not found", 404);
					if (
						creditCard.dueDay !== existingCreditCard.dueDay ||
						creditCard.statementDay !== existingCreditCard.statementDay ||
						creditCard.workingDueDate !== existingCreditCard.workingDueDate
					)
						await recalculateCreditCardDueDates(
							userId,
							creditCard.id,
							existingCreditCard,
							body.creditCard.calendarTransition,
						);
					if (body.creditCard.calendarTransition) {
						const [saved] = await queryRaw<{
							calendarHistory: import("@zaimu/finance/credit-card").CardCalendarPeriod[] | null;
						}>(`SELECT "calendarHistory" FROM "CreditCard" WHERE id=$1`, [creditCard.id]);
						creditCard.calendarHistory = saved?.calendarHistory ?? null;
					}

					return {
						...account,
						assets: await accountHoldings(userId, account.id),
						balance: null,
						creditCard: { ...creditCard, ...cardRuleValues(await accountCardRules(account.id)) },
						institution: withInstitutionAlias(institution, institutionAlias),
					};
				}
				if (body.rewardsAccount && existing.type === "REWARDS") {
					const existingRewardsAccount = await queryFirst(
						db.sql.public.RewardsAccount.select(
							"conversionAmount",
							"conversionPoints",
							"initialBalance",
							"kind",
						)
							.where((fields, functions) => functions.eq(fields.financialAccountId, params.id))
							.limit(1)
							.build(),
					);
					if (!existingRewardsAccount) throw new HttpException("RewardsAccount not found", 404);
					const nextRewardsAccount = {
						conversionAmount:
							body.rewardsAccount.conversionAmount === undefined
								? existingRewardsAccount.conversionAmount
								: body.rewardsAccount.conversionAmount,
						conversionPoints:
							body.rewardsAccount.conversionPoints === undefined
								? existingRewardsAccount.conversionPoints
								: body.rewardsAccount.conversionPoints,
						initialBalance:
							body.rewardsAccount.initialBalance ?? existingRewardsAccount.initialBalance,
						kind: body.rewardsAccount.kind ?? existingRewardsAccount.kind,
					};
					assertRewardsAccountDetails(
						nextRewardsAccount,
						body.currency?.toUpperCase() ?? existing.yieldCurrency ?? "BRL",
					);
					const rewardsAccount = await queryFirst(
						db.sql.public.RewardsAccount.update({
							...(body.rewardsAccount.conversionAmount !== undefined && {
								conversionAmount: nullableNumeric<12, 2>(
									body.rewardsAccount.conversionAmount,
								),
							}),
							...(body.rewardsAccount.conversionPoints !== undefined && {
								conversionPoints: nullableNumeric<18, 4>(
									body.rewardsAccount.conversionPoints,
								),
							}),
							...(body.rewardsAccount.initialBalance !== undefined && {
								initialBalance: String(body.rewardsAccount.initialBalance),
							}),
							...(body.rewardsAccount.kind !== undefined && { kind: body.rewardsAccount.kind }),
							updatedAt: new Date(),
						})
							.where((fields, functions) => functions.eq(fields.financialAccountId, params.id))
							.returning(
								"id",
								"financialAccountId",
								"kind",
								"initialBalance",
								"conversionPoints",
								"conversionAmount",
								"createdAt",
								"updatedAt",
							)
							.build(),
					);
					if (!rewardsAccount) throw new HttpException("RewardsAccount not found", 404);
					return {
						...account,
						assets: await accountHoldings(userId, account.id),
						balance:
							rewardsAccount?.kind === "POINTS"
								? ((await getFinancialAccountBalances([account.id])).get(account.id) ?? 0)
								: null,
						institution: withInstitutionAlias(institution, institutionAlias),
						rewardsAccount,
					};
				}

				return {
					...account,
					assets: await accountHoldings(userId, account.id),
					balance: null,
					institution: withInstitutionAlias(institution, institutionAlias),
				};
			}),
		{
			body: t.Object({
				accountNumber: t.Optional(t.Nullable(t.String({ maxLength: 34 }))),
				assets: t.Optional(t.Array(HoldingDTO, { maxItems: 100 })),
				branchCode: t.Optional(t.Nullable(t.String({ maxLength: 20 }))),
				countryCode: t.Optional(t.String({ pattern: "^[A-Z]{2}$" })),
				creditCard: t.Optional(
					t.Object({
						...cardIdentityInput,
						calendarTransition: t.Optional(CardCalendarPeriodDTO),
						cashbackAccountId: t.Optional(t.Nullable(t.String({ maxLength: 36, minLength: 1 }))),
						cashbackRate: t.Optional(t.Nullable(t.Number({ minimum: 0 }))),
						cashbackYieldPeriod: t.Optional(t.Nullable(CashbackYieldPeriod)),
						cashbackYieldReferencePercentage: t.Optional(
							t.Nullable(t.Number({ exclusiveMinimum: 0 })),
						),
						cashbackYieldReferenceRate: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
						creditLimit: t.Optional(t.Number({ minimum: 0 })),
						dueDay: t.Optional(t.Number({ maximum: 31, minimum: 1 })),
						excludeFromTotals: t.Optional(t.Boolean()),
						paymentAccountId: t.Optional(t.Nullable(Id)),
						paymentSuggestionsEnabled: t.Optional(t.Boolean()),
						restrictedStoreId: t.Optional(t.Nullable(Id)),
						securityDeposit: t.Optional(t.Number({ minimum: 0 })),
						statementDay: t.Optional(t.Number({ maximum: 31, minimum: 1 })),
						workingDueDate: t.Optional(t.Boolean()),
					}),
				),
				currency: t.Optional(CurrencyDTO),
				institutionAlias: t.Optional(t.Nullable(t.String({ maxLength: 100 }))),
				institutionId: t.Optional(t.Nullable(Id)),
				institutionName: t.Optional(t.String({ maxLength: 100 })),
				isDefaultCard: t.Optional(t.Boolean()),
				isDefaultForStatements: t.Optional(t.Boolean()),
				isHidden: t.Optional(t.Boolean()),
				isPrimary: t.Optional(t.Boolean()),
				name: t.Optional(t.Union([t.String({ maxLength: 70 }), t.Null()])),
				recalculateCurrentDay: t.Optional(t.Boolean()),
				rewardsAccount: t.Optional(
					t.Object({
						conversionAmount: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
						conversionPoints: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
						initialBalance: t.Optional(
							t.Union([
								t.String({ pattern: "^[0-9]{1,20}([.][0-9]{1,18})?$" }),
								t.Number({ minimum: 0 }),
							]),
						),
						kind: t.Optional(RewardsAccountKind),
					}),
				),
				/** @deprecated Ignored: the server derives the primary currency from fiat holdings. */
				yieldCurrency: t.Optional(t.Nullable(CurrencyDTO)),
				yieldFixedRate: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
				yieldPeriod: t.Optional(t.Nullable(FinancialAccountYieldPeriod)),
				yieldReferencePercentage: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
				yieldReferenceType: t.Optional(t.Nullable(ReferenceRateType)),
				yieldTaxIds: t.Optional(
					t.Nullable(
						t.Array(t.String({ maxLength: 36, minLength: 1 }), {
							maxItems: 20,
							uniqueItems: true,
						}),
					),
				),
				yieldTaxMode: t.Optional(
					t.Nullable(t.Union([t.Literal("DAILY"), t.Literal("ON_REDEMPTION")])),
				),
				yieldTaxModes: t.Optional(
					t.Nullable(
						t.Record(
							t.String({ maxLength: 36 }),
							t.Union([t.Literal("DAILY"), t.Literal("ON_REDEMPTION")]),
						),
					),
				),
				yieldTaxRate: t.Optional(t.Nullable(t.Number({ maximum: 100, minimum: 0 }))),
			}),
			detail: { operationId: "patchFinancialAccountsById", tags: ["Accounts"] },
			params: t.Object({
				id: Id,
			}),
		},
	)
	.delete(
		"/:id",
		async ({ params, request }) => {
			await requireEditableOwner("FinancialAccount", params.id, await requireUserId(request));
			const existing = await queryFirst(
				db.sql.public.FinancialAccount.select("id")
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.limit(1)
					.build(),
			);

			if (!existing) {
				throw new HttpException("FinancialAccount not found", 404);
			}

			await executeStatement(
				db.sql.public.FinancialAccount.delete()
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.build(),
			);
			return { success: true };
		},
		{
			detail: { operationId: "deleteFinancialAccountsById", tags: ["Accounts"] },
			params: t.Object({
				id: Id,
			}),
		},
	);
