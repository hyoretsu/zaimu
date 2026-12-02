import { LuArrowDownLeft, LuArrowUpRight, LuCalendarClock } from "react-icons/lu";
import { createCurrencyFormatter } from "@/lib/format-currency";
import {
	dashboardColors,
	dashboardGlassCard,
	dashboardMoney,
	useDashboardMobile,
	useEntered,
} from "./dashboard-motion";
import { DashboardSkeleton } from "./DashboardSkeleton";

interface DashboardProjectedCashFlowCardProps {
	expenses?: number;
	currencyCode?: string;
	income?: number;
	loading?: boolean;
	net?: number;
}

const copy = {
	expense: {
		color: "#ff4d6d",
		description: "Saídas superam entradas a partir de amanhã.",
		pill: ["rgba(255,77,109,.14)", "rgba(255,77,109,.38)"],
		resultLabel: "Gasto projetado",
	},
	gain: {
		color: "#22e39a",
		description: "Entradas superam saídas a partir de amanhã.",
		pill: ["rgba(34,227,154,.14)", "rgba(34,227,154,.38)"],
		resultLabel: "Saldo projetado",
	},
	neutral: {
		color: "#a3a3b4",
		description: "Entradas e saídas se equilibram a partir de amanhã.",
		pill: ["rgba(255,255,255,.06)", "rgba(255,255,255,.12)"],
		resultLabel: "Fluxo projetado",
	},
} as const;

export function DashboardProjectedCashFlowCard({
	expenses,
	income,
	currencyCode = "BRL",
	loading = false,
	net = 0,
}: DashboardProjectedCashFlowCardProps) {
	const mobile = useDashboardMobile();
	const entered = useEntered();
	const currency = createCurrencyFormatter(currencyCode);
	// The loading state mirrors the design's sample: an expense-leaning projection.
	const kind = loading ? "expense" : net > 0 ? "gain" : net < 0 ? "expense" : "neutral";
	const text = copy[kind];
	const pIn = loading ? 1200 : (income ?? 0);
	const pOut = loading ? 2845.1 : (expenses ?? 0);
	const description =
		!loading && pIn + pOut === 0 ? "Sem previsões cadastradas para este mês." : text.description;
	const money = (value: number, color: string) => (
		<span
			style={{
				...dashboardMoney,
				color,
				fontSize: 22,
				fontVariantNumeric: "tabular-nums",
				fontWeight: 700,
				letterSpacing: "-0.02em",
				lineHeight: 1.3,
			}}
		>
			{loading ? <DashboardSkeleton width={94} /> : currency.format(value)}
		</span>
	);
	return (
		<section
			aria-label="Fluxo projetado até fim do mês"
			style={dashboardGlassCard(mobile, { animationDelay: ".3s" })}
		>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex items-start gap-3">
					<span
						className="flex size-9 shrink-0 items-center justify-center rounded-xl"
						style={{
							background: "oklch(0.6 0.2 285 / .2)",
							border: "1px solid oklch(0.7 0.18 285 / .38)",
							color: dashboardColors.accent,
						}}
					>
						<LuCalendarClock aria-hidden="true" size={18} />
					</span>
					<div className="flex flex-col gap-[3px]">
						<h2 className="m-0 text-[15px] font-bold" style={{ color: dashboardColors.text }}>
							Projeção até fim do mês
						</h2>
						<p className="m-0 text-[13px]" style={{ color: dashboardColors.muted }}>
							{loading ? <DashboardSkeleton height="0.75em" width={220} /> : description}
						</p>
					</div>
				</div>
				<span
					className="rounded-full px-3 py-1.5 text-[12px] font-bold"
					style={{
						background: text.pill[0],
						border: `1px solid ${text.pill[1]}`,
						color: text.color,
					}}
				>
					{text.resultLabel}
				</span>
			</div>
			<div
				style={{
					display: "grid",
					gap: mobile ? 14 : 16,
					gridTemplateColumns: mobile ? "1fr 1fr" : "repeat(3,minmax(0,1fr))",
				}}
			>
				<div className="flex flex-col gap-1.5">
					<span
						className="flex items-center gap-1.5 text-[12px]"
						style={{ color: dashboardColors.muted }}
					>
						<LuArrowDownLeft aria-hidden="true" size={14} strokeWidth={2.2} />
						Entradas previstas
					</span>
					{money(pIn, "#22e39a")}
				</div>
				<div className="flex flex-col gap-1.5">
					<span
						className="flex items-center gap-1.5 text-[12px]"
						style={{ color: dashboardColors.muted }}
					>
						<LuArrowUpRight aria-hidden="true" size={14} strokeWidth={2.2} />
						Saídas previstas
					</span>
					{money(pOut, "#ff4d6d")}
				</div>
				<div className="flex flex-col gap-1.5">
					<span className="text-[12px]" style={{ color: dashboardColors.muted }}>
						{text.resultLabel}
					</span>
					{money(Math.abs(loading ? pIn - pOut : net), dashboardColors.text)}
				</div>
			</div>
			<div className="flex flex-col gap-2">
				<div className="flex h-2 gap-[3px] overflow-hidden rounded-full">
					<div
						style={{
							background: "#22e39a",
							borderRadius: 99,
							flex: `${pIn * (entered ? 1 : 0) + 0.0001} 1 0`,
							transition: "flex .9s cubic-bezier(.22,.8,.3,1)",
						}}
					/>
					<div
						style={{
							background: "#ff4d6d",
							borderRadius: 99,
							flex: `${pOut * (entered ? 1 : 0) + 0.0001} 1 0`,
							transition: "flex .9s cubic-bezier(.22,.8,.3,1)",
						}}
					/>
				</div>
				<div className="flex justify-between text-[11px]" style={{ color: dashboardColors.dim }}>
					<span>Entradas</span>
					<span>Saídas</span>
				</div>
			</div>
		</section>
	);
}
