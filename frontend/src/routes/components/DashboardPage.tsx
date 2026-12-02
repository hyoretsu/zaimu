import { useQuery } from "@tanstack/react-query";
import { format, startOfMonth } from "date-fns";
import { type ComponentProps, useRef, useState } from "react";
import { LuTrendingUp } from "react-icons/lu";
import { CreditCardImportReviewDialog } from "@/components/credit-card-imports";
import { HistoryCollectionObserver, TravelCurrencyBanner } from "@/components/currency";
import { PendingNotices } from "@/components/pending-notices";
import { TransactionImportReviewDialog } from "@/components/transaction-imports";
import type { DateRangeValue } from "@/components/ui/DateRangePicker/types";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageContainer } from "@/components/ui/PageContainer";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { dataService } from "@/lib/dataService";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { useOverviewViewScope } from "@/lib/view-scope";
import { viewDateRange, viewDateRangeParameters } from "@/lib/view-state";
import { type AuthState, useAuthStore } from "@/stores";
import { useCurrencyStore } from "@/stores/currency";
import {
	dashboardColors,
	dashboardEntrance,
	dashboardGlassCard,
	useDashboardMobile,
} from "./dashboard-motion";
import { DashboardBalanceHero } from "./DashboardBalanceHero";
import { DashboardComparisonChart } from "./DashboardComparisonChart";
import { DashboardDateFilter } from "./DashboardDateFilter";
import { DashboardGettingStarted } from "./DashboardGettingStarted";
import { DashboardHeader } from "./DashboardHeader";
import { DashboardLists } from "./DashboardLists";
import { DashboardPeriodFlowCard } from "./DashboardPeriodFlowCard";
import { DashboardProjectedCashFlowCard } from "./DashboardProjectedCashFlowCard";
import { DashboardQuickActions } from "./DashboardQuickActions";
import { DashboardViewSelect } from "./DashboardViewSelect";

type GettingStartedSteps = ComponentProps<typeof DashboardGettingStarted>["steps"];

export function DashboardPage() {
	const mobile = useDashboardMobile();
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
	const lastGettingStarted = useRef<GettingStartedSteps | null>(null);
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
	const gettingStartedSteps = (dashboard: NonNullable<typeof dashboardQuery.data>): GettingStartedSteps => [
		{
			description: "Conta corrente, poupança ou investimento",
			done: dashboard.accounts.length > 0,
			title: "Adicionar uma conta",
			to: "/accounts" as const,
		},
		{
			description: "Uma entrada ou um gasto de hoje",
			done: (dashboard.period?.income ?? 0) + (dashboard.period?.expenses ?? 0) > 0,
			title: "Registrar uma transação",
			to: "/transactions" as const,
		},
		{
			description: "Para acompanhar limite e faturas",
			done: dashboard.creditCards.length > 0,
			title: "Cadastrar um cartão",
			to: "/credit-cards" as const,
		},
	];
	const dashboard = dashboardQuery.data;
	const currencyCode = dashboard?.currency ?? effectiveCurrency;
	const currency = createCurrencyFormatter(currencyCode);
	const { accountBalance, fixedIncomeBalance, variableIncomeBalance } = dashboard?.balanceBreakdown ?? {};
	const endingBalance = dashboard?.period?.endingBalance;
	const isCurrentDay = isToday;
	const firstName = user?.name?.split(" ")[0] || "visitante";
	const isNewAccount =
		!!dashboard &&
		dashboard.accounts.length === 0 &&
		dashboard.creditCards.length === 0 &&
		(dashboard.period?.income ?? 0) + (dashboard.period?.expenses ?? 0) === 0;
	const projectedCashFlow = dashboard?.projectedCashFlowUntilMonthEnd;
	// Keep the onboarding card mounted while a period change refetches, so the page does not jump.
	if (!loading)
		lastGettingStarted.current = dashboard && isNewAccount ? gettingStartedSteps(dashboard) : null;
	const gettingStarted = lastGettingStarted.current;
	const showTop = loading || (dashboard?.period && dashboard.balanceBreakdown);
	const unavailableNotice = (text: string) => (
		<div
			className="text-sm"
			style={{ ...dashboardGlassCard(mobile), color: dashboardColors.muted, padding: 24 }}
		>
			{text}
		</div>
	);
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				gap: mobile ? 14 : 20,
				margin: "0 auto",
				maxWidth: 1180,
				padding: mobile ? "14px 14px 110px" : "40px 40px 56px",
				width: "100%",
			}}
		>
			<TravelCurrencyBanner />
			<DashboardQuickActions>
				{({ openPurchase, openTransaction }) => (
					<>
						{!mobile && (
							<DashboardHeader
								firstName={firstName}
								onNewPurchase={openPurchase}
								onNewTransaction={openTransaction}
							/>
						)}
						<section
							aria-label="Filtros"
							style={{
								alignItems: "center",
								animation: dashboardEntrance(0.05),
								display: "flex",
								flexWrap: "wrap",
								gap: 10,
								lineHeight: "normal",
							}}
						>
							<DashboardDateFilter mobile={mobile} onChange={setDateRange} value={dateRange} />
							<DashboardViewSelect mobile={mobile} />
						</section>
						<PendingNotices
							accountTransfers
							debtInvitations
							onReviewCreditCardImport={setReviewingCreditCardImportId}
							onReviewTransactionImport={setReviewingImportId}
							paymentSuggestions
							shareInvitations
						/>
						{showTop ? (
							<section
								style={
									mobile
										? { display: "flex", flexDirection: "column", gap: 12 }
										: {
												display: "grid",
												gap: 16,
												gridTemplateColumns: "minmax(0,1fr) minmax(0,1.9fr)",
												gridTemplateRows: "auto auto",
											}
								}
							>
								<DashboardBalanceHero
									balance={currency.format(endingBalance ?? 0)}
									empty={isNewAccount}
									format={value => currency.format(value)}
									label={isCurrentDay ? "Saldo atual" : "Saldo final do período"}
									loading={loading}
									note={
										isCurrentDay
											? "Sem projeções futuras."
											: `Saldo inicial: ${currency.format(dashboard?.period?.initialBalance ?? 0)}`
									}
									onNewPurchase={openPurchase}
									onNewTransaction={openTransaction}
									parts={[
										{ color: "#38bdf8", label: "Em conta", value: accountBalance ?? 0 },
										{
											color: "#ffd23f",
											label: "Renda fixa",
											value: fixedIncomeBalance ?? 0,
										},
										{
											color: "#a78bfa",
											label: "Renda variável",
											value: variableIncomeBalance ?? 0,
										},
									]}
								/>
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
									unavailableNotice("Fluxo previsto aguarda histórico cambial.")
								)}
							</section>
						) : (
							unavailableNotice(
								`Consolidação em ${currencyCode} indisponível enquanto faltam cotações. Saldos nativos continuam disponíveis abaixo.`,
							)
						)}
					</>
				)}
			</DashboardQuickActions>
			{gettingStarted && <DashboardGettingStarted steps={gettingStarted} />}
			{dashboard?.consolidation?.histories.map(history => (
				<HistoryCollectionObserver collectionId={history.collectionId} key={history.collectionId} />
			))}
			<DashboardComparisonChart />
			<DashboardLists
				currencyCode={currencyCode}
				dashboard={dashboard}
				loading={loading}
				today={today}
			/>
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
		</div>
	);
}

function getTodayRange() {
	const now = new Date();
	return {
		endDate: format(now, "yyyy-MM-dd"),
		startDate: format(now, "yyyy-MM-dd"),
	};
}
