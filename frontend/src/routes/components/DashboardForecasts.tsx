import { Link } from "@tanstack/react-router";
import { LuArrowRight, LuCalendarClock } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import type { Dashboard } from "@/lib/api";
import { DashboardEmptyList } from "./DashboardEmptyList";
import { DashboardForecastItem } from "./DashboardForecastItem";
import {
	dashboardListButtonClass,
	DashboardListCard,
	dashboardListRowClass,
	DashboardListSkeleton,
} from "./DashboardListCard";

function nextMonthStart(now = new Date()) {
	return new Date(now.getFullYear(), now.getMonth() + 1, 1);
}

export function DashboardForecasts({
	forecasts = [],
	currencyCode = "BRL",
	loading = false,
	unavailable = false,
}: Partial<Pick<Dashboard, "forecasts">> & {
	currencyCode?: string;
	loading?: boolean;
	unavailable?: boolean;
}) {
	const [panel, setPanel] = useUrlModalSelection("panel");
	const open = panel === "forecasts";
	const setOpen = (open: boolean) => setPanel(open ? "forecasts" : null);
	const nextMonth = nextMonthStart();
	const nextMonthKey = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}`;
	const nextMonthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(nextMonth);
	const scheduled = forecasts.filter(
		forecast => forecast.type === "TRANSACTION" && forecast.date.startsWith(nextMonthKey),
	);
	const others = forecasts.filter(forecast => !scheduled.includes(forecast));
	return (
		<>
			<DashboardListCard
				action={
					<button className={dashboardListButtonClass} onClick={() => setOpen(true)} type="button">
						Ver todas
					</button>
				}
				description="Entradas e saídas previstas por data. Assinaturas do cartão compõem as faturas."
				icon={LuCalendarClock}
				title="Previsões e faturas"
			>
				<div className="flex flex-col gap-1.5">
					{loading &&
						[1, 2, 3, 4].map(item => (
							<div className={dashboardListRowClass} key={item}>
								<span className="size-11 shrink-0" />
								<div className="min-w-0 flex-1">
									<p className="m-0">
										<DashboardListSkeleton width={130} />
									</p>
									<p className="mt-0.5 mb-0">
										<DashboardListSkeleton height="0.7em" width={80} />
									</p>
								</div>
								<DashboardListSkeleton width={70} />
							</div>
						))}
					{!loading &&
						!unavailable &&
						forecasts
							.slice(0, 4)
							.map(forecast => (
								<DashboardForecastItem
									currencyCode={currencyCode}
									forecast={forecast}
									key={forecast.id}
									variant="compact"
								/>
							))}
					{!loading && unavailable && (
						<DashboardEmptyList
							description="Previsões consolidadas aguardam cotações."
							icon={LuCalendarClock}
							title="Previsões indisponíveis"
						/>
					)}
					{!loading && !unavailable && !forecasts.length && (
						<DashboardEmptyList
							description="Recorrências, faturas e parcelas aparecem aqui assim que forem cadastradas."
							icon={LuCalendarClock}
							title="Nenhum compromisso futuro"
						/>
					)}
				</div>
			</DashboardListCard>
			<Dialog onOpenChange={setOpen} open={open} url={{ parameter: "panel", value: "forecasts" }}>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Previsões e faturas</DialogTitle>
						<DialogDescription>
							Faturas mostram o saldo restante previsto, incluindo assinaturas e parcelas, com
							pagamentos abatidos. Valores podem mudar até o fechamento.
						</DialogDescription>
					</DialogHeader>
					<DialogBody>
						<div>
							<div className="space-y-3 pr-3">
								{!forecasts.length && (
									<p className="text-muted-foreground text-sm">
										Nenhum compromisso futuro.
									</p>
								)}
								{scheduled.length > 0 && (
									<section
										aria-label={`Movimentações agendadas de ${nextMonthLabel}`}
										className="space-y-3"
									>
										<h3 className="text-muted-foreground text-xs font-semibold uppercase">
											Agendadas para {nextMonthLabel}
										</h3>
										{scheduled.map(forecast => (
											<DashboardForecastItem
												currencyCode={currencyCode}
												forecast={forecast}
												key={forecast.id}
												variant="detailed"
											/>
										))}
										{others.length > 0 && (
											<h3 className="text-muted-foreground pt-2 text-xs font-semibold uppercase">
												Demais previsões
											</h3>
										)}
									</section>
								)}
								{others.map(forecast => (
									<DashboardForecastItem
										currencyCode={currencyCode}
										forecast={forecast}
										key={forecast.id}
										variant="detailed"
									/>
								))}
							</div>
						</div>
					</DialogBody>
					<DialogFooter>
						<Button asChild variant="outline">
							<Link to="/credit-cards">
								Abrir faturas <LuArrowRight />
							</Link>
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
