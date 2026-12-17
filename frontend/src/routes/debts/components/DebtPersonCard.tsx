import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { LuEyeOff, LuList, LuPencil, LuPlus, LuSearch, LuTrash2, LuUsersRound } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { AppBadge } from "@/components/ui/AppBadge";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { FloatingActionMenu } from "@/components/ui/FloatingActionMenu";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import type { DebtEvent, DebtPerson } from "@/lib/api";
import { useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService, type DebtEventPage } from "@/lib/dataService";
import { formatLocalDate, formatLocalTime } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { viewNullableId } from "@/lib/view-state";
import {
	compareDebtEventsByDateTimeThenLabel,
	getDebtEventCreatorLabel,
	getDebtEventEffectLabels,
	getDebtEventInstallmentLabel,
	getDebtEventKindLabel,
	getDebtEventLabel,
} from "./debt-event";
import { DebtEventItem } from "./DebtEventItem";

export function DebtPersonCard({
	createPending,
	onCreateEvent,
	onDeleteEvent,
	onDeletePerson,
	onEditEvent,
	onEditPerson,
	ownerId,
	person,
	readOnly = false,
}: {
	createPending: boolean;
	onCreateEvent: (personId: string) => void;
	onDeleteEvent: (id: string) => void;
	onDeletePerson: (id: string, linked: boolean) => void;
	onEditEvent: (event: DebtEvent, personId: string) => void;
	onEditPerson: (person: DebtPerson) => void;
	/** Owner of the shared ledger being shown; omitted for the user's own ledger. */
	ownerId?: string;
	person: DebtPerson;
	/** The signed-in user may not add debts to this ledger. */
	readOnly?: boolean;
}) {
	const [selectedPerson, setSelectedPerson] = useUrlViewState<string | null>(
		"person",
		null,
		viewNullableId,
	);
	const linked = person.connectionStatus === "ACCEPTED";
	const expanded = selectedPerson === person.id;
	const setExpanded = (open: boolean) => setSelectedPerson(open ? person.id : null);
	const identity = useCacheIdentity();
	const pending = useModalRecoveryStore(state => state.pending);
	const personPending = !!pending[`${identity}:debt-person:${person.id}`];
	const eventsQuery = useInfiniteQuery({
		enabled: expanded && identity !== null,
		getNextPageParam: (page: DebtEventPage) => page.nextCursor ?? undefined,
		initialPageParam: null as null | string,
		queryFn: ({ pageParam }) => dataService.debts.getEventPage(person.id, pageParam, 50, ownerId),
		queryKey: queryKeys.debts.events(identity!, person.id, ownerId),
	});
	const events = useMemo(
		() => eventsQuery.data?.pages.flatMap(page => page.items) ?? person.events,
		[eventsQuery.data, person.events],
	);
	const balances = useMemo(
		() => person.balances ?? [{ amount: person.balance, currency: "BRL" }],
		[person.balance, person.balances],
	);
	const sortedEvents = useMemo(() => events.toSorted(compareDebtEventsByDateTimeThenLabel), [events]);
	const [search, setSearch] = useState("");
	const visibleEvents = useMemo(() => {
		const terms = search.toLocaleLowerCase("pt-BR").split(/\s+/).filter(Boolean);
		if (!terms.length) return sortedEvents;
		return sortedEvents.filter(event => {
			const haystack = [
				getDebtEventLabel(event),
				getDebtEventKindLabel(event),
				getDebtEventCreatorLabel(event, !!ownerId),
				getDebtEventInstallmentLabel(event) ?? "",
				event.date ? formatLocalDate(event.date) : "",
				event.dueDate ? formatLocalDate(event.dueDate) : "",
				formatLocalTime(event.time) ?? "",
				createCurrencyFormatter(event.currency ?? "BRL").format(Math.abs(event.effect)),
			]
				.join(" ")
				.toLocaleLowerCase("pt-BR");
			return terms.every(term => haystack.includes(term));
		});
	}, [search, sortedEvents]);
	const effectLabels = useMemo(
		() => getDebtEventEffectLabels(sortedEvents, balances),
		[sortedEvents, balances],
	);
	const loadMoreRef = useInfiniteScroll({
		enabled: expanded && !!eventsQuery.hasNextPage && !eventsQuery.isFetching && !eventsQuery.isError,
		onLoadMore: eventsQuery.fetchNextPage,
	});
	const balanceSummary = (
		<div className="text-right">
			<strong
				className={
					person.balance > 0
						? "whitespace-nowrap text-emerald-600"
						: person.balance < 0
							? "whitespace-nowrap text-rose-600"
							: "text-muted-foreground whitespace-nowrap"
				}
			>
				<PreferredMoneyAmount debt="absolute" values={balances} />
			</strong>
			{person.balance !== 0 ? (
				<p className="text-muted-foreground text-sm">
					{person.balance > 0 ? "Te deve" : "Você deve"}
				</p>
			) : null}
		</div>
	);
	return (
		<article className="bg-card max-w-full min-w-0 overflow-x-clip rounded-2xl border p-4 shadow-sm [contain-intrinsic-size:auto_120px] [content-visibility:auto]">
			<div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
				<div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-2xl">
					<LuUsersRound />
				</div>
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="truncate font-semibold">{person.name}</h2>
						{person.connectionStatus === "PENDING" ? (
							<AppBadge variant="outline">Convite pendente</AppBadge>
						) : person.isZaimuUser ? (
							<img
								alt="Usuário Zaimu"
								className="size-5 rounded-[30%] [corner-shape:squircle]"
								src="/zaimu-icon.svg"
							/>
						) : null}
					</div>
					<p className="text-muted-foreground text-sm">
						{person.balances?.some(row => row.amount !== 0)
							? "Saldos por moeda"
							: person.balance === 0
								? "Saldo quitado"
								: null}
					</p>
				</div>
				{balanceSummary}
			</div>
			<div
				className={`mt-3 grid min-w-0 gap-2 ${ownerId ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_auto_auto]"}`}
			>
				<Button
					className="min-w-0 cursor-pointer"
					onClick={() => setExpanded(true)}
					type="button"
					variant="outline"
				>
					<LuList /> Ver lançamentos
				</Button>
				{ownerId ? null : (
					<>
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									aria-label={`Editar ${person.name}`}
									className="cursor-pointer"
									disabled={personPending}
									onClick={() => onEditPerson(person)}
									size="icon"
									type="button"
									variant="outline"
								>
									<LuPencil />
								</Button>
							</TooltipTrigger>
							<TooltipContent>Editar pessoa</TooltipContent>
						</Tooltip>
						<ConfirmActionButton
							aria-label={`${linked ? "Esconder" : "Excluir"} ${person.name}`}
							className="cursor-pointer"
							confirmation={
								linked
									? `Esconder ${person.name}? A outra pessoa continuará vendo a dívida.`
									: `Excluir ${person.name}?`
							}
							disabled={
								personPending ||
								events.some(event => !!pending[`${identity}:debt-event:${event.id}`])
							}
							onConfirm={() => onDeletePerson(person.id, linked)}
							size="icon"
							variant={linked ? "outline" : "destructive"}
						>
							{linked ? <LuEyeOff /> : <LuTrash2 />}
						</ConfirmActionButton>
					</>
				)}
			</div>
			<Dialog
				onOpenChange={setExpanded}
				open={expanded}
				url={{ parameter: "person", value: person.id }}
			>
				<DialogContent className="gap-4 sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>Lançamentos · {person.name}</DialogTitle>
						<DialogDescription>Movimentações que compõem o saldo desta pessoa.</DialogDescription>
					</DialogHeader>
					<div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
						<span className="text-muted-foreground">Total devido</span>
						{balanceSummary}
					</div>
					<div className="relative shrink-0">
						<LuSearch
							aria-hidden="true"
							className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
						/>
						<Input
							aria-label="Pesquisar lançamentos"
							className="h-10 pl-9"
							data-no-autofocus
							name="debt-event-search"
							onChange={event => setSearch(event.currentTarget.value)}
							placeholder="Descrição, valor, data, tipo..."
							type="text"
							value={search}
						/>
					</div>
					<DialogBody>
						<div className="grid gap-2 pb-16">
							{eventsQuery.isPending ? (
								<div className="grid gap-2">
									{[1, 2, 3].map(item => (
										<Skeleton className="h-24 rounded-xl" key={item} />
									))}
								</div>
							) : eventsQuery.isError && !eventsQuery.data ? (
								<div role="alert">
									<p>Não foi possível carregar os lançamentos.</p>
									<Button onClick={() => eventsQuery.refetch()} variant="outline">
										Tentar novamente
									</Button>
								</div>
							) : (
								visibleEvents.map(event => (
									<DebtEventItem
										effectLabel={effectLabels.get(event.id)}
										event={event}
										key={event.id}
										onDeleteEvent={onDeleteEvent}
										onEditEvent={onEditEvent}
										ownerView={!!ownerId}
										personId={person.id}
										personPending={personPending}
									/>
								))
							)}
							{!eventsQuery.isPending && !visibleEvents.length ? (
								<p className="text-muted-foreground py-8 text-center">
									{events.length
										? "Nenhum lançamento encontrado."
										: "Nenhum lançamento cadastrado."}
								</p>
							) : null}
							{eventsQuery.isError && eventsQuery.data ? (
								<div role="alert">
									<p>Não foi possível atualizar os lançamentos.</p>
									<Button
										onClick={() =>
											eventsQuery.isFetchNextPageError
												? eventsQuery.fetchNextPage()
												: eventsQuery.refetch()
										}
										variant="outline"
									>
										Tentar novamente
									</Button>
								</div>
							) : null}
							{eventsQuery.hasNextPage ? (
								<div
									aria-live="polite"
									className="text-muted-foreground flex h-10 items-center justify-center"
									ref={loadMoreRef}
								>
									{eventsQuery.isFetchingNextPage ? "Carregando..." : null}
								</div>
							) : null}
						</div>
					</DialogBody>
					{readOnly ? null : (
						<ActionGroup className="absolute right-6 bottom-6 z-10">
							<FloatingActionMenu
								actions={[
									{
										disabled: createPending || personPending,
										icon: LuPlus,
										label: `Adicionar lançamento para ${person.name}`,
										onClick: () => onCreateEvent(person.id),
									},
								]}
							/>
						</ActionGroup>
					)}
				</DialogContent>
			</Dialog>
		</article>
	);
}
