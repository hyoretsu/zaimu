import type { ReactNode } from "react";
import { LuArrowDownLeft, LuArrowUpRight, LuScale } from "react-icons/lu";
import { Skeleton } from "@/components/ui/Skeleton";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { cn } from "@/lib/utils";
import { dashboardStagger } from "./dashboard-motion";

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
	index,
	label,
}: {
	children: ReactNode;
	chip: ReactNode;
	index: number;
	label: string;
}) {
	return (
		<article
			className="dash-rise bg-card ring-foreground/10 relative flex min-w-0 flex-col gap-3 overflow-hidden rounded-3xl p-4 ring-1 transition-transform duration-200 hover:-translate-y-0.5 sm:p-5"
			style={dashboardStagger(index)}
		>
			<div className="flex items-center gap-2.5">
				{chip}
				<span className="truncate text-sm font-semibold">{label}</span>
			</div>
			{children}
		</article>
	);
}

function Chip({ children, className }: { children: ReactNode; className: string }) {
	return (
		<span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", className)}>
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
	const currency = createCurrencyFormatter(currencyCode);
	const money = (value = 0) => currency.format(value);
	const suffix = isCurrentMonth ? " do mês" : "";
	const positive = (net ?? 0) >= 0;
	const spent = (income ?? 0) > 0 ? Math.min(((expenses ?? 0) / (income ?? 0)) * 100, 100) : 0;
	const spentLabel =
		(income ?? 0) > 0
			? `Você gastou ${Math.round(((expenses ?? 0) / (income ?? 0)) * 100)}% das entradas`
			: (expenses ?? 0) > 0
				? "Sem entradas no período"
				: "Nenhuma movimentação no período";
	const amount = (value: number | undefined, className?: string) =>
		loading ? (
			<Skeleton aria-hidden="true" className="h-8 w-36 max-w-full" />
		) : (
			<p
				className={cn(
					"z-money truncate text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl",
					className,
				)}
			>
				{money(value)}
			</p>
		);
	return (
		<section
			aria-label={isCurrentMonth ? "Fluxo do mês" : "Fluxo do período"}
			className="grid min-w-0 gap-3 sm:grid-cols-3 sm:gap-4"
		>
			<StatCard
				chip={
					<Chip className="bg-brand-yellow text-brand-ink">
						<LuArrowDownLeft aria-hidden="true" className="size-4" />
					</Chip>
				}
				index={1}
				label={`Entradas${suffix}`}
			>
				{amount(income)}
				{loading ? (
					<Skeleton aria-hidden="true" className="h-4 w-28" />
				) : (
					<p className="text-muted-foreground text-xs">
						Recorrentes:{" "}
						<strong className="z-money text-foreground font-semibold">
							{money(recurringIncome)}
						</strong>
					</p>
				)}
			</StatCard>
			<StatCard
				chip={
					<Chip className="bg-rose-500/15 text-rose-500 ring-1 ring-rose-500/35">
						<LuArrowUpRight aria-hidden="true" className="size-4" />
					</Chip>
				}
				index={2}
				label={`Saídas${suffix}`}
			>
				{amount(expenses)}
				{loading ? (
					<Skeleton aria-hidden="true" className="h-4 w-28" />
				) : (
					<p className="text-muted-foreground text-xs">
						Recorrentes:{" "}
						<strong className="z-money text-foreground font-semibold">
							{money(recurringExpenses)}
						</strong>
					</p>
				)}
			</StatCard>
			<StatCard
				chip={
					<Chip
						className={
							positive
								? "bg-emerald-500/15 text-emerald-500 ring-1 ring-emerald-500/35"
								: "bg-rose-500/15 text-rose-500 ring-1 ring-rose-500/35"
						}
					>
						<LuScale aria-hidden="true" className="size-4" />
					</Chip>
				}
				index={3}
				label={`Resultado${suffix}`}
			>
				{amount(net, positive ? "text-emerald-500" : "text-rose-500")}
				{loading ? (
					<Skeleton aria-hidden="true" className="h-4 w-40 max-w-full" />
				) : (
					<div className="flex flex-col gap-1.5">
						<div className="bg-muted h-1.5 overflow-hidden rounded-full">
							<div
								className={cn(
									"dash-grow h-full rounded-full",
									spent >= 100 ? "bg-rose-500" : "bg-primary",
								)}
								style={{ ...dashboardStagger(3), width: `${spent}%` }}
							/>
						</div>
						<p className="text-muted-foreground text-xs">{spentLabel}</p>
					</div>
				)}
			</StatCard>
		</section>
	);
}
