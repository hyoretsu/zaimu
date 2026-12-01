import { isForeign, OwnerBadge, useOwnerStripe } from "@/components/sharing";
import type { Dashboard } from "@/lib/api";
import { formatLocalDate } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { dashboardRowClass } from "./dashboard-motion";

const forecastTypeLabels = {
	CARD: "Gasto previsto",
	LOAN: "Parcela de empréstimo",
	RECURRING: "Lançamento recorrente",
	SALARY: "Salário",
	SUBSCRIPTION: "Assinatura",
	TRANSACTION: "Movimentação agendada",
} satisfies Record<Dashboard["forecasts"][number]["type"], string>;

export function DashboardForecastItem({
	forecast,
	currencyCode = "BRL",
	variant,
}: {
	currencyCode?: string;
	forecast: Dashboard["forecasts"][number];
	variant: "compact" | "detailed";
}) {
	const ownerStripe = useOwnerStripe();
	const currency = createCurrencyFormatter(currencyCode);
	const occurrence = new Date(`${forecast.date}T12:00:00`);
	const name = forecast.type === "CARD" ? `Fatura ${forecast.name}` : forecast.name;
	const isIncome = forecast.direction === "INCOME";
	const amount = `${forecast.amount === 0 ? "" : isIncome ? "+" : "-"}${currency.format(Math.abs(forecast.amount))}`;
	const badge = isForeign(forecast) ? (
		<OwnerBadge access={forecast.access} className="mt-1" ownerId={forecast.ownerId} />
	) : null;
	const stripe = ownerStripe(forecast);
	const amountClassName = isIncome ? "text-emerald-500" : "text-rose-500";
	if (variant === "detailed") {
		return (
			<article
				className={`bg-card grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border p-3 ${stripe}`}
			>
				<time
					className="bg-muted flex min-w-12 flex-col rounded-lg px-2 py-1.5 text-center leading-tight"
					dateTime={forecast.date}
				>
					<span className="text-lg font-semibold tabular-nums">{forecast.date.slice(8, 10)}</span>
					<span className="text-muted-foreground text-xs uppercase">
						{new Intl.DateTimeFormat("pt-BR", { month: "short" })
							.format(occurrence)
							.replace(".", "")}
					</span>
				</time>
				<div className="min-w-0">
					<p className="truncate font-medium">{name}</p>
					{badge}
					<p className="text-muted-foreground mt-0.5 text-xs">
						{forecastTypeLabels[forecast.type]} ·{" "}
						{formatLocalDate(forecast.date, {
							day: "2-digit",
							month: "2-digit",
							year: "numeric",
						})}
					</p>
				</div>
				<strong className={`z-money text-right text-sm tabular-nums ${amountClassName}`}>
					{amount}
				</strong>
			</article>
		);
	}
	return (
		<article className={`${dashboardRowClass} ${stripe}`}>
			<time
				className="bg-muted/50 flex size-11 shrink-0 flex-col items-center justify-center rounded-xl border leading-none"
				dateTime={forecast.date}
			>
				<strong className="text-base tabular-nums">{forecast.date.slice(8, 10)}</strong>
				<span className="text-muted-foreground mt-1 text-[0.625rem] font-semibold uppercase">
					{new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(occurrence).replace(".", "")}
				</span>
			</time>
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-semibold">{name}</p>
				{badge}
				<p className="text-muted-foreground text-xs">{forecastTypeLabels[forecast.type]}</p>
			</div>
			<strong className={`z-money shrink-0 text-right text-sm tabular-nums ${amountClassName}`}>
				{amount}
			</strong>
		</article>
	);
}
