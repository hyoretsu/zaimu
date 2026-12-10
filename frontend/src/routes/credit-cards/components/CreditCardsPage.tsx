import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LuCreditCard, LuFileUp, LuLightbulb, LuPlus, LuScale } from "react-icons/lu";
import {
	CreditCardImportReviewDialog,
	ImportCreditCardStatementDialog,
} from "@/components/credit-card-imports";
import { CreateCreditCardDialog } from "@/components/credit-cards";
import { HiddenAccountsList } from "@/components/hidden-accounts";
import { SuggestionHubDialog, type SuggestionType } from "@/components/institution-suggestions";
import { PendingNotices } from "@/components/pending-notices";
import { groupRowsByOwner } from "@/components/sharing";
import { PageActions } from "@/components/ui/PageActions";
import { PageContainer } from "@/components/ui/PageContainer";
import { QueryRefreshStatus } from "@/components/ui/QueryRefreshStatus";
import { Skeleton } from "@/components/ui/Skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { viewNullableId } from "@/lib/view-state";
import { dashboardListButtonClass, DashboardListCard } from "@/routes/components/DashboardListCard";
import {
	CardAdjustmentsDialog,
	CreatePurchaseDialog,
	CreditCardsGrid,
	CreditCardStatementsDialog,
} from "@/routes/credit-cards/components";
import { showToast, useAuthStore } from "@/stores";
import { CardStack, CreditLimitHero, EmptyWallet } from "./CreditCardsSummary";
import type { StatementActionRecovery } from "./statement-action-recovery";
import { findStatementCard, statementViewParameters } from "./statement-modal-context";

export function CreditCardsPage() {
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
	const [createdAccountId, setCreatedAccountId] = useState<string>();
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

	// Card faces take the institution brand (art, logo, name) from the card's full account.
	const fullAccounts = useQuery({
		enabled: hasAccess,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const accountsById = useMemo(
		() => new Map((fullAccounts.data ?? []).map(account => [account.id, account])),
		[fullAccounts.data],
	);
	const cardsByOwner = useMemo(() => groupRowsByOwner(cards.data ?? []), [cards.data]);
	const ownCards = cardsByOwner.find(group => group.ownerId === "")?.items ?? [];
	const desktop = useMediaQuery("(min-width: 1024px)");
	const hasCards = Boolean(cards.data?.length);
	const openCreateCard = useCallback(() => setIsCreateCardOpen(true), []);
	const sharedCards = cardsByOwner.filter(group => group.ownerId !== "");
	const handleDelete = useCallback((id: string) => deleteCard.mutateAsync(id), [deleteCard.mutateAsync]);
	const handleHide = useCallback((id: string) => hideCard.mutateAsync(id), [hideCard.mutateAsync]);
	const handleUpdate = useCallback(
		(id: string, data: Parameters<typeof dataService.accounts.update>[1]) =>
			updateCard.mutateAsync({ data, id }),
		[updateCard.mutateAsync],
	);
	const selectedCard = cards.data?.find(card => card.id === selectedCardId) ?? null;
	const statementsCard = cards.data?.find(card => card.id === statementsCardId) ?? null;

	const secondaryButton =
		"flex h-[46px] cursor-pointer items-center gap-2 rounded-[14px] border border-white/10 bg-white/4 px-4 text-sm font-semibold text-[#e4e4ee] transition-colors hover:border-white/28 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-white/10";

	return (
		<PageContainer className="flex max-w-[1264px] flex-col gap-6 lg:gap-8">
			<header
				className="flex flex-wrap items-end justify-between gap-5"
				style={{ animation: "zIn .6s cubic-bezier(.22,.8,.3,1) both" }}
			>
				<div className="flex min-w-0 flex-col gap-1.5">
					<p className="m-0 text-xs font-bold tracking-[.14em] text-[oklch(0.76_0.17_285)] uppercase">
						Crédito
					</p>
					<h1 className="m-0 text-[30px] leading-[1.05] font-bold tracking-[-0.035em] text-[#f4f4f8] lg:text-[38px]">
						Cartões e compras
					</h1>
					<p className="m-0 text-[15px] text-pretty text-[#8b8b9e]">
						Acompanhe limite, previsão de fatura e parcelamentos.
					</p>
				</div>
				{desktop ? (
					<div className="flex gap-2.5">
						<button
							className={secondaryButton}
							disabled={!hasCards}
							onClick={() => setIsImportOpen(true)}
							title={hasCards ? undefined : "Cadastre um cartão primeiro"}
							type="button"
						>
							<LuFileUp aria-hidden="true" className="size-4" />
							Importar fatura
						</button>
						<button
							className={secondaryButton}
							disabled={!hasCards}
							onClick={() => setIsCreatePurchaseOpen(true)}
							title={hasCards ? undefined : "Cadastre um cartão primeiro"}
							type="button"
						>
							<LuCreditCard aria-hidden="true" className="size-4" />
							Nova compra
						</button>
						<button
							className="flex h-[46px] cursor-pointer items-center gap-2 rounded-[14px] border border-white/22 px-5 text-sm font-semibold whitespace-nowrap text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25)] transition-transform duration-200 hover:-translate-y-px"
							onClick={openCreateCard}
							style={{ background: "oklch(0.55 0.21 285)" }}
							type="button"
						>
							<LuPlus aria-hidden="true" className="size-[17px]" strokeWidth={2.4} />
							Novo cartão
						</button>
					</div>
				) : null}
			</header>
			<PageActions
				actions={[
					...(desktop
						? []
						: [
								{
									disabled: !hasCards,
									icon: LuCreditCard,
									label: "Nova compra",
									onClick: () => setIsCreatePurchaseOpen(true),
								},
								{
									disabled: !hasCards,
									icon: LuFileUp,
									label: "Importar fatura",
									onClick: () => setIsImportOpen(true),
								},
							]),
					{
						disabled: !hasCards,
						icon: LuScale,
						label: "Ajustes de cartões",
						onClick: () => setIsCardAdjustmentsOpen(true),
					},
					{
						icon: LuLightbulb,
						label: "Sugerir à equipe",
						onClick: () => setIsSuggestionOpen(true),
					},
				]}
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
			<section className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
				<CreditLimitHero cards={ownCards} loading={cards.isPending} sharedCards={sharedCards} />
				<CardStack
					accounts={accountsById}
					cards={cards.data ?? []}
					focusAccountId={createdAccountId}
					loading={cards.isPending}
					onAddCard={openCreateCard}
				/>
			</section>
			<QueryRefreshStatus
				error={
					(cards.isError && cards.data !== undefined) ||
					(accounts.isError && accounts.data !== undefined)
				}
				onRetry={() => Promise.all([cards.refetch(), accounts.refetch()])}
				pending={cards.isFetching && !cards.isPending}
			/>
			<DashboardListCard
				action={
					hasCards ? (
						<button className={dashboardListButtonClass} onClick={openCreateCard} type="button">
							<LuPlus aria-hidden="true" className="size-[15px]" strokeWidth={2.4} />
							Adicionar
						</button>
					) : undefined
				}
				description={
					hasCards
						? "Toque em um cartão para ver faturas e compras."
						: "Seus cartões aparecem aqui."
				}
				icon={LuCreditCard}
				title="Carteira"
			>
				{cards.isPending || accounts.isPending || (restoreStatement && statementOwner.isPending) ? (
					<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
						{[1, 2, 3].map(item => (
							<Skeleton className="h-[420px] rounded-[22px] bg-white/5" key={item} />
						))}
					</div>
				) : (cards.isError && cards.data === undefined) ||
				  (accounts.isError && accounts.data === undefined) ? (
					<WalletNotice
						actionLabel="Tentar novamente"
						description="Tente novamente em instantes."
						onAction={() => Promise.all([cards.refetch(), accounts.refetch()])}
						title="Não foi possível carregar cartões"
					/>
				) : restoreStatement && (statementOwner.isError || statementOwner.data === null) ? (
					<WalletNotice
						actionLabel="Tentar novamente"
						description="Confira o link ou tente carregar novamente."
						onAction={() => statementOwner.refetch()}
						title={
							statementOwner.isError
								? "Não foi possível restaurar a fatura"
								: "Fatura não encontrada"
						}
					/>
				) : hasCards ? (
					<CreditCardsGrid
						accounts={accountsById}
						cards={cards.data ?? []}
						onAddPurchase={setSelectedCardId}
						onDelete={handleDelete}
						onHide={handleHide}
						onUpdate={handleUpdate}
						onViewStatements={setStatementsCardId}
					/>
				) : (
					<EmptyWallet hiddenCount={hiddenCards.length} onAddCard={openCreateCard} />
				)}
			</DashboardListCard>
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
			<CreateCreditCardDialog
				onCreated={setCreatedAccountId}
				onOpenChange={setIsCreateCardOpen}
				open={isCreateCardOpen}
			/>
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

/** Load or restore failure inside the wallet, with a retry. */
function WalletNotice({
	actionLabel,
	description,
	onAction,
	title,
}: {
	actionLabel: string;
	description: string;
	onAction: () => unknown;
	title: string;
}) {
	return (
		<div className="flex flex-col items-center gap-3 rounded-[18px] border border-dashed border-white/12 bg-white/2 px-6 py-10 text-center">
			<p className="m-0 text-lg font-bold text-[#f4f4f8]">{title}</p>
			<p className="m-0 text-sm text-[#8b8b9e]">{description}</p>
			<button className={dashboardListButtonClass} onClick={() => void onAction()} type="button">
				{actionLabel}
			</button>
		</div>
	);
}
