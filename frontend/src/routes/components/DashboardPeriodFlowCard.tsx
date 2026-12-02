import type { CSSProperties, ReactNode } from "react";
import { LuArrowDownLeft, LuArrowUpRight, LuTrendingUp } from "react-icons/lu";
import { createCurrencyFormatter } from "@/lib/format-currency";
import {
	dashboardColors,
	dashboardEntrance,
	dashboardGlassCard,
	dashboardMoney,
	useDashboardMobile,
	useEntered,
} from "./dashboard-motion";
import { DashboardSkeleton } from "./DashboardSkeleton";

interface DashboardPeriodFlowCardProps {
	currencyCode?: string;
	income?: number;
	expenses?: number;
	loading?: boolean;
	net?: number;
	recurringIncome?: number;
	recurringExpenses?: number;
	isCurrentMonth?: boolean;
}

function StatCard({
	children,
	chip,
	delay,
	label,
	style,
}: {
	children: ReactNode;
	chip: ReactNode;
	delay: number;
	label: string;
	style?: CSSProperties;
}) {
	return (
		<article
			style={{
				...dashboardGlassCard(false, {
					animation: dashboardEntrance(delay),
					borderRadius: 26,
					gap: 12,
					padding: 18,
				}),
				...style,
			}}
		>
			<div className="flex items-center gap-2.5">
				{chip}
				<span
					className="text-[14px] font-semibold whitespace-nowrap"
					style={{ color: dashboardColors.text }}
				>
					{label}
				</span>
			</div>
			{children}
		</article>
	);
}

function Chip({ children, style }: { children: ReactNode; style: CSSProperties }) {
	return (
		<span className="flex size-[34px] shrink-0 items-center justify-center rounded-[11px]" style={style}>
			{children}
		</span>
	);
}

export function DashboardPeriodFlowCard({
	income,
	currencyCode = "BRL",
	expenses,
	net,
	recurringIncome,
	recurringExpenses,
	isCurrentMonth = false,
	loading = false,
}: DashboardPeriodFlowCardProps) {
	const mobile = useDashboardMobile();
	const entered = useEntered();
	const currency = createCurrencyFormatter(currencyCode);
	const money = (value = 0) => currency.format(value);
	const signed = (value = 0) =>
		`${value > 0 ? "+" : value < 0 ? "−" : ""}${currency.format(Math.abs(value))}`;
	const suffix = isCurrentMonth ? " do mês" : "";
	const positive = (net ?? 0) >= 0;
	const ratio = (income ?? 0) > 0 ? Math.min(1, (expenses ?? 0) / (income ?? 0)) : 0;
	const spentLabel =
		(income ?? 0) > 0
			? `Você gastou ${Math.round(((expenses ?? 0) / (income ?? 0)) * 100)}% do que entrou`
			: (expenses ?? 0) > 0
				? "Sem entradas no período"
				: isCurrentMonth
					? "Nenhuma movimentação neste mês"
					: "Nenhuma movimentação no período";
	const valueStyle = (size: number, color: string): CSSProperties => ({
		...dashboardMoney,
		color,
		fontSize: size,
		fontVariantNumeric: "tabular-nums",
		fontWeight: 700,
		letterSpacing: "-0.025em",
		lineHeight: 1.3,
		margin: 0,
	});
	const amount = (value: number | undefined, size: number, color: string, withSign = false) => (
		<p style={valueStyle(size, color)}>
			{loading ? <DashboardSkeleton width={94} /> : withSign ? signed(value) : money(value)}
		</p>
	);
	const recurring = (value: number | undefined) => (
		<p className="m-0 text-[12px]" style={{ color: dashboardColors.muted }}>
			Recorrentes:{" "}
			<strong
				style={{
					...dashboardMoney,
					color: dashboardColors.text,
					display: "inline-block",
					fontWeight: 600,
				}}
			>
				{loading ? <DashboardSkeleton width={94} /> : money(value)}
			</strong>
		</p>
	);
	const statSize = mobile ? 20 : 26;
	return (
		<section
			aria-label={isCurrentMonth ? "Fluxo do mês" : "Fluxo do período"}
			className="leading-[normal]"
			style={
				mobile
					? { display: "grid", gap: 12, gridTemplateColumns: "1fr 1fr" }
					: { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))" }
			}
		>
			<StatCard
				chip={
					<Chip style={{ background: "#ffd23f", color: "#2a2200" }}>
						<LuArrowDownLeft aria-hidden="true" size={17} strokeWidth={2.4} />
					</Chip>
				}
				delay={0.15}
				label={`Entradas${suffix}`}
			>
				{amount(income, statSize, dashboardColors.text)}
				{recurring(recurringIncome)}
			</StatCard>
			<StatCard
				chip={
					<Chip
						style={{
							background: "rgba(255,77,109,.16)",
							border: "1px solid rgba(255,77,109,.35)",
							color: "#ff4d6d",
						}}
					>
						<LuArrowUpRight aria-hidden="true" size={17} strokeWidth={2.4} />
					</Chip>
				}
				delay={0.2}
				label={`Saídas${suffix}`}
			>
				{amount(expenses, statSize, dashboardColors.text)}
				{recurring(recurringExpenses)}
			</StatCard>
			<StatCard
				chip={
					<Chip
						style={{
							background: positive ? "rgba(34,227,154,.16)" : "rgba(255,77,109,.16)",
							border: `1px solid ${positive ? "rgba(34,227,154,.35)" : "rgba(255,77,109,.35)"}`,
							color: positive ? "#22e39a" : "#ff4d6d",
						}}
					>
						<LuTrendingUp aria-hidden="true" size={17} strokeWidth={2.2} />
					</Chip>
				}
				delay={0.25}
				label={`Resultado${isCurrentMonth ? " do mês" : " do período"}`}
				style={mobile ? { gridColumn: "span 2" } : undefined}
			>
				{amount(net, mobile ? 22 : 26, positive ? "#22e39a" : "#ff4d6d", true)}
				<div className="flex flex-col gap-1.5">
					<div
						className="h-1.5 overflow-hidden rounded-full"
						style={{ background: "rgba(255,255,255,.08)" }}
					>
						<div
							style={{
								background: "linear-gradient(90deg,#ffd23f,#ff9f2e)",
								borderRadius: 99,
								height: "100%",
								transition: "width .9s cubic-bezier(.22,.8,.3,1)",
								width: `${(loading ? 0.63 : ratio) * 100 * (entered ? 1 : 0)}%`,
							}}
						/>
					</div>
					<p className="m-0 text-[12px]" style={{ color: dashboardColors.muted }}>
						{loading ? <DashboardSkeleton height="0.75em" width={170} /> : spentLabel}
					</p>
				</div>
			</StatCard>
		</section>
	);
}
