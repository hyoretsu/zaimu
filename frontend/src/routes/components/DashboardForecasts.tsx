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
import { Skeleton } from "@/components/ui/Skeleton";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import type { Dashboard } from "@/lib/api";
import { dashboardRowClass } from "./dashboard-motion";
import { DashboardEmptyList } from "./DashboardEmptyList";
import { DashboardForecastItem } from "./DashboardForecastItem";
import { DashboardListCard } from "./DashboardListCard";

function nextMonthStart(now = new Date()) {
	return new Date(now.getFullYear(), now.getMonth() + 1, 1);
}

export function DashboardForecasts({
	forecasts = [],
	currencyCode = "BRL",
	loading = false,
}: Partial<Pick<Dashboard, "forecasts">> & { currencyCode?: string; loading?: boolean }) {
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
					<Button
						className="cursor-pointer"
						onClick={() => setOpen(true)}
						size="sm"
						variant="outline"
					>
						Ver todas
					</Button>
				}
				description="Entradas e saídas previstas por data. Assinaturas do cartão compõem as faturas."
				icon={LuCalendarClock}
				index={8}
				title="Previsões e faturas"
			>
				<div className="space-y-2">
					{loading &&
						[1, 2, 3].map(item => (
							<div className={dashboardRowClass} key={item}>
								<Skeleton className="size-11 shrink-0 rounded-xl" />
								<div className="flex-1 space-y-1.5">
									<Skeleton className="h-4 w-36 max-w-[60%]" />
									<Skeleton className="h-3 w-24" />
								</div>
								<Skeleton className="h-5 w-20" />
							</div>
						))}
					{forecasts.slice(0, 4).map(forecast => (
						<DashboardForecastItem
							currencyCode={currencyCode}
							forecast={forecast}
							key={forecast.id}
							variant="compact"
						/>
					))}
					{!loading && !forecasts.length && (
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
