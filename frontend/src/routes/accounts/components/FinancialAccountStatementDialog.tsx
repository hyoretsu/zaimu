import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
	LuDatabase,
	LuDownload,
	LuFileUp,
	LuPencil,
	LuPlus,
	LuRefreshCw,
	LuScale,
	LuSend,
} from "react-icons/lu";
import { AccountTransferDialog } from "@/components/account-transfers";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import {
	ImportTransactionsDialog,
	supportsTransactionImport,
	TransactionImportReviewDialog,
} from "@/components/transaction-imports";
import { CreateTransactionDialog, EditTransactionDialog, TransactionsList } from "@/components/transactions";
import { ActionGroup } from "@/components/ui/ActionGroup";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { FloatingActionMenu } from "@/components/ui/FloatingActionMenu";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { primaryCurrency } from "@/lib/account-assets";
import type { FinancialAccount, FinancialInstitution, Transaction } from "@/lib/api";
import { runBackgroundModalAction, useModalRecoveryStore } from "@/lib/background-modal-actions";
import type { MoneyPosition } from "@/lib/consolidated-money";
import { dataService } from "@/lib/dataService";
import { type FinancialAccountYieldEntry, getFinancialAccountDisplayName } from "@/lib/financial-account";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { AccountAssetBreakdown } from "./AccountAssetBreakdown";
import {
	accountStatementFilterParameters,
	AccountStatementFilters,
	accountStatementFiltersSchema,
	type AccountStatementFiltersValue,
	hasAccountStatementFilters,
	initialAccountStatementFilters,
} from "./AccountStatementFilters";
import { BalanceAdjustmentsDialog } from "./BalanceAdjustmentsDialog";
import { CreateFinancialAccountDialog } from "./CreateFinancialAccountDialog";
import { DetachedRewardHistory } from "./DetachedRewardHistory";
import { EditFinancialAccountYieldDialog } from "./EditFinancialAccountYieldDialog";
import { ExportStatementDialog } from "./ExportStatementDialog";
import { useRecalculateAccountYield } from "./RecalculateAccountYieldButton";

export function FinancialAccountStatementDialog({
	account,
	institutions = [],
	onDelete,
	onHide,
	onOpenChange,
	onUpdate,
	open,
	rewardAccounts = [],
}: {
	account: FinancialAccount;
	institutions?: FinancialInstitution[];
	onUpdate?: Parameters<typeof CreateFinancialAccountDialog>[0]["onUpdate"];
	rewardAccounts?: FinancialAccount[];
	onDelete?: () => void | Promise<void>;
	onHide?: () => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const recalculateYield = useRecalculateAccountYield(account);
	const requestedRecovery = useModalRecoveryStore(state =>
		state.requestedId ? state.entries[state.requestedId] : undefined,
	);
	useEffect(() => {
		if (requestedRecovery?.kind !== "yield-edit" || requestedRecovery.identity !== identity) return;
		const payload = requestedRecovery.payload as { entry: FinancialAccountYieldEntry };
		if (
			payload.entry.financialAccountId === account.id &&
			requestedRecovery.path === window.location.pathname + window.location.search
		)
			onOpenChange(true);
	}, [requestedRecovery, identity, account.id, onOpenChange]);
	const [filters, setFilters] = useUrlViewState<AccountStatementFiltersValue>(
		`account.${account.id}.statement.filters`,
		initialAccountStatementFilters,
		accountStatementFiltersSchema,
		accountStatementFilterParameters,
	);
	const queryFilters = {
		...(filters.search && { search: filters.search }),
		...(filters.tag !== "all" && { tag: filters.tag }),
		...(filters.type !== "all" && { type: filters.type }),
	};
	const filtered = hasAccountStatementFilters(filters);
	const yieldsMatchFilters =
		account.type !== "CRYPTO" &&
		(filters.type === "all" || filters.type === "INCOME") &&
		filters.tag === "all" &&
		(!filters.search || "rendimento".includes(filters.search.trim().toLocaleLowerCase("pt-BR")));
	const statement = useInfiniteQuery<
		Awaited<ReturnType<typeof dataService.transactions.getDailyPage>>,
		Error,
		import("@tanstack/react-query").InfiniteData<
			Awaited<ReturnType<typeof dataService.transactions.getDailyPage>>
		>,
		readonly unknown[],
		string | undefined
	>({
		enabled: identity !== null && open,
		getNextPageParam: page => page.nextCursor ?? undefined,
		initialPageParam: undefined as string | undefined,
		queryFn: ({ pageParam }) =>
			dataService.transactions.getDailyPage({
				cursor: pageParam,
				financialAccountId: account.id,
				limit: 50,
				...queryFilters,
			}),
		queryKey: [...queryKeys.transactions.byAccount(identity!, account.id), queryFilters],
	});
	const statementItems =
		statement.data?.pages.flatMap(page => page.days.flatMap(day => day.transactions)) ?? [];

	const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
	const [creatingTransaction, setCreatingTransaction] = useState(false);
	const [adjustingBalance, setAdjustingBalance] = useState(false);
	const [editingAccount, setEditingAccount] = useState(false);
	const [importOpen, setImportOpen] = useState(false);
	const [exportOpen, setExportOpen] = useState(false);
	const [transferOpen, setTransferOpen] = useState(false);
	const [reviewingImportId, setReviewingImportId] = useState<string | null>(null);
	const [editingYield, setEditingYield] = useState<FinancialAccountYieldEntry | null>(null);
	const yields = useInfiniteQuery<
		Awaited<ReturnType<typeof dataService.accountYields.getDisplayPage>>,
		Error,
		import("@tanstack/react-query").InfiniteData<
			Awaited<ReturnType<typeof dataService.accountYields.getDisplayPage>>
		>,
		readonly unknown[],
		string | undefined
	>({
		enabled: identity !== null && open && !statement.isPending && yieldsMatchFilters,
		getNextPageParam: page => page.nextCursor ?? undefined,
		initialPageParam: undefined as string | undefined,
		queryFn: ({ pageParam }) => dataService.accountYields.getDisplayPage(account.id, pageParam),
		queryKey: [...queryKeys.accountYields.list(identity!, account.id), "statement"],
	});
	const yieldEntries = yieldsMatchFilters ? (yields.data?.pages.flatMap(page => page.items) ?? []) : [];
	const dailyEndingBalances = new Map<string, MoneyPosition[]>(
		statement.data?.pages
			.flatMap(page => page.days)
			.map(day => [
				day.date,
				(day.accountEndingBalances ?? [])
					.filter(balance => balance.financialAccountId === account.id)
					.map(({ currency, amount }) => ({ amount, currency })),
			]) ?? [],
	);
	for (const entry of yieldEntries) {
		if (!dailyEndingBalances.has(entry.date) && entry.endingBalance !== undefined) {
			dailyEndingBalances.set(entry.date, [
				{
					amount: entry.endingBalance,
					currency: entry.currency ?? primaryCurrency(account) ?? "BRL",
				},
			]);
		}
	}
	const displayName = getFinancialAccountDisplayName(account);
	const pendingActions = useModalRecoveryStore(state => state.pending);
	useBackgroundModalRecovery(`account-statement-delete:${account.id}`, () => onOpenChange(true));
	const removeTransaction = (transaction: Transaction) => {
		runBackgroundModalAction({
			cache: { client: queryClient, operations: ["yield"] },
			close: () => {}, // exclusão ocorre em segundo plano; o extrato permanece aberto
			conflictKey: `transaction:${transaction.id}`,
			failureMessage: "Não foi possível excluir transação.",
			loadingMessage: "Excluindo transação...",
			recovery: {
				entityId: transaction.id,
				kind: `account-statement-delete:${account.id}`,
				payload: transaction,
			},
			run: () => dataService.transactions.delete(transaction.id),
			successMessage: "Transação excluída.",
		});
		return Promise.resolve();
	};
	const removeYield = (entry: FinancialAccountYieldEntry) => {
		runBackgroundModalAction<unknown>({
			cache: { client: queryClient, operations: ["yield"] },
			close: () => {}, // exclusão ocorre em segundo plano; o extrato permanece aberto
			conflictKey: `yield:${entry.id}`,
			failureMessage: "Não foi possível excluir rendimento.",
			loadingMessage: "Excluindo rendimento...",
			recovery: { entityId: entry.id, kind: `account-statement-delete:${account.id}`, payload: entry },
			run: () =>
				entry.kind === "AUTOMATIC"
					? dataService.accountYields.upsertAutomatic({
							date: entry.date,
							financialAccountId: entry.financialAccountId,
							isExcluded: true,
						})
					: dataService.accountYields.delete(entry.id),
			successMessage: "Rendimento excluído.",
		});
		return Promise.resolve();
	};
	const editTransaction = (transaction: Transaction) => setEditingTransaction(transaction);

	return (
		<Dialog
			onOpenChange={onOpenChange}
			open={open}
			url={{
				clear: [`account.${account.id}.transactions.groups`],
				parameter: "statementAccountId",
				value: account.id,
			}}
		>
			<DialogContent className="gap-4 sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Extrato · {displayName}</DialogTitle>
					<DialogDescription>Movimentações que compõem saldo desta conta.</DialogDescription>
					{account.assets.length > 0 && (
						<div className="bg-muted/60 flex w-fit items-center gap-2 rounded-full px-3 py-1 text-sm">
							<span className="text-muted-foreground">Saldo atual</span>
							<span className="font-semibold">
								<PreferredMoneyAmount
									highlightNegative
									values={account.assets.map(({ assetCode, balance }) => ({
										amount: balance,
										currency: assetCode,
									}))}
								/>
							</span>
						</div>
					)}
					{account.type === "CRYPTO" && (
						<AccountAssetBreakdown assets={account.assets} currency={primaryCurrency(account)} />
					)}
				</DialogHeader>
				<DialogBody>
					<div className="space-y-5 pb-20">
						{account.type === "REWARDS" && (
							<DetachedRewardHistory
								accountId={account.id}
								currency={primaryCurrency(account) ?? "BRL"}
								points={account.rewardsAccount?.kind === "POINTS"}
							/>
						)}
						<AccountStatementFilters
							filters={filters}
							onChange={setFilters}
							transactions={statementItems}
						/>
						<TransactionsList
							currencyCode={primaryCurrency(account) ?? "BRL"}
							dailyEndingBalances={dailyEndingBalances}
							hasMoreTransactions={statement.hasNextPage}
							hasMoreYields={yieldsMatchFilters && yields.hasNextPage}
							isDeletingTransaction={transaction =>
								!!pendingActions[`${identity}:transaction:${transaction.id}`]
							}
							isDeletingYield={entry => !!pendingActions[`${identity}:yield:${entry.id}`]}
							isError={
								(statement.isError && !statement.data) || (yields.isError && !yields.data)
							}
							isFetchingMoreTransactions={statement.isFetchingNextPage}
							isFetchingMoreYields={yields.isFetchingNextPage}
							isPending={statement.isPending || (yieldsMatchFilters && yields.isPending)}
							onDeleteTransaction={removeTransaction}
							onDeleteYield={removeYield}
							onEditTransaction={editTransaction}
							onEditYield={setEditingYield}
							onLoadMoreTransactions={statement.fetchNextPage}
							onLoadMoreYields={yields.fetchNextPage}
							onRetry={() => Promise.all([statement.refetch(), yields.refetch()])}
							perspectiveAccountId={account.id}
							refreshError={
								(statement.isError && !!statement.data) || (yields.isError && !!yields.data)
							}
							refreshPending={
								(statement.isFetching &&
									!statement.isPending &&
									!statement.isFetchingNextPage) ||
								(yields.isFetching && !yields.isPending && !yields.isFetchingNextPage)
							}
							showOwner={false}
							transactions={statementItems}
							viewKey={`account.${account.id}.transactions`}
							yieldEntries={yieldEntries}
						/>
					</div>
					<CreateTransactionDialog
						account={account}
						onOpenChange={setCreatingTransaction}
						open={creatingTransaction}
					/>
					<EditTransactionDialog
						account={account}
						onOpenChange={nextOpen => !nextOpen && setEditingTransaction(null)}
						open={editingTransaction !== null}
						transaction={editingTransaction}
					/>
					<EditFinancialAccountYieldDialog
						entry={editingYield}
						onOpenChange={nextOpen => !nextOpen && setEditingYield(null)}
						open={editingYield !== null}
					/>
				</DialogBody>
				<ActionGroup className="absolute right-6 bottom-6 z-10">
					<FloatingActionMenu
						actions={
							account.access === "VIEW"
								? [
										{
											icon: LuDownload,
											label: "Exportar CSV",
											onClick: () => setExportOpen(true),
										},
									]
								: [
										{
											icon: LuPlus,
											label: "Nova transação",
											onClick: () => setCreatingTransaction(true),
										},
										{
											icon: LuSend,
											label: "Transferir conta",
											onClick: () => setTransferOpen(true),
										},
										...(account.type !== "CREDIT_CARD" &&
										(account.type !== "REWARDS" ||
											account.rewardsAccount?.kind === "CASHBACK")
											? [
													{
														icon: LuScale,
														label: "Ajustar saldo",
														onClick: () => setAdjustingBalance(true),
													},
												]
											: []),
										{
											icon: LuDatabase,
											label: "Dados",
											submenu: [
												...(account.type !== "REWARDS"
													? [
															{
																disabled: !supportsTransactionImport(account),
																icon: LuFileUp,
																label: "Importar extrato",
																onClick: () => setImportOpen(true),
															},
														]
													: []),
												{
													icon: LuDownload,
													label: "Exportar CSV",
													onClick: () => setExportOpen(true),
												},
												...(account.type !== "CREDIT_CARD"
													? [
															{
																disabled: recalculateYield.isPending,
																icon: LuRefreshCw,
																label: "Recalcular rendimentos",
																onClick: () => recalculateYield.mutate(),
															},
														]
													: []),
											],
										},
										...(onUpdate
											? [
													{
														icon: LuPencil,
														label: "Editar conta",
														onClick: () => setEditingAccount(true),
													},
												]
											: []),
									]
						}
					/>
				</ActionGroup>
				{account.type !== "REWARDS" && account.type !== "CRYPTO" && (
					<>
						<ImportTransactionsDialog
							defaultFinancialAccountId={account.id}
							onImported={setReviewingImportId}
							onOpenChange={setImportOpen}
							open={importOpen}
						/>
						<TransactionImportReviewDialog
							importId={reviewingImportId}
							onOpenChange={nextOpen => !nextOpen && setReviewingImportId(null)}
							open={reviewingImportId !== null}
						/>
					</>
				)}
				<AccountTransferDialog
					accountId={account.id}
					hideTrigger
					onOpenChange={setTransferOpen}
					open={transferOpen}
				/>
				<ExportStatementDialog account={account} onOpenChange={setExportOpen} open={exportOpen} />
				<BalanceAdjustmentsDialog
					account={account}
					onOpenChange={setAdjustingBalance}
					open={adjustingBalance}
				/>
				{onUpdate && (
					<CreateFinancialAccountDialog
						account={account}
						contextual
						institutions={institutions}
						manage={{
							deleteConfirmation: `Excluir ${displayName} permanentemente?`,
							hidden: account.isHidden ?? false,
							onDelete: onDelete
								? () => {
										setEditingAccount(false);
										onOpenChange(false);
										void onDelete();
									}
								: undefined,
							onHide: onHide
								? () => {
										setEditingAccount(false);
										onHide();
									}
								: undefined,
						}}
						onCreate={async () => undefined}
						onOpenChange={setEditingAccount}
						onUpdate={onUpdate}
						open={editingAccount}
						pending={false}
						rewardAccounts={rewardAccounts}
						showTrigger={false}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}
