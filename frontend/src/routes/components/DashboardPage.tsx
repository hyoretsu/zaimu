import { useQuery } from "@tanstack/react-query";
import { format, startOfMonth } from "date-fns";
import { useState } from "react";
import { LuTrendingUp, LuWalletCards } from "react-icons/lu";
import { CreditCardImportReviewDialog } from "@/components/credit-card-imports";
import { HistoryCollectionObserver, TravelCurrencyBanner } from "@/components/currency";
import { PendingNotices } from "@/components/pending-notices";
import { DataViewSelect } from "@/components/sharing";
import { TransactionImportReviewDialog } from "@/components/transaction-imports";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import type { DateRangeValue } from "@/components/ui/DateRangePicker/types";
import { EmptyState } from "@/components/ui/EmptyState";
import { MoneyValue } from "@/components/ui/MoneyValue";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { dataService } from "@/lib/dataService";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { useOverviewViewScope } from "@/lib/view-scope";
import { viewDateRange, viewDateRangeParameters } from "@/lib/view-state";
import {
	DashboardAccounts,
	DashboardComparisonChart,
	DashboardCreditCards,
	DashboardDateFilter,
	DashboardDebts,
	DashboardForecasts,
	DashboardPeriodFlowCard,
	DashboardProjectedCashFlowCard,
	DashboardQuickActions,
} from "@/routes/components";
import { type AuthState, useAuthStore } from "@/stores";
import { useCurrencyStore } from "@/stores/currency";

export function DashboardPage() {
	const user = useAuthStore((state: AuthState) => state.user);
	const identity = useCacheIdentity();
	// The view is part of the query key; subscribe so a change refetches.
	useOverviewViewScope();
	const [dateRange, setDateRange] = useUrlViewState<DateRangeValue>(
		"dashboard.range",
		getTodayRange,
		viewDateRange,
		viewDateRangeParameters,
	);
	const [reviewingImportId, setReviewingImportId] = useState<string | null>(null);
	const [reviewingCreditCardImportId, setReviewingCreditCardImportId] = useState<string | null>(null);
	const today = format(new Date(), "yyyy-MM-dd");
	const isToday = dateRange.startDate === today && dateRange.endDate === today;
	const dashboardRange = isToday
		? { ...dateRange, startDate: format(startOfMonth(new Date()), "yyyy-MM-dd") }
		: dateRange;
	const effectiveCurrency = useCurrencyStore(state => state.currency);
	const currencyReady = useCurrencyStore(state => !state.loading && state.owner === identity);
	const dashboardQuery = useQuery({
		enabled: identity !== null && currencyReady,
		queryFn: () => dataService.dashboard.get(dashboardRange),
		queryKey: queryKeys.dashboard.detail(identity!, dashboardRange),
		refetchInterval: query =>
			query.state.data?.consolidation?.histories.some(
				history => history.state === "PENDING" || history.state === "RUNNING",
			)
				? 10_000
				: false,
	});
	// Only the connection-dependent values skeleton; the page shell renders immediately.
	const loading = !currencyReady || dashboardQuery.isPending;
	if (!loading && (dashboardQuery.isError || !dashboardQuery.data))
		return (
			<PageContainer>
				<EmptyState
					description="Não foi possível atualizar seus dados agora."
					icon={<LuTrendingUp />}
					title="Painel indisponível"
				/>
			</PageContainer>
		);
	const dashboard = dashboardQuery.data;
	const currencyCode = dashboard?.currency ?? effectiveCurrency;
	const currency = createCurrencyFormatter(currencyCode);
	const { accountBalance, fixedIncomeBalance, variableIncomeBalance } = dashboard?.balanceBreakdown ?? {};
	const endingBalance = dashboard?.period?.endingBalance;
	const isCurrentDay = isToday;
	const projectedCashFlow = dashboard?.projectedCashFlowUntilMonthEnd;
	return (
		<PageContainer className="space-y-6">
			<TravelCurrencyBanner />
			<DashboardQuickActions>
				{actions => (
					<PageHeader
						actions={actions}
						controls={
							<section
								aria-label="Filtros"
								className="grid w-full gap-3 sm:max-w-xl sm:grid-cols-2"
							>
								<div className="grid content-start gap-2">
									<p className="text-sm leading-none font-medium">Período</p>
									<DashboardDateFilter onChange={setDateRange} value={dateRange} />
								</div>
								<DataViewSelect />
							</section>
						}
						description="Seu dinheiro, compromissos e próximos passos em um só lugar."
						subtitle={`Olá, ${user?.name?.split(" ")[0] || "visitante"}`}
						title="Visão geral"
					/>
				)}
			</DashboardQuickActions>
			<PendingNotices
				accountTransfers
				debtInvitations
				onReviewCreditCardImport={setReviewingCreditCardImportId}
				onReviewTransactionImport={setReviewingImportId}
				paymentSuggestions
				shareInvitations
			/>
			{loading || (dashboard?.period && dashboard.balanceBreakdown) ? (
				<section className="grid gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:grid-rows-[auto_auto]">
					<Card className="bg-primary text-primary-foreground shadow-primary/15 gap-3 border-0 py-4 shadow-xl [--card-spacing:--spacing(4)] sm:gap-6 sm:py-6 sm:[--card-spacing:--spacing(6)] xl:row-span-2">
						<CardHeader>
							<CardTitle className="text-primary-foreground flex items-start gap-2 text-xs font-medium sm:text-sm">
								<LuWalletCards aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
								<span>{isCurrentDay ? "Saldo atual" : "Saldo final do período"}</span>
							</CardTitle>
						</CardHeader>
						<CardContent>
							<MoneyValue loading={loading}>{currency.format(endingBalance ?? 0)}</MoneyValue>
							{loading ? (
								<div className="mt-2 space-y-1.5 sm:mt-3">
									<Skeleton className="bg-primary-foreground/20 h-3 w-40" />
									<Skeleton className="bg-primary-foreground/20 h-3 w-36" />
									<Skeleton className="bg-primary-foreground/20 h-3 w-44" />
									<Skeleton className="bg-primary-foreground/20 h-3 w-32" />
								</div>
							) : (
								<div className="text-primary-foreground mt-2 space-y-0.5 text-xs sm:mt-3 sm:space-y-1">
									<p>Em conta: {currency.format(accountBalance!)}</p>
									<p>Renda fixa: {currency.format(fixedIncomeBalance!)}</p>
									<p>Renda variável: {currency.format(variableIncomeBalance!)}</p>
									<p>
										{isCurrentDay
											? "Sem projeções futuras."
											: `Saldo inicial: ${currency.format(dashboard!.period!.initialBalance)}`}
									</p>
								</div>
							)}
						</CardContent>
					</Card>
					<DashboardPeriodFlowCard
						currencyCode={currencyCode}
						expenses={dashboard?.period?.expenses}
						income={dashboard?.period?.income}
						isCurrentMonth={isToday}
						loading={loading}
						net={dashboard?.period?.net}
						recurringExpenses={dashboard?.period?.recurringExpenses}
						recurringIncome={dashboard?.period?.recurringIncome}
					/>
					{loading || projectedCashFlow ? (
						<DashboardProjectedCashFlowCard
							currencyCode={currencyCode}
							expenses={projectedCashFlow?.expenses}
							income={projectedCashFlow?.income}
							loading={loading}
							net={projectedCashFlow?.net}
						/>
					) : (
						<Card>
							<CardContent className="text-muted-foreground py-6 text-sm">
								Fluxo previsto aguarda histórico cambial.
							</CardContent>
						</Card>
					)}
				</section>
			) : (
				<Card>
					<CardContent className="text-muted-foreground py-6 text-sm">
						Consolidação em {currencyCode} indisponível enquanto faltam cotações. Saldos nativos
						continuam disponíveis abaixo.
					</CardContent>
				</Card>
			)}
			{dashboard?.consolidation?.histories.map(history => (
				<HistoryCollectionObserver collectionId={history.collectionId} key={history.collectionId} />
			))}
			<DashboardComparisonChart />
			<section className="grid gap-4 xl:grid-cols-2">
				<DashboardAccounts
					accounts={dashboard?.accounts}
					endDate={dashboard?.nativeAsOf ?? dashboard?.period?.endDate ?? today}
					loading={loading}
				/>
				<DashboardCreditCards
					creditCards={dashboard?.creditCards}
					currencyCode={currencyCode}
					loading={loading}
					totalAvailableCredit={dashboard?.totalAvailableCredit}
				/>
				{dashboard?.consolidation?.unavailable ||
				dashboard?.consolidation?.forecastAvailable === false ? (
					<Card>
						<CardContent className="text-muted-foreground py-6 text-sm">
							Previsões consolidadas aguardam cotações.
						</CardContent>
					</Card>
				) : (
					<DashboardForecasts
						currencyCode={currencyCode}
						forecasts={dashboard?.forecasts}
						loading={loading}
					/>
				)}
				{dashboard?.debts && <DashboardDebts currencyCode={currencyCode} debts={dashboard.debts} />}
			</section>
			<TransactionImportReviewDialog
				importId={reviewingImportId}
				onOpenChange={nextOpen => !nextOpen && setReviewingImportId(null)}
				open={reviewingImportId !== null}
			/>
			<CreditCardImportReviewDialog
				importId={reviewingCreditCardImportId}
				onOpenChange={nextOpen => !nextOpen && setReviewingCreditCardImportId(null)}
				open={reviewingCreditCardImportId !== null}
			/>
		</PageContainer>
	);
}

function getTodayRange() {
	const now = new Date();
	return {
		endDate: format(now, "yyyy-MM-dd"),
		startDate: format(now, "yyyy-MM-dd"),
	};
}
