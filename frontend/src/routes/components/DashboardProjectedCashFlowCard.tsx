import { LuArrowDownLeft, LuArrowUpRight, LuCalendarClock } from "react-icons/lu";
import { Skeleton } from "@/components/ui/Skeleton";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { cn } from "@/lib/utils";
import { dashboardStagger } from "./dashboard-motion";

interface DashboardProjectedCashFlowCardProps {
	expenses?: number;
	currencyCode?: string;
	income?: number;
	loading?: boolean;
	net?: number;
}

export function DashboardProjectedCashFlowCard({
	expenses,
	income,
	currencyCode = "BRL",
	loading = false,
	net = 0,
}: DashboardProjectedCashFlowCardProps) {
	const currency = createCurrencyFormatter(currencyCode);
	const projectionKind = net > 0 ? "gain" : net < 0 ? "expense" : "neutral";
	const copy = {
		expense: {
			cardClassName: "bg-rose-500/5 ring-rose-500/30",
			description: "Saídas superam entradas a partir de amanhã.",
			pillClassName: "bg-rose-500/15 text-rose-500 ring-rose-500/35",
			resultLabel: "Gasto projetado",
			valueClassName: "text-rose-500",
		},
		gain: {
			cardClassName: "bg-emerald-500/5 ring-emerald-500/30",
			description: "Entradas superam saídas a partir de amanhã.",
			pillClassName: "bg-emerald-500/15 text-emerald-500 ring-emerald-500/35",
			resultLabel: "Saldo projetado",
			valueClassName: "text-emerald-500",
		},
		neutral: {
			cardClassName: "bg-muted/30 ring-foreground/10",
			description: "Entradas e saídas se equilibram a partir de amanhã.",
			pillClassName: "bg-muted text-muted-foreground ring-foreground/10",
			resultLabel: "Fluxo projetado",
			valueClassName: "text-muted-foreground",
		},
	}[projectionKind];
	const totalFlow = (income ?? 0) + (expenses ?? 0);
	const incomeShare = totalFlow > 0 ? ((income ?? 0) / totalFlow) * 100 : 50;
	const money = (value: number, className: string) =>
		loading ? (
			<Skeleton aria-hidden="true" className="h-7 w-32 max-w-full" />
		) : (
			<span className={cn("z-money truncate text-xl font-bold tracking-tight tabular-nums", className)}>
				{currency.format(value)}
			</span>
		);
	return (
		<section
			aria-label="Fluxo projetado até fim do mês"
			className={cn(
				"dash-rise flex min-w-0 flex-col gap-4 rounded-3xl p-4 ring-1 sm:p-5",
				loading ? "bg-card ring-foreground/10" : copy.cardClassName,
			)}
			style={dashboardStagger(4)}
		>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex min-w-0 items-start gap-3">
					<span className="bg-primary/15 text-primary ring-primary/30 flex size-9 shrink-0 items-center justify-center rounded-xl ring-1">
						<LuCalendarClock aria-hidden="true" className="size-4.5" />
					</span>
					<div className="min-w-0">
						<h2 className="text-[0.95rem] font-bold">Projeção até fim do mês</h2>
						{loading ? (
							<Skeleton className="mt-1.5 h-4 w-56 max-w-full" />
						) : (
							<p className="text-muted-foreground mt-0.5 text-xs">{copy.description}</p>
						)}
					</div>
				</div>
				{!loading && (
					<span
						className={cn(
							"rounded-full px-3 py-1 text-xs font-semibold ring-1",
							copy.pillClassName,
						)}
					>
						{copy.resultLabel}
					</span>
				)}
			</div>
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
				<div className="flex min-w-0 flex-col gap-1.5">
					<span className="text-muted-foreground flex items-center gap-1.5 text-xs">
						<LuArrowDownLeft aria-hidden="true" className="size-3.5" /> Entradas previstas
					</span>
					{money(income ?? 0, "text-emerald-500")}
				</div>
				<div className="flex min-w-0 flex-col gap-1.5">
					<span className="text-muted-foreground flex items-center gap-1.5 text-xs">
						<LuArrowUpRight aria-hidden="true" className="size-3.5" /> Saídas previstas
					</span>
					{money(expenses ?? 0, "text-rose-500")}
				</div>
				<div className="flex min-w-0 flex-col gap-1.5">
					<span className="text-muted-foreground text-xs">{copy.resultLabel}</span>
					{money(Math.abs(net), copy.valueClassName)}
				</div>
			</div>
			<div className="flex flex-col gap-1.5">
				{loading ? (
					<Skeleton className="h-2 w-full rounded-full" />
				) : totalFlow === 0 ? (
					<div className="bg-muted h-2 rounded-full" />
				) : (
					<div className="flex h-2 gap-[3px] overflow-hidden rounded-full">
						<div
							className="dash-grow h-full rounded-full bg-emerald-500"
							style={{ ...dashboardStagger(5), width: `${incomeShare}%` }}
						/>
						<div
							className="dash-grow h-full flex-1 rounded-full bg-rose-500"
							style={dashboardStagger(5)}
						/>
					</div>
				)}
				<div className="text-muted-foreground flex justify-between text-[0.7rem]">
					<span>Entradas</span>
					<span>Saídas</span>
				</div>
			</div>
		</section>
	);
}
