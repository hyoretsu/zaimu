import { useQuery } from "@tanstack/react-query";
import { endOfMonth, format, startOfMonth } from "date-fns";
import { lazy, Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { useOverviewViewScope } from "@/lib/view-scope";
import { viewChartParameters, viewChartPeriod } from "@/lib/view-state";
import { useCurrencyStore } from "@/stores/currency";
import { dashboardStagger } from "../dashboard-motion";
import { ChartPeriodFilter } from "./components/ChartPeriodFilter";
import type { ChartPeriodSettings } from "./components/types";

const DashboardPeriodChart = lazy(() =>
	import("./components/DashboardPeriodChart").then(module => ({
		default: module.DashboardPeriodChart,
	})),
);

function formatAxisLabel(startDate: string) {
	const date = new Date(`${startDate}T12:00:00`);
	return `${date.getDate()}/${date.getMonth() + 1}/${String(date.getFullYear()).slice(-2)}`;
}

export function DashboardComparisonChart() {
	const identity = useCacheIdentity();
	// The view is part of the query key; subscribe so a change refetches.
	useOverviewViewScope();
	const currencyCode = useCurrencyStore(state => state.currency);
	const currencyReady = useCurrencyStore(state => !state.loading && state.owner === identity);
	const [settings, setSettings] = useUrlViewState<ChartPeriodSettings>(
		"dashboard.chart",
		() => ({
			endDate: format(endOfMonth(new Date()), "yyyy-MM-dd"),
			periodsAfter: 10,
			periodsBefore: 1,
			startDate: format(startOfMonth(new Date()), "yyyy-MM-dd"),
		}),
		viewChartPeriod,
		viewChartParameters,
	);

	const query = useQuery({
		enabled: identity !== null && currencyReady,
		queryFn: () => dataService.dashboard.getComparison(settings),
		queryKey: queryKeys.dashboard.comparison(identity!, settings),
	});
	const today = format(new Date(), "yyyy-MM-dd");
	const data = (query.data ?? []).map(item => ({
		...item,
		label: formatAxisLabel(item.startDate),
	}));
	const currentPeriod = data.find(item => item.startDate <= today && today <= item.endDate);
	return (
		<Card className="dash-rise rounded-3xl" style={dashboardStagger(5)}>
			<CardHeader>
				<CardTitle>Evolução por período</CardTitle>
				<p className="text-muted-foreground text-sm">
					{settings.periodsBefore + 1 + settings.periodsAfter} períodos: {settings.periodsBefore}{" "}
					anteriores, período de referência e {settings.periodsAfter} posteriores.
				</p>
				<ChartPeriodFilter onChange={setSettings} value={settings} />
			</CardHeader>
			<CardContent>
				{!currencyReady || query.isPending ? (
					<div aria-label="Carregando evolução por período" className="space-y-6" role="status">
						{["Patrimônio", "Entradas e gastos"].map(title => (
							<div className="space-y-4" key={title}>
								<Skeleton className="h-4 w-32" />
								<Skeleton className="h-64 w-full" />
								<Skeleton className="mx-auto h-4 w-64 max-w-full" />
							</div>
						))}
					</div>
				) : query.isError ? (
					<p className="text-muted-foreground py-12 text-center">
						Não foi possível carregar o gráfico. Selecione o período novamente para tentar.
					</p>
				) : (
					<Suspense fallback={<Skeleton className="h-64 w-full" />}>
						<div className="space-y-6">
							<DashboardPeriodChart
								currencyCode={currencyCode}
								currentPeriod={currentPeriod?.label}
								data={data}
								kind="balances"
							/>
							<DashboardPeriodChart
								currencyCode={currencyCode}
								currentPeriod={currentPeriod?.label}
								data={data}
								kind="flows"
							/>
						</div>
					</Suspense>
				)}
			</CardContent>
		</Card>
	);
}
