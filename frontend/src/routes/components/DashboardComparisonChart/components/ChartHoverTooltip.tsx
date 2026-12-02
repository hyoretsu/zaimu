import { chartColors, inOf, outOf } from "./chart-math";
import type { ChartPoint, DashboardChartKind } from "./types";

interface ChartHoverTooltipProps {
	format: (value: number, sign?: boolean) => string;
	kind: DashboardChartKind;
	/** Horizontal position of the hovered period, in percent of the plot. */
	left: number;
	mobile: boolean;
	point: ChartPoint;
	/** "Atual", "Projeção" or empty. */
	suffix: string;
}

const moneyStyle = {
	filter: "var(--zb)",
	opacity: "var(--zo)",
	transition: "filter .55s cubic-bezier(.22,.8,.3,1),opacity .55s ease",
} as const;

export function ChartHoverTooltip({ format, kind, left, mobile, point, suffix }: ChartHoverTooltipProps) {
	const right = left > 60;
	const dot = (color: string, opacity?: number) => ({
		background: color,
		borderRadius: 3,
		flexShrink: 0,
		height: 8,
		opacity,
		width: 8,
	});
	const rows =
		kind === "balances"
			? [
					{ color: chartColors.conta, label: "Em conta", value: point.conta },
					{ color: chartColors.fixa, label: "Renda fixa", value: point.fixa },
					{ color: chartColors.variavel, label: "Renda variável", value: point.variavel },
				].map(row => ({ ...row, dot: dot(row.color), label: row.label }))
			: [
					{ dot: dot(chartColors.renda), label: "Entradas", value: inOf(point) },
					{ dot: dot(chartColors.renda, 0.6), label: "  Renda", value: point.renda },
					{
						dot: dot(chartColors.outrasEntradas, 0.6),
						label: "  Outras entradas",
						value: point.outrasEntradas,
					},
					{ dot: dot(chartColors.faturas), label: "Saídas", value: outOf(point) },
					{ dot: dot(chartColors.faturas, 0.6), label: "  Faturas", value: point.faturas },
					{
						dot: dot(chartColors.recorrentes, 0.6),
						label: "  Gastos recorrentes",
						value: point.recorrentes,
					},
					{
						dot: dot(chartColors.assinaturas, 0.6),
						label: "  Assinaturas",
						value: point.assinaturas,
					},
					{
						dot: dot(chartColors.outrasSaidas, 0.6),
						label: "  Outras saídas",
						value: point.outrasSaidas,
					},
				];
	const main = kind === "balances" ? format(point.patrimonio) : format(inOf(point) - outOf(point), true);
	return (
		<div
			style={{
				animation: "zFade .15s ease",
				backdropFilter: "blur(20px)",
				background: "linear-gradient(180deg,oklch(0.32 0.05 285 / .85),oklch(0.22 0.03 285 / .85))",
				border: "1px solid rgba(255,255,255,.1)",
				borderRadius: 16,
				boxShadow: "0 20px 40px -16px rgba(0,0,0,.9)",
				padding: "12px 14px",
				pointerEvents: "none",
				position: "absolute",
				top: 12,
				width: mobile ? 196 : 230,
				zIndex: 3,
				[right ? "right" : "left"]: right ? `calc(${100 - left}% + 14px)` : `calc(${left}% + 14px)`,
			}}
		>
			<div
				style={{
					alignItems: "baseline",
					borderBottom: "1px solid rgba(255,255,255,.08)",
					display: "flex",
					gap: 12,
					justifyContent: "space-between",
					marginBottom: 8,
					paddingBottom: 8,
				}}
			>
				<strong
					style={{
						color: "#fff",
						filter: "var(--zb)",
						fontSize: 16,
						fontVariantNumeric: "tabular-nums",
						fontWeight: 800,
						transition: "filter .55s",
					}}
				>
					{main}
				</strong>
				<span style={{ color: "#a3a3b4", fontSize: 12, whiteSpace: "nowrap" }}>
					{point.label}
					{suffix}
				</span>
			</div>
			{rows.map(row => (
				<div
					key={row.label}
					style={{ alignItems: "center", display: "flex", fontSize: 12, gap: 8, padding: "2px 0" }}
				>
					<span style={row.dot} />
					<span style={{ color: "#a3a3b4", flex: 1 }}>{row.label.trim()}</span>
					<strong
						style={{
							...moneyStyle,
							color: "#f4f4f8",
							fontVariantNumeric: "tabular-nums",
						}}
					>
						{format(row.value)}
					</strong>
				</div>
			))}
		</div>
	);
}
