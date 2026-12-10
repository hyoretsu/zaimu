import type { ChartPoint, DashboardChartPeriod } from "./types";

export const chartColors = {
	assinaturas: "#e879f9",
	conta: "#38bdf8",
	faturas: "#ff9f2e",
	fixa: "#ffd23f",
	outrasEntradas: "#7cf5c4",
	outrasSaidas: "#ff8fa3",
	patrimonio: "#a78bfa",
	recorrentes: "#ff4d6d",
	renda: "#22e39a",
	variavel: "#a78bfa",
} as const;

/** Skeleton bar heights from the design, in percent. */
export const skeletonBarHeights = [62, 48, 70, 55, 80, 66, 74, 58, 85, 69, 77, 60];

export function toChartPoint(period: DashboardChartPeriod): ChartPoint {
	const cardExpenses = period.cardExpenses ?? 0;
	const recurringCard = period.recurringCardExpenses ?? 0;
	return {
		assinaturas: recurringCard,
		conta: period.accountBalance,
		endDate: period.endDate,
		faturas: cardExpenses - recurringCard,
		fixa: period.fixedIncomeBalance,
		label: period.label,
		outrasEntradas: period.income - period.recurringIncome,
		outrasSaidas: period.expenses - period.recurringExpenses - cardExpenses + recurringCard,
		patrimonio: period.endingBalance,
		recorrentes: period.recurringExpenses - recurringCard,
		renda: period.recurringIncome,
		startDate: period.startDate,
		variavel: period.variableIncomeBalance,
	};
}

export const outOf = (point: ChartPoint) =>
	point.faturas + point.recorrentes + point.assinaturas + point.outrasSaidas;
export const inOf = (point: ChartPoint) => point.renda + point.outrasEntradas;

/** Rounds up to half a power of ten, as the design's axis does. */
export function nice(value: number) {
	if (!(value > 0)) return 1;
	const step = 10 ** Math.floor(Math.log10(value)) / 2;
	return Math.ceil(value / step) * step;
}

/** Smooth path through the points (horizontal-tangent cubic segments). */
export function smoothPath(points: [number, number][]) {
	return points.reduce((path, point, index) => {
		if (!index) return `M${point[0]},${point[1]}`;
		const previous = points[index - 1]!;
		const control = (previous[0] + point[0]) / 2;
		return `${path} C${control},${previous[1]} ${control},${point[1]} ${point[0]},${point[1]}`;
	}, "");
}

export type BalanceSeriesKey = "conta" | "fixa" | "variavel";
export type FlowSeriesKey =
	"assinaturas" | "faturas" | "outrasEntradas" | "outrasSaidas" | "recorrentes" | "renda";

export const balanceSeries: { key: BalanceSeriesKey; label: string }[] = [
	{ key: "conta", label: "Em conta" },
	{ key: "fixa", label: "Renda fixa" },
	{ key: "variavel", label: "Renda variável" },
];

/** Bottom-to-top segments of each flow bar. */
export const flowSeries: Record<"in" | "out", { key: FlowSeriesKey; label: string }[]> = {
	in: [
		{ key: "renda", label: "Renda" },
		{ key: "outrasEntradas", label: "Outras entradas" },
	],
	out: [
		{ key: "faturas", label: "Faturas" },
		{ key: "recorrentes", label: "Gastos recorrentes" },
		{ key: "assinaturas", label: "Assinaturas" },
		{ key: "outrasSaidas", label: "Outras saídas" },
	],
};

/**
 * Diverging stack of the balance series: positive values pile up from zero and
 * negative ones pile down from it, so a negative balance never hides another.
 */
export function stackBalances(points: ChartPoint[], keys: BalanceSeriesKey[]) {
	const positive = points.map(() => 0);
	const negative = points.map(() => 0);
	const bands = keys.map(key =>
		points.map((point, i) => {
			const value = point[key];
			const base = value >= 0 ? positive[i]! : negative[i]!;
			const top = base + value;
			if (value >= 0) positive[i] = top;
			else negative[i] = top;
			return { base, top };
		}),
	);
	return { bands, max: Math.max(0, ...positive), min: Math.min(0, ...negative) };
}
