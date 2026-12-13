import {
	type InfiniteData,
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
	LuArrowLeft,
	LuArrowLeftRight,
	LuCheck,
	LuCircleAlert,
	LuFileCheck2,
	LuFileSearch,
	LuSearch,
	LuTrash2,
} from "react-icons/lu";
import { ImportDialog, ImportGlassDialogContent } from "@/components/imports";
import {
	type PendingImportRecurrence,
	withRecurrencePreview,
} from "@/components/recurrences/AssociateImportedRecurrenceDialog";
import {
	SuggestionDecision,
	SuggestionResult,
	type TransferSuggestionOutcome,
	type TransferSuggestionPair,
} from "@/components/transfer-suggestions";
import { DialogBody } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import {
	AuroraTile,
	GlassDialogFooter,
	GlassDialogHeader,
	glassHeaderButton,
	glassPrimaryButton,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import { GlassResult } from "@/components/ui/GlassResult";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { useMediaQuery } from "@/hooks/use-media-query";
import { primaryCurrency } from "@/lib/account-assets";
import type {
	FinancialAccount,
	Transaction,
	TransactionImport,
	TransactionImportApproval,
	TransactionImportItem,
	TransactionImportTransferSuggestion,
} from "@/lib/api";
import { runBackgroundModalAction, useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { formatLocalDate } from "@/lib/date";
import { closeImportReview, invalidateQueryKeys, queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { applyChangedImportItems, removeApprovedImportItems } from "@/lib/transaction-import-review-cache";
import { sortTransactionsByMostRecent } from "@/lib/transaction-sort";
import { getTransactionTitle } from "@/lib/transaction-title";
import { showToast } from "@/stores";
import { DuplicateResolutionDialog, type DuplicateResolutionSources } from "../DuplicateResolutionDialog";
import { EditImportedTransactionDialog } from "../EditImportedTransactionDialog";
import { AiExtractedNotice } from "./AiExtractedNotice";
import {
	filterImportItems,
	type ImportReviewFilters,
	initialImportReviewFilters,
} from "./import-review-filters";
import { ImportReviewDateSection } from "./ImportReviewDateSection";
import { ImportReviewDiscard } from "./ImportReviewDiscard";
import { ImportReviewFiltersBar } from "./ImportReviewFiltersBar";
import { ImportReviewLoading } from "./ImportReviewLoading";
import { ImportReviewSummary } from "./ImportReviewSummary";
import { ImportReviewApprovedItem, ImportReviewTransactionItem } from "./ImportReviewTransactionItem";
import { useApprovedFlash } from "./use-approved-flash";
import { useImportAiSuggestions } from "./use-import-ai-suggestions";

/** How long a result screen stays before returning to the review (or closing the finished review). */
const RESULT_DURATION = 2300;

/** Outcome shown in place of the review after approving the clean items or discarding the statement. */
interface ReviewResult {
	description: string;
	/** Set when the review is over: the dialog closes and this import leaves the cache once the result ends. */
	finishedImportId?: string;
	icon: IconType;
	title: string;
	tone: "negative" | "positive";
}

type TransactionAccountDetails = Pick<
	FinancialAccount,
	"assets" | "creditCard" | "rewardsAccount" | "type" | "yieldCurrency"
> & {
	name: string;
};

function toTransaction(
	item: TransactionImportItem,
	accounts: Map<string, TransactionAccountDetails>,
): Transaction {
	const originName = item.originFinancialAccountId
		? accounts.get(item.originFinancialAccountId)?.name
		: undefined;
	const destinationName = item.destinationFinancialAccountId
		? accounts.get(item.destinationFinancialAccountId)?.name
		: undefined;
	const originAccount = item.originFinancialAccountId
		? accounts.get(item.originFinancialAccountId)
		: undefined;
	const destinationAccount = item.destinationFinancialAccountId
		? accounts.get(item.destinationFinancialAccountId)
		: undefined;
	return {
		amount: item.amount,
		bookingCurrency:
			(item.type === "INCOME" || item.type === "YIELD"
				? primaryCurrency(destinationAccount)
				: primaryCurrency(originAccount)) ?? "BRL",
		createdAt: item.createdAt,
		creditCardName: item.creditCardName ?? undefined,
		creditCardStatementDate: item.creditCardStatementDate ?? undefined,
		date: item.date,
		debtSplit: item.debtSplit,
		description: item.description ?? undefined,
		destinationAccountRewardsKind: destinationAccount?.rewardsAccount?.kind,
		destinationAccountType: destinationAccount?.type,
		destinationFinancialAccountId: item.destinationFinancialAccountId,
		destinationName,
		id: item.id,
		isHidden: item.isHidden,
		originAccountRewardsKind: originAccount?.rewardsAccount?.kind,
		originAccountType: originAccount?.type,
		originFinancialAccountId: item.originFinancialAccountId,
		originName,
		paymentCreditCardId: item.paymentCreditCardId ?? undefined,
		source: "FINANCIAL_ACCOUNT",
		sourceName: item.type === "INCOME" ? destinationName : originName,
		storeName: item.storeName,
		tags: item.tags,
		time: item.time,
		type: item.type === "YIELD" ? "INCOME" : item.type,
	};
}

function toTransferSuggestionTransaction(
	suggestion: TransactionImportTransferSuggestion,
	accounts: Map<string, TransactionAccountDetails>,
): Transaction {
	const type = suggestion.type === "YIELD" ? "INCOME" : suggestion.type;
	const originFinancialAccountId =
		suggestion.originFinancialAccountId ?? (type === "EXPENSE" ? suggestion.financialAccountId : null);
	const destinationFinancialAccountId =
		suggestion.destinationFinancialAccountId ??
		(type === "INCOME" ? suggestion.financialAccountId : null);
	const originAccount = originFinancialAccountId ? accounts.get(originFinancialAccountId) : undefined;
	const destinationAccount = destinationFinancialAccountId
		? accounts.get(destinationFinancialAccountId)
		: undefined;
	const originName = originAccount?.name;
	const destinationName = destinationFinancialAccountId ? destinationAccount?.name : undefined;
	return {
		amount: suggestion.amount,
		createdAt: suggestion.createdAt,
		date: suggestion.date,
		debtSplit: suggestion.debtSplit,
		description: suggestion.description ?? undefined,
		destinationAccountRewardsKind: destinationAccount?.rewardsAccount?.kind,
		destinationAccountType: destinationAccount?.type,
		destinationFinancialAccountId,
		destinationName,
		id: suggestion.id,
		isHidden: suggestion.isHidden,
		isSynced: suggestion.source === "TRANSACTION",
		originAccountRewardsKind: originAccount?.rewardsAccount?.kind,
		originAccountType: originAccount?.type,
		originFinancialAccountId,
		originName,
		source: "FINANCIAL_ACCOUNT",
		sourceName: type === "INCOME" ? destinationName : originName,
		storeName: suggestion.storeName,
		tags: suggestion.tags,
		time: suggestion.time,
		type,
	};
}

/**
 * Review of an imported statement in one glass dialog: counters, search and filters over the items grouped by day,
 * with per-item, per-day and bulk approval, plus the discard confirmation, the suggested transfer decision and an
 * animated result as steps of the same dialog.
 */
export function TransactionImportReviewDialog({
	importId: suppliedImportId,
	onOpenChange: suppliedOnOpenChange,
	open: suppliedOpen,
}: {
	importId: string | null;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const mobile = useMediaQuery("(max-width: 639px)");
	const [recoveryImportId, setRecoveryImportId] = useState<string | null>(null);
	const importId = recoveryImportId ?? suppliedImportId;
	const open = recoveryImportId !== null || suppliedOpen;
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [result, setResult] = useState<ReviewResult | null>(null);
	const resultRef = useRef(result);
	resultRef.current = result;
	const onOpenChange = (nextOpen: boolean) => {
		if (!nextOpen) {
			const finished = resultRef.current?.finishedImportId ?? decisionFinishedImport.current;
			decisionFinishedImport.current = null;
			if (finished) void closeImportReview(queryClient, identity!, "transaction", finished);
			setRecoveryImportId(null);
			setDiscardConfirmationOpen(false);
			setTransferSuggestionDecision(null);
			setDecisionResult(null);
			setResult(null);
		}
		suppliedOnOpenChange(nextOpen);
	};
	const pendingActions = useModalRecoveryStore(state => state.pending);
	const reviewedImportId = useRef<string | null>(importId);
	// Settled requests only close the dialog while it still shows the import they acted on.
	const openImportId = useRef<string | null>(null);
	openImportId.current = open ? importId : null;
	const [filters, setFilters] = useState<ImportReviewFilters>(initialImportReviewFilters);
	const [filtersOpen, setFiltersOpen] = useState(false);
	const [collapsedDateKeys, setCollapsedDateKeys] = useState<Set<string>>(new Set());
	const [recurrences, setRecurrences] = useState<Record<string, PendingImportRecurrence>>({});
	const [collapsedItemIds, setCollapsedItemIds] = useState<Set<string>>(new Set());
	const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);
	const [recoveredEdit, setRecoveredEdit] = useState<
		Parameters<typeof dataService.transactionImports.updateItem>[2] | undefined
	>();
	useBackgroundModalRecovery<{
		importId: string;
		item: TransactionImportItem;
		data: Parameters<typeof dataService.transactionImports.updateItem>[2];
	}>("transaction-import-edit", entry => {
		setRecoveryImportId(entry.payload.importId);
		setRecoveredEdit(entry.payload.data);
		setEditingItem(entry.payload.item);
	});
	const [editingItem, setEditingItem] = useState<TransactionImportItem | null>(null);
	const [recoveredResolution, setRecoveredResolution] = useState<{
		duplicateId: string;
		sources: DuplicateResolutionSources;
	}>();
	useBackgroundModalRecovery<{
		importId: string;
		item: TransactionImportItem;
		duplicateId: string;
		sources: DuplicateResolutionSources;
	}>("transaction-import-reconcile", entry => {
		setRecoveryImportId(entry.payload.importId);
		setRecoveredResolution(entry.payload);
		setResolvingItem(entry.payload.item);
	});
	const [resolvingItem, setResolvingItem] = useState<TransactionImportItem | null>(null);
	const [transferSuggestionDecision, setTransferSuggestionDecision] = useState<{
		item: TransactionImportItem;
		suggestion: TransactionImportTransferSuggestion;
	} | null>(null);
	const [deciding, setDeciding] = useState<"accept" | "reject" | null>(null);
	// Import whose last item the shown decision settled: it leaves the cache once the dialog closes.
	const decisionFinishedImport = useRef<string | null>(null);
	const [decisionResult, setDecisionResult] = useState<{
		outcome: TransferSuggestionOutcome;
		pair: TransferSuggestionPair;
	} | null>(null);
	const transactionImport = useInfiniteQuery<
		TransactionImport,
		Error,
		InfiniteData<TransactionImport>,
		ReturnType<typeof queryKeys.transactionImports.detail>,
		string | undefined
	>({
		enabled: identity !== null && open && Boolean(importId),
		getNextPageParam: lastPage => (lastPage.hasMore ? (lastPage.nextCursor ?? undefined) : undefined),
		initialPageParam: undefined as string | undefined,
		queryFn: ({ pageParam }) => dataService.transactionImports.get(importId!, pageParam),
		queryKey: queryKeys.transactionImports.detail(identity!, importId),
	});
	const loadMoreRef = useInfiniteScroll({
		enabled: transactionImport.hasNextPage && !transactionImport.isFetching && !transactionImport.isError,
		onLoadMore: transactionImport.fetchNextPage,
	});
	const approvedFlash = useApprovedFlash(transactionImport.data);
	const transactionImportData = transactionImport.data?.pages[0];
	// Batches read by AI (provider GENERIC) are approved item by item only.
	const aiExtracted = transactionImportData?.provider === "GENERIC";
	// A row moved by an edit can come again with a later page: keep its first occurrence.
	const items = [
		...new Map(
			(transactionImport.data?.pages.flatMap(page => page.items) ?? []).map(item => [item.id, item]),
		).values(),
	];
	const isItemPending = (itemId: string) =>
		Boolean(
			pendingActions[`${identity}:transaction-import:${importId}:${itemId}`] ||
			pendingActions[`${identity}:transaction-import-row:${itemId}`],
		);
	const approvingItemIds = new Set(items.filter(item => isItemPending(item.id)).map(item => item.id));
	const approvingDateKeys = new Set(
		Object.keys(pendingActions)
			.filter(key => key.startsWith(`${identity}:transaction-import:${importId}:day:`))
			.map(key => key.split(":day:")[1]!),
	);
	const hasPendingItems =
		approvingItemIds.size > 0 ||
		Object.keys(pendingActions).some(key =>
			key.startsWith(`${identity}:transaction-import:${importId}:`),
		);
	useEffect(() => {
		if (importId) reviewedImportId.current = importId;
	}, [importId]);
	const getReviewedImportId = () => {
		if (!reviewedImportId.current) throw new Error("Importação não encontrada");
		return reviewedImportId.current;
	};
	const accounts = useQuery({
		enabled: identity !== null && open,
		queryFn: dataService.accounts.getAll,
		queryKey: queryKeys.accounts.list(identity!),
	});
	const resetApprovedFlash = approvedFlash.reset;
	useEffect(() => {
		if (!open) return;
		setCollapsedDateKeys(new Set());
		setCollapsedItemIds(new Set());
		setFilters(initialImportReviewFilters);
		setFiltersOpen(false);
		resetApprovedFlash();
	}, [importId, open]);
	const invalidate = (targetImportId = getReviewedImportId()) =>
		invalidateQueryKeys(queryClient, [
			queryKeys.transactionImports.pending(identity!),
			queryKeys.transactionImports.detail(identity!, targetImportId),
		]);
	const closeFinishedReview = async (targetImportId: string) => {
		if (openImportId.current === targetImportId) onOpenChange(false);
		await closeImportReview(queryClient, identity!, "transaction", targetImportId);
	};
	const showsImport = (targetImportId: string) => openImportId.current === targetImportId;

	// The result screen returns to the review, or closes the dialog once the review is over.
	useEffect(() => {
		if (!result) return;
		const timer = setTimeout(() => {
			if (result.finishedImportId) onOpenChange(false);
			else setResult(null);
		}, RESULT_DURATION);
		return () => clearTimeout(timer);
	}, [result]);

	const approve = useMutation({
		meta: { cacheOperations: ["transaction"] },
		// The target import travels with the variables: the dialog may close or switch imports before the request settles.
		mutationFn: async (targetImportId: string) => {
			let created = 0;
			// Items with a chosen recurrence go one by one so the recurrence data is applied to them.
			for (const item of items) {
				const recurrence = recurrences[item.id];
				if (!recurrence || item.duplicateReason || item.duplicates.length) continue;
				const result = await dataService.transactionImports.approveItem(targetImportId, item.id, {
					recurrence: { date: recurrence.date, recurrenceId: recurrence.recurrenceId },
				});
				created += result.created;
				if (result.finished) return { created, finished: true };
			}
			const rest = await dataService.transactionImports.approve(targetImportId);
			return { ...rest, created: rest.created + created };
		},
		onError: error => showToast(error.message, "negative"),
		onSuccess: async (outcome, targetImportId) => {
			const title = outcome.finished
				? "Revisão finalizada."
				: `${outcome.created} ${outcome.created === 1 ? "transação aprovada." : "transações aprovadas."}`;
			const description = outcome.finished
				? "Todas as transações aprovadas foram registradas."
				: "Revise as pendências restantes.";
			if (!showsImport(targetImportId)) {
				if (outcome.finished) await closeFinishedReview(targetImportId);
				else await invalidate(targetImportId);
				showToast(outcome.finished ? title : `${title} ${description}`, "positive");
				return;
			}
			if (!outcome.finished) await invalidate(targetImportId);
			setResult({
				description,
				finishedImportId: outcome.finished ? targetImportId : undefined,
				icon: LuCheck,
				title,
				tone: "positive",
			});
		},
	});
	// Each approval leaves the review as soon as it returns; the group then only marks the related lists stale.
	const applyApproval = (targetImportId: string, result: TransactionImportApproval) => {
		removeApprovedImportItems(queryClient, identity!, targetImportId, result.approvedItemIds);
		if (!result.finished) return;
		if (reviewedImportId.current === targetImportId) onOpenChange(false);
		void closeImportReview(queryClient, identity!, "transaction", targetImportId);
	};
	const approveItem = (itemId: string, recurrence?: { recurrenceId: string; date: string }) => {
		const targetImportId = getReviewedImportId();
		approvedFlash.request([itemId]);
		runBackgroundModalAction({
			cache: { client: queryClient, operations: ["transaction"] },
			cacheRefresh: "stale",
			close: () => {},
			completionGroup: `transaction-import:${targetImportId}`,
			conflictKey: `transaction-import:${targetImportId}:${itemId}`,
			conflictKeys: [`transaction-import-row:${itemId}`],
			failureMessage: "Não foi possível aprovar transação.",
			loadingMessage: "Aprovando transação...",
			onFailureRefresh: () => {
				approvedFlash.forget([itemId]);
				return invalidate(targetImportId);
			},
			onResolved: result => applyApproval(targetImportId, result),
			progress: "record",
			recovery: {
				entityId: itemId,
				kind: "transaction-import-action",
				payload: { importId: targetImportId },
			},
			run: () =>
				dataService.transactionImports.approveItem(
					targetImportId,
					itemId,
					recurrence && { recurrence },
				),
			successMessage: "Transação aprovada.",
		});
	};
	const approveDay = (date: string) => {
		const targetImportId = getReviewedImportId();
		const dayItemIds = items
			.filter(item => item.date.slice(0, 10) === date && !item.duplicateReason)
			.map(item => item.id);
		approvedFlash.request(dayItemIds);
		runBackgroundModalAction({
			cache: { client: queryClient, operations: ["transaction"] },
			cacheRefresh: "stale",
			close: () => {},
			completionGroup: `transaction-import:${targetImportId}`,
			conflictKey: `transaction-import:${targetImportId}:day:${date}`,
			conflictKeys: items
				.filter(item => item.date.slice(0, 10) === date)
				.flatMap(item => [
					`transaction-import:${targetImportId}:${item.id}`,
					`transaction-import-row:${item.id}`,
				]),
			failureMessage: "Não foi possível aprovar dia.",
			loadingMessage: "Aprovando dia...",
			onFailureRefresh: () => {
				approvedFlash.forget(dayItemIds);
				return invalidate(targetImportId);
			},
			onResolved: result => applyApproval(targetImportId, result),
			progress: "record",
			recovery: {
				entityId: date,
				kind: "transaction-import-action",
				payload: { importId: targetImportId },
			},
			run: () => dataService.transactionImports.approveDay(targetImportId, date),
			successMessage: "Transações do dia aprovadas.",
		});
	};
	useBackgroundModalRecovery<{ importId: string }>("transaction-import-action", entry =>
		setRecoveryImportId(entry.payload.importId),
	);
	const discardImport = () => {
		if (!importId) return;
		const targetImportId = importId;
		runBackgroundModalAction({
			close: () => {},
			conflictKey: `transaction-import:${targetImportId}:batch`,
			failureMessage: "Não foi possível excluir o lote.",
			loadingMessage: "Excluindo lote...",
			onSuccess: async () => {
				if (!showsImport(targetImportId))
					return closeImportReview(queryClient, identity!, "transaction", targetImportId);
				setResult({
					description: "As transações deste extrato foram excluídas.",
					finishedImportId: targetImportId,
					icon: LuTrash2,
					title: "Importação descartada.",
					tone: "negative",
				});
			},
			progress: "toast",
			recovery: {
				entityId: targetImportId,
				kind: "transaction-import-discard",
				payload: { importId: targetImportId },
			},
			run: () => dataService.transactionImports.delete(targetImportId),
			successMessage: "Importação descartada.",
		});
	};
	const discardPending = Boolean(pendingActions[`${identity}:transaction-import:${importId}:batch`]);
	useBackgroundModalRecovery<{ importId: string }>("transaction-import-discard", entry => {
		setRecoveryImportId(entry.payload.importId);
		setDiscardConfirmationOpen(true);
	});

	useBackgroundModalRecovery<{
		importId: string;
		item: TransactionImportItem;
		suggestion: TransactionImportTransferSuggestion;
	}>("transaction-import-transfer", entry => {
		setRecoveryImportId(entry.payload.importId);
		setDecisionResult(null);
		setTransferSuggestionDecision({ item: entry.payload.item, suggestion: entry.payload.suggestion });
	});
	const accountNames = new Map(
		(accounts.data ?? []).map(account => [
			account.id,
			account.name || account.institution?.name || "Conta sem nome",
		]),
	);
	const accountDetails = new Map(
		(accounts.data ?? []).map(account => [
			account.id,
			{
				assets: account.assets,
				creditCard: account.creditCard,
				name: account.name || account.institution?.name || "Conta sem nome",
				rewardsAccount: account.rewardsAccount,
				type: account.type,
				yieldCurrency: account.yieldCurrency,
			},
		]),
	);
	const decisionPair: TransferSuggestionPair | null = transferSuggestionDecision
		? {
				counterpart: toTransferSuggestionTransaction(
					transferSuggestionDecision.suggestion,
					accountDetails,
				),
				transaction: toTransaction(transferSuggestionDecision.item, accountDetails),
			}
		: null;
	const decisionBusy =
		!!transferSuggestionDecision &&
		[transferSuggestionDecision.item.id, transferSuggestionDecision.suggestion.id].some(
			id => !!pendingActions[`${identity}:transaction-import-row:${id}`],
		);
	const decideTransfer = (accept: boolean) => {
		if (!transferSuggestionDecision || !decisionPair) return;
		const { item, suggestion } = transferSuggestionDecision;
		const pair = decisionPair;
		const targetImportId = getReviewedImportId();
		setDeciding(accept ? "accept" : "reject");
		runBackgroundModalAction({
			cache: { client: queryClient, operations: ["transaction"] },
			close: () => {},
			conflictKey: `transaction-import:${targetImportId}:${item.id}`,
			conflictKeys: [`transaction-import-row:${item.id}`, `transaction-import-row:${suggestion.id}`],
			failureMessage: "Não foi possível decidir transferência.",
			loadingMessage: "Processando transferência...",
			onSuccess: async result => {
				const finished = result?.removedImportId === targetImportId;
				if (!finished) await invalidate(targetImportId);
				if (!showsImport(targetImportId)) {
					if (finished)
						await closeImportReview(queryClient, identity!, "transaction", targetImportId);
					return;
				}
				decisionFinishedImport.current = finished ? targetImportId : null;
				setDecisionResult({ outcome: accept ? "accepted" : "rejected", pair });
			},
			progress: "record",
			recovery: {
				entityId: item.id,
				kind: "transaction-import-transfer",
				payload: { importId: targetImportId, item, suggestion },
			},
			run: async () => {
				if (accept)
					return dataService.transactionImports.acceptTransferSuggestion(
						targetImportId,
						item.id,
						suggestion.id,
					);
				await dataService.transactionImports.rejectTransferSuggestion(
					targetImportId,
					item.id,
					suggestion.id,
				);
				return null;
			},
			successMessage: accept
				? "Movimentos combinados como transferência."
				: "Este par não será sugerido novamente.",
		});
	};
	// The decision result returns to the review, or closes it when the decision settled its last item.
	useEffect(() => {
		if (!decisionResult) return;
		const timer = setTimeout(() => {
			if (decisionFinishedImport.current) {
				onOpenChange(false);
				return;
			}
			setDecisionResult(null);
			setTransferSuggestionDecision(null);
		}, RESULT_DURATION);
		return () => clearTimeout(timer);
	}, [decisionResult]);
	const accountOptions = (accounts.data ?? []).map(account => ({
		label: accountNames.get(account.id) ?? account.id,
		value: account.id,
	}));
	const visibleItems = filterImportItems(items, filters, accountNames);
	const aiSuggestions = useImportAiSuggestions({
		importId,
		isItemBusy: item => isItemPending(item.id),
		items: visibleItems,
	});
	const remainingItemCount = transactionImportData?.pendingItemCount ?? 0;
	const remainingItemCountLabel = `${remainingItemCount} ${remainingItemCount === 1 ? "transação restante" : "transações restantes"}`;
	const setDateCollapsed = (date: string, collapsed: boolean) => {
		setCollapsedDateKeys(current => {
			const next = new Set(current);
			if (collapsed) next.add(date);
			else next.delete(date);
			return next;
		});
	};
	const setItemCollapsed = (itemId: string, collapsed: boolean) => {
		setCollapsedItemIds(current => {
			const next = new Set(current);
			if (collapsed) next.add(itemId);
			else next.delete(itemId);
			return next;
		});
	};
	const finishImport = () => {
		if (importId) approve.mutate(importId);
	};
	const resolveDuplicate = async (
		item: TransactionImportItem,
		duplicate: TransactionImportItem["duplicates"][number],
		sources: DuplicateResolutionSources,
	) => {
		const targetImportId = getReviewedImportId();
		runBackgroundModalAction({
			close: () => {
				setResolvingItem(null);
				setRecoveredResolution(undefined);
			},
			conflictKey: `transaction-import:${targetImportId}:${item.id}`,
			conflictKeys: [`transaction-import-row:${item.id}`],
			failureMessage: "Não foi possível conciliar a transação.",
			loadingMessage: "Conciliando transação...",
			onSuccess: result =>
				applyChangedImportItems(queryClient, identity!, targetImportId, result.items),
			progress: "record",
			recovery: {
				entityId: item.id,
				kind: "transaction-import-reconcile",
				payload: { duplicateId: duplicate.id, importId: targetImportId, item, sources },
			},
			run: () =>
				dataService.transactionImports.reconcileItem(targetImportId, item.id, {
					duplicateId: duplicate.id,
					duplicateSource: duplicate.source,
					sources,
				}),
			successMessage: "Transação conciliada. Aprove-a para atualizar o registro existente.",
		});
	};
	const ignoreDuplicate = (item: TransactionImportItem) => {
		const targetImportId = getReviewedImportId();
		runBackgroundModalAction({
			close: () => {},
			conflictKey: `transaction-import:${targetImportId}:${item.id}`,
			conflictKeys: [`transaction-import-row:${item.id}`],
			failureMessage: "Não foi possível ignorar alerta.",
			loadingMessage: "Ignorando alerta...",
			onSuccess: result =>
				applyChangedImportItems(queryClient, identity!, targetImportId, result.items),
			progress: "record",
			recovery: {
				entityId: item.id,
				kind: "transaction-import-action",
				payload: { importId: targetImportId },
			},
			run: () =>
				dataService.transactionImports.updateItem(targetImportId, item.id, {
					isDuplicateIgnored: true,
				}),
			successMessage: "Alerta de possível duplicata ignorado.",
		});
	};

	// Approved items linger as "Aprovada" in their day until the flash ends.
	const shownItems = sortTransactionsByMostRecent([
		...visibleItems,
		...[...approvedFlash.approved.values()].filter(
			item => !visibleItems.some(({ id }) => id === item.id),
		),
	]);
	const days = Object.entries(
		shownItems.reduce<Record<string, TransactionImportItem[]>>((groups, item) => {
			const date = item.date.slice(0, 10);
			groups[date] = [...(groups[date] ?? []), item];
			return groups;
		}, {}),
	);
	const suggestionCount = items.filter(item => item.transferSuggestions.length > 0).length;
	const pendingCount = items.filter(item => item.duplicateReason || item.duplicates.length).length;
	const footerBusy =
		approve.isPending || hasPendingItems || approvingItemIds.size > 0 || approvingDateKeys.size > 0;

	const view = result
		? "result"
		: transferSuggestionDecision && decisionPair
			? "decide"
			: discardConfirmationOpen
				? "discard"
				: "review";
	const loading = transactionImport.isPending || accounts.isPending;
	const backToReview = () => {
		setDiscardConfirmationOpen(false);
		setTransferSuggestionDecision(null);
		setDecisionResult(null);
	};
	const backDisabled = (view === "decide" && (decisionBusy || decisionResult !== null)) || discardPending;
	// Closing a step returns to the review; closing the review closes the dialog.
	const requestOpenChange = (nextOpen: boolean) => {
		if (nextOpen) return onOpenChange(true);
		if (view === "decide") {
			if (!backDisabled) backToReview();
			return;
		}
		if (view === "discard") {
			if (!discardPending) backToReview();
			return;
		}
		onOpenChange(false);
	};
	const header =
		view === "discard"
			? {
					description:
						"Esta ação excluirá todas as transações deste extrato e não poderá ser desfeita.",
					icon: <LuTrash2 className="size-[18px]" />,
					title: "Excluir extrato importado?",
				}
			: view === "decide"
				? {
						description: "Confira a transação e sua possível transferência.",
						icon: <LuArrowLeftRight className="size-[18px]" />,
						title: "Transferência sugerida",
					}
				: view === "result"
					? { description: undefined, icon: undefined, title: "Revisar extrato importado" }
					: {
							description: transactionImportData
								? `${transactionImportData.fileName} · ${remainingItemCountLabel}. Apenas transações aprovadas serão registradas; as demais permanecerão no extrato.`
								: "Carregando transações do extrato…",
							icon: <LuFileSearch className="size-[18px]" />,
							title: "Revisar extrato importado",
						};
	const width = view === "discard" ? 480 : view === "decide" ? 576 : 672;
	// Counters, notices, search and filters: fixed above the list on desktop, scrolling with it on phones.
	const toolbar = (
		<div className="flex shrink-0 flex-col gap-2.5 border-b border-white/6 px-[22px] pt-4 pb-3">
			<ImportReviewSummary
				onShowPending={() => {
					setFilters(current => ({ ...current, status: "pending" }));
					setFiltersOpen(true);
				}}
				pendingCount={pendingCount}
				remainingLabel={remainingItemCountLabel}
				suggestionCount={suggestionCount}
			/>
			{aiExtracted ? <AiExtractedNotice /> : null}
			{aiSuggestions.toolbar}
			<ImportReviewFiltersBar
				accountOptions={accountOptions}
				filters={filters}
				mobile={mobile}
				onChange={setFilters}
				onOpenChange={setFiltersOpen}
				open={filtersOpen}
			/>
		</div>
	);

	return (
		<>
			<ImportDialog
				childDialogOpen={Boolean(editingItem || resolvingItem)}
				onOpenChange={requestOpenChange}
				open={open}
			>
				<ImportGlassDialogContent width={width}>
					<GlassDialogHeader
						actions={
							view === "discard" || view === "decide" ? (
								<button
									aria-label="Voltar à revisão"
									className={glassHeaderButton}
									disabled={backDisabled}
									onClick={backToReview}
									title="Voltar à revisão"
									type="button"
								>
									<LuArrowLeft aria-hidden="true" className="size-4" />
								</button>
							) : null
						}
						closeDisabled={view === "decide" && decisionBusy}
						description={header.description}
						icon={header.icon}
						title={header.title}
					/>
					{view === "result" && result ? (
						<GlassResult
							description={result.description}
							icon={result.icon}
							title={result.title}
							tone={result.tone}
						/>
					) : view === "decide" && decisionPair ? (
						decisionResult ? (
							<SuggestionResult outcome={decisionResult.outcome} pair={decisionResult.pair} />
						) : (
							<SuggestionDecision
								onAccept={() => decideTransfer(true)}
								onCancel={backToReview}
								onReject={() => decideTransfer(false)}
								pair={decisionPair}
								pending={decisionBusy ? deciding : null}
							/>
						)
					) : view === "discard" ? (
						<ImportReviewDiscard
							fileName={transactionImportData?.fileName ?? "Extrato importado"}
							onClose={() => onOpenChange(false)}
							onConfirm={discardImport}
							pending={discardPending}
							remainingLabel={remainingItemCountLabel}
						/>
					) : loading ? (
						<ImportReviewLoading />
					) : (
						<div className="flex min-h-0 flex-1 flex-col sm:max-h-[760px]">
							{(transactionImport.isError && !transactionImport.data) || accounts.isError ? (
								<div className="px-[22px] py-4">
									<EmptyState
										description="Tente novamente em instantes."
										icon={<LuCircleAlert className="size-7" />}
										title="Não foi possível carregar o extrato"
									/>
								</div>
							) : transactionImportData ? (
								<>
									{mobile ? null : toolbar}
									<DialogBody className="m-0 min-h-0 flex-1">
										{mobile ? toolbar : null}
										<div className="flex flex-col gap-1.5 px-[22px] pt-1 pb-4">
											{days.length === 0 && !transactionImport.hasNextPage ? (
												<div className="flex flex-col items-center gap-2 px-3 py-9 text-center">
													<AuroraTile size={48}>
														<LuSearch className="size-5" />
													</AuroraTile>
													<p className="mt-1.5 mb-0 text-[15px] font-bold text-[#f4f4f8]">
														Nenhuma transação encontrada
													</p>
													<p className="m-0 text-[13px] text-[#8b8b9e]">
														Ajuste a pesquisa ou os filtros para ver outras
														transações.
													</p>
												</div>
											) : null}
											{days.map(([date, dayItems]) => {
												const pendingDayItems = dayItems.filter(
													item => !approvedFlash.approved.has(item.id),
												);
												return (
													<ImportReviewDateSection
														approveAllDisabled={
															aiExtracted ||
															approve.isPending ||
															discardPending ||
															pendingDayItems.some(item =>
																approvingItemIds.has(item.id),
															) ||
															approvingDateKeys.has(date) ||
															!pendingDayItems.some(
																item => !item.duplicateReason,
															)
														}
														approveAllPending={approvingDateKeys.has(date)}
														collapsed={collapsedDateKeys.has(date)}
														date={date}
														dateLabel={formatLocalDate(date)}
														itemCount={dayItems.length}
														key={date}
														onApproveAll={() => approveDay(date)}
														onCollapsedChange={collapsed =>
															setDateCollapsed(date, collapsed)
														}
													>
														{dayItems.map(item =>
															approvedFlash.approved.has(item.id) ? (
																<ImportReviewApprovedItem
																	key={item.id}
																	title={getTransactionTitle(
																		toTransaction(item, accountDetails),
																	)}
																/>
															) : (
																<ImportReviewTransactionItem
																	accountNames={accountNames}
																	aiSuggestions={aiSuggestions.renderItem(
																		item,
																	)}
																	collapsed={collapsedItemIds.has(item.id)}
																	disabled={
																		approve.isPending ||
																		discardPending ||
																		approvingItemIds.has(item.id) ||
																		approvingDateKeys.has(date) ||
																		isItemPending(item.id)
																	}
																	importId={importId ?? undefined}
																	isIgnoringDuplicate={false}
																	item={item}
																	key={item.id}
																	mobile={mobile}
																	onApprove={() =>
																		approveItem(
																			item.id,
																			recurrences[item.id],
																		)
																	}
																	onCollapsedChange={collapsed =>
																		setItemCollapsed(item.id, collapsed)
																	}
																	onEdit={() => setEditingItem(item)}
																	onIgnoreDuplicate={() =>
																		ignoreDuplicate(item)
																	}
																	onRecurrenceChange={recurrence =>
																		setRecurrences(current => ({
																			...current,
																			[item.id]: recurrence,
																		}))
																	}
																	onResolveDuplicate={() =>
																		setResolvingItem(item)
																	}
																	onViewTransferSuggestion={suggestion => {
																		setDecisionResult(null);
																		setDeciding(null);
																		setTransferSuggestionDecision({
																			item,
																			suggestion,
																		});
																	}}
																	pending={isItemPending(item.id)}
																	recurrence={recurrences[item.id]}
																	transaction={withRecurrencePreview(
																		toTransaction(item, accountDetails),
																		recurrences[item.id],
																	)}
																/>
															),
														)}
													</ImportReviewDateSection>
												);
											})}
											{transactionImport.hasNextPage ? (
												transactionImport.isFetchNextPageError ? (
													<div className="flex justify-center py-3">
														<button
															className={glassSecondaryButton}
															onClick={() => transactionImport.fetchNextPage()}
															type="button"
														>
															Tentar novamente
														</button>
													</div>
												) : (
													<div
														aria-live="polite"
														className="flex min-h-10 items-center justify-center gap-2.5 py-3.5 text-[13px] text-[#a3a3b4]"
														ref={loadMoreRef}
													>
														{transactionImport.isFetchingNextPage ? (
															<>
																<CatSpinner size={34} />
																Carregando...
															</>
														) : null}
													</div>
												)
											) : null}
										</div>
									</DialogBody>
								</>
							) : null}
							<GlassDialogFooter className="justify-between">
								<button
									className="flex h-[42px] cursor-pointer items-center gap-[7px] rounded-[12px] border border-[rgba(251,113,133,.35)] bg-[rgba(251,113,133,.1)] px-3.5 text-sm font-semibold text-[#fecdd3] transition-colors hover:bg-[rgba(251,113,133,.18)] disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:bg-[rgba(251,113,133,.1)]"
									disabled={discardPending || footerBusy}
									onClick={() => setDiscardConfirmationOpen(true)}
									type="button"
								>
									<LuTrash2 aria-hidden="true" className="size-[15px]" />
									{mobile ? "Descartar" : "Descartar extrato"}
								</button>
								<button
									className={glassPrimaryButton}
									disabled={aiExtracted || footerBusy || discardPending}
									onClick={finishImport}
									type="button"
								>
									{approve.isPending ? (
										<CatSpinner size={20} />
									) : (
										<LuFileCheck2 aria-hidden="true" className="size-[15px]" />
									)}
									{approve.isPending
										? "Aprovando…"
										: mobile
											? "Aprovar itens"
											: "Aprovar itens sem pendências"}
								</button>
							</GlassDialogFooter>
						</div>
					)}
				</ImportGlassDialogContent>
			</ImportDialog>
			<EditImportedTransactionDialog
				accounts={accounts.data ?? []}
				initialData={recoveredEdit}
				item={editingItem}
				onOpenChange={nextOpen => {
					if (!nextOpen) {
						setEditingItem(null);
						setRecoveredEdit(undefined);
					}
				}}
				onSubmit={async data => {
					if (!editingItem || !importId) return;
					const item = editingItem;
					const targetImportId = importId;
					runBackgroundModalAction({
						close: () => {
							setEditingItem(null);
							setRecoveredEdit(undefined);
						},
						conflictKey: `transaction-import:${targetImportId}:${item.id}`,
						conflictKeys: [`transaction-import-row:${item.id}`],
						failureMessage: "Não foi possível salvar o item.",
						loadingMessage: "Salvando item importado...",
						onSuccess: result =>
							applyChangedImportItems(queryClient, identity!, targetImportId, result.items),
						progress: "record",
						recovery: {
							entityId: item.id,
							kind: "transaction-import-edit",
							payload: { data, importId: targetImportId, item },
						},
						run: () => dataService.transactionImports.updateItem(targetImportId, item.id, data),
						successMessage: "Item importado atualizado.",
					});
				}}
				open={editingItem !== null}
				pending={false}
			/>
			<DuplicateResolutionDialog
				accountCurrencies={
					new Map(
						(accounts.data ?? []).map(account => [account.id, primaryCurrency(account) ?? "BRL"]),
					)
				}
				accountNames={accountNames}
				initialSelection={recoveredResolution}
				item={resolvingItem}
				onOpenChange={nextOpen => {
					if (!nextOpen) {
						setResolvingItem(null);
						setRecoveredResolution(undefined);
					}
				}}
				onResolve={resolveDuplicate}
				open={resolvingItem !== null}
			/>
		</>
	);
}
