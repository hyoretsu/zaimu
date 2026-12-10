import { balanceSeries, chartColors, flowSeries, inOf, outOf } from "./chart-math";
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
	const dot = (color: string) => ({
		background: color,
		borderRadius: 3,
		flexShrink: 0,
		height: 8,
		width: 8,
	});
	const series = (items: { key: keyof typeof chartColors; label: string }[]) =>
		items
			.filter(({ key }) => point[key] !== 0)
			.map(({ key, label }) => ({
				dot: dot(chartColors[key]),
				label,
				total: false,
				value: point[key],
			}));
	const rows =
		kind === "balances"
			? series(balanceSeries)
			: [
					{ dot: undefined, label: "Entradas", total: true, value: inOf(point) },
					...series(flowSeries.in),
					{ dot: undefined, label: "Saídas", total: true, value: outOf(point) },
					...series(flowSeries.out),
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
			{rows.map((row, i) => (
				<div
					key={row.label}
					style={{
						alignItems: "center",
						display: "flex",
						fontSize: 12,
						gap: 8,
						marginTop: row.total && i > 0 ? 6 : 0,
						padding: "2px 0",
					}}
				>
					{row.dot && <span style={row.dot} />}
					<span
						style={{
							color: row.total ? "#f4f4f8" : "#a3a3b4",
							flex: 1,
							fontWeight: row.total ? 700 : 400,
						}}
					>
						{row.label}
					</span>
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
