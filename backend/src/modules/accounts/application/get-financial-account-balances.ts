import { businessNow } from "@zaimu/finance/time-zone";
import { differenceInMonths, differenceInYears } from "date-fns";
import { getInstitutionProfileContext } from "~/modules/accounts/application/get-institution-profile-context";
import {
	calculateFinancialAccountYieldBalances,
	type YieldPeriod,
} from "~/modules/accounts/domain/calculate-financial-account-yields";
import { loadCountryHolidayRows } from "~/modules/yield-calendar/catalog";
import { ensureAccountCoverage } from "~/modules/yield-calendar/ensure-coverage";
import { db, queryRaw, queryRawDecimal, queryRows } from "~/shared/infra/sql";
import { businessDateSql } from "~/shared/infra/sql/business-date";
import { resolveAccountAsset } from "./account-assets";
import { cashbackReversalsSql } from "./cashback-reversals-sql";
import { getFinancialInstitutionYieldPolicies } from "./get-financial-institution-yield-policies";
import { monetaryBalancesSqlFor } from "./monetary-balances-sql";
import { yieldMovementsSql } from "./yield-movements-sql";

export function calculateCashbackValue(
	amount: number,
	awardedAt: Date,
	yieldReferenceRate?: null | number,
	yieldReferencePercentage?: null | number,
	yieldPeriod?: null | string,
	today = businessNow(),
) {
	if (!yieldReferenceRate || !yieldReferencePercentage || !yieldPeriod) return amount;
	const periods = Math.max(
		0,
		yieldPeriod === "MONTHLY"
			? differenceInMonths(today, awardedAt)
			: differenceInYears(today, awardedAt),
	);
	const rate = (yieldReferenceRate * yieldReferencePercentage) / 100;
	return amount * (1 + rate / 100) ** periods;
}

/**
 * The yield calculator handles one currency per account. `currencies` picks the fiat holding to replay
 * for each account (default: the account's primary `yieldCurrency`); callers run it once per fiat holding.
 */
export async function loadFinancialAccountBalanceInput(
	accountIds: string[],
	currencies: ReadonlyMap<string, string> = new Map(),
) {
	const balances = new Map(accountIds.map(accountId => [accountId, 0]));
	if (accountIds.length === 0) return { balances, input: null } as const;
	const accounts = await queryRows(
		db.sql.public.FinancialAccount.select(
			"yieldCurrency",
			"countryCode",
			"id",
			"institutionId",
			"legacyInstitutionId",
			"userId",
			"type",
			"createdAt",
			"yieldFixedRate",
			"yieldReferenceType",
			"yieldReferencePercentage",
			"yieldPeriod",
			"yieldTaxIds",
			"yieldTaxRate",
			"yieldTaxMode",
			"yieldTaxModes",
		)
			.where((fields, functions) => functions.in(fields.id, accountIds))
			.build(),
	);
	const profileContext = await getInstitutionProfileContext(accountIds);
	const institutionYieldPolicies = await getFinancialInstitutionYieldPolicies([
		...new Set(accounts.flatMap(account => (account.institutionId ? [account.institutionId] : []))),
	]);
	const transactions = await queryRaw<{
		id: string;
		amount: number;
		date: Date;
		destinationAmount: null;
		destinationFinancialAccountId: string | null;
		originFinancialAccountId: string | null;
		assetCode: string;
	}>(yieldMovementsSql, [accountIds]);
	const currencyOf = new Map(
		accounts.map(account => [account.id, currencies.get(account.id) ?? account.yieldCurrency]),
	);
	const loanPayments = (
		await queryRaw<{
			amount: number;
			assetCode: string;
			date: Date;
			originFinancialAccountId: string;
		}>(
			`
 SELECT COALESCE(payment."accountAmount",payment."totalPaid") AS amount,payment."paidDate" AS date,payment."financialAccountId" AS "originFinancialAccountId",COALESCE(payment."accountCurrency",payment."currency") AS "assetCode"
 FROM "LoanPayment" payment
 WHERE payment."financialAccountId"=ANY($1::text[]) AND payment."paidDate" IS NOT NULL AND payment."transactionId" IS NULL`,
			[accountIds],
		)
	).filter(payment => payment.assetCode === currencyOf.get(payment.originFinancialAccountId));
	const currencyTransactions = transactions.filter(
		transaction =>
			transaction.assetCode ===
			currencyOf.get(
				(transaction.originFinancialAccountId ?? transaction.destinationFinancialAccountId)!,
			),
	);
	const rewardsAccounts = await queryRows(
		db.sql.public.RewardsAccount.select("financialAccountId", "initialBalance")
			.where((fields, functions) => functions.in(fields.financialAccountId, accountIds))
			.build(),
	);
	const yieldRateHistories = await queryRows(
		db.sql.public.FinancialAccountYieldRateHistory.select(
			"financialAccountId",
			"effectiveDate",
			"yieldFixedRate",
			"yieldReferenceType",
			"yieldReferencePercentage",
			"yieldPeriod",
			"yieldTaxIds",
			"yieldTaxRate",
			"yieldTaxMode",
			"yieldTaxModes",
		)
			.where((fields, functions) => functions.in(fields.financialAccountId, accountIds))
			.build(),
	);
	const allYields = await queryRaw<{
		amount: number | null;
		assetCode: string;
		date: Date;
		financialAccountId: string;
		isExcluded: boolean;
		kind: string;
		origin: string;
	}>(
		`SELECT entry."amount",entry."assetCode",entry."date",entry."financialAccountId",entry."isExcluded",entry."kind",entry."origin"
 FROM "FinancialAccountYield" entry
 JOIN "Asset" asset ON asset."code"=entry."assetCode" AND asset."kind"='FIAT'
 WHERE entry."financialAccountId"=ANY($1::text[])`,
		[accountIds],
	);
	const yields = allYields.filter(entry => entry.assetCode === currencyOf.get(entry.financialAccountId));
	const allAdjustments = await queryRaw<{
		assetCode: string;
		balance: number;
		date: Date;
		financialAccountId: string;
	}>(
		`
 SELECT adjustment."assetCode",adjustment."balance",adjustment."date",adjustment."financialAccountId" FROM "BalanceAdjustment" adjustment
 JOIN "Asset" asset ON asset."code"=adjustment."assetCode" AND asset."kind"='FIAT'
 WHERE adjustment."financialAccountId"=ANY($1::text[])`,
		[accountIds],
	);
	const adjustments = allAdjustments.filter(
		adjustment => adjustment.assetCode === currencyOf.get(adjustment.financialAccountId),
	);
	const yieldRateHistoriesByAccountId = new Map<string, typeof yieldRateHistories>();
	for (const history of yieldRateHistories) {
		const accountHistories = yieldRateHistoriesByAccountId.get(history.financialAccountId) ?? [];
		accountHistories.push(history);
		yieldRateHistoriesByAccountId.set(history.financialAccountId, accountHistories);
	}
	const rewardsAccountIds = rewardsAccounts.map(account => account.financialAccountId);
	const cashbackPurchases = rewardsAccountIds.length
		? await queryRaw<{
				cashbackAccountId: string;
				cashbackAmount: number;
				cashbackYieldPeriod: string | null;
				cashbackYieldReferenceRate: number | null;
				cashbackYieldReferencePercentage: number | null;
				purchaseDate: Date;
			}>(
				`
 WITH refunds AS (
  SELECT r.*, sum(r."amount") OVER (PARTITION BY r."purchaseId" ORDER BY r."creditDate",r."createdAt",r."id") AS cumulative
  FROM "CreditRefundRecord" r WHERE r."deletedAt" IS NULL
 )
 SELECT p."cashbackAccountId",p."cashbackAmount",p."cashbackYieldPeriod",p."cashbackYieldReferenceRate",p."cashbackYieldReferencePercentage",p."purchaseDate" FROM "CreditPurchaseRecord" p WHERE p."cashbackAccountId"=ANY($1) AND p."purchaseDate"<=${businessDateSql}
 UNION ALL SELECT l."cashbackAccountId",l."cashbackAmount",l."cashbackYieldPeriod",l."cashbackYieldReferenceRate",l."cashbackYieldReferencePercentage",l."startDate" FROM "Loan" l WHERE l."cashbackAccountId"=ANY($1) AND l."cashbackAmount">0 AND l."startDate"<=${businessDateSql}
 UNION ALL SELECT p."cashbackAccountId",r.amount,p."cashbackYieldPeriod",p."cashbackYieldReferenceRate",p."cashbackYieldReferencePercentage",r."date"
 FROM (${cashbackReversalsSql}) r JOIN "CreditPurchaseRecord" p ON p."id"=r."purchaseId"
 WHERE p."cashbackAccountId"=ANY($1) AND r."date"<=${businessDateSql}
 UNION ALL SELECT "financialAccountId","amount","yieldPeriod"::"CashbackYieldPeriod","yieldReferenceRate","yieldReferencePercentage","date" FROM "DetachedRewardCredit" WHERE "financialAccountId"=ANY($1) AND "date"<=${businessDateSql}`,
				[rewardsAccountIds],
			)
		: [];
	const startYear = Math.min(
		businessNow().getFullYear(),
		...accounts.map(account => account.createdAt.getFullYear()),
		...currencyTransactions.map(transaction => new Date(transaction.date).getFullYear()),
	);
	const years = Array.from(
		{ length: businessNow().getFullYear() - startYear + 1 },
		(_, index) => startYear + index,
	);
	const scopes = [
		...new Map(
			accounts
				.filter(account => currencyOf.get(account.id))
				.map(account => [`${currencyOf.get(account.id)}:${account.countryCode}`, account]),
		).values(),
	];
	await Promise.all(
		scopes.map(account => ensureAccountCoverage(currencyOf.get(account.id)!, account.countryCode, years)),
	);
	const coverage = await queryRaw<{ countryCode: string; year: number }>(
		`SELECT "countryCode","year" FROM "YieldCalendarCoverage" WHERE "status"='COMPLETE'`,
	);
	const coveredCalendarYears = new Map(
		[...Map.groupBy(coverage, row => row.countryCode)].map(([code, rows]) => [
			code,
			new Set(rows.map(row => row.year)),
		]),
	);
	const holidays = await loadCountryHolidayRows();
	const holidaysByCountry = new Map(
		[...Map.groupBy(holidays, holiday => holiday.countryCode)].map(([country, rows]) => [
			country,
			rows.map(row => row.date),
		]),
	);

	return {
		balances,
		input: {
			accounts: accounts.map(account => ({
				...account,
				currency: currencyOf.get(account.id) ?? "BRL", // Points-only compatibility; automatic scheduling excludes accounts without fiat holdings.
				...profileContext.get(account.id),
				institutionYieldPolicies: account.institutionId
					? (institutionYieldPolicies.get(account.institutionId) ?? [])
					: [],
				yieldPeriod: account.yieldPeriod as null | YieldPeriod,
				yieldRateHistories: (yieldRateHistoriesByAccountId.get(account.id) ?? []).map(history => ({
					...history,
					effectiveDate: new Date(history.effectiveDate),
					yieldPeriod: history.yieldPeriod as null | YieldPeriod,
					yieldReferenceType: history.yieldReferenceType as "CDI" | "SELIC" | "IPCA" | "TR" | null,
				})),
				yieldReferenceType: account.yieldReferenceType as "CDI" | "SELIC" | "IPCA" | "TR" | null,
			})),
			adjustments: adjustments.map(adjustment => ({
				...adjustment,
				balance: Number(adjustment.balance),
				date: new Date(adjustment.date),
			})),
			cashbackCredits: cashbackPurchases.map(purchase => ({
				...purchase,
				cashbackAmount: Number(purchase.cashbackAmount ?? 0),
				cashbackYieldPeriod: purchase.cashbackYieldPeriod as null | YieldPeriod,
				cashbackYieldReferencePercentage: purchase.cashbackYieldReferencePercentage,
				cashbackYieldReferenceRate: purchase.cashbackYieldReferenceRate,
			})),
			coveredCalendarYears,
			holidays: [],
			holidaysByCountry,
			initialRewardsBalances: new Map(
				rewardsAccounts.map(account => [account.financialAccountId, Number(account.initialBalance)]),
			),
			transactions: [
				...currencyTransactions,
				...loanPayments.map(payment => ({
					...payment,
					destinationAmount: null,
					destinationFinancialAccountId: null,
				})),
			].map(transaction => ({
				...transaction,
				amount: Number(transaction.amount),
				date: new Date(transaction.date),
				destinationAmount:
					transaction.destinationAmount == null ? null : Number(transaction.destinationAmount),
			})),
			yields: yields.map(yieldEntry => ({
				...yieldEntry,
				amount: yieldEntry.amount === null ? null : Number(yieldEntry.amount),
				date: new Date(yieldEntry.date),
				kind: yieldEntry.kind as "AUTOMATIC" | "MANUAL",
				origin: yieldEntry.origin as "SYSTEM" | "USER",
			})),
		},
	} as const;
}

/**
 * Fiat asset code of each account that holds exactly one fiat asset (what `resolveAccountAsset` with
 * `fiatOnly` and the account's owner returns). One query for all accounts instead of one per account;
 * accounts with none or several fiat assets (e.g. crypto wallets) are left out, as before.
 */
export async function selectFiatAssetCodes(accounts: ReadonlyArray<{ id: string; userId: string }>) {
	const selected = new Map<string, string>();
	if (!accounts.length) return selected;
	const owners = new Map(accounts.map(account => [account.id, account.userId]));
	const holdings = await queryRaw<{ assetCode: string; financialAccountId: string; userId: string }>(
		`SELECT holding."financialAccountId",holding."assetCode",account."userId" FROM (
  SELECT "financialAccountId","assetCode" FROM "FinancialAccountAsset"
  UNION ALL SELECT "financialAccountId","assetCode" FROM "CryptoAccountHolding"
 ) holding
 JOIN "Asset" asset ON asset."code"=holding."assetCode" AND asset."kind"='FIAT'
 JOIN "FinancialAccount" account ON account."id"=holding."financialAccountId"
 WHERE holding."financialAccountId"=ANY($1::text[])`,
		[[...owners.keys()]],
	);
	const byAccount = new Map<string, string[]>();
	for (const holding of holdings) {
		if (holding.userId !== owners.get(holding.financialAccountId)) continue;
		const codes = byAccount.get(holding.financialAccountId) ?? [];
		codes.push(holding.assetCode);
		byAccount.set(holding.financialAccountId, codes);
	}
	for (const [accountId, codes] of byAccount) if (codes.length === 1) selected.set(accountId, codes[0]!);
	return selected;
}

export async function getFinancialAccountBalances(
	accountIds: string[],
	asOf = businessNow(),
	knownAccounts?: Array<{ id: string; userId: string; type: string }>,
) {
	const balances = new Map(accountIds.map(id => [id, 0]));
	if (!accountIds.length) return balances;
	const accounts =
		knownAccounts ??
		(await queryRows(
			db.sql.public.FinancialAccount.select("id", "userId", "type")
				.where((f, fn) => fn.in(f.id, accountIds))
				.build(),
		));
	const selectedAssets = await selectFiatAssetCodes(
		accounts.filter(account => account.type !== "CREDIT_CARD" && account.type !== "REWARDS"),
	);
	const monetary = accounts.filter(account =>
		["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(account.type),
	);
	const userIds = [...new Set(monetary.map(account => account.userId))];
	// One independent read per owner: run them together instead of one after another.
	const balanceRows = await Promise.all(
		userIds.map(userId =>
			queryRawDecimal<{ accountId: string; assetCode: string; balance: string }>(
				monetaryBalancesSqlFor('account."id"=ANY($3::text[])'),
				[
					userId,
					[asOf.toISOString().slice(0, 10)],
					monetary.filter(account => account.userId === userId).map(account => account.id),
				],
			),
		),
	);
	for (const rows of balanceRows)
		for (const row of rows)
			if (row.assetCode === selectedAssets.get(row.accountId))
				balances.set(row.accountId, Number(row.balance));
	const rewards = accounts.filter(account => account.type === "REWARDS").map(account => account.id);
	if (rewards.length) {
		const rewardRows = await queryRows(
			db.sql.public.RewardsAccount.select("financialAccountId", "kind", "assetCode")
				.where((f, fn) => fn.in(f.financialAccountId, rewards))
				.build(),
		);
		for (const reward of rewardRows)
			if (reward.kind !== "POINTS")
				await resolveAccountAsset(reward.financialAccountId, reward.assetCode, { fiatOnly: true });
		const loaded = await loadFinancialAccountBalanceInput(
			rewards,
			new Map(rewards.flatMap(id => (selectedAssets.has(id) ? [[id, selectedAssets.get(id)!]] : []))),
		);
		if (loaded.input)
			for (const [id, balance] of calculateFinancialAccountYieldBalances({
				...loaded.input,
				today: asOf,
			}))
				balances.set(id, balance);
	}
	return balances;
}
