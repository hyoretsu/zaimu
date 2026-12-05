import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LuCreditCard, LuFileUp, LuLightbulb, LuPlus, LuScale } from "react-icons/lu";
import {
	CreditCardImportReviewDialog,
	ImportCreditCardStatementDialog,
} from "@/components/credit-card-imports";
import { NativeMoneyTotals } from "@/components/currency/NativeMoneyTotals";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { HiddenAccountsList } from "@/components/hidden-accounts";
import { SuggestionHubDialog, type SuggestionType } from "@/components/institution-suggestions";
import { PendingNotices } from "@/components/pending-notices";
import { groupRowsByOwner, OwnerTotalLine } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { QueryRefreshStatus } from "@/components/ui/QueryRefreshStatus";
import { Skeleton } from "@/components/ui/Skeleton";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import type { CreditCard } from "@/lib/api";
import { useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { viewNullableId } from "@/lib/view-state";
import { CreateFinancialAccountDialog } from "@/routes/accounts/components";
import {
	CardAdjustmentsDialog,
	CreatePurchaseDialog,
	CreditCardsGrid,
	CreditCardStatementsDialog,
} from "@/routes/credit-cards/components";
import { showToast, useAuthStore } from "@/stores";
import type { StatementActionRecovery } from "./statement-action-recovery";
import { findStatementCard, statementViewParameters } from "./statement-modal-context";

export function CreditCardsPage() {
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const hasAccess = useAuthStore(state => state.isAuthenticated || state.isGuestMode);
	const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
	const [isCreatePurchaseOpen, setIsCreatePurchaseOpen] = useState(false);
	const [requestedCardId, setStatementsCardId] = useUrlModalSelection("card", statementViewParameters);
	const [requestedStatementId] = useUrlViewState<string | null>("statement", null, viewNullableId);
	const requestedRecovery = useModalRecoveryStore(state =>
		state.requestedId ? state.entries[state.requestedId] : undefined,
	);
	useEffect(() => {
		if (
			!requestedRecovery?.kind.startsWith("credit-statement-action:") ||
			requestedRecovery.identity !== identity ||
			requestedRecovery.path !== window.location.pathname + window.location.search
		)
			return;
		setStatementsCardId((requestedRecovery.payload as StatementActionRecovery).cardId);
	}, [requestedRecovery, identity]);

	const [isCreateCardOpen, setIsCreateCardOpen] = useState(false);
	const [isImportOpen, setIsImportOpen] = useState(false);
	const [isCardAdjustmentsOpen, setIsCardAdjustmentsOpen] = useState(false);
	const [isSuggestionOpen, setIsSuggestionOpen] = useState(false);
	const [reviewingImportId, setReviewingImportId] = useState<string | null>(null);
	const cards = useQuery({
		enabled: hasAccess,
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
		retry: 0,
	});
	const restoreStatement =
		!requestedCardId && !!requestedStatementId && !!identity && cards.data !== undefined;
	const statementOwner = useQuery({
		enabled: restoreStatement,
		queryFn: () =>
			findStatementCard(
				(cards.data ?? []).map(card => card.id),
				requestedStatementId!,
				statementId => dataService.creditCards.getStatementOwner(statementId),
			),
		queryKey: [
			"identity",
			identity,
			"statement-owner",
			requestedStatementId,
			cards.data?.map(card => card.id),
		],
		retry: false,
	});
	const statementsCardId = requestedCardId ?? (restoreStatement ? statementOwner.data : null);

	const accounts = useQuery({
		enabled: hasAccess,
		queryFn: () => dataService.accounts.getOptions("CREDIT_CARD"),
		queryKey: [...queryKeys.accounts.list(identity!), "options", "CREDIT_CARD"],
	});
	const hiddenCards =
		accounts.data?.filter(account => account.type === "CREDIT_CARD" && account.isHidden) ?? [];
	const purchase = useMutation({
		meta: { cacheOperations: ["statement", "recurring"] },
		mutationFn: ({
			cardId,
			data,
		}: {
			cardId: string;
			data: Parameters<typeof dataService.creditCards.addPurchase>[1];
		}) => dataService.creditCards.addPurchase(cardId, data),
		onError: error =>
			showToast(
				error instanceof Error ? error.message : "Não foi possível registrar a compra.",
				"negative",
			),
		onSuccess: async () => {
			showToast("Compra registrada e faturas recalculadas.", "positive");
		},
	});
	const createCard = useMutation({
		meta: { cacheOperations: ["creditCard"] },
		mutationFn: dataService.accounts.create,
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			showToast("Cartão cadastrado.", "positive");
		},
	});
	const updateCard = useMutation({
		meta: { cacheOperations: ["creditCard"] },
		mutationFn: ({ data, id }: { id: string; data: Parameters<typeof dataService.accounts.update>[1] }) =>
			dataService.accounts.update(id, data),
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			showToast("Cartão atualizado.", "positive");
		},
	});
	const deleteCard = useMutation({
		meta: { cacheOperations: ["creditCard"] },
		mutationFn: dataService.accounts.delete,
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			showToast("Cartão excluído.", "positive");
		},
	});
	const hideCard = useMutation({
		meta: { cacheOperations: ["creditCard"] },
		mutationFn: (id: string) => dataService.accounts.update(id, { isHidden: true }),
		onError: error => showToast(error.message, "negative"),
		onSuccess: async () => {
			showToast("Cartão escondido.", "positive");
		},
	});

	// Logos are institution-level: each card shows its account's institution logo.
	const institutionLogoUrls = useMemo(
		() =>
			new Map((accounts.data ?? []).map(account => [account.id, account.institution?.logoUrl ?? null])),
		[accounts.data],
	);
	const cardsByOwner = useMemo(() => groupRowsByOwner(cards.data ?? []), [cards.data]);
	const ownCards = cardsByOwner.find(group => group.ownerId === "")?.items ?? [];
	const sharedCards = cardsByOwner.filter(group => group.ownerId !== "");
	const cardLimit = (card: CreditCard) => ({
		amount: card.limit.effectiveLimit,
		currency: card.currency ?? "BRL",
	});
	const handleDelete = useCallback((id: string) => deleteCard.mutateAsync(id), [deleteCard.mutateAsync]);
	const handleHide = useCallback((id: string) => hideCard.mutateAsync(id), [hideCard.mutateAsync]);
	const handleUpdate = useCallback(
		(id: string, data: Parameters<typeof dataService.accounts.update>[1]) =>
			updateCard.mutateAsync({ data, id }),
		[updateCard.mutateAsync],
	);
	const selectedCard = cards.data?.find(card => card.id === selectedCardId) ?? null;
	const statementsCard = cards.data?.find(card => card.id === statementsCardId) ?? null;

	return (
		<PageContainer className="grid gap-8">
			<PageHeader
				actions={[
					{
						icon: LuPlus,
						label: "Novo cartão",
						onClick: () => setIsCreateCardOpen(true),
						variant: "default",
					},
					{
						disabled: !cards.data?.length,
						icon: LuCreditCard,
						label: "Nova compra",
						onClick: () => setIsCreatePurchaseOpen(true),
					},
					{
						disabled: !cards.data?.length,
						icon: LuScale,
						label: "Ajustes de cartões",
						onClick: () => setIsCardAdjustmentsOpen(true),
					},
					{
						disabled: !cards.data?.length,
						icon: LuFileUp,
						label: "Importar fatura",
						onClick: () => setIsImportOpen(true),
					},
					{
						icon: LuLightbulb,
						label: "Sugerir à equipe",
						onClick: () => setIsSuggestionOpen(true),
					},
				]}
				description="Acompanhe limite, previsão de fatura e parcelamentos."
				subtitle="Crédito"
				title="Cartões e compras"
			/>
			<SuggestionHubDialog
				onOpenChange={setIsSuggestionOpen}
				open={isSuggestionOpen}
				types={["INSTITUTION", "MERGE"] satisfies SuggestionType[]}
			/>
			<PendingNotices
				onReviewCreditCardImport={setReviewingImportId}
				paymentSuggestions
				shareInvitations
			/>
			<section className="grid gap-4 sm:grid-cols-2">
				<div className="bg-brand-yellow text-brand-ink shadow-card rounded-2xl p-5">
					<p className="text-brand-ink/60 text-sm">Limite total</p>
					{cards.isPending ? (
						<Skeleton className="bg-brand-ink/10 mt-2 h-9 w-40" />
					) : (
						<NativeMoneyTotals
							error={cards.isError && cards.data === undefined}
							pending={cards.isPending}
							values={ownCards.map(cardLimit)}
						/>
					)}
					{sharedCards.map(({ items, ownerId }) => (
						<OwnerTotalLine key={ownerId} ownerId={ownerId}>
							<PreferredMoneyAmount values={items.map(cardLimit)} />
						</OwnerTotalLine>
					))}
				</div>
				<div className="bg-card shadow-card rounded-2xl border p-5">
					<p className="text-muted-foreground text-sm">Seus cartões</p>
					<p className="mt-2 text-3xl font-bold">{ownCards.length}</p>
					{sharedCards.map(({ items, ownerId }) => (
						<OwnerTotalLine key={ownerId} ownerId={ownerId}>
							{items.length}
						</OwnerTotalLine>
					))}
				</div>
			</section>
			<QueryRefreshStatus
				error={
					(cards.isError && cards.data !== undefined) ||
					(accounts.isError && accounts.data !== undefined)
				}
				onRetry={() => Promise.all([cards.refetch(), accounts.refetch()])}
				pending={cards.isFetching && !cards.isPending}
			/>
			{cards.isPending || accounts.isPending || (restoreStatement && statementOwner.isPending) ? (
				<div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
					{[1, 2, 3].map(item => (
						<Skeleton className="h-72" key={item} />
					))}
				</div>
			) : (cards.isError && cards.data === undefined) ||
			  (accounts.isError && accounts.data === undefined) ? (
				<EmptyState
					action={
						<Button
							className="cursor-pointer"
							onClick={() => Promise.all([cards.refetch(), accounts.refetch()])}
							variant="outline"
						>
							Tentar novamente
						</Button>
					}
					description="Tente novamente em instantes."
					icon={<LuCreditCard className="size-7" />}
					title="Não foi possível carregar cartões"
				/>
			) : restoreStatement && (statementOwner.isError || statementOwner.data === null) ? (
				<EmptyState
					action={
						<Button onClick={() => statementOwner.refetch()} variant="outline">
							Tentar novamente
						</Button>
					}
					description="Confira o link ou tente carregar novamente."
					icon={<LuCreditCard className="size-7" />}
					title={
						statementOwner.isError
							? "Não foi possível restaurar a fatura"
							: "Fatura não encontrada"
					}
				/>
			) : cards.data?.length ? (
				<CreditCardsGrid
					cards={cards.data}
					institutionLogoUrls={institutionLogoUrls}
					onAddPurchase={setSelectedCardId}
					onDelete={handleDelete}
					onHide={handleHide}
					onUpdate={handleUpdate}
					onViewStatements={setStatementsCardId}
				/>
			) : (
				<EmptyState
					action={
						<Button onClick={() => setIsCreateCardOpen(true)}>
							<LuPlus /> Cadastrar cartão
						</Button>
					}
					description="Cadastre seu cartão sem sair desta tela."
					icon={<LuCreditCard className="size-7" />}
					title={hiddenCards.length ? "Nenhum cartão visível" : "Nenhum cartão cadastrado"}
				/>
			)}
			<HiddenAccountsList accounts={hiddenCards} title="Cartões escondidos" />

			<CreatePurchaseDialog
				cards={cards.data ?? []}
				initialCardId={selectedCard?.id}
				key={selectedCard?.id ?? "purchase"}
				onOpenChange={open => {
					setIsCreatePurchaseOpen(open);
					if (!open) setSelectedCardId(null);
				}}
				onSubmit={async (cardId, data) => {
					await purchase.mutateAsync({
						cardId,
						data,
					});
				}}
				open={isCreatePurchaseOpen || Boolean(selectedCard)}
				pending={purchase.isPending}
			/>
			<CreditCardStatementsDialog
				card={statementsCard}
				onOpenChange={open => !open && setStatementsCardId(null)}
			/>
			<CardAdjustmentsDialog
				cards={cards.data ?? []}
				onOpenChange={setIsCardAdjustmentsOpen}
				open={isCardAdjustmentsOpen}
			/>
			{isCreateCardOpen && (
				<CreateFinancialAccountDialog
					cardOnly
					defaultType="CREDIT_CARD"
					onCreate={data => createCard.mutateAsync(data)}
					onOpenChange={setIsCreateCardOpen}
					open={isCreateCardOpen}
					pending={createCard.isPending}
					showTrigger={false}
				/>
			)}
			<ImportCreditCardStatementDialog
				cards={cards.data ?? []}
				onImported={setReviewingImportId}
				onOpenChange={setIsImportOpen}
				open={isImportOpen}
			/>
			<CreditCardImportReviewDialog
				importId={reviewingImportId}
				onOpenChange={open => !open && setReviewingImportId(null)}
				open={reviewingImportId !== null}
			/>
		</PageContainer>
	);
}
