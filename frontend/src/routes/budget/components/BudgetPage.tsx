import { useMutation, useQuery } from "@tanstack/react-query";
import { isMonthlyAdjustment } from "@zaimu/finance/monthly-budget";
import { format } from "date-fns";
import { useState } from "react";
import { LuCalendarDays, LuPlus, LuRefreshCw, LuWallet } from "react-icons/lu";
import { PageContainer } from "@/components/ui/PageContainer";
import { RefreshStatus } from "@/components/ui/RefreshStatus";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import {
	type MonthlyBudget,
	type MonthlyBudgetInput,
	monthlyBudgetService,
} from "@/lib/monthly-budget-service";
import { mutationCacheMeta } from "@/lib/mutation-cache";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { cn } from "@/lib/utils";
import { viewMonth } from "@/lib/view-state";
import { AccountsStateCard } from "@/routes/accounts/components/AccountsStateCard";
import { useDashboardMobile } from "@/routes/components/dashboard-motion";
import { showToast } from "@/stores";
import { budgetChip, budgetPrimaryButton, budgetSecondaryButton } from "./budget-styles";
import { BudgetAdjustmentsDialog } from "./BudgetAdjustmentsDialog";
import { BudgetDialog } from "./BudgetDialog";
import { BudgetGeneralOverview } from "./BudgetGeneralOverview";
import { BudgetHeader } from "./BudgetHeader";
import { BudgetList } from "./BudgetList";
import { BudgetListSkeleton } from "./BudgetListSkeleton";

export function BudgetPage() {
	const identity = useCacheIdentity();
	const mobile = useDashboardMobile();
	const [month, setMonth] = useUrlViewState("month", () => format(new Date(), "yyyy-MM"), viewMonth);
	const [editing, setEditing] = useState<MonthlyBudget | "new" | null>(null);
	const [adjustmentsOpen, setAdjustmentsOpen] = useState(false);
	const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
	const budgets = useQuery({
		enabled: identity !== null,
		queryFn: () => monthlyBudgetService.getAll(),
		queryKey: queryKeys.budgets.list(identity!),
	});
	const save = useMutation({
		meta: { ...mutationCacheMeta("budget"), awaitRefetch: true },
		mutationFn: ({ value, id }: { value: MonthlyBudgetInput; id?: string }) =>
			id ? monthlyBudgetService.update(id, value) : monthlyBudgetService.create(value),
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			setEditing(null);
			showToast("Planejamento salvo.", "positive");
		},
	});
	const remove = useMutation({
		meta: { ...mutationCacheMeta("budget"), awaitRefetch: true },
		mutationFn: (id: string) => monthlyBudgetService.delete(id),
		onError: error => showToast(error.message, "negative"),
		onMutate: id => setPendingIds(current => new Set([...current, id])),
		onSettled: (_, __, id) =>
			setPendingIds(current => {
				const next = new Set(current);
				next.delete(id);
				return next;
			}),
		onSuccess: async () => {
			showToast("Planejamento excluído.", "positive");
		},
	});
	const defaults = (budgets.data ?? []).filter(item => !isMonthlyAdjustment(item));
	const error = budgets.isError && !budgets.data;
	const busyLabels = new Map(
		[...pendingIds].map(id => [id, adjustmentsOpen ? "Restaurando…" : "Excluindo…"]),
	);
	if (save.isPending && editing && editing !== "new") busyLabels.set(editing.id, "Salvando…");
	const retry = () => {
		void budgets.refetch();
		showToast("Atualização solicitada.", "info");
	};
	const editor = editing ? (
		<BudgetDialog
			budgets={budgets.data ?? []}
			item={editing === "new" ? undefined : editing}
			key={editing === "new" ? "new" : editing.id}
			month={month}
			onClose={() => setEditing(null)}
			onSave={value => save.mutate({ id: editing !== "new" ? editing.id : undefined, value })}
			pending={save.isPending}
		/>
	) : null;
	return (
		<PageContainer className="flex max-w-[1120px] flex-col gap-4 lg:gap-6">
			<BudgetHeader mobile={mobile} onCreate={() => setEditing("new")} />
			<BudgetGeneralOverview />
			<section aria-label="Plano geral" className="flex flex-col gap-3">
				<div className="flex flex-wrap items-center justify-between gap-2.5">
					<div className="flex items-center gap-2">
						<h2 className="m-0 text-[17px] font-bold tracking-[-0.01em] text-[#f4f4f8] lg:text-[19px]">
							Plano geral
						</h2>
						{defaults.length ? (
							<span className={cn(budgetChip, "font-medium")}>
								{defaults.length} {defaults.length === 1 ? "item" : "itens"}
							</span>
						) : null}
					</div>
					<button
						className={cn(budgetSecondaryButton, "ml-auto h-[38px] text-[13.5px]")}
						disabled={budgets.isPending || error}
						onClick={() => setAdjustmentsOpen(true)}
						type="button"
					>
						<LuCalendarDays aria-hidden="true" />
						Ajustes por mês
					</button>
				</div>
				<RefreshStatus
					error={budgets.isError && !error}
					onRetry={retry}
					pending={budgets.isFetching && !budgets.isPending}
				/>
				{budgets.isPending ? (
					<BudgetListSkeleton />
				) : error ? (
					<AccountsStateCard
						action={
							<button className={budgetSecondaryButton} onClick={retry} type="button">
								<LuRefreshCw aria-hidden="true" />
								Tentar novamente
							</button>
						}
						description="Tente novamente para consultar seu planejamento."
						icon={<LuWallet />}
						title="Falha ao carregar plano geral"
					/>
				) : !defaults.length ? (
					<AccountsStateCard
						action={
							<button
								className={budgetPrimaryButton}
								onClick={() => setEditing("new")}
								type="button"
							>
								<LuPlus aria-hidden="true" strokeWidth={2.4} />
								Adicionar
							</button>
						}
						description="Use Adicionar para planejar suas despesas."
						icon={<LuWallet />}
						title="Nenhum item no plano geral"
					/>
				) : (
					<BudgetList
						budgets={defaults}
						busyLabels={busyLabels}
						onDelete={id => remove.mutate(id)}
						onEdit={setEditing}
					/>
				)}
			</section>
			{adjustmentsOpen && (
				<BudgetAdjustmentsDialog
					budgets={budgets.data ?? []}
					busyLabels={busyLabels}
					month={month}
					onClose={() => setAdjustmentsOpen(false)}
					onMonthChange={setMonth}
					onRemove={id => remove.mutate(id)}
					onSave={(value, id) => save.mutateAsync({ id, value })}
					saving={save.isPending}
				/>
			)}
			{!adjustmentsOpen && editor}
		</PageContainer>
	);
}
