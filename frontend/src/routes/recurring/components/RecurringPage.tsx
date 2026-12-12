import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfMonth, format } from "date-fns";
import { useState } from "react";
import { LuPlus, LuRefreshCw, LuRepeat2, LuSearchX, LuX } from "react-icons/lu";
import { z } from "zod";
import { PageContainer } from "@/components/ui/PageContainer";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { runBackgroundModalAction, useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { AccountsStateCard } from "@/routes/accounts/components/AccountsStateCard";
import { useDashboardMobile } from "@/routes/components/dashboard-motion";
import {
	AdvanceRecurringDialog,
	CreateRecurringDialog,
	DeleteRecurringDialog,
	EditRecurringDialog,
	formatRecurrenceCount,
	HiddenRecurrencesToggle,
	isRecurrenceEnded,
	recurrenceToListItem,
	RecurringListItem,
	type RecurringListItemData,
	RecurringSummary,
} from "@/routes/recurring/components";
import { showToast } from "@/stores";
import { filterRecurringItems, groupRecurringItems, nextOccurrence } from "./recurring-groups";
import { recurringPrimaryButton, recurringSecondaryButton } from "./recurring-styles";
import { RecurringGroupSection } from "./RecurringGroupSection";
import { RecurringHeader } from "./RecurringHeader";
import { RecurringLoading } from "./RecurringLoading";
import { type DirectionFilter, RecurringToolbar } from "./RecurringToolbar";

export function RecurringPage() {
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [filter, setFilter] = useUrlViewState<DirectionFilter>(
		"type",
		"all",
		z.enum(["all", "INCOME", "EXPENSE", "TRANSFER"]),
	);
	const [search, setSearch] = useUrlViewState("search", "", z.string());
	const mobile = useDashboardMobile();
	const [expandedInactiveSections, setExpandedInactiveSections] = useState<Set<string>>(() => new Set());
	const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
	const markPending = (id: string, pending: boolean) =>
		setPendingIds(current => {
			const next = new Set(current);
			if (pending) next.add(id);
			else next.delete(id);
			return next;
		});
	const [isCreateOpen, setIsCreateOpen] = useState(false);
	const [editingItem, setEditingItem] = useState<RecurringListItemData>();
	const [advancingItem, setAdvancingItem] = useState<RecurringListItemData>();
	const [deletingItem, setDeletingItem] = useState<RecurringListItemData>();
	const [recoveredAdvanceTime, setRecoveredAdvanceTime] = useState<string>();
	const [recoveredDeleteChoice, setRecoveredDeleteChoice] = useState<boolean>();
	const pendingModalActions = useModalRecoveryStore(state => state.pending);
	useBackgroundModalRecovery<{ item: RecurringListItemData; time?: string }>(
		"recurrence-advance",
		entry => {
			setRecoveredAdvanceTime(entry.payload.time);
			setAdvancingItem(entry.payload.item);
		},
	);
	useBackgroundModalRecovery<{ item: RecurringListItemData; deleteTransactions: boolean }>(
		"recurrence-delete",
		entry => {
			setRecoveredDeleteChoice(entry.payload.deleteTransactions);
			setDeletingItem(entry.payload.item);
		},
	);
	const accountsQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const recurringQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.recurrences.getAll(),
		queryKey: queryKeys.recurring.all(identity!),
	});
	const toggle = useMutation({
		meta: { cacheOperations: ["recurring"] },
		mutationFn: (item: RecurringListItemData) =>
			dataService.recurrences.update(item.id, { isActive: !item.active }),
		onError: error => showToast(error.message, "negative"),
		onMutate: item => markPending(item.id, true),
		onSettled: (_, __, item) => markPending(item.id, false),
		onSuccess: async (_, item) => {
			showToast(item.active ? "Recorrência pausada." : "Recorrência retomada.", "positive");
		},
	});
	const submitAdvance = (item: RecurringListItemData, time?: string) =>
		runBackgroundModalAction({
			cache: { client: queryClient, operations: ["recurring"] },
			close: () => {
				setAdvancingItem(undefined);
				setRecoveredAdvanceTime(undefined);
			},
			conflictKey: `recurrence:${item.id}`,
			failureMessage: "Não foi possível adiantar a ocorrência.",
			loadingMessage: "Adiantando ocorrência...",
			recovery: { entityId: item.id, kind: "recurrence-advance", payload: { item, time } },
			run: () => dataService.recurrences.advance(item.id, time),
			successMessage: "Próxima ocorrência adiantada para hoje.",
		});
	const submitDelete = (item: RecurringListItemData, deleteTransactions: boolean) =>
		runBackgroundModalAction({
			cache: { client: queryClient, operations: ["recurring"] },
			close: () => {
				setDeletingItem(undefined);
				setRecoveredDeleteChoice(undefined);
			},
			conflictKey: `recurrence:${item.id}`,
			failureMessage: "Não foi possível excluir a recorrência.",
			loadingMessage: "Excluindo recorrência...",
			recovery: { entityId: item.id, kind: "recurrence-delete", payload: { deleteTransactions, item } },
			run: () => dataService.recurrences.delete(item.id, deleteTransactions),
			successMessage: "Recorrência excluída.",
		});

	const isPending = accountsQuery.isPending || recurringQuery.isPending;
	const isError =
		(accountsQuery.isError && accountsQuery.data === undefined) ||
		(recurringQuery.isError && recurringQuery.data === undefined);
	// Past occurrences are already materialized (or did not happen), so the forecast starts today.
	const forecastStart = format(new Date(), "yyyy-MM-dd");
	const monthEnd = format(endOfMonth(new Date()), "yyyy-MM-dd");
	const periodLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(
		new Date(),
	);
	const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date());
	const items = (recurringQuery.data ?? [])
		.map(recurrence =>
			recurrenceToListItem(recurrence, accountsQuery.data ?? [], forecastStart, monthEnd),
		)
		.sort(
			(left, right) =>
				Number(right.active) - Number(left.active) || left.title.localeCompare(right.title, "pt-BR"),
		);
	const searchedItems = filterRecurringItems(items, search);
	const counts: Record<DirectionFilter, number> = {
		all: searchedItems.length,
		EXPENSE: searchedItems.filter(item => item.direction === "EXPENSE").length,
		INCOME: searchedItems.filter(item => item.direction === "INCOME").length,
		TRANSFER: searchedItems.filter(item => item.direction === "TRANSFER").length,
	};
	const filteredItems = searchedItems.filter(item => filter === "all" || item.direction === filter);
	const activeItems = filteredItems.filter(item => item.active && !isRecurrenceEnded(item.endDate));
	const inactiveItems = filteredItems.filter(item => !item.active || isRecurrenceEnded(item.endDate));
	const activeGroups = groupRecurringItems(activeItems, forecastStart, monthEnd);
	const monetaryItems = items.filter(item => item.active && !isRecurrenceEnded(item.endDate));
	const hasFilters = filter !== "all" || search.trim() !== "";
	const createPending = !!pendingModalActions[`${identity}:recurrence:new`];
	const clearFilters = () => {
		setFilter("all");
		setSearch("");
	};
	const renderItem = (item: RecurringListItemData, index: number) => {
		const modalPending = !!pendingModalActions[`${identity}:recurrence:${item.id}`];
		const togglePending = pendingIds.has(item.id);
		return (
			<RecurringListItem
				busyLabel={togglePending ? (item.active ? "Pausando…" : "Retomando…") : undefined}
				deleting={modalPending}
				first={index === 0}
				item={item}
				key={`${item.source}:${item.id}`}
				nextDate={nextOccurrence(item, forecastStart)}
				onAdvance={() => setAdvancingItem(item)}
				onDelete={() => setDeletingItem(item)}
				onEdit={() => setEditingItem(item)}
				onToggle={() => {
					if (!isRecurrenceEnded(item.endDate)) toggle.mutate(item);
				}}
				today={forecastStart}
				toggling={togglePending || modalPending}
			/>
		);
	};
	const toggleInactiveSection = (section: "inactive") => {
		setExpandedInactiveSections(current => {
			const next = new Set(current);
			if (next.has(section)) next.delete(section);
			else next.add(section);
			return next;
		});
	};

	return (
		<PageContainer className="flex max-w-[1120px] flex-col gap-5 lg:gap-6">
			<RecurringHeader
				createDisabled={createPending}
				mobile={mobile}
				onCreate={() => setIsCreateOpen(true)}
				onRetry={() => void Promise.all([accountsQuery.refetch(), recurringQuery.refetch()])}
				refreshError={!isError && (accountsQuery.isError || recurringQuery.isError)}
				refreshing={!isPending && (accountsQuery.isFetching || recurringQuery.isFetching)}
			/>

			{isError ? null : (
				<RecurringSummary
					currencyCode="BRL"
					expenses={0}
					incomes={0}
					pending={isPending}
					period={periodLabel}
					values={monetaryItems.map(item => ({
						amount: item.monthlyAmount,
						count: item.monthlyOccurrences,
						currency: item.recurrence?.currency ?? "BRL",
						direction: item.direction,
					}))}
				/>
			)}

			<RecurringToolbar
				counts={counts}
				filter={filter}
				onFilterChange={setFilter}
				onSearchChange={setSearch}
				search={search}
			/>

			{isPending ? (
				<RecurringLoading />
			) : isError ? (
				<AccountsStateCard
					action={
						<button
							className={recurringSecondaryButton}
							onClick={() =>
								void Promise.all([accountsQuery.refetch(), recurringQuery.refetch()])
							}
							type="button"
						>
							<LuRefreshCw aria-hidden="true" />
							Tentar novamente
						</button>
					}
					description="Não foi possível carregar recorrências."
					icon={<LuRefreshCw />}
					title="Falha ao carregar recorrências"
				/>
			) : filteredItems.length === 0 ? (
				<AccountsStateCard
					action={
						<>
							{hasFilters && items.length > 0 ? (
								<button
									className={recurringSecondaryButton}
									onClick={clearFilters}
									type="button"
								>
									<LuX aria-hidden="true" />
									Limpar filtros
								</button>
							) : null}
							<button
								className={recurringPrimaryButton}
								disabled={createPending}
								onClick={() => setIsCreateOpen(true)}
								type="button"
							>
								<LuPlus aria-hidden="true" strokeWidth={2.4} />
								Adicionar recorrência
							</button>
						</>
					}
					description={
						items.length === 0
							? "Cadastre uma entrada ou saída recorrente para começar."
							: "Nenhuma recorrência corresponde ao filtro selecionado."
					}
					icon={items.length === 0 ? <LuRepeat2 /> : <LuSearchX />}
					title="Nenhuma recorrência"
				/>
			) : (
				<div className="flex flex-col gap-5">
					{inactiveItems.length > 0 && (
						<HiddenRecurrencesToggle
							expanded={expandedInactiveSections.has("inactive")}
							hiddenCount={inactiveItems.length}
							label="Inativas"
							onClick={() => toggleInactiveSection("inactive")}
						>
							{inactiveItems.map(renderItem)}
						</HiddenRecurrencesToggle>
					)}
					{activeItems.length > 0 && (
						<div className="flex flex-col gap-5">
							<p className="m-0 text-[13px] font-semibold text-[#a3a3b4]">
								Ativas · {formatRecurrenceCount(activeItems.length)}
							</p>
							{activeGroups.map(group => (
								<RecurringGroupSection
									group={group}
									key={group.id}
									month={monthLabel}
									renderItem={renderItem}
								/>
							))}
						</div>
					)}
				</div>
			)}

			<CreateRecurringDialog onOpenChange={setIsCreateOpen} open={isCreateOpen} />
			{advancingItem && (
				<AdvanceRecurringDialog
					initialTime={recoveredAdvanceTime}
					item={advancingItem}
					onAdvance={time => submitAdvance(advancingItem, time)}
					onOpenChange={open => {
						if (!open) {
							setAdvancingItem(undefined);
							setRecoveredAdvanceTime(undefined);
						}
					}}
					pending={false}
				/>
			)}
			{editingItem && (
				<EditRecurringDialog
					item={editingItem}
					key={`${editingItem.source}:${editingItem.id}`}
					onOpenChange={open => {
						if (!open) setEditingItem(undefined);
					}}
				/>
			)}
			{deletingItem && (
				<DeleteRecurringDialog
					deleting={false}
					initialDeleteTransactions={recoveredDeleteChoice}
					item={deletingItem}
					onDelete={deleteTransactions => submitDelete(deletingItem, deleteTransactions)}
					onOpenChange={open => {
						if (!open) {
							setDeletingItem(undefined);
							setRecoveredDeleteChoice(undefined);
						}
					}}
				/>
			)}
		</PageContainer>
	);
}
