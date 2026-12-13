import {
	type InfiniteData,
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { importedAnticipation } from "@zaimu/finance/imported-anticipation";
import { useRef, useState } from "react";
import { LuChevronDown, LuChevronUp, LuCircleAlert, LuFileCheck2, LuLink, LuTrash2 } from "react-icons/lu";
import { ImportDialog, ImportDialogContent } from "@/components/imports";
import type { PendingImportRecurrence } from "@/components/recurrences/AssociateImportedRecurrenceDialog";
import { isForeign } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import {
	DialogBody,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import type { CreditCardImport, CreditCardImportItem, CreditCardImportSummary } from "@/lib/api";
import { runBackgroundModalAction, useModalRecoveryStore } from "@/lib/background-modal-actions";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import {
	applyCreditCardImportReviewChange,
	type CreditCardImportReviewChange,
	creditCardImportReviewCorrelationId,
	finishCreditCardImportReview,
} from "@/lib/credit-card-import-cache";
import { creditCardImportLabel } from "@/lib/credit-card-import-label";
import { dataService } from "@/lib/dataService";
import { captureCacheMutation, markMutationCacheStale } from "@/lib/mutation-cache";
import { closeImportReview, invalidateQueryKeys, queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { showToast } from "@/stores";
import { CreditCardImportItemRow } from "./CreditCardImportItemRow";
import { CreditPurchaseReconciliationDialog } from "./CreditPurchaseReconciliationDialog";
import { EditImportedCreditPurchaseDialog } from "./EditImportedCreditPurchaseDialog";
import { RefundImportReviewDialog } from "./RefundImportReviewDialog";

export function CreditCardImportReviewDialog({
	embedded,
	importId: suppliedImportId,
	onOpenChange: suppliedOnOpenChange,
	open: suppliedOpen,
}: {
	/** Renders the review as a collapsible section of a parent dialog instead of its own dialog. */
	embedded?: { onToggle: () => void; summary: CreditCardImportSummary };
	importId: null | string;
	onOpenChange: (open: boolean) => void;
	/** Embedded: whether the section is expanded (its data loads lazily). */
	open: boolean;
}) {
	const [recoveryImportId, setRecoveryImportId] = useState<string | null>(null);
	const importId = recoveryImportId ?? suppliedImportId;
	const open = recoveryImportId !== null || suppliedOpen;
	const [reviewOpening, setReviewOpening] = useState({ importId, open, startedAt: Date.now() });
	if (reviewOpening.open !== open || reviewOpening.importId !== importId) {
		setReviewOpening({ importId, open, startedAt: Date.now() });
	}
	const reviewedImportId = useRef(importId);
	reviewedImportId.current = open ? importId : null;
	const onOpenChange = (nextOpen: boolean) => {
		if (!nextOpen) setRecoveryImportId(null);
		suppliedOnOpenChange(nextOpen);
	};
	const pendingActions = useModalRecoveryStore(state => state.pending);
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [recoveredEdit, setRecoveredEdit] = useState<
		Parameters<typeof dataService.creditCardImports.updateItem>[2] | undefined
	>();
	useBackgroundModalRecovery<{
		importId: string;
		item: CreditCardImportItem;
		data: Parameters<typeof dataService.creditCardImports.updateItem>[2];
	}>("credit-card-import-edit", entry => {
		setRecoveryImportId(entry.payload.importId);
		setRecoveredEdit(entry.payload.data);
		setEditingItem(entry.payload.item);
	});
	const [editingItem, setEditingItem] = useState<CreditCardImportItem | null>(null);
	const [recoveredRefund, setRecoveredRefund] =
		useState<Parameters<typeof dataService.creditCardImports.approveRefund>[2]>();
	useBackgroundModalRecovery<{
		importId: string;
		item: CreditCardImportItem;
		data: Parameters<typeof dataService.creditCardImports.approveRefund>[2];
	}>("credit-card-import-refund", entry => {
		setRecoveryImportId(entry.payload.importId);
		setRecoveredRefund(entry.payload.data);
		setReviewingRefund(entry.payload.item);
	});
	const [reviewingRefund, setReviewingRefund] = useState<CreditCardImportItem | null>(null);
	const [recoveredReconciliation, setRecoveredReconciliation] = useState<{
		duplicateId: string;
		sources: Parameters<typeof dataService.creditCardImports.reconcileItem>[2]["sources"];
	}>();
	useBackgroundModalRecovery<{
		importId: string;
		item: CreditCardImportItem;
		duplicateId: string;
		sources: Parameters<typeof dataService.creditCardImports.reconcileItem>[2]["sources"];
	}>("credit-card-import-reconcile", entry => {
		setRecoveryImportId(entry.payload.importId);
		setRecoveredReconciliation(entry.payload);
		setReconcilingImport({ id: entry.payload.importId, item: entry.payload.item });
	});
	const [reconcilingImport, setReconcilingImport] = useState<{
		id: string;
		item: CreditCardImportItem;
	} | null>(null);
	const [recurrences, setRecurrences] = useState<Record<string, PendingImportRecurrence>>({});
	const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);
	const [approvalModeOpen, setApprovalModeOpen] = useState(false);
	const [discardingItem, setDiscardingItem] = useState<CreditCardImportItem | null>(null);
	const creditCardImport = useInfiniteQuery<
		CreditCardImport,
		Error,
		InfiniteData<CreditCardImport>,
		ReturnType<typeof queryKeys.creditCardImports.detail>,
		string | undefined
	>({
		enabled: identity !== null && open && Boolean(importId),
		getNextPageParam: lastPage => (lastPage.hasMore ? (lastPage.nextCursor ?? undefined) : undefined),
		initialPageParam: undefined as string | undefined,
		queryFn: ({ pageParam }) => dataService.creditCardImports.get(importId!, pageParam),
		queryKey: queryKeys.creditCardImports.detail(identity!, importId),
		refetchOnMount: "always",
		// Re-enabling the mounted dialog must also refresh a still-fresh cached batch.
		staleTime: 0,
	});
	const awaitingCurrentReview = creditCardImport.dataUpdatedAt <= reviewOpening.startedAt;
	const reviewLoading = creditCardImport.isPending || (awaitingCurrentReview && !creditCardImport.isError);
	const reviewLoadFailed = awaitingCurrentReview && creditCardImport.isError;
	const creditCardImportData = creditCardImport.data?.pages[0];
	const items = creditCardImport.data?.pages.flatMap(page => page.items) ?? [];
	const creditCards = useQuery({
		enabled: identity !== null && open,
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});
	const invalidate = (targetImportId = importId) =>
		invalidateQueryKeys(queryClient, [
			queryKeys.creditCardImports.detail(identity!, targetImportId),
			queryKeys.creditCardImports.pending(identity!),
			queryKeys.creditCards.list(identity!),
		]);
	/** Puts an action's response in the cache as soon as it settles; a finished review closes right away. */
	const applyReviewChange = <T extends CreditCardImportReviewChange>(targetImportId: string, change: T) => {
		if (change.finished && reviewedImportId.current === targetImportId) onOpenChange(false);
		applyCreditCardImportReviewChange(queryClient, identity!, targetImportId, change);
		return change;
	};
	// The review's own rows were already patched; related views only go stale and refetch when next used.
	const reviewCache = { client: queryClient, operations: ["statement"] } as const;
	/** After a failed action the import's state is uncertain: read it again. */
	const refreshReview = async (targetImportId: string) => {
		const updatedImport = await dataService.creditCardImports.get(targetImportId);
		if (updatedImport.pendingItemCount === 0) {
			if (reviewedImportId.current === targetImportId) onOpenChange(false);
			await closeImportReview(queryClient, identity!, "credit-card", targetImportId);
			return true;
		}
		await invalidate(targetImportId);
		return false;
	};

	const approveItem = (item: CreditCardImportItem, recurrence?: { recurrenceId: string; date: string }) => {
		const targetImportId = importId!;
		runBackgroundModalAction({
			cache: reviewCache,
			cacheRefresh: "stale",
			close: () => {},
			completionGroup: `credit-card-import:${targetImportId}`,
			conflictKey: `credit-card-import:${targetImportId}:${item.id}`,
			failureMessage: "Não foi possível aprovar item.",
			loadingMessage: "Aprovando item...",
			onFailureRefresh: () => refreshReview(targetImportId),
			progress: "record",
			recovery: {
				entityId: item.id,
				kind: "credit-card-import-action",
				payload: { importId: targetImportId },
			},
			run: () =>
				dataService.creditCardImports
					.approveItem(targetImportId, item.id, recurrence && { recurrence }, {
						correlationId: creditCardImportReviewCorrelationId(targetImportId),
					})
					.then(result => applyReviewChange(targetImportId, result)),
			successMessage:
				item.installmentAmount < 0
					? "Reembolso aprovado e faturas recalculadas."
					: importedAnticipation(item.description ?? "")
						? "Parcelas antecipadas movidas para esta fatura."
						: "Compra e parcelas criadas.",
		});
	};
	useBackgroundModalRecovery<{ importId: string }>("credit-card-import-action", entry =>
		setRecoveryImportId(entry.payload.importId),
	);

	const approve = useMutation({
		// The target import travels with the variables: the dialog may close (and clear its state) before the request settles.
		mutationFn: async (variables: { importId: string; includeUnmatched: boolean; itemIds: string[] }) => {
			const targetImportId = variables.importId;
			const options = { correlationId: creditCardImportReviewCorrelationId(targetImportId) };
			let created = 0;
			// Items with a chosen recurrence go one by one so the recurrence data is applied to them.
			for (const itemId of variables.itemIds) {
				const recurrence = recurrences[itemId];
				if (!recurrence) continue;
				const approved = applyReviewChange(
					targetImportId,
					await dataService.creditCardImports.approveItem(
						targetImportId,
						itemId,
						{ recurrence: { date: recurrence.date, recurrenceId: recurrence.recurrenceId } },
						options,
					),
				);
				created += approved.created;
				if (approved.finished) return { created, finished: true };
			}
			const rest = applyReviewChange(
				targetImportId,
				await dataService.creditCardImports.approve(
					targetImportId,
					variables.includeUnmatched,
					options,
				),
			);
			return { created: rest.created + created, finished: rest.finished };
		},
		onError: error => showToast(error.message, "negative"),
		onMutate: () => ({ cacheStart: captureCacheMutation() }),
		onSuccess: async (result, _variables, context) => {
			await markMutationCacheStale(queryClient, context.cacheStart, { cacheOperations: ["statement"] });
			showToast(
				result.finished
					? "Revisão finalizada."
					: `${result.created} ${result.created === 1 ? "compra aprovada" : "compras aprovadas"}. Concilie as pendências restantes.`,
				"positive",
			);
		},
	});
	const discardImport = () => {
		if (!importId) return;
		const targetImportId = importId;
		runBackgroundModalAction({
			close: () => {
				setDiscardConfirmationOpen(false);
				onOpenChange(false);
			},
			conflictKey: `credit-card-import:${targetImportId}:batch`,
			failureMessage: "Não foi possível excluir o lote.",
			loadingMessage: "Excluindo lote...",
			onSuccess: () => finishCreditCardImportReview(queryClient, identity!, targetImportId),
			progress: "toast",
			recovery: {
				entityId: targetImportId,
				kind: "credit-card-import-discard",
				payload: { importId: targetImportId },
			},
			run: () => dataService.creditCardImports.delete(targetImportId),
			successMessage: "Importação descartada.",
		});
	};
	const discardItem = () => {
		if (!importId || !discardingItem) return;
		const targetImportId = importId;
		const item = discardingItem;
		runBackgroundModalAction({
			cache: reviewCache,
			cacheRefresh: "stale",
			close: () => setDiscardingItem(null),
			completionGroup: `credit-card-import:${targetImportId}`,
			conflictKey: `credit-card-import:${targetImportId}:${item.id}`,
			failureMessage: "Não foi possível descartar o item.",
			loadingMessage: "Descartando item...",
			onFailureRefresh: () => refreshReview(targetImportId),
			progress: "record",
			recovery: {
				entityId: item.id,
				kind: "credit-card-import-action",
				payload: { importId: targetImportId },
			},
			run: () =>
				dataService.creditCardImports
					.discardItem(targetImportId, item.id, {
						correlationId: creditCardImportReviewCorrelationId(targetImportId),
					})
					.then(result => applyReviewChange(targetImportId, result)),
			successMessage: "Item descartado.",
		});
	};
	const discardPending = Boolean(pendingActions[`${identity}:credit-card-import:${importId}:batch`]);
	useBackgroundModalRecovery<{ importId: string }>("credit-card-import-discard", entry => {
		setRecoveryImportId(entry.payload.importId);
		setDiscardConfirmationOpen(true);
	});

	const creditCard = creditCards.data?.find(card => card.id === creditCardImportData?.creditCardId);
	const currencyCode = creditCard?.currency ?? "BRL";
	const foreignOwnerId = isForeign(creditCard) ? creditCard.ownerId : undefined;
	const creditCardName = creditCard ? getCreditCardDisplayName(creditCard) : "Cartão de crédito";
	const reviewBusy = reviewLoading || reviewLoadFailed || approve.isPending || discardPending;
	const rowBusy = (id: string) =>
		discardPending ||
		(approve.isPending && Boolean(approve.variables?.itemIds.includes(id))) ||
		Boolean(pendingActions[`${identity}:credit-card-import:${importId}:${id}`]);
	const hasApprovingItems = Object.keys(pendingActions).some(key =>
		key.startsWith(`${identity}:credit-card-import:${importId}:`),
	);

	const startApproval = (includeUnmatched: boolean) => {
		setApprovalModeOpen(false);
		if (!importId) return;
		approve.mutate({
			importId,
			includeUnmatched,
			itemIds: items
				.filter(
					item =>
						item.duplicates.length === 0 &&
						(item.installmentAmount >= 0 || Boolean(item.refundReview)) &&
						!item.metadataMissing?.length &&
						(item.installmentAmount < 0 ||
							!importedAnticipation(item.description) ||
							Boolean(item.reconciledCreditPurchaseId)) &&
						(includeUnmatched || Boolean(item.reconciledCreditPurchaseId)),
				)
				.map(item => item.id),
		});
	};

	return (
		<>
			{embedded ? (
				<section className="min-w-0 rounded-2xl border">
					<button
						aria-expanded={open}
						className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left"
						onClick={embedded.onToggle}
						type="button"
					>
						<span className="min-w-0">
							<span className="block truncate font-medium">
								{creditCardImportLabel(embedded.summary)}
							</span>
							<span className="text-muted-foreground block text-sm">
								Vence {embedded.summary.dueDate.slice(0, 10).split("-").reverse().join("/")} ·{" "}
								{embedded.summary.pendingItemCount}{" "}
								{embedded.summary.pendingItemCount === 1 ? "compra" : "compras"}
							</span>
						</span>
						{open ? <LuChevronUp className="shrink-0" /> : <LuChevronDown className="shrink-0" />}
					</button>
					{open && (
						<div className="min-w-0 space-y-4 border-t p-4">
							<div>
								{reviewLoading || creditCards.isPending ? (
									<div className="space-y-3">
										{[1, 2, 3].map(item => (
											<Skeleton className="h-20 rounded-2xl" key={item} />
										))}
									</div>
								) : reviewLoadFailed ||
								  (creditCardImport.isError && !creditCardImport.data) ||
								  creditCards.isError ? (
									<EmptyState
										description="Tente novamente em instantes."
										icon={<LuCircleAlert className="size-7" />}
										title="Não foi possível carregar a importação"
									/>
								) : (
									<div className="pr-3">
										<div className="grid gap-3">
											{items.map(item => (
												<CreditCardImportItemRow
													creditCardId={creditCardImportData!.creditCardId}
													creditCardName={creditCardName}
													currencyCode={currencyCode}
													disabled={rowBusy(item.id)}
													importId={importId ?? undefined}
													item={item}
													key={item.id}
													onApprove={() => approveItem(item, recurrences[item.id])}
													onDiscard={() => setDiscardingItem(item)}
													onEdit={() => setEditingItem(item)}
													onReconcile={() => {
														if (!importId) return;
														setReconcilingImport({ id: importId, item });
													}}
													onRecurrenceChange={recurrence =>
														setRecurrences(current => ({
															...current,
															[item.id]: recurrence,
														}))
													}
													onReviewRefund={() => setReviewingRefund(item)}
													pending={rowBusy(item.id)}
													recurrence={recurrences[item.id]}
												/>
											))}
											{creditCardImport.hasNextPage && (
												<ActionGroup>
													<Button
														className="cursor-pointer disabled:cursor-not-allowed"
														disabled={creditCardImport.isFetchingNextPage}
														onClick={() => creditCardImport.fetchNextPage()}
														variant="outline"
													>
														{creditCardImport.isFetchingNextPage
															? "Carregando..."
															: creditCardImport.isFetchNextPageError
																? "Tentar novamente"
																: "Carregar mais"}
													</Button>
												</ActionGroup>
											)}
										</div>
									</div>
								)}
							</div>
							<div className="flex flex-wrap justify-end gap-2">
								<Button
									className="bg-destructive text-destructive-foreground hover:bg-destructive/80 cursor-pointer"
									disabled={reviewBusy || hasApprovingItems}
									onClick={() => setDiscardConfirmationOpen(true)}
								>
									<LuTrash2 />
									<span>
										Descartar<span className="hidden sm:inline"> lote</span>
									</span>
								</Button>
								<Button
									className="cursor-pointer disabled:cursor-not-allowed"
									disabled={reviewBusy || hasApprovingItems || items.length === 0}
									onClick={() => setApprovalModeOpen(true)}
								>
									<LuFileCheck2 />{" "}
									{approve.isPending ? "Aprovando…" : <span>Aprovar itens</span>}
								</Button>
							</div>
						</div>
					)}
				</section>
			) : (
				<ImportDialog
					childDialogOpen={Boolean(
						editingItem ||
						reviewingRefund ||
						reconcilingImport ||
						discardConfirmationOpen ||
						approvalModeOpen ||
						discardingItem,
					)}
					onOpenChange={onOpenChange}
					open={open}
				>
					<ImportDialogContent className="sm:max-w-2xl">
						<DialogHeader>
							<DialogTitle>
								{creditCardImportData?.fileName ?? "Carregando fatura..."}
							</DialogTitle>
							{creditCard && <DialogDescription>Cartão {creditCardName}</DialogDescription>}
						</DialogHeader>
						<DialogBody>
							{reviewLoading || creditCards.isPending ? (
								<div className="space-y-3">
									{[1, 2, 3].map(item => (
										<Skeleton className="h-20 rounded-2xl" key={item} />
									))}
								</div>
							) : reviewLoadFailed ||
							  (creditCardImport.isError && !creditCardImport.data) ||
							  creditCards.isError ? (
								<EmptyState
									description="Tente novamente em instantes."
									icon={<LuCircleAlert className="size-7" />}
									title="Não foi possível carregar a importação"
								/>
							) : (
								<div className="pr-3">
									<div className="grid gap-3">
										{items.map(item => (
											<CreditCardImportItemRow
												creditCardId={creditCardImportData!.creditCardId}
												creditCardName={creditCardName}
												currencyCode={currencyCode}
												disabled={rowBusy(item.id)}
												importId={importId ?? undefined}
												item={item}
												key={item.id}
												onApprove={() => approveItem(item, recurrences[item.id])}
												onDiscard={() => setDiscardingItem(item)}
												onEdit={() => setEditingItem(item)}
												onReconcile={() => {
													if (!importId) return;
													setReconcilingImport({ id: importId, item });
												}}
												onRecurrenceChange={recurrence =>
													setRecurrences(current => ({
														...current,
														[item.id]: recurrence,
													}))
												}
												onReviewRefund={() => setReviewingRefund(item)}
												pending={rowBusy(item.id)}
												recurrence={recurrences[item.id]}
											/>
										))}
										{creditCardImport.hasNextPage && (
											<ActionGroup>
												<Button
													className="cursor-pointer disabled:cursor-not-allowed"
													disabled={creditCardImport.isFetchingNextPage}
													onClick={() => creditCardImport.fetchNextPage()}
													variant="outline"
												>
													{creditCardImport.isFetchingNextPage
														? "Carregando..."
														: creditCardImport.isFetchNextPageError
															? "Tentar novamente"
															: "Carregar mais"}
												</Button>
											</ActionGroup>
										)}
									</div>
								</div>
							)}
						</DialogBody>
						<DialogFooter className="flex-row justify-end">
							<Button
								className="bg-destructive text-destructive-foreground hover:bg-destructive/80 cursor-pointer"
								disabled={reviewBusy || hasApprovingItems}
								onClick={() => setDiscardConfirmationOpen(true)}
							>
								<LuTrash2 />
								<span>
									Descartar<span className="hidden sm:inline"> lote</span>
								</span>
							</Button>
							<Button
								className="cursor-pointer disabled:cursor-not-allowed"
								disabled={reviewBusy || hasApprovingItems || items.length === 0}
								onClick={() => setApprovalModeOpen(true)}
							>
								<LuFileCheck2 />{" "}
								{approve.isPending ? "Aprovando…" : <span>Aprovar itens</span>}
							</Button>
						</DialogFooter>
					</ImportDialogContent>
				</ImportDialog>
			)}

			<ImportDialog onOpenChange={setApprovalModeOpen} open={approvalModeOpen}>
				<ImportDialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>Como aprovar os itens?</DialogTitle>
						<DialogDescription>
							Itens com pendências (duplicatas, metadados faltando ou reembolsos sem revisão)
							nunca são aprovados em lote.
						</DialogDescription>
					</DialogHeader>
					<DialogBody>
						<div className="grid gap-3">
							<Button
								className="h-auto cursor-pointer flex-col items-start gap-1 py-3 text-left whitespace-normal"
								onClick={() => startApproval(true)}
								variant="outline"
							>
								<span className="flex items-center gap-2 font-medium">
									<LuFileCheck2 /> Todos sem pendências
								</span>
								<span className="text-muted-foreground text-sm font-normal">
									Aprova todos os itens sem pendências, inclusive compras sem
									correspondência conciliada.
								</span>
							</Button>
							<Button
								className="h-auto cursor-pointer flex-col items-start gap-1 py-3 text-left whitespace-normal"
								onClick={() => startApproval(false)}
								variant="outline"
							>
								<span className="flex items-center gap-2 font-medium">
									<LuLink /> Apenas conciliados
								</span>
								<span className="text-muted-foreground text-sm font-normal">
									Aprova só os itens já conciliados com uma compra existente; os demais
									continuam pendentes.
								</span>
							</Button>
						</div>
					</DialogBody>
					<DialogFooter>
						<Button
							className="cursor-pointer"
							onClick={() => setApprovalModeOpen(false)}
							variant="outline"
						>
							Cancelar
						</Button>
					</DialogFooter>
				</ImportDialogContent>
			</ImportDialog>
			<ImportDialog onOpenChange={setDiscardConfirmationOpen} open={discardConfirmationOpen}>
				<ImportDialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>Excluir importação?</DialogTitle>
						<DialogDescription>
							Esta ação excluirá todo o lote importado e não poderá ser desfeita.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							className="cursor-pointer"
							disabled={discardPending}
							onClick={() => setDiscardConfirmationOpen(false)}
							variant="outline"
						>
							Cancelar
						</Button>
						<Button
							className="bg-destructive text-destructive-foreground hover:bg-destructive/80 cursor-pointer"
							disabled={discardPending}
							onClick={() => discardImport()}
						>
							{discardPending ? <CatSpinner size={20} /> : <LuTrash2 />}{" "}
							{discardPending ? "Excluindo…" : "Excluir lote"}
						</Button>
					</DialogFooter>
				</ImportDialogContent>
			</ImportDialog>
			<ImportDialog
				onOpenChange={open => !open && setDiscardingItem(null)}
				open={discardingItem !== null}
			>
				<ImportDialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>Descartar item?</DialogTitle>
						<DialogDescription>
							O item sairá do lote sem criar nenhuma compra. Quando não restarem itens, a fatura
							passa a Sincronizada.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							className="cursor-pointer"
							onClick={() => setDiscardingItem(null)}
							variant="outline"
						>
							Cancelar
						</Button>
						<Button
							className="bg-destructive text-destructive-foreground hover:bg-destructive/80 cursor-pointer"
							onClick={discardItem}
						>
							<LuTrash2 /> Descartar item
						</Button>
					</DialogFooter>
				</ImportDialogContent>
			</ImportDialog>
			<EditImportedCreditPurchaseDialog
				currencyCode={currencyCode}
				importId={importId!}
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
						cache: reviewCache,
						cacheRefresh: "stale",
						close: () => {
							setEditingItem(null);
							setRecoveredEdit(undefined);
						},
						conflictKey: `credit-card-import:${targetImportId}:${item.id}`,
						conflictKeys: data.taxPurchaseItemId
							? [`credit-card-import:${targetImportId}:${data.taxPurchaseItemId}`]
							: [],
						failureMessage: "Não foi possível salvar o item.",
						loadingMessage: "Salvando item importado...",
						progress: "record",
						recovery: {
							entityId: item.id,
							kind: "credit-card-import-edit",
							payload: { data, importId: targetImportId, item },
						},
						run: () =>
							dataService.creditCardImports
								.updateItem(targetImportId, item.id, data, {
									correlationId: creditCardImportReviewCorrelationId(targetImportId),
								})
								.then(change => applyReviewChange(targetImportId, change)),
						successMessage: data.taxPurchaseItemId
							? "Imposto associado à compra."
							: "Item importado atualizado.",
					});
				}}
				open={editingItem !== null}
				ownerId={foreignOwnerId}
				pending={false}
				recurrence={editingItem ? recurrences[editingItem.id] : undefined}
			/>
			{reviewingRefund && creditCardImportData ? (
				<RefundImportReviewDialog
					action="save"
					cardId={creditCardImportData.creditCardId}
					initialData={
						recoveredRefund ??
						(reviewingRefund.refundReview
							? {
									...reviewingRefund.refundReview,
									purchase: reviewingRefund.refundReview.purchase
										? {
												...reviewingRefund.refundReview.purchase,
												installments: Number(
													reviewingRefund.refundReview.purchase.installments,
												),
											}
										: undefined,
								}
							: undefined)
					}
					item={reviewingRefund}
					key={reviewingRefund.id}
					loadSources={() => dataService.creditCardImports.refundSources(importId!)}
					onOpenChange={nextOpen => {
						if (!nextOpen) {
							setReviewingRefund(null);
							setRecoveredRefund(undefined);
						}
					}}
					onSubmit={async data => {
						const item = reviewingRefund;
						const targetImportId = importId!;
						runBackgroundModalAction({
							close: () => {
								setReviewingRefund(null);
								setRecoveredRefund(undefined);
							},
							conflictKey: `credit-card-import:${targetImportId}:${item.id}`,
							failureMessage: "Não foi possível salvar a revisão do reembolso.",
							loadingMessage: "Salvando revisão do reembolso...",
							onSuccess: () => invalidate(targetImportId),
							progress: "record",
							recovery: {
								entityId: item.id,
								kind: "credit-card-import-refund",
								payload: { data, importId: targetImportId, item },
							},
							run: () =>
								dataService.creditCardImports.saveRefundReview(targetImportId, item.id, data),
							successMessage: "Revisão salva. Reembolso continua pendente.",
						});
					}}
					pending={false}
					reviewKey={importId!}
				/>
			) : null}
			<CreditPurchaseReconciliationDialog
				currencyCode={currencyCode}
				initialSelection={recoveredReconciliation}
				item={reconcilingImport?.item ?? null}
				onOpenChange={nextOpen => {
					if (!nextOpen) {
						setReconcilingImport(null);
						setRecoveredReconciliation(undefined);
					}
				}}
				onReconcile={async (candidate, sources) => {
					if (!reconcilingImport) return;
					const { id: targetImportId, item } = reconcilingImport;
					runBackgroundModalAction({
						cache: reviewCache,
						cacheRefresh: "stale",
						close: () => {
							setReconcilingImport(null);
							setRecoveredReconciliation(undefined);
						},
						conflictKey: `credit-card-import:${targetImportId}:${item.id}`,
						failureMessage: "Não foi possível conciliar a compra.",
						loadingMessage: "Conciliando compra...",
						progress: "record",
						recovery: {
							entityId: item.id,
							kind: "credit-card-import-reconcile",
							payload: { duplicateId: candidate.id, importId: targetImportId, item, sources },
						},
						run: () =>
							dataService.creditCardImports
								.reconcileItem(
									targetImportId,
									item.id,
									{ creditPurchaseId: candidate.id, sources },
									{ correlationId: creditCardImportReviewCorrelationId(targetImportId) },
								)
								.then(change => applyReviewChange(targetImportId, change)),
						successMessage: "Conciliação atualizada.",
					});
				}}
				open={reconcilingImport !== null}
				pending={false}
			/>
		</>
	);
}
