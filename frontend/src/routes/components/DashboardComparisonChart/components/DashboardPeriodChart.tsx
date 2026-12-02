import { currencyLocale } from "@zaimu/finance/money";
import { useEffect, useRef, useState } from "react";
import {
	Bar,
	BarStack,
	CartesianGrid,
	ComposedChart,
	Line,
	ReferenceLine,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { useChartAnimation } from "@/hooks/use-chart-animation";
import { useMediaQuery } from "@/hooks/use-media-query";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { DashboardReferenceRateNotice } from "../../DashboardReferenceRateNotice";
import { chartConfig } from "./chart-config";
import { chartScale } from "./chart-scale";
import { FloatingDashboardTooltip } from "./FloatingDashboardTooltip";
import type { DashboardChartKind, DashboardChartPeriod } from "./types";

const balanceKeys = [
	"accountBalance",
	"endingBalance",
	"fixedIncomeBalance",
	"variableIncomeBalance",
] as const;
const incomeKeys = ["recurringIncome", "otherIncome"] as const;
const expenseKeys = ["recurringCardExpenses", "cardExpenses", "recurringExpenses", "otherExpenses"] as const;
const flowKeys = [
	"recurringIncome",
	"otherIncome",
	"recurringExpenses",
	"otherExpenses",
	"cardExpenses",
	"recurringCardExpenses",
] as const;

interface DashboardPeriodChartProps {
	currencyCode?: string;
	currentPeriod?: string;
	data: DashboardChartPeriod[];
	kind: DashboardChartKind;
}

export function DashboardPeriodChart({
	currencyCode = "BRL",
	currentPeriod,
	data,
	kind,
}: DashboardPeriodChartProps) {
	const currency = createCurrencyFormatter(currencyCode);
	const compactCurrency = new Intl.NumberFormat(currencyLocale(currencyCode), {
		currency: currencyCode,
		notation: "compact",
		style: "currency",
	});
	const chartRef = useRef<HTMLDivElement>(null);
	const [interacting, setInteracting] = useState(false);
	useEffect(() => {
		const dismissOutside = (event: PointerEvent) => {
			if (event.target instanceof Node && !chartRef.current?.contains(event.target)) {
				setInteracting(false);
			}
		};
		document.addEventListener("pointerdown", dismissOutside, true);
		return () => document.removeEventListener("pointerdown", dismissOutside, true);
	}, []);
	const animate = useChartAnimation();
	const mobile = useMediaQuery("(max-width: 639px)");
	const balances = kind === "balances";
	const title = balances ? "Patrimônio" : "Entradas e gastos";
	const keys = balances ? balanceKeys : flowKeys;
	const chartData = data.map(period => ({
		...period,
		cardExpenses: (period.cardExpenses ?? 0) - (period.recurringCardExpenses ?? 0),
		otherExpenses:
			period.expenses -
			period.recurringExpenses -
			(period.cardExpenses ?? 0) +
			(period.recurringCardExpenses ?? 0),
		otherIncome: period.income - period.recurringIncome,
		recurringCardExpenses: period.recurringCardExpenses ?? 0,
		recurringExpenses: period.recurringExpenses - (period.recurringCardExpenses ?? 0),
	}));
	const scaleValues = chartData.flatMap(period => {
		if (balances) return balanceKeys.map(key => period[key]);
		// Stacked bars need their cumulative extents, including mixed signs.
		return [incomeKeys, expenseKeys].flatMap(stack => {
			const values = stack.map(key => period[key] ?? 0);
			return [
				values.reduce((sum, value) => sum + Math.min(0, value), 0),
				values.reduce((sum, value) => sum + Math.max(0, value), 0),
			];
		});
	});
	const scale = chartScale(scaleValues);
	return (
		<section aria-label={title}>
			<h3 className="mb-3 text-sm font-medium">{title}</h3>
			<div
				onFocus={() => setInteracting(true)}
				onPointerDown={() => setInteracting(true)}
				onPointerLeave={event => {
					if (event.pointerType !== "touch") setInteracting(false);
				}}
				onPointerMove={() => setInteracting(true)}
				ref={chartRef}
				style={{ touchAction: "none" }}
			>
				<ChartContainer className="h-64 w-full" config={chartConfig}>
					<ComposedChart data={chartData} margin={{ top: currentPeriod ? 28 : 5 }}>
						<CartesianGrid strokeDasharray="3 3" vertical={false} />
						<XAxis dataKey="label" scale="band" tickLine={false} />
						<YAxis
							domain={scale.domain}
							tickFormatter={value => (mobile ? compactCurrency : currency).format(value)}
							ticks={scale.ticks}
							width={mobile ? 72 : 110}
						/>
						{currentPeriod && (
							<ReferenceLine
								label={{
									fill: "var(--color-foreground)",
									fontSize: 11,
									position: "top",
									value: "Período atual",
								}}
								stroke="var(--color-foreground)"
								strokeDasharray="4 4"
								strokeOpacity={0.6}
								x={currentPeriod}
							/>
						)}
						<Tooltip
							active={interacting}
							content={({ payload, coordinate }) => (
								<FloatingDashboardTooltip
									active={interacting}
									chartRef={chartRef}
									coordinate={coordinate}
									currencyCode={currencyCode}
									kind={kind}
									period={data.find(
										period => period.label === payload?.[0]?.payload?.label,
									)}
								/>
							)}
						/>
						{balances ? (
							balanceKeys.map(key => (
								<Line
									dataKey={key}
									dot={false}
									isAnimationActive={animate}
									key={key}
									stroke={`var(--color-${key})`}
									strokeWidth={key === "endingBalance" ? 3 : 2}
									type="monotone"
								/>
							))
						) : (
							<>
								<BarStack radius={[4, 4, 0, 0]} stackId="income">
									{incomeKeys.map(key => (
										<Bar
											dataKey={key}
											fill={`var(--color-${key})`}
											isAnimationActive={animate}
											key={key}
											stackId="income"
										/>
									))}
								</BarStack>
								<BarStack radius={[4, 4, 0, 0]} stackId="expenses">
									{expenseKeys.map(key => (
										<Bar
											dataKey={key}
											fill={`var(--color-${key})`}
											isAnimationActive={animate}
											key={key}
											stackId="expenses"
										/>
									))}
								</BarStack>
							</>
						)}
					</ComposedChart>
				</ChartContainer>
			</div>
			<ul
				aria-label={`Legenda de ${title.toLowerCase()}`}
				className="text-muted-foreground mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs"
			>
				{keys.map(key => (
					<li className="flex items-center gap-2 whitespace-nowrap" key={key}>
						<span
							aria-hidden="true"
							className={balances ? "h-0.5 w-4 rounded-full" : "size-2.5 rounded-[2px]"}
							style={{ backgroundColor: chartConfig[key].color }}
						/>
						{chartConfig[key].label}
					</li>
				))}
			</ul>
			{balances && <DashboardReferenceRateNotice />}
		</section>
	);
}
