import type { Dashboard } from "@/lib/api";
import { DashboardAccounts } from "./DashboardAccounts";
import { DashboardCreditCards } from "./DashboardCreditCards";
import { DashboardDebts } from "./DashboardDebts";
import { DashboardForecasts } from "./DashboardForecasts";

/** The 2x2 grid of dashboard lists (accounts, card limits, forecasts, debts); flattens on mobile. */
export function DashboardLists({
	currencyCode = "BRL",
	dashboard,
	loading = false,
	today,
}: {
	currencyCode?: string;
	dashboard?: Dashboard;
	loading?: boolean;
	today: string;
}) {
	const forecastsUnavailable =
		dashboard?.consolidation?.unavailable || dashboard?.consolidation?.forecastAvailable === false;
	return (
		<section className="contents lg:grid lg:grid-cols-2 lg:items-stretch lg:gap-4">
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
			<DashboardForecasts
				currencyCode={currencyCode}
				forecasts={dashboard?.forecasts}
				loading={loading}
				unavailable={Boolean(forecastsUnavailable)}
			/>
			<DashboardDebts currencyCode={currencyCode} debts={dashboard?.debts} loading={loading} />
		</section>
	);
}
