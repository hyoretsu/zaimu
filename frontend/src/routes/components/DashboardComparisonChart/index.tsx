import { useQuery } from "@tanstack/react-query";
import { currencyLocale } from "@zaimu/finance/money";
import { endOfMonth, format, startOfMonth } from "date-fns";
import { useState } from "react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { dataService } from "@/lib/dataService";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { useOverviewViewScope } from "@/lib/view-scope";
import { viewChartParameters, viewChartPeriod } from "@/lib/view-state";
import { useCurrencyStore } from "@/stores/currency";
import { usePrivacyStore } from "@/stores/privacy";
import { DashboardReferenceRateNotice } from "../DashboardReferenceRateNotice";
import { balanceSeries, chartColors, flowSeries, inOf, outOf, toChartPoint } from "./components/chart-math";
import { ChartSegmented } from "./components/ChartSegmented";
import { ChartStepper } from "./components/ChartStepper";
import { DashboardPeriodChart } from "./components/DashboardPeriodChart";
import type { ChartPeriodSettings, DashboardChartKind, FlowKey } from "./components/types";

function formatAxisLabel(startDate: string) {
	const date = new Date(`${startDate}T12:00:00`);
	return `${date.getDate()}/${date.getMonth() + 1}/${String(date.getFullYear()).slice(-2)}`;
}

const shimmer = {
	animation: "zShim 1.5s ease-in-out infinite",
	background:
		"linear-gradient(90deg,rgba(255,255,255,.05) 25%,rgba(255,255,255,.13) 50%,rgba(255,255,255,.05) 75%)",
	backgroundSize: "200% 100%",
	display: "inline-block",
	verticalAlign: "middle",
} as const;

const legendItem = {
	alignItems: "center",
	color: "#c4c4d2",
	display: "inline-flex",
	fontSize: 12,
	gap: 7,
} as const;

const pickerClassName =
	"!h-10 !w-auto !gap-2 !rounded-xl !border-white/10 !bg-white/[.04] !px-3.5 !text-[13px] !font-semibold !text-[#f4f4f8] hover:!bg-white/[.04] [&_svg]:!size-[15px] [&_svg]:!text-[#a3a3b4]";

export function DashboardComparisonChart() {
	const identity = useCacheIdentity();
	// The view is part of the query key; subscribe so a change refetches.
	useOverviewViewScope();
	const currencyCode = useCurrencyStore(state => state.currency);
	const currencyReady = useCurrencyStore(state => !state.loading && state.owner === identity);
	const hidden = usePrivacyStore(state => state.hideValues);
	const mobile = useMediaQuery("(max-width: 639px)");
	const [kind, setKind] = useState<DashboardChartKind>("balances");
	const [flow, setFlow] = useState<FlowKey>("out");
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
	const loading = !currencyReady || query.isPending;
	const today = format(new Date(), "yyyy-MM-dd");
	const points = (query.data ?? []).map(item =>
		toChartPoint({ ...item, label: formatAxisLabel(item.startDate) }),
	);
	const current = points.findIndex(item => item.startDate <= today && today <= item.endDate);
	const empty =
		!loading &&
		!query.isError &&
		points.every(
			point => point.patrimonio === 0 && point.conta === 0 && inOf(point) === 0 && outOf(point) === 0,
		);

	const money = createCurrencyFormatter(currencyCode);
	const formatMoney = (value: number, sign?: boolean) =>
		`${sign && value > 0 ? "+" : sign && value < 0 ? "−" : ""}${money.format(sign ? Math.abs(value) : value)}`;
	const compactMoney = (value: number) =>
		new Intl.NumberFormat(currencyLocale(currencyCode), {
			currency: currencyCode,
			maximumFractionDigits: 1,
			notation: "compact",
			style: "currency",
		}).format(value);

	const total = settings.periodsBefore + 1 + settings.periodsAfter;
	const activeFlow = points[Math.max(current, 0)];
	const flowHead = activeFlow ? (flow === "in" ? inOf(activeFlow) : outOf(activeFlow)) : 0;
	return (
		<section
			style={{
				animation: "zIn .7s cubic-bezier(.22,.8,.3,1) both",
				animationDelay: ".35s",
				backdropFilter: "blur(32px) saturate(1.6)",
				background: "linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))",
				border: "1px solid rgba(255,255,255,.07)",
				borderRadius: 28,
				boxShadow:
					"inset 0 1px 0 rgba(255,255,255,.08),inset 0 -1px 0 rgba(255,255,255,.04),0 24px 50px -32px rgba(0,0,0,.95)",
				display: "flex",
				flexDirection: "column",
				gap: mobile ? 14 : 18,
				overflow: "hidden",
				padding: mobile ? 18 : 24,
				position: "relative",
			}}
		>
			<div
				style={{
					alignItems: "flex-start",
					display: "flex",
					flexWrap: "wrap",
					gap: 16,
					justifyContent: "space-between",
				}}
			>
				<div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
					<h2
						style={{
							color: "#f4f4f8",
							fontSize: 18,
							fontWeight: 700,
							letterSpacing: "-0.01em",
							margin: 0,
						}}
					>
						Evolução por período
					</h2>
					<p style={{ color: "#a3a3b4", fontSize: 13, margin: 0 }}>
						{total} períodos: {settings.periodsBefore} anteriores, período de referência e{" "}
						{settings.periodsAfter} posteriores.
					</p>
				</div>
				<ChartSegmented
					items={[
						{ id: "balances", label: "Patrimônio" },
						{ id: "flows", label: "Entradas e gastos" },
					]}
					onChange={setKind}
					value={kind}
				/>
			</div>

			<div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 10 }}>
				<DateRangePicker
					className={pickerClassName}
					onChange={range => {
						const now = new Date();
						const startDate =
							range.startDate ?? range.endDate ?? format(startOfMonth(now), "yyyy-MM-dd");
						const endDate =
							range.endDate ?? range.startDate ?? format(endOfMonth(now), "yyyy-MM-dd");
						setSettings({ ...settings, endDate, startDate });
					}}
					value={{ endDate: settings.endDate, startDate: settings.startDate }}
				/>
				<ChartStepper
					label="Anteriores"
					max={6}
					min={0}
					onChange={periodsBefore => setSettings({ ...settings, periodsBefore })}
					value={settings.periodsBefore}
				/>
				<ChartStepper
					label="Posteriores"
					max={12}
					min={0}
					onChange={periodsAfter => setSettings({ ...settings, periodsAfter })}
					value={settings.periodsAfter}
				/>
			</div>

			{kind === "flows" && (
				<div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 14 }}>
					<ChartSegmented
						items={[
							{ id: "out", label: "Saídas" },
							{ id: "in", label: "Entradas" },
						]}
						onChange={setFlow}
						style={{ width: 220 }}
						value={flow}
					/>
					<p
						style={{
							color: "#f4f4f8",
							filter: "var(--zb)",
							fontSize: 30,
							fontVariantNumeric: "tabular-nums",
							fontWeight: 800,
							letterSpacing: "-0.03em",
							margin: 0,
							transition: "filter .55s",
						}}
					>
						{loading ? (
							<span style={{ ...shimmer, borderRadius: 8, height: "0.8em", width: 120 }} />
						) : (
							formatMoney(empty ? 0 : flowHead)
						)}
					</p>
				</div>
			)}
			{!loading && !empty && (
				<div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px" }}>
					{kind === "balances" && (
						<span style={legendItem}>
							<span
								style={{
									background: "#c4b5fd",
									borderRadius: 2,
									flexShrink: 0,
									height: 3,
									width: 16,
								}}
							/>
							Patrimônio
						</span>
					)}
					{(kind === "balances" ? balanceSeries : flowSeries[flow])
						.filter(({ key }) =>
							points.some(point => point[key] > 0 || (kind === "balances" && point[key] !== 0)),
						)
						.map(({ key, label }) => (
							<span key={key} style={legendItem}>
								<span
									style={
										kind === "balances"
											? {
													background: `repeating-linear-gradient(135deg,${chartColors[key]} 0 2px,transparent 2px 4px)`,
													border: `1.5px solid ${chartColors[key]}`,
													borderRadius: 2,
													flexShrink: 0,
													height: 8,
													width: 16,
												}
											: {
													background: chartColors[key],
													borderRadius: 3,
													flexShrink: 0,
													height: 8,
													width: 8,
												}
									}
								/>
								{label}
							</span>
						))}
				</div>
			)}

			{query.isError ? (
				<p
					style={{
						color: "#8b8b9e",
						fontSize: 13,
						margin: 0,
						padding: "48px 0",
						textAlign: "center",
					}}
				>
					Não foi possível carregar o gráfico. Selecione o período novamente para tentar.
				</p>
			) : (
				<DashboardPeriodChart
					compact={compactMoney}
					current={current}
					empty={empty}
					expected={total}
					flow={flow}
					format={formatMoney}
					hidden={hidden}
					key={kind}
					kind={kind}
					loading={loading}
					mobile={mobile}
					points={points}
				/>
			)}
			{kind === "balances" && !loading && <DashboardReferenceRateNotice />}
		</section>
	);
}
