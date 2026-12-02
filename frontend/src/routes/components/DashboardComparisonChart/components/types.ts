import type { DashboardPeriod } from "@/lib/api";

export interface ChartPeriodSettings {
	endDate: string;
	periodsAfter: number;
	periodsBefore: number;
	startDate: string;
}

export type DashboardChartKind = "balances" | "flows";

export type DashboardChartPeriod = DashboardPeriod & { label: string };

export type FlowKey = "in" | "out";

/** One period reduced to the series the design draws. */
export interface ChartPoint {
	assinaturas: number;
	conta: number;
	faturas: number;
	fixa: number;
	label: string;
	outrasEntradas: number;
	outrasSaidas: number;
	patrimonio: number;
	recorrentes: number;
	renda: number;
	startDate: string;
	endDate: string;
	variavel: number;
}
