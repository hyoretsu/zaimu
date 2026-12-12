import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { LuLandmark, LuPlus, LuRefreshCw, LuSearch, LuWalletCards, LuX } from "react-icons/lu";
import { SuggestionHubDialog, type SuggestionType } from "@/components/institution-suggestions";
import { PendingNotices } from "@/components/pending-notices";
import { groupRowsByOwner } from "@/components/sharing";
import { ImportTransactionsDialog, TransactionImportReviewDialog } from "@/components/transaction-imports";
import { ActionNoticeRail } from "@/components/ui/ActionNotice";
import { PageContainer } from "@/components/ui/PageContainer";
import { QueryRefreshStatus } from "@/components/ui/QueryRefreshStatus";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { compareFinancialAccountsByTitle } from "@/lib/financial-account";
import { getFinancialInstitutions } from "@/lib/financial-institution";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { cn } from "@/lib/utils";
import { scopeIncludesOwner, useOverviewViewScope } from "@/lib/view-scope";
import {
	AccountDefaultsDialog,
	BalanceAdjustmentsDialog,
	CreateFinancialAccountDialog,
	FinancialInstitutionGroup,
} from "@/routes/accounts/components";
import { useDashboardMobile } from "@/routes/components/dashboard-motion";
import { showToast, useAuthStore } from "@/stores";
import {
	accountFilterParameters,
	accountFiltersSchema,
	countAccountTypes,
	filterInstitutionGroups,
	initialAccountFilters,
	type InstitutionGroup,
	paginate,
} from "./account-filters";
import type { AccountDefaultsDraft } from "./AccountDefaultsForm";
import { accountsGlassCard, accountsPrimaryButton, accountsSecondaryButton } from "./accounts-styles";
import { AccountsFilters } from "./AccountsFilters";
import { AccountsHeader } from "./AccountsHeader";
import { AccountsLoading } from "./AccountsLoading";
import { AccountsPagination } from "./AccountsPagination";
import { AccountsStateCard } from "./AccountsStateCard";
import { AccountsSummary } from "./AccountsSummary";
import { HiddenFinancialAccounts } from "./HiddenFinancialAccounts";

export function AccountsPage() {
	const [isImportOpen, setIsImportOpen] = useState(false);
	const [reviewingImportId, setReviewingImportId] = useState<string | null>(null);
	const [isDefaultsOpen, setIsDefaultsOpen] = useState(false);
	const [isSuggestionOpen, setIsSuggestionOpen] = useState(false);
	const [recoveredDefaults, setRecoveredDefaults] = useState<AccountDefaultsDraft | null>(null);
	const identity = useCacheIdentity();
	const defaultsPending = useModalRecoveryStore(state => !!state.pending[`${identity}:account-defaults`]);
	useBackgroundModalRecovery<AccountDefaultsDraft>("account-defaults", entry => {
		setRecoveredDefaults(entry.payload);
		setIsDefaultsOpen(true);
	});
	const [isCreateAccountOpen, setIsCreateAccountOpen] = useState(false);
	const [isBalanceAdjustmentsOpen, setIsBalanceAdjustmentsOpen] = useState(false);
	const queryClient = useQueryClient();
	const hasAccess = useAuthStore(state => state.isAuthenticated || state.isGuestMode);
	const accounts = useQuery({
		enabled: hasAccess,
		queryFn: () => dataService.accounts.getAllIncludingHidden(),
		queryKey: [...queryKeys.accounts.list(identity!), "including-hidden"],
	});

	const guest = useAuthStore(state => state.isGuestMode);
	const catalog = useQuery({
		enabled: hasAccess && !guest,
		queryFn: () => dataService.financialInstitutions.getAll(),
		queryKey: ["institutions", identity],
	});
	const selectableInstitutions = [
		...new Map(
			[...getFinancialInstitutions(accounts.data ?? []), ...(catalog.data ?? [])].map(item => [
				item.id,
				item,
			]),
		).values(),
	];

	const createAccount = useMutation({
		meta: { cacheOperations: ["account"] },
		mutationFn: dataService.accounts.create,
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			showToast("Conta cadastrada.", "positive");
		},
	});
	const deleteAccount = useMutation({
		meta: { cacheOperations: ["account"] },
		mutationFn: dataService.accounts.delete,
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			showToast("Conta excluída.", "positive");
		},
	});
	const updateAccount = useMutation({
		meta: { cacheOperations: ["account"] },
		mutationFn: ({ data, id }: { id: string; data: Parameters<typeof dataService.accounts.update>[1] }) =>
			dataService.accounts.update(id, data),
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			showToast("Conta atualizada.", "positive");
		},
	});
	const setAccountHidden = useMutation({
		meta: { cacheOperations: ["account"] },
		mutationFn: ({ id, isHidden }: { id: string; isHidden: boolean }) =>
			dataService.accounts.update(id, { isHidden }),
		onError: error => showToast(error.message, "negative"),
		onSuccess: async account => {
			showToast(account.isHidden ? "Conta escondida." : "Conta exibida novamente.", "positive");
		},
	});

	const deleteInstitution = useMutation({
		meta: { cacheOperations: ["institution"] },
		mutationFn: dataService.financialInstitutions.delete,
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			showToast("Instituição excluída.", "positive");
		},
	});

	const visibleAccounts = useMemo(
		() => accounts.data?.filter(account => account.type !== "CREDIT_CARD" && !account.isHidden) ?? [],
		[accounts.data],
	);
	const rewardAccounts = visibleAccounts.filter(account => account.type === "REWARDS");
	const hiddenAccounts =
		accounts.data?.filter(account => account.type !== "CREDIT_CARD" && account.isHidden) ?? [];
	const ownerSummaries = useMemo(() => groupRowsByOwner(visibleAccounts), [visibleAccounts]);
	const viewScope = useOverviewViewScope();
	const ownAccounts = ownerSummaries.find(summary => summary.ownerId === "")?.items ?? [];
	// The listing always shows everything; only the headline totals follow the chosen view.
	const sharedSummaries = ownerSummaries.filter(
		summary => summary.ownerId !== "" && scopeIncludesOwner(viewScope, summary.ownerId),
	);
	const organization = useMemo(() => {
		const groups: InstitutionGroup[] = [];
		for (const { items, ownerId } of ownerSummaries) {
			const prefix = ownerId ? `${ownerId}:` : "";
			for (const institution of getFinancialInstitutions(items)) {
				groups.push({
					accounts: items
						.filter(account => account.institutionId === institution.id)
						.toSorted(compareFinancialAccountsByTitle),
					institution,
					key: `${prefix}${institution.id}`,
				});
			}
			const unassigned = items
				.filter(account => !account.institutionId)
				.toSorted(compareFinancialAccountsByTitle);
			if (unassigned.length)
				groups.push({ accounts: unassigned, institution: null, key: `${prefix}unassigned` });
		}
		// Alphabetical across owners; accounts without an institution stay last.
		groups.sort(
			(left, right) =>
				Number(left.institution === null) - Number(right.institution === null) ||
				(left.institution?.name ?? "").localeCompare(right.institution?.name ?? "", "pt-BR"),
		);
		return { groups };
	}, [ownerSummaries]);
	const mobile = useDashboardMobile();
	const [filters, setFilters] = useUrlViewState(
		"accounts.filters",
		initialAccountFilters,
		accountFiltersSchema,
		accountFilterParameters,
	);
	const [page, setPage] = useState(1);
	const filteredGroups = useMemo(
		() => filterInstitutionGroups(organization.groups, filters),
		[filters, organization.groups],
	);
	const pagination = paginate(filteredGroups, page, mobile ? 5 : 6);
	const accountTypes = useMemo(() => countAccountTypes(visibleAccounts), [visibleAccounts]);
	const changeFilters = (next: typeof filters) => {
		setFilters(next);
		setPage(1);
	};
	const resultLabel = `${filteredGroups.length} ${filteredGroups.length === 1 ? "instituição" : "instituições"}`;
	const createInList = async (data: Parameters<typeof createAccount.mutateAsync>[0]) => {
		await createAccount.mutateAsync(data);
	};
	const notices = (
		<PendingNotices accountTransfers onReviewTransactionImport={setReviewingImportId} shareInvitations />
	);

	return (
		<PageContainer className="flex max-w-[1264px] flex-col gap-4 lg:gap-[22px]">
			<AccountsHeader
				defaultsPending={defaultsPending}
				mobile={mobile}
				onAdjust={() => setIsBalanceAdjustmentsOpen(true)}
				onCreate={() => setIsCreateAccountOpen(true)}
				onDefaults={() => setIsDefaultsOpen(true)}
				onImport={() => setIsImportOpen(true)}
				onSuggest={() => setIsSuggestionOpen(true)}
			/>
			<SuggestionHubDialog
				onOpenChange={setIsSuggestionOpen}
				open={isSuggestionOpen}
				types={["INSTITUTION", "MERGE", "NETWORK"] satisfies SuggestionType[]}
			/>
			{mobile ? (
				<ActionNoticeRail>{notices}</ActionNoticeRail>
			) : (
				<div className="grid grid-cols-2 gap-3 [&:not(:has(section))]:hidden">{notices}</div>
			)}
			<ImportTransactionsDialog
				onImported={setReviewingImportId}
				onOpenChange={setIsImportOpen}
				open={isImportOpen}
			/>
			<TransactionImportReviewDialog
				importId={reviewingImportId}
				onOpenChange={open => !open && setReviewingImportId(null)}
				open={reviewingImportId !== null}
			/>
			<CreateFinancialAccountDialog
				institutions={selectableInstitutions}
				onCreate={async data => {
					await createAccount.mutateAsync(data);
				}}
				onOpenChange={setIsCreateAccountOpen}
				open={isCreateAccountOpen}
				pending={false}
				rewardAccounts={rewardAccounts}
				showTrigger={false}
			/>
			<AccountsSummary
				error={accounts.isError && accounts.data === undefined}
				ownAccounts={ownAccounts}
				pending={accounts.isPending}
				sharedSummaries={sharedSummaries}
			/>
			<QueryRefreshStatus
				error={accounts.isError && accounts.data !== undefined}
				onRetry={() => accounts.refetch()}
				pending={accounts.isFetching && !accounts.isPending}
			/>
			{accounts.isPending ? (
				<AccountsLoading mobile={mobile} />
			) : accounts.isError && accounts.data === undefined ? (
				<AccountsStateCard
					action={
						<button
							className={accountsSecondaryButton}
							onClick={() => accounts.refetch()}
							type="button"
						>
							<LuRefreshCw aria-hidden="true" /> Tentar novamente
						</button>
					}
					description="Tente novamente em instantes."
					icon={<LuLandmark />}
					title="Não foi possível carregar suas contas"
				/>
			) : visibleAccounts.length ? (
				<>
					<AccountsFilters
						filters={filters}
						mobile={mobile}
						onChange={changeFilters}
						resultLabel={resultLabel}
						total={visibleAccounts.length}
						types={accountTypes}
					/>
					{filteredGroups.length ? (
						<>
							{mobile ? (
								<div className="-mb-1.5 flex items-center justify-between">
									<h2 className="m-0 text-[15px] font-bold text-[#f4f4f8]">Instituições</h2>
									<span className="text-[12.5px] text-[#8b8b9e]">{resultLabel}</span>
								</div>
							) : null}
							<section
								aria-label="Instituições"
								className={cn(
									mobile
										? `${accountsGlassCard} flex flex-col divide-y divide-white/6 overflow-hidden rounded-[22px]`
										: "grid grid-cols-2 items-stretch gap-4 xl:grid-cols-3",
								)}
							>
								{pagination.items.map(group => (
									<FinancialInstitutionGroup
										accounts={group.accounts}
										groupId={group.key}
										institution={group.institution}
										institutions={selectableInstitutions}
										key={group.key}
										mobile={mobile}
										onCreate={createInList}
										onDelete={account => deleteAccount.mutateAsync(account.id)}
										onDeleteInstitution={institution =>
											deleteInstitution.mutateAsync(institution.id)
										}
										onHide={account =>
											setAccountHidden.mutate({ id: account.id, isHidden: true })
										}
										onUpdate={(id, data) => updateAccount.mutateAsync({ data, id })}
										pending={false}
										rewardAccounts={rewardAccounts}
									/>
								))}
							</section>
							<AccountsPagination
								current={pagination.current}
								first={pagination.first}
								last={pagination.last}
								mobile={mobile}
								onChange={setPage}
								pages={pagination.pages}
								total={filteredGroups.length}
							/>
						</>
					) : (
						<AccountsStateCard
							action={
								<button
									className={cn(accountsSecondaryButton, "h-9 text-[13px]")}
									onClick={() => changeFilters(initialAccountFilters)}
									type="button"
								>
									<LuX aria-hidden="true" /> Limpar filtros
								</button>
							}
							compact
							description="Ajuste a pesquisa ou o tipo para ver outras contas."
							icon={<LuSearch />}
							title="Nenhuma conta encontrada"
						/>
					)}
				</>
			) : (
				<AccountsStateCard
					action={
						<button
							className={accountsPrimaryButton}
							onClick={() => setIsCreateAccountOpen(true)}
							type="button"
						>
							<LuPlus aria-hidden="true" strokeWidth={2.4} /> Nova conta
						</button>
					}
					description="Comece cadastrando sua conta principal."
					icon={<LuWalletCards />}
					title={hiddenAccounts.length ? "Nenhuma conta visível" : "Nenhuma conta cadastrada"}
				/>
			)}
			<HiddenFinancialAccounts
				accounts={hiddenAccounts}
				institutions={selectableInstitutions}
				onDelete={account => deleteAccount.mutateAsync(account.id)}
				onToggleHidden={account => setAccountHidden.mutate({ id: account.id, isHidden: false })}
				onUpdate={(id, data) => updateAccount.mutateAsync({ data, id })}
				rewardAccounts={rewardAccounts}
			/>
			{isDefaultsOpen && (
				<AccountDefaultsDialog
					initialDraft={recoveredDefaults ?? undefined}
					onOpenChange={open => {
						setIsDefaultsOpen(open);
						if (!open) setRecoveredDefaults(null);
					}}
				/>
			)}
			<BalanceAdjustmentsDialog
				onOpenChange={setIsBalanceAdjustmentsOpen}
				open={isBalanceAdjustmentsOpen}
			/>
		</PageContainer>
	);
}
