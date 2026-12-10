import { type ReactNode, useEffect, useRef, useState } from "react";
import { HiArrowsRightLeft } from "react-icons/hi2";
import { LuLoaderCircle } from "react-icons/lu";
import { EmptyState } from "@/components/ui/EmptyState";
import { QueryRefreshStatus } from "@/components/ui/QueryRefreshStatus";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Transaction } from "@/lib/api";
import { formatLocalDate, formatLocalTime, getLocalDateKey } from "@/lib/date";
import type { FinancialAccountYieldEntry } from "@/lib/financial-account";
import { statementPagination } from "@/lib/statement-pagination";
import { groupTransactionsForDisplay } from "@/lib/transaction-display-groups";
import { sortTransactionsByMostRecent } from "@/lib/transaction-sort";
import { FinancialAccountYieldStatementItem } from "./FinancialAccountYieldStatementItem";
import { TransactionsGroupToggle } from "./TransactionsGroupToggle";
import { TransactionsListDayHeader } from "./TransactionsListDayHeader";
import { TransactionsListRow } from "./TransactionsListRow";

/** Glass panel holding one day's rows, as in the dashboard cards. */
const statementGroupClass =
	"divide-y divide-white/6 overflow-hidden rounded-[22px] border border-white/7 bg-[linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.018))] shadow-[inset_0_1px_0_rgba(255,255,255,.07),0_20px_44px_-30px_rgba(0,0,0,.95)] backdrop-blur-2xl";

type TransactionDisplayEntry =
	| {
			date: string;
			id: string;
			isHidden?: boolean;
			kind: "transaction";
			time?: string | null;
			value: Transaction;
	  }
	| {
			date: string;
			id: string;
			isHidden?: boolean;
			kind: "yield";
			time?: string | null;
			value: FinancialAccountYieldEntry;
	  };

interface TransactionsListProps {
	perspectiveAccountId?: string;
	viewKey?: string;
	transactions: Transaction[];
	yieldEntries?: FinancialAccountYieldEntry[];
	dailyEndingBalances: ReadonlyMap<string, Array<{ currency: string; amount: number | string }>>;
	onEditTransaction: (transaction: Transaction) => void;
	onDeleteTransaction: (transaction: Transaction) => void | Promise<void>;
	isDeletingTransaction?: (transaction: Transaction) => boolean;
	transactionMetadata?: (transaction: Transaction) => ReactNode;
	onEditYield: (entry: FinancialAccountYieldEntry) => void;
	onDeleteYield: (entry: FinancialAccountYieldEntry) => Promise<void>;
	isDeletingYield?: (entry: FinancialAccountYieldEntry) => boolean;
	yieldAccountNames?: ReadonlyMap<string, string>;
	currencyCode?: string;
	isPending?: boolean;
	isError?: boolean;
	hasActiveFilters?: boolean;
	refreshPending?: boolean;
	refreshError?: boolean;
	onRetry?: () => unknown;
	hasMoreTransactions?: boolean;
	isFetchingMoreTransactions?: boolean;
	onLoadMoreTransactions?: () => unknown;
	hasMoreYields?: boolean;
	isFetchingMoreYields?: boolean;
	onLoadMoreYields?: () => unknown;
	showOwner?: boolean;
}
export function TransactionsList({
	perspectiveAccountId,
	transactions,
	yieldEntries = [],
	dailyEndingBalances,
	onEditTransaction,
	onDeleteTransaction,
	isDeletingTransaction,
	transactionMetadata,
	onEditYield,
	onDeleteYield,
	isDeletingYield,
	yieldAccountNames,
	currencyCode,
	isPending = false,
	isError = false,
	hasActiveFilters = false,
	refreshPending = false,
	refreshError = false,
	onRetry,
	hasMoreTransactions = false,
	isFetchingMoreTransactions = false,
	onLoadMoreTransactions,
	hasMoreYields = false,
	isFetchingMoreYields = false,
	onLoadMoreYields,
	showOwner = true,
}: TransactionsListProps) {
	const [expandedTransactionGroups, setExpandedTransactionGroups] = useState<Set<string>>(() => new Set());
	const loadMoreRef = useRef<HTMLDivElement>(null);
	const pagination = statementPagination([
		{
			dates: transactions.map(transaction => transaction.date.slice(0, 10)),
			hasMore: hasMoreTransactions,
		},
		{ dates: yieldEntries.map(entry => entry.date), hasMore: hasMoreYields },
	]);
	const canLoadMoreTransactions =
		pagination.blocking.includes(0) && !isFetchingMoreTransactions && !!onLoadMoreTransactions;
	const canLoadMoreYields = pagination.blocking.includes(1) && !isFetchingMoreYields && !!onLoadMoreYields;
	const hasMore = hasMoreTransactions || hasMoreYields;
	const isFetchingMore = isFetchingMoreTransactions || isFetchingMoreYields;
	useEffect(() => {
		if (isPending || refreshError || (!canLoadMoreTransactions && !canLoadMoreYields)) return;
		const loadMoreWhenNearEnd = () => {
			const element = loadMoreRef.current;
			if (element && element.getBoundingClientRect().top > window.innerHeight + 1200) return;
			if (canLoadMoreTransactions) void onLoadMoreTransactions?.();
			if (canLoadMoreYields) void onLoadMoreYields?.();
		};
		loadMoreWhenNearEnd();
		window.addEventListener("resize", loadMoreWhenNearEnd);
		window.addEventListener("scroll", loadMoreWhenNearEnd, { capture: true, passive: true });
		return () => {
			window.removeEventListener("resize", loadMoreWhenNearEnd);
			window.removeEventListener("scroll", loadMoreWhenNearEnd, true);
		};
	}, [
		isPending,
		refreshError,
		canLoadMoreTransactions,
		canLoadMoreYields,
		onLoadMoreTransactions,
		onLoadMoreYields,
	]);
	const renderEntry = (entry: TransactionDisplayEntry) => {
		if (entry.kind === "yield")
			return (
				<FinancialAccountYieldStatementItem
					accountName={yieldAccountNames?.get(entry.value.financialAccountId)}
					amount={entry.value.amount}
					currencyCode={entry.value.currency ?? currencyCode ?? "BRL"}
					deleting={isDeletingYield?.(entry.value)}
					isSynced={entry.value.isSynced}
					key={entry.id}
					onDelete={() => onDeleteYield(entry.value)}
					onEdit={() => onEditYield(entry.value)}
					time={entry.value.time}
				/>
			);
		const transaction = entry.value;
		return (
			<TransactionsListRow
				deleting={isDeletingTransaction?.(transaction) ?? false}
				key={entry.id}
				onDeleteTransaction={onDeleteTransaction}
				onEditTransaction={onEditTransaction}
				perspectiveAccountId={perspectiveAccountId}
				showOwner={showOwner}
				transaction={transaction}
				transactionMetadata={transactionMetadata}
			/>
		);
	};

	const groupedTransactions = sortTransactionsByMostRecent(transactions)
		.filter(transaction => pagination.isVisible(transaction.date.slice(0, 10)))
		.reduce<Record<string, Transaction[]>>((groups, transaction) => {
			const date = transaction.date.slice(0, 10);
			if (!groups[date]) groups[date] = [];
			groups[date].push(transaction);
			return groups;
		}, {});
	const today = getLocalDateKey(new Date());
	const yesterday = getLocalDateKey(new Date(Date.now() - 86_400_000));
	const yieldsByDate = Map.groupBy(
		yieldEntries.filter(entry => pagination.isVisible(entry.date)),
		entry => entry.date,
	);
	const displayDates = [
		...new Set([
			...[...dailyEndingBalances.keys()].filter(pagination.isVisible),
			...Object.keys(groupedTransactions ?? {}),
			...yieldsByDate.keys(),
		]),
	].toSorted((a, b) => b.localeCompare(a));
	const toggleTransactionGroup = (groupId: string) => {
		setExpandedTransactionGroups(current => {
			const next = new Set(current);
			if (next.has(groupId)) next.delete(groupId);
			else next.add(groupId);
			return next;
		});
	};

	return (
		<>
			<QueryRefreshStatus error={refreshError} onRetry={() => onRetry?.()} pending={refreshPending} />
			{isPending || (displayDates.length === 0 && hasMore && !isError) ? (
				<div className="space-y-5">
					{[1, 2, 3].map(item => (
						<div className="space-y-2" key={item}>
							<div className="flex items-center justify-between px-1">
								<Skeleton className="h-4 w-40" />
								<Skeleton className="h-4 w-28" />
							</div>
							<Skeleton className="h-[148px] rounded-[22px]" />
						</div>
					))}
				</div>
			) : isError ? (
				<EmptyState
					description="Não foi possível carregar suas movimentações."
					icon={<HiArrowsRightLeft />}
					title="Falha ao carregar transações"
				/>
			) : displayDates.length === 0 ? (
				<EmptyState
					description={
						hasActiveFilters
							? "Ajuste ou limpe os filtros para ver transações."
							: "Registre sua primeira movimentação para começar."
					}
					icon={<HiArrowsRightLeft />}
					title={hasActiveFilters ? "Nenhuma transação encontrada" : "Nenhuma transação"}
				/>
			) : (
				<div className="space-y-5">
					{displayDates.map(date => {
						const transactions = groupedTransactions?.[date] ?? [];
						const entries: TransactionDisplayEntry[] = [
							...transactions.map(transaction => ({
								date,
								id: transaction.id,
								isHidden: transaction.isHidden,
								kind: "transaction" as const,
								time: transaction.time,
								value: transaction,
							})),
							...(yieldsByDate.get(date) ?? []).map(entry => ({
								date,
								id: `yield-${entry.id}`,
								isHidden: entry.isHidden,
								kind: "yield" as const,
								time: entry.time,
								value: entry,
							})),
						].toSorted((left, right) =>
							(formatLocalTime(right.time) ?? "").localeCompare(
								formatLocalTime(left.time) ?? "",
							),
						);
						const displayGroups = groupTransactionsForDisplay(entries, today);
						const [onlyDisplayGroup] = displayGroups;
						const singleCollapsedGroup =
							displayGroups.length === 1 &&
							(onlyDisplayGroup?.kind === "hidden" || onlyDisplayGroup?.kind === "future")
								? onlyDisplayGroup
								: null;
						const dayLabel = `${formatLocalDate(date, { weekday: "long" }).replace(/^./, character => character.toUpperCase())}, ${formatLocalDate(date)}`;

						return (
							<section
								className="space-y-2.5 [contain-intrinsic-size:auto_240px] [content-visibility:auto]"
								data-testid="transaction-day"
								key={date}
							>
								<TransactionsListDayHeader
									date={date}
									dateLabel={dayLabel}
									endingBalances={dailyEndingBalances.get(date)}
									relativeLabel={
										date === today
											? "Hoje"
											: date === yesterday
												? "Ontem"
												: date > today
													? "Futuro"
													: undefined
									}
								/>
								{entries.length === 0 ? (
									<EmptyState
										description="Ajuste ou limpe os filtros para ver transações."
										icon={<HiArrowsRightLeft />}
										title="Nenhuma transação encontrada"
									/>
								) : null}
								{singleCollapsedGroup ? (
									<TransactionsGroupToggle
										entryCount={singleCollapsedGroup.transactions.length}
										expanded={expandedTransactionGroups.has(singleCollapsedGroup.id)}
										kind={singleCollapsedGroup.kind === "future" ? "future" : "hidden"}
										onClick={() => toggleTransactionGroup(singleCollapsedGroup.id)}
									/>
								) : (
									displayGroups.map(group => {
										if (group.kind === "visible") {
											return (
												<div className={statementGroupClass} key={group.id}>
													{group.transactions.map(renderEntry)}
												</div>
											);
										}

										const isExpanded = expandedTransactionGroups.has(group.id);
										return (
											<div className="space-y-2" key={group.id}>
												<TransactionsGroupToggle
													entryCount={group.transactions.length}
													expanded={isExpanded}
													kind={group.kind}
													onClick={() => toggleTransactionGroup(group.id)}
												/>
												{isExpanded ? (
													<div className={statementGroupClass}>
														{group.transactions.map(renderEntry)}
													</div>
												) : null}
											</div>
										);
									})
								)}
								{singleCollapsedGroup &&
								expandedTransactionGroups.has(singleCollapsedGroup.id) ? (
									<div className={statementGroupClass}>
										{singleCollapsedGroup.transactions.map(renderEntry)}
									</div>
								) : null}
							</section>
						);
					})}
					{hasMore ? (
						<div
							aria-live="polite"
							className="flex h-14 items-center justify-center"
							ref={loadMoreRef}
						>
							{isFetchingMore ? (
								<span className="text-muted-foreground flex items-center gap-2 text-sm">
									<LuLoaderCircle aria-hidden className="animate-spin" />
									Carregando transações anteriores...
								</span>
							) : null}
						</div>
					) : null}
				</div>
			)}
		</>
	);
}
