import { useQuery } from "@tanstack/react-query";
import { LuCircleAlert } from "react-icons/lu";
import { guestRate } from "@/lib/currency-conversion";
import { dataService } from "@/lib/dataService";
import { getLocalDateKey } from "@/lib/date";
import { monthlyBudgetService } from "@/lib/monthly-budget-service";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { cn } from "@/lib/utils";
import { showToast } from "@/stores";
import { useCurrencyStore } from "@/stores/currency";
import { generalBudgetAvailability } from "./budget-general";
import { budgetErrorBox, budgetHint, budgetSecondaryButton } from "./budget-styles";
import { BudgetStats, BudgetStatsSkeleton } from "./BudgetStats";

/** Recurring income minus the general plan, without monthly adjustments. */
export function BudgetGeneralOverview() {
	const identity = useCacheIdentity();
	const currency = useCurrencyStore(state => state.currency);
	const ready = useCurrencyStore(state => !state.loading && state.owner === identity);
	const today = getLocalDateKey();
	const overview = useQuery({
		enabled: identity !== null && ready,
		queryFn: async () => {
			const [recurrences, budgets] = await Promise.all([
				dataService.recurrences.getAll(),
				monthlyBudgetService.getAll(),
			]);
			return generalBudgetAvailability({ budgets, currency, rate: guestRate, recurrences, today });
		},
		queryKey: [...queryKeys.dashboard.all(identity!), "budget-general", currency, today],
	});
	return (
		<section aria-label="Disponibilidade do plano geral" className="flex flex-col gap-3">
			<h2 className="m-0 text-[15px] font-bold text-[#e4e4ee] lg:text-base">
				Disponibilidade do plano geral
			</h2>
			{!ready || overview.isPending ? (
				<BudgetStatsSkeleton label="Calculando disponibilidade do plano geral" layout="page" />
			) : overview.isError ? (
				<div className={budgetErrorBox} role="alert">
					<LuCircleAlert aria-hidden="true" />
					<span className="min-w-0 flex-1 basis-48">
						Não foi possível calcular disponibilidade do plano geral.
					</span>
					<button
						className={cn(budgetSecondaryButton, "ml-auto h-[34px] text-[13px]")}
						onClick={() => {
							void overview.refetch();
							showToast("Atualização solicitada.", "info");
						}}
						type="button"
					>
						Tentar novamente
					</button>
				</div>
			) : (
				<BudgetStats
					currency={currency}
					expenses={overview.data.expenses}
					expensesLabel="Despesas planejadas"
					income={overview.data.income}
					incomeLabel="Renda fixa recorrente"
					layout="page"
					net={overview.data.net}
				/>
			)}
			<p className={budgetHint}>
				Base mensal das entradas recorrentes ativas, como salários, menos despesas do plano geral.
				Recebimentos extras e ajustes aparecem em Ajustes por mês. Rendimentos não entram no
				orçamento.
			</p>
		</section>
	);
}
