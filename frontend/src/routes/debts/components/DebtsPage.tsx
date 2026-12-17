import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LuPlus, LuRefreshCw, LuUsersRound } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { PendingNotices } from "@/components/pending-notices";
import { canEditDebts, canViewDebts } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { PageHeader } from "@/components/ui/PageHeader";
import { QueryRefreshStatus } from "@/components/ui/QueryRefreshStatus";
import { Skeleton } from "@/components/ui/Skeleton";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import { useDataShares, useIncomingShares } from "@/hooks/use-data-shares";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import type { DebtEvent, DebtPerson } from "@/lib/api";
import { useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { compareDebtPersonNames } from "@/lib/debt-split";
import { invalidateCacheOperation, queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { viewNullableId } from "@/lib/view-state";
import {
	CreateDebtDialog,
	type CreateDebtOriginDraft,
	DebtPersonCard,
	EditDebtPersonDialog,
	type UpdateDebtOriginDraft,
} from "@/routes/debts/components";
import { showToast } from "@/stores";
import { useAuthStore } from "@/stores/auth";

const formatTotals = (
	rows: { currency: string; iOwe: number; net: number; owedToMe: number }[],
	field: "net" | "iOwe" | "owedToMe",
) => (
	<PreferredMoneyAmount
		debt={field === "net" ? "plural" : undefined}
		values={rows.map(row => ({ amount: row[field], currency: row.currency }))}
	/>
);
export function DebtsPage() {
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [createOpen, setCreateOpen] = useState(false);
	const [createPersonId, setCreatePersonId] = useState<string>();
	const [recoveredCreate, setRecoveredCreate] = useState<CreateDebtOriginDraft>();
	const createPending = useModalRecoveryStore(state => !!state.pending[`${identity}:debt-create`]);
	useBackgroundModalRecovery<CreateDebtOriginDraft>("debt-create", entry => {
		setCreatePersonId(undefined);
		setRecoveredCreate(entry.payload);
		setCreateOpen(true);
	});
	const [editing, setEditing] = useState<{ event: DebtEvent; personId: string } | null>(null);
	const [recoveredEdit, setRecoveredEdit] = useState<UpdateDebtOriginDraft>();
	useBackgroundModalRecovery<UpdateDebtOriginDraft>("debt-edit", entry => {
		setRecoveredEdit(entry.payload);
		setEditing({ event: { id: entry.entityId } as DebtEvent, personId: entry.payload.personId ?? "" });
	});
	const [editingPerson, setEditingPerson] = useState<DebtPerson | null>(null);
	const pending = useModalRecoveryStore(state => state.pending);
	// Whose ledger is on screen: the user's own, or that of an owner who shares everything with them.
	const userName = useAuthStore(state => state.user?.name);
	const shares = useDataShares();
	const sharedLedgers = useIncomingShares().filter(canViewDebts);
	const [selectedOwner, setSelectedOwner] = useUrlViewState<string | null>("owner", null, viewNullableId);
	const ownerShare = sharedLedgers.find(share => share.ownerId === selectedOwner);
	const ownerId = ownerShare?.ownerId;
	const canEditLedger = ownerShare ? canEditDebts(ownerShare) : true;
	// A picked owner is only known to still share once the shares have loaded.
	const resolvingOwner = !!selectedOwner && shares.isLoading;
	const ledger = useQuery({
		enabled: identity !== null && !resolvingOwner,
		queryFn: () => dataService.debts.getLedger(ownerId),
		queryKey: ownerId
			? queryKeys.debts.ownerLedger(identity!, ownerId)
			: queryKeys.debts.ledger(identity!),
	});
	const refresh = () => invalidateCacheOperation(queryClient, identity!, "debt");
	const deletePerson = useMutation({
		meta: { cacheOperations: ["debt"] },
		mutationFn: ({ id }: { id: string; linked: boolean }) => dataService.debts.deletePerson(id),
		onSuccess: async (_result, variables) => {
			showToast(variables.linked ? "Pessoa escondida." : "Pessoa excluída.", "info");
		},
	});
	const deleteEvent = useMutation({
		meta: { cacheOperations: ["debt"] },
		mutationFn: (id: string) => dataService.debts.deleteEvent(id, ownerId),
		onSuccess: async () => {
			showToast("Lançamento excluído.", "info");
		},
	});
	const [recoveredPerson, setRecoveredPerson] = useState<{ accountEmail: string; name: string }>();
	useBackgroundModalRecovery<{ person: DebtPerson; draft: { accountEmail: string; name: string } }>(
		"debt-person",
		entry => {
			setRecoveredPerson(entry.payload.draft);
			setEditingPerson(entry.payload.person);
		},
	);

	const people = (ledger.data?.people ?? []).toSorted((left, right) =>
		compareDebtPersonNames(left.name, right.name),
	);

	const pageHeader = (
		<PageHeader
			actions={
				ledger.data
					? [
							{
								disabled: createPending,
								icon: LuPlus,
								label: "Adicionar lançamento",
								onClick: () => {
									setCreatePersonId(undefined);
									setCreateOpen(true);
								},
								variant: "default",
							},
							{
								disabled: ledger.isFetching,
								icon: LuRefreshCw,
								label: "Atualizar",
								onClick: () => void ledger.refetch(),
								variant: "outline",
							},
						]
					: undefined
			}
			backTo="/more"
			className="mb-6"
			description="Acompanhe valores a pagar e a receber de outras pessoas."
			title="Dívidas"
		/>
	);

	if (ledger.isPending || resolvingOwner)
		return (
			<div className="mx-auto grid min-h-screen w-full max-w-5xl gap-4 p-4 lg:py-10">
				{pageHeader}
				<Skeleton className="h-56 rounded-3xl" />
				{[1, 2, 3].map(item => (
					<Skeleton className="h-28 rounded-2xl" key={item} />
				))}
			</div>
		);

	if (ledger.isError && ledger.data === undefined)
		return (
			<div className="mx-auto max-w-5xl p-4" role="alert">
				{pageHeader}
				<p>Não foi possível carregar os saldos.</p>
				<Button className="mt-3 cursor-pointer" onClick={() => ledger.refetch()} variant="outline">
					Tentar novamente
				</Button>
			</div>
		);

	return (
		<main className="bg-background mx-auto min-h-screen w-full max-w-5xl overflow-x-clip pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:py-10">
			<div className="px-4">
				{pageHeader}
				{sharedLedgers.length ? (
					<div className="mb-4">
						<CustomSelect
							label="Dívidas de"
							onValueChange={owner => setSelectedOwner(owner || null)}
							options={[
								{ label: userName || "Eu", special: true, value: "" },
								...sharedLedgers.map(share => ({
									label: share.ownerName,
									value: share.ownerId,
								})),
							]}
							placeholder="Ex: Eu"
							value={ownerId ?? ""}
						/>
						{ownerShare ? (
							<p className="text-muted-foreground mt-2 text-xs">
								{canEditLedger
									? `Dívidas de ${ownerShare.ownerName}: você pode adicionar e alterar lançamentos nesta conta.`
									: `Dívidas de ${ownerShare.ownerName}: somente leitura.`}
							</p>
						) : null}
					</div>
				) : null}
			</div>
			<QueryRefreshStatus
				error={ledger.isError}
				onRetry={() => ledger.refetch()}
				pending={ledger.isFetching}
			/>
			<section className="from-primary to-primary/75 text-primary-foreground mx-4 min-w-0 rounded-3xl bg-gradient-to-br p-5 shadow-lg sm:p-6 lg:p-8">
				<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<p className="text-primary-foreground/70 text-sm">Saldo líquido</p>
						<p className="text-3xl font-bold sm:text-4xl">
							{formatTotals(
								ledger.data?.totalsByCurrency ?? [
									{
										currency: "BRL",
										...(ledger.data?.totals ?? { iOwe: 0, net: 0, owedToMe: 0 }),
									},
								],
								"net",
							)}
						</p>
					</div>
				</div>
				<div className="border-primary-foreground/20 mt-6 grid grid-cols-2 gap-4 border-t pt-4">
					<div>
						<p className="text-primary-foreground/70 text-sm">Te devem</p>
						<strong className="text-emerald-900">
							{formatTotals(
								ledger.data?.totalsByCurrency ?? [
									{
										currency: "BRL",
										...(ledger.data?.totals ?? { iOwe: 0, net: 0, owedToMe: 0 }),
									},
								],
								"owedToMe",
							)}
						</strong>
					</div>
					<div className="text-right">
						<p className="text-primary-foreground/70 text-sm">Você deve</p>
						<strong className="text-rose-900">
							{formatTotals(
								ledger.data?.totalsByCurrency ?? [
									{
										currency: "BRL",
										...(ledger.data?.totals ?? { iOwe: 0, net: 0, owedToMe: 0 }),
									},
								],
								"iOwe",
							)}
						</strong>
					</div>
				</div>
			</section>
			<div className="mt-5 min-w-0 px-4">
				<PendingNotices debtInvitations />
			</div>
			<section className="grid min-w-0 gap-3 px-4 pt-4">
				{people.length ? (
					people.map(person => (
						<DebtPersonCard
							createPending={createPending}
							key={person.id}
							onCreateEvent={personId => {
								setCreatePersonId(personId);
								setCreateOpen(true);
							}}
							onDeleteEvent={id => deleteEvent.mutate(id)}
							onDeletePerson={(id, linked) => deletePerson.mutate({ id, linked })}
							onEditEvent={(event, personId) => setEditing({ event, personId })}
							onEditPerson={setEditingPerson}
							ownerId={ownerId}
							person={person}
							readOnly={!canEditLedger}
						/>
					))
				) : (
					<div className="bg-card rounded-2xl border py-12 text-center">
						<LuUsersRound className="text-muted-foreground mx-auto size-10" />
						<p className="mt-3 font-semibold">Nenhuma dívida cadastrada</p>
						<p className="text-muted-foreground text-sm">
							Adicione um lançamento ou vincule uma movimentação.
						</p>
					</div>
				)}
			</section>
			<CreateDebtDialog
				initialDraft={recoveredCreate}
				initialOwnerId={ownerId}
				initialPersonId={createPersonId}
				key={`${ownerId ?? "own"}:${createPersonId ?? "new"}`}
				mode="create"
				onOpenChange={open => {
					setCreateOpen(open);
					if (!open) setRecoveredCreate(undefined);
				}}
				onSaved={refresh}
				onSubmit={draft => dataService.debts.createOrigin(draft).then(() => undefined)}
				open={createOpen}
				pending={false}
			/>
			{editing ? (
				<CreateDebtDialog
					eventId={editing.event.id}
					initialValue={
						recoveredEdit ?? {
							amount: editing.event.amount,
							currency: editing.event.currency ?? "BRL",
							date: editing.event.date,
							description: editing.event.description ?? undefined,
							dueDate: editing.event.dueDate ?? undefined,
							isOwedToMe: editing.event.effect >= 0,
							ownerId,
							personId: editing.personId,
						}
					}
					mode="edit"
					onOpenChange={open => {
						if (!open) {
							setEditing(null);
							setRecoveredEdit(undefined);
						}
					}}
					onSaved={refresh}
					onSubmit={draft =>
						dataService.debts.updateOrigin(editing.event.id, draft).then(() => undefined)
					}
					open
					pending={!!pending[`${identity}:debt-event:${editing.event.id}`]}
					personLocked={editing.event.createdByMe === false}
				/>
			) : null}
			{editingPerson ? (
				<EditDebtPersonDialog
					initialDraft={recoveredPerson}
					onOpenChange={open => {
						if (!open) {
							setEditingPerson(null);
							setRecoveredPerson(undefined);
						}
					}}
					onSaved={refresh}
					onSubmit={async draft => {
						const person = editingPerson;
						const linked = person.connectionStatus === "ACCEPTED";
						const accountEmail = draft.accountEmail.trim().toLowerCase();
						const current = (await dataService.debts.getLedger()).people.find(
							row => row.id === person.id,
						);
						if (linked) {
							if (current?.name !== draft.name.trim())
								await dataService.debts.updatePerson(person.id, { name: draft.name.trim() });
							return;
						}
						if (
							current?.name !== draft.name.trim() ||
							(current?.accountEmail ?? "") !== accountEmail
						)
							await dataService.debts.updatePerson(person.id, {
								accountEmail: accountEmail || null,
								name: draft.name.trim(),
							});
						if (accountEmail && accountEmail !== person.accountEmail)
							await dataService.debts.invitePerson(person.id, accountEmail);
					}}
					open
					pending={false}
					person={editingPerson}
				/>
			) : null}
		</main>
	);
}
