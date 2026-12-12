import { useQuery } from "@tanstack/react-query";
import { monthEnd } from "@zaimu/finance/monthly-budget";
import { LuCircleAlert } from "react-icons/lu";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { cn } from "@/lib/utils";
import { showToast } from "@/stores";
import { useCurrencyStore } from "@/stores/currency";
import { budgetErrorBox, budgetHint, budgetSecondaryButton } from "./budget-styles";
import { BudgetMonthPicker } from "./BudgetMonthPicker";
import { BudgetStats, BudgetStatsSkeleton } from "./BudgetStats";

/** Forecast of the chosen month, with its adjustments and known commitments. */
export function BudgetOverview({
	month,
	onMonthChange,
}: {
	month: string;
	onMonthChange: (month: string) => void;
}) {
	const identity = useCacheIdentity();
	const currency = useCurrencyStore(state => state.currency);
	const currencyReady = useCurrencyStore(state => !state.loading && state.owner === identity);
	const parameters = {
		endDate: monthEnd(month),
		excludeYields: true,
		periodsAfter: 0,
		periodsBefore: 0,
		startDate: `${month}-01`,
	};
	const forecast = useQuery({
		enabled: identity !== null && currencyReady,
		queryFn: () => dataService.dashboard.getComparison(parameters),
		queryKey: queryKeys.dashboard.comparison(identity!, parameters),
	});
	const period = forecast.data?.[0];
	return (
		<section
			aria-label="Disponibilidade do mês"
			className="flex flex-col gap-3 border-b border-white/7 pb-4"
		>
			<div className="flex flex-wrap items-center justify-between gap-2.5">
				<h3 className="m-0 text-[15px] font-bold">Disponibilidade do mês</h3>
				<BudgetMonthPicker month={month} onChange={onMonthChange} />
			</div>
			{!currencyReady || forecast.isPending ? (
				<BudgetStatsSkeleton label="Calculando disponibilidade do mês" layout="dialog" />
			) : forecast.isError || !period ? (
				<div className={budgetErrorBox} role="alert">
					<LuCircleAlert aria-hidden="true" />
					<span className="min-w-0 flex-1 basis-48">
						Não foi possível calcular disponibilidade deste mês.
					</span>
					<button
						className={cn(budgetSecondaryButton, "ml-auto h-[34px] text-[13px]")}
						onClick={() => {
							void forecast.refetch();
							showToast("Atualização solicitada.", "info");
						}}
						type="button"
					>
						Tentar novamente
					</button>
				</div>
			) : (
				<>
					<BudgetStats
						currency={currency}
						expenses={period.expenses}
						expensesLabel="Despesas previstas"
						income={period.income}
						incomeLabel="Entradas previstas"
						layout="dialog"
						net={period.net}
					/>
					<p className={budgetHint}>
						Entradas realizadas e agendadas no mês, sem rendimentos. Despesas incluem plano,
						ajustes e gastos conhecidos, sem duplicação. Saldo anterior não entra neste limite.
					</p>
					{forecast.isFetching && (
						<p className="m-0 flex items-center gap-2 text-[12.5px] text-[#a3a3b4]" role="status">
							<CatSpinner size={20} />
							Atualizando previsão...
						</p>
					)}
				</>
			)}
		</section>
	);
}
