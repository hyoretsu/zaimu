import { loanPlannerHorizon, type PlannerInput } from "@zaimu/finance/loan-planner";
import { compactPlannerMovementIds } from "@zaimu/finance/loan-planner-movements";
import type { LoanPlannerSnapshot } from "@zaimu/finance/loan-planner-runtime";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { dashboardCurrencyContext } from "~/modules/dashboard/application/dashboard-currency-context";
import { dashboardFinancialContext } from "~/modules/dashboard/application/dashboard-financial-context";
import { loadDashboardData } from "~/modules/dashboard/application/load-dashboard-data";
import { loadYieldAccounts } from "~/modules/reference-rates/application/reference-rate-jobs";
import { loanScopeSql, scopeValues } from "~/modules/sharing/application/shared-scope";
import { loadTaxCatalog } from "~/modules/taxes/catalog";
import { getCountryHolidays } from "~/modules/yield-calendar/catalog";
import { ensureProjectedCoverage } from "~/modules/yield-calendar/ensure-projected-coverage";
import { userFinancialDate } from "~/shared/application/financial-date";
import { queryRaw } from "~/shared/infra/sql";
import { loadLoanBooks, loanReferenceContext } from "./loan-contracts";
export async function loanPlannerContext(
	userId: string,
	currency: string,
	view: ViewContext = ownView(userId),
): Promise<LoanPlannerSnapshot> {
	const from = await userFinancialDate(userId);
	const today = new Date(`${from}T12:00:00`);
	const params = { actor: "$1", owners: "$2" };
	const loans = await queryRaw<{ id: string; ownerId: string }>(
		`SELECT loan."id", loan."userId" AS "ownerId" FROM "Loan" loan WHERE ${loanScopeSql(view, "loan", params)}`,
		[...scopeValues(view)],
	);
	const ownerIds = [...new Set(loans.map(row => row.ownerId))];
	const loadedBooks = await Promise.all(
		ownerIds.map(ownerId =>
			loadLoanBooks(
				ownerId,
				loans.filter(row => row.ownerId === ownerId).map(row => row.id),
			),
		),
	);
	const books = loadedBooks.flat();
	const input: PlannerInput = {
		accounts: [],
		currency,
		dataIssues: [],
		eligibility: {
			accountIds: [],
			allAccounts: true,
			excludeAccountIds: [],
			includeAccountIds: [],
			includeInvestments: false,
		},
		from,
		loans: books.map(book => ({ book, paymentAccountId: "" })),
		movements: [],
		reserve: 0,
	};
	const through = loanPlannerHorizon(input);
	const end = new Date(`${through}T12:00:00`);
	const loaded = await loadDashboardData(
		userId,
		{
			balanceDates: [today],
			comparisonEnd: end,
			comparisonStart: today,
			periodEnd: end,
			periodStart: today,
			projectionStart: today,
			today,
		},
		true,
	);
	const money = await dashboardCurrencyContext(loaded, currency, today, true, undefined, through);
	loaded.loanPayments = [];
	const context = dashboardFinancialContext(loaded, { end, start: today }, today, today, end, money);
	input.accounts = context.forecastAccounts;
	const primary =
		loaded.accounts.find(row => row.isPrimary && !row.isHidden)?.id ??
		input.accounts.find(row => ["CHECKING", "CASH"].includes(row.type))?.id ??
		"";
	input.primaryAccountId = primary;
	input.loans.forEach(loan => {
		loan.paymentAccountId = primary;
	});
	input.movements = compactPlannerMovementIds(context.plannerMovements);
	if (!money.forecastAvailable) input.dataIssues.push("Cotações necessárias indisponíveis");
	const [yieldAccounts, rates, taxes] = await Promise.all([
		loadYieldAccounts(input.accounts.map(row => row.id)),
		loanReferenceContext(from),
		loadTaxCatalog(),
	]);
	input.accounts = input.accounts.map(row => ({
		...row,
		yieldLots: yieldAccounts.find(account => account.id === row.id)?.yieldLots,
	}));
	const years = Array.from(
		{ length: end.getFullYear() - today.getFullYear() + 1 },
		(_, index) => today.getFullYear() + index,
	);
	const coverage = await ensureProjectedCoverage(yieldAccounts, years);
	for (const account of yieldAccounts)
		if (!coverage.get(account.id)) input.dataIssues.push("Calendário financeiro incompleto");
	const holidays = Object.fromEntries(
		await Promise.all(
			yieldAccounts.map(async account => [
				account.id,
				[...(await getCountryHolidays(account.countryCode!))],
			]),
		),
	);
	const currencies = new Set([
		...input.accounts.map(row => row.currency ?? "BRL"),
		...input.movements.map(row => row.currency ?? "BRL"),
		...books.map(book => book.versions.at(-1)!.terms.currency),
	]);
	const conversionRates: Record<string, number | null> = {};
	for (const source of currencies) {
		try {
			conversionRates[source] = money.factor(source, from);
		} catch {
			conversionRates[source] = null;
		}
	}
	return {
		capturedAt: new Date().toISOString(),
		conversionRates,
		holidays,
		input,
		observations: rates.observations,
		projections: rates.projections,
		taxDefinitions: taxes,
		yieldAccounts,
	};
}
