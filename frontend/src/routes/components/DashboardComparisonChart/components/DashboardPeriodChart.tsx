import { useState } from "react";
import {
	balanceSeries,
	chartColors,
	flowSeries,
	inOf,
	nice,
	outOf,
	skeletonBarHeights,
	smoothPath,
	stackBalances,
} from "./chart-math";
import { ChartHoverTooltip } from "./ChartHoverTooltip";
import type { ChartPoint, DashboardChartKind, FlowKey } from "./types";

interface DashboardPeriodChartProps {
	compact: (value: number) => string;
	/** Index of the period that contains today, or -1. */
	current: number;
	empty: boolean;
	/** Period count, used to size the loading skeleton. */
	expected: number;
	flow: FlowKey;
	format: (value: number, sign?: boolean) => string;
	hidden: boolean;
	kind: DashboardChartKind;
	loading: boolean;
	mobile: boolean;
	points: ChartPoint[];
}

const shimmer = {
	animation: "zShim 1.5s ease-in-out infinite",
	background:
		"linear-gradient(90deg,rgba(255,255,255,.05) 25%,rgba(255,255,255,.13) 50%,rgba(255,255,255,.05) 75%)",
	backgroundSize: "200% 100%",
	display: "inline-block",
	verticalAlign: "middle",
} as const;

export function DashboardPeriodChart({
	compact,
	current,
	empty,
	expected,
	flow,
	format,
	hidden,
	kind,
	loading,
	mobile,
	points,
}: DashboardPeriodChartProps) {
	const [hover, setHover] = useState<number | null>(null);
	const balances = kind === "balances";
	const n = points.length;
	const noChart = loading || empty;
	const H = mobile ? 200 : 280;
	const xOf = (i: number) => ((i + 0.5) / n) * 1000;
	const hv = noChart || hover === null || hover >= n ? null : hover;
	const flowValue = (point: ChartPoint) => (flow === "in" ? inOf(point) : outOf(point));

	const shownBalances = balanceSeries.filter(({ key }) => points.some(point => point[key] !== 0));
	const stack = stackBalances(
		points,
		shownBalances.map(({ key }) => key),
	);
	const patMax = Math.max(stack.max, ...points.map(point => point.patrimonio));
	const patMin = Math.min(stack.min, ...points.map(point => point.patrimonio));
	const yMax = balances
		? nice(patMax * 1.05)
		: nice(Math.max(0, ...points.map(point => Math.max(inOf(point), outOf(point)))) * 1.08);
	const yMin = balances && patMin < 0 ? -nice(-patMin * 1.05) : 0;
	const yOf = (value: number) => 260 - ((value - yMin) / (yMax - yMin)) * 260;
	const linePoints = points.map((point, i): [number, number] => [xOf(i), yOf(point.patrimonio)]);
	const line = balances && !noChart && n > 0 ? smoothPath(linePoints) : "";
	const bands = line
		? shownBalances.map(({ key }, s) => {
				const tops = stack.bands[s]!.map(({ top }, i): [number, number] => [xOf(i), yOf(top)]);
				const bases = stack.bands[s]!.map(({ base }, i): [number, number] => [xOf(i), yOf(base)]);
				const edge = smoothPath(tops);
				return {
					area: `${edge} ${smoothPath(bases.reverse()).replace(/^M/, "L")} Z`,
					color: chartColors[key],
					edge,
					key,
				};
			})
		: [];
	const flowMax = nice(Math.max(0, ...points.map(flowValue)) * 1.12);
	const active = hv ?? (current >= 0 ? current : 0);
	const every = mobile ? Math.ceil(n / 4) : n > 14 ? 2 : 1;
	const yTicks = [4, 3, 2, 1, 0].map(i =>
		loading ? null : empty ? "" : compact(yMin + ((yMax - yMin) * i) / 4),
	);
	const hoveredPoint = hv === null ? null : points[hv]!;

	const previous = active > 0 ? points[active - 1] : undefined;
	const activePoint = points[active];
	const previousValue = previous ? flowValue(previous) : 0;
	const delta = (() => {
		if (balances || !previous || !activePoint || previousValue === 0) return null;
		const percent = ((flowValue(activePoint) - previousValue) / previousValue) * 100;
		const good = flow === "in" ? percent >= 0 : percent <= 0;
		return {
			good,
			period: `${activePoint.label} vs ${previous.label}`,
			text: `${percent >= 0 ? "↑ " : "↓ "}${Math.abs(percent).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`,
		};
	})();

	return (
		<div style={{ display: "flex", gap: 10 }}>
			<div
				style={{
					color: "#75758a",
					display: mobile || !balances || empty ? "none" : "flex",
					filter: "var(--zb)",
					flexDirection: "column",
					flexShrink: 0,
					fontSize: 11,
					fontVariantNumeric: "tabular-nums",
					height: H,
					justifyContent: "space-between",
					margin: "-7px 0 23px",
					opacity: "var(--zo)",
					textAlign: "right",
					transition: "filter .55s cubic-bezier(.22,.8,.3,1),opacity .55s ease",
					width: 64,
				}}
			>
				{yTicks.map((tick, i) => (
					<span key={i}>
						{tick === null ? (
							<span style={{ ...shimmer, borderRadius: 8, height: "0.8em", width: 44 }} />
						) : (
							tick
						)}
					</span>
				))}
			</div>
			<div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 8, minWidth: 0 }}>
				<div
					onMouseLeave={() => setHover(null)}
					style={{ height: H, marginTop: 18, position: "relative" }}
				>
					{loading && (
						<div
							style={{
								alignItems: "flex-end",
								display: "flex",
								gap: 10,
								inset: 0,
								padding: "0 6px",
								position: "absolute",
								zIndex: 2,
							}}
						>
							{skeletonBarHeights
								.slice(0, Math.max(4, loading ? expected : n))
								.map((height, i) => (
									<div
										key={i}
										style={{
											...shimmer,
											borderRadius: mobile ? 8 : 14,
											flex: 1,
											height: `${height}%`,
										}}
									/>
								))}
						</div>
					)}
					{empty && !loading && (
						<div
							style={{
								alignItems: "center",
								display: "flex",
								flexDirection: "column",
								gap: 10,
								inset: 0,
								justifyContent: "center",
								padding: 20,
								position: "absolute",
								textAlign: "center",
								zIndex: 2,
							}}
						>
							<span
								style={{
									alignItems: "center",
									background: "oklch(0.6 0.2 285 / .14)",
									border: "1px solid oklch(0.7 0.18 285 / .3)",
									borderRadius: 18,
									color: "oklch(0.76 0.17 285)",
									display: "flex",
									height: 52,
									justifyContent: "center",
									width: 52,
								}}
							>
								<svg
									fill="none"
									height="22"
									stroke="currentColor"
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth="2"
									viewBox="0 0 24 24"
									width="22"
								>
									<path d="M3 3v16a2 2 0 0 0 2 2h16" />
									<path d="m19 9-5 5-4-4-3 3" />
								</svg>
							</span>
							<p style={{ color: "#f4f4f8", fontSize: 15, fontWeight: 700, margin: 0 }}>
								Sem dados ainda
							</p>
							<p style={{ color: "#8b8b9e", fontSize: 13, margin: 0 }}>
								Registre sua primeira transação.
							</p>
						</div>
					)}
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							inset: 0,
							justifyContent: "space-between",
							opacity: balances ? 1 : 0,
							pointerEvents: "none",
							position: "absolute",
							transition: "opacity .3s",
						}}
					>
						{yTicks.map((_, i) => (
							<div
								key={i}
								style={{ borderTop: "1px dashed rgba(255,255,255,.14)", height: 0 }}
							/>
						))}
					</div>
					{current >= 0 && (
						<div
							style={{
								borderLeft: "1px dashed rgba(255,255,255,.22)",
								bottom: 0,
								left: `${xOf(current) / 10}%`,
								pointerEvents: "none",
								position: "absolute",
								top: 0,
								width: 0,
								zIndex: 1,
							}}
						>
							<span
								style={{
									color: "#a3a3b4",
									fontSize: 11,
									fontWeight: 600,
									left: "50%",
									position: "absolute",
									top: -4,
									transform: "translate(-50%,-100%)",
									whiteSpace: "nowrap",
								}}
							>
								Hoje
							</span>
						</div>
					)}

					{balances && !noChart && n > 0 && (
						<>
							<svg
								preserveAspectRatio="none"
								style={{
									height: "100%",
									inset: 0,
									overflow: "visible",
									position: "absolute",
									width: "100%",
								}}
								viewBox="0 0 1000 260"
							>
								<defs>
									{bands.map(band => (
										<pattern
											height="9"
											id={`zHatch-${band.key}`}
											key={band.key}
											patternTransform="rotate(45)"
											patternUnits="userSpaceOnUse"
											width="9"
										>
											<line
												stroke={band.color}
												strokeOpacity=".7"
												strokeWidth="2"
												x1="0"
												x2="0"
												y1="0"
												y2="9"
											/>
										</pattern>
									))}
									{bands.map(band => (
										<linearGradient
											id={`zFill-${band.key}`}
											key={band.key}
											x1="0"
											x2="0"
											y1="0"
											y2="1"
										>
											<stop offset="0" stopColor={band.color} stopOpacity=".24" />
											<stop offset="1" stopColor={band.color} stopOpacity=".04" />
										</linearGradient>
									))}
								</defs>
								{bands.map((band, s) => (
									<g
										key={band.key}
										style={{ animation: `zFade 1.2s ${0.4 + s * 0.12}s both` }}
									>
										<path d={band.area} fill={`url(#zFill-${band.key})`} />
										<path d={band.area} fill={`url(#zHatch-${band.key})`} />
										<path
											d={band.edge}
											fill="none"
											stroke={band.color}
											strokeOpacity=".55"
											strokeWidth={1.5}
											vectorEffect="non-scaling-stroke"
										/>
									</g>
								))}
								<path
									d={line}
									fill="none"
									pathLength={1}
									stroke="#c4b5fd"
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={3.5}
									style={{
										animation: "zDraw 1.4s cubic-bezier(.6,0,.2,1) forwards",
										strokeDasharray: 1,
										strokeDashoffset: 1,
									}}
									vectorEffect="non-scaling-stroke"
								/>
							</svg>
							{hv !== null && (
								<span
									style={{
										animation: "zPop .25s ease",
										background: "#c4b5fd",
										border: "2px solid #0b0b10",
										borderRadius: 2,
										height: 12,
										left: `${xOf(hv) / 10}%`,
										margin: "-6px 0 0 -6px",
										pointerEvents: "none",
										position: "absolute",
										top: `${yOf(points[hv]!.patrimonio) / 2.6}%`,
										width: 12,
										zIndex: 2,
									}}
								/>
							)}
						</>
					)}

					{!balances && !noChart && (
						<div style={{ display: "flex", inset: 0, position: "absolute" }}>
							{points.map((point, i) => {
								const on = i === active;
								const value = flowValue(point);
								return (
									<div
										key={point.startDate}
										style={{
											alignItems: "flex-end",
											boxSizing: "border-box",
											display: "flex",
											flex: 1,
											height: "100%",
											padding: mobile ? "0 2px" : "0 4px",
										}}
									>
										<div
											style={{
												animation: `zGrow .8s ${i * 0.04}s cubic-bezier(.22,1,.36,1) both`,
												background: "rgba(255,255,255,.07)",
												border: `1px solid ${on ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.1)"}`,
												borderRadius: mobile ? 8 : 14,
												boxShadow: on
													? "0 12px 28px -14px rgba(255,255,255,.35)"
													: "none",
												display: "flex",
												height: `${(Math.max(0, value) / flowMax) * 100}%`,
												justifyContent: "center",
												overflow: "hidden",
												position: "relative",
												transformOrigin: "bottom",
												transition:
													"height .6s cubic-bezier(.22,1,.36,1), border-color .35s",
												width: "100%",
											}}
										>
											<div
												style={{
													display: "flex",
													// Dimming by brightness keeps each hue readable; opacity would muddy it into the dark card.
													filter: on ? "none" : "brightness(.78) saturate(1.15)",
													flexDirection: "column-reverse",
													inset: 0,
													position: "absolute",
													transition: "filter .35s",
												}}
											>
												{flowSeries[flow].map(({ key }) => {
													const part = Math.max(0, point[key]);
													return part > 0 ? (
														<span
															key={key}
															style={{
																background: `linear-gradient(180deg,color-mix(in oklch,${chartColors[key]} 80%,white),color-mix(in oklch,${chartColors[key]} 90%,black))`,
																borderTop: "1px solid rgba(11,11,16,.45)",
																flex: `${part} 0 0`,
																minHeight: 0,
															}}
														/>
													) : null;
												})}
											</div>
											<span
												aria-hidden
												style={{
													background:
														"linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,0) 40%)",
													borderRadius: "inherit",
													boxShadow: on
														? "inset 0 1px 0 rgba(255,255,255,.35)"
														: "inset 0 1px 0 rgba(255,255,255,.05)",
													inset: 0,
													pointerEvents: "none",
													position: "absolute",
												}}
											/>
											<span
												style={{
													color: on ? "#fff" : "#e4e4ec",
													display: mobile && !on ? "none" : "block",
													filter: "var(--zb)",
													fontSize: 11,
													fontWeight: 600,
													marginTop: 8,
													position: "relative",
													textShadow: "0 1px 3px rgba(0,0,0,.55)",
													transition: "color .3s, filter .55s",
													whiteSpace: "nowrap",
												}}
											>
												{hidden ? "" : compact(value).replace(/^R\$\s?/, "")}
											</span>
										</div>
									</div>
								);
							})}
						</div>
					)}

					<div style={{ display: "flex", inset: 0, position: "absolute" }}>
						{noChart
							? null
							: points.map((point, i) => (
									<div
										key={point.startDate}
										onClick={() => setHover(i)}
										onMouseEnter={() => setHover(i)}
										style={{
											background:
												hv === i
													? "linear-gradient(180deg,rgba(255,255,255,0),rgba(255,255,255,.05))"
													: "transparent",
											cursor: "default",
											flex: 1,
											height: "100%",
										}}
									/>
								))}
					</div>

					{hoveredPoint && hv !== null && (
						<ChartHoverTooltip
							format={format}
							kind={kind}
							left={xOf(hv) / 10}
							mobile={mobile}
							point={hoveredPoint}
							suffix={
								hv === current
									? " · Atual"
									: current >= 0 && hv > current
										? " · Projeção"
										: ""
							}
						/>
					)}
				</div>
				<div style={{ display: "flex" }}>
					{points.map((point, i) => {
						const on = !balances && i === active;
						const isCurrent = i === current;
						return (
							<span
								key={point.startDate}
								style={{
									background: on ? "oklch(0.55 0.2 285 / .18)" : "transparent",
									border: `1px solid ${on ? "oklch(0.7 0.18 285 / .4)" : "transparent"}`,
									borderRadius: 999,
									color: on || isCurrent ? "#f4f4f8" : "#75758a",
									flex: 1,
									fontSize: 11,
									fontWeight: on || isCurrent ? 700 : 500,
									margin: "0 3px",
									padding: "4px 0",
									textAlign: "center",
									transition: "background .3s, border-color .3s, color .3s",
									visibility: on || i % every === 0 || isCurrent ? "visible" : "hidden",
									whiteSpace: "nowrap",
								}}
							>
								{point.label}
							</span>
						);
					})}
				</div>
				{!balances && (
					<div
						style={{
							alignItems: "center",
							background: "rgba(255,255,255,.04)",
							border: "1px solid rgba(255,255,255,.06)",
							borderRadius: 14,
							display: "flex",
							gap: 10,
							marginTop: 10,
							padding: "10px 14px",
						}}
					>
						<span
							style={
								delta
									? {
											background: delta.good
												? "rgba(34,227,154,.14)"
												: "rgba(255,77,109,.14)",
											border: `1px solid ${delta.good ? "rgba(34,227,154,.3)" : "rgba(255,77,109,.3)"}`,
											borderRadius: 999,
											color: delta.good ? chartColors.renda : chartColors.recorrentes,
											fontSize: 12,
											fontWeight: 700,
											padding: "4px 10px",
										}
									: undefined
							}
						>
							{delta ? delta.text : "—"}
						</span>
						<span style={{ color: "#a3a3b4", flex: 1, fontSize: 13 }}>
							vs período anterior · {delta?.period ?? ""}
						</span>
					</div>
				)}
			</div>
		</div>
	);
}
