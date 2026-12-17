import { materializeBookInstallments, newBookPurchase } from "@zaimu/finance/credit-book";
import { normalizeCurrency, toMinorUnits } from "@zaimu/finance/money";
import {
	getNextRecurrenceDate,
	recurrenceDates,
	recurrenceNeedsConfiguration,
	recurrencePeriodStart,
	shiftRecurrenceDate,
	validateRecurrenceInstallments,
	validateRecurrenceSchedule,
} from "@zaimu/finance/recurrence";
import { resolveTransactionMoneySides } from "@zaimu/finance/transaction-money";
import { primaryCurrency } from "./account-assets";
import type {
	DebtSplitInput,
	deleteRecurringById,
	getRecurring,
	getRecurringById,
	getRecurringByIdHistory,
	patchRecurringById,
	postRecurring,
	postRecurringByIdAdvance,
	PostRecurringByIdAssociateBody,
	postRecurringByIdReplay,
	Transaction,
} from "./api";
import { associateLocalRecurrence, disassociateLocalRecurrence } from "./associate-recurrence";
import { guestCashbackSnapshot } from "./cashback-snapshot";
import { withoutGuestOwner } from "./create-owner";
import { activeCurrency } from "./currency-context";
import { convertLocalMoney, guestRate } from "./currency-conversion";
import { debtSplitToInput } from "./debt-split";
import { localCursorPage, type LocalPageOptions } from "./local-cursor-page";
import {
	commitLocalRecurrenceChanges,
	deleteLocalRecurrence,
	localAccounts,
	localCreditBooks,
	localCreditCards,
	localFinancialDate,
	localMeta,
	localRecurrenceOccurrences,
	localRecurrences,
	readLocalCreditBook,
	type StorageOwner,
} from "./localStorage";
import { getCurrentCacheIdentity } from "./query-cache";
import type {
	Recurrence,
	RecurrenceHistoryItem,
	RecurrenceHistoryPage,
	RecurrenceInput,
	RecurrenceOccurrence,
} from "./recurrence";
import { validateTags } from "./tags";

export async function materializeLocalRecurrences(
	owner: StorageOwner,
	today?: string,
	replay?: { id: string; from: string; through: string },
	advance?: { id: string; time?: string },
	rate: typeof guestRate = guestRate,
) {
	today ??= await localFinancialDate(owner);
	if (advance?.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(advance.time))
		throw new Error("Informe um horário válido.");
	if (advance && !(await localRecurrences.getById(advance.id, owner)))
		throw new Error("Recorrência não encontrada.");
	let created = 0;
	for (const record of await localRecurrences.getAll(owner)) {
		const recurrence = record.data;
		if (advance && recurrence.id !== advance.id) continue;
		if (advance && (!recurrence.isActive || recurrenceNeedsConfiguration(recurrence)))
			throw new Error("Ative e configure a recorrência antes de adiantar.");
		if (
			(replay && recurrence.id !== replay.id) ||
			(!replay && !recurrence.isActive) ||
			recurrenceNeedsConfiguration(recurrence)
		)
			continue;
		if (replay && replay.through > today) throw new Error("Ocorrências futuras são somente previsões.");
		const nextDate = advance ? getNextRecurrenceDate(recurrence, today) : null;
		if (advance && !nextDate) throw new Error("Nenhuma ocorrência futura disponível.");
		const dates = nextDate
			? [nextDate]
			: recurrenceDates(
					recurrence,
					replay?.from ?? shiftRecurrenceDate(recurrence.materializedThrough, 1),
					replay?.through ?? today,
				);
		const processed = new Set(
			(await localRecurrenceOccurrences.getAll(owner))
				.filter(row => row.data.recurrenceId === recurrence.id)
				.map(row => recurrencePeriodStart(recurrence.unit, row.data.date)),
		);
		if (advance && processed.has(recurrencePeriodStart(recurrence.unit, nextDate!)))
			throw new Error("A próxima ocorrência já foi adiantada.");
		const pending = dates.filter(date => !processed.has(recurrencePeriodStart(recurrence.unit, date)));
		if (!pending.length && (replay || recurrence.materializedThrough >= today)) continue;
		const occurrences: RecurrenceOccurrence[] = [];
		const transactions: Transaction[] = [];
		const card = recurrence.creditCardId
			? (await localCreditCards.getById(recurrence.creditCardId, owner))?.data
			: undefined;
		if (recurrence.creditCardId && !card) throw new Error("Cartão da recorrência não encontrado.");
		const book =
			recurrence.movement === "CARD_PURCHASE"
				? structuredClone(await readLocalCreditBook(recurrence.creditCardId!, owner))
				: undefined;
		const accounts = (await localAccounts.getAll(owner)).map(row => row.data);
		const expectedBook = book ? await localCreditBooks.getById(book.card.id, owner) : undefined;
		for (const date of pending) {
			const occurrence: RecurrenceOccurrence = {
				date,
				id: `${recurrence.id}:${date}`,
				recurrenceId: recurrence.id,
			};
			if (book) {
				const money = await convertLocalMoney(
					recurrence.amount,
					advance ? today : date,
					recurrence.currency ?? "BRL",
					book.card.currency ?? "BRL",
					[],
					rate,
				);
				const purchase = newBookPurchase(
					book,
					{
						...(await guestCashbackSnapshot(
							card!,
							money.amount,
							book.card.currency ?? "BRL",
							advance ? today : date,
							rate,
							owner,
						)),
						currency: money.currency,
						debtSplitRule: recurrence.debtSplit ? debtSplitToInput(recurrence.debtSplit) : null,
						description: recurrence.name,
						exchangeRate: money.exchangeRate,
						installments: recurrence.installments ?? 1,
						originalAmount: money.originalAmount,
						purchaseDate: advance ? today : date,
						recurrenceId: recurrence.id,
						recurrenceOccurrenceDate: date,
						storeName: recurrence.storeName ?? null,
						tags: recurrence.tags ?? [],
						time: advance?.time ?? null,
						totalAmount: money.amount,
					},
					undefined,
					{ materialize: false },
				);
				occurrence.purchaseId = purchase.id;
			} else {
				const id = crypto.randomUUID();
				const targetId =
					recurrence.movement === "INCOME"
						? recurrence.destinationFinancialAccountId
						: recurrence.originFinancialAccountId;
				const target =
					primaryCurrency(accounts.find(account => account.id === targetId)) ??
					recurrence.currency ??
					"BRL";
				const money = await convertLocalMoney(
					recurrence.amount,
					advance ? today : date,
					recurrence.currency ?? "BRL",
					target,
					[],
					rate,
				);
				const sides = await resolveTransactionMoneySides(
					{
						amount: money.amount,
						currency: target,
						destinationCurrency:
							recurrence.movement === "TRANSFER"
								? (primaryCurrency(
										accounts.find(
											account =>
												account.id === recurrence.destinationFinancialAccountId,
										),
									) ?? "BRL")
								: null,
						paymentCurrency:
							recurrence.movement === "CARD_PAYMENT" ? (card?.currency ?? "BRL") : null,
					},
					(from, to) => rate(advance ? today : date, from, to),
				);
				transactions.push({
					...money,
					...sides,
					amount: money.amount,
					createdAt: new Date().toISOString(),
					date: advance ? today : date,
					debtSplit:
						recurrence.movement === "TRANSFER" || recurrence.movement === "CARD_PAYMENT"
							? undefined
							: structuredClone(recurrence.debtSplit ?? undefined),
					description: recurrence.name || undefined,
					destinationFinancialAccountId: recurrence.destinationFinancialAccountId ?? undefined,
					id,
					originFinancialAccountId: recurrence.originFinancialAccountId ?? undefined,
					paymentCreditCardId:
						recurrence.movement === "CARD_PAYMENT"
							? (recurrence.creditCardId ?? undefined)
							: undefined,
					recurrenceId: recurrence.id,
					recurrenceOccurrenceDate: date,
					storeName: recurrence.storeName ?? undefined,
					tags: recurrence.tags,
					time: advance?.time ?? null,
					type:
						recurrence.movement === "CARD_PAYMENT"
							? "EXPENSE"
							: (recurrence.movement as "INCOME" | "EXPENSE" | "TRANSFER"),
				});
				occurrence.transactionId = id;
			}
			occurrences.push(occurrence);
		}
		if (book) materializeBookInstallments(book, today);
		await commitLocalRecurrenceChanges(
			owner,
			record,
			replay || advance ? recurrence : { ...recurrence, materializedThrough: today },
			occurrences,
			transactions,
			book,
			expectedBook,
		);
		created += occurrences.length;
	}
	return created;
}
interface Dependencies {
	isGuestMode: () => boolean;
	getUserId: () => string;
	remote: {
		deleteRecurringById: typeof deleteRecurringById<true>;
		getRecurring: typeof getRecurring<true>;
		getRecurringById: typeof getRecurringById<true>;
		getRecurringByIdHistory: typeof getRecurringByIdHistory<true>;
		patchRecurringById: typeof patchRecurringById<true>;
		postRecurring: typeof postRecurring<true>;
		postRecurringByIdAdvance: typeof postRecurringByIdAdvance<true>;
		postRecurringByIdReplay: typeof postRecurringByIdReplay<true>;
	};
	hydrateLocalDebtSplit: (amount: number, split: DebtSplitInput) => Promise<Recurrence["debtSplit"]>;
}
export function createRecurrenceService(deps: Dependencies) {
	const cacheRemoteData = (operation: Promise<unknown>) => {
		void operation.catch(() => undefined);
	};
	const saveLocal = async (input: RecurrenceInput | Partial<RecurrenceInput>, id?: string) => {
		const owner = getCurrentCacheIdentity()!;
		const existing = id ? (await localRecurrences.getById(id, owner))?.data : undefined;
		if (id && !existing) throw new Error("Recorrência não encontrada.");
		const merged = { ...existing, ...input } as RecurrenceInput;
		validateRecurrenceSchedule(merged);
		validateRecurrenceInstallments(merged);
		merged.installments ??= 1;
		if (!merged.name.trim() || !Number.isFinite(merged.amount) || merged.amount <= 0)
			throw new Error("Informe descrição e valor positivo.");
		if (
			recurrenceNeedsConfiguration(merged) &&
			!(existing && Object.keys(input).every(key => key === "isActive"))
		)
			throw new Error("Selecione contas ou cartão compatíveis.");
		const accounts = (await localAccounts.getAll(owner)).map(row => row.data);
		const card = merged.creditCardId
			? (await localCreditCards.getById(merged.creditCardId, owner))?.data
			: undefined;
		const accountId =
			merged.movement === "INCOME"
				? merged.destinationFinancialAccountId
				: merged.originFinancialAccountId;
		merged.currency ??=
			merged.movement === "CARD_PURCHASE"
				? (card?.currency ?? (card ? "BRL" : activeCurrency()))
				: (primaryCurrency(accounts.find(account => account.id === accountId)) ??
					(accounts.some(account => account.id === accountId) ? "BRL" : activeCurrency()));
		merged.currency = normalizeCurrency(merged.currency ?? activeCurrency());
		toMinorUnits(merged.amount, merged.currency, 1);
		for (const accountId of [merged.originFinancialAccountId, merged.destinationFinancialAccountId])
			if (
				accountId &&
				!accounts.some(
					account =>
						account.id === accountId && ["CHECKING", "SAVINGS", "CASH"].includes(account.type),
				)
			)
				throw new Error("Conta incompatível com recorrência.");
		if (merged.creditCardId && !(await localCreditCards.getById(merged.creditCardId, owner)))
			throw new Error("Cartão não encontrado.");
		if (
			(merged.movement === "INCOME" && (merged.originFinancialAccountId || merged.creditCardId)) ||
			(merged.movement === "EXPENSE" &&
				(merged.destinationFinancialAccountId || merged.creditCardId)) ||
			(merged.movement === "TRANSFER" && merged.creditCardId) ||
			(merged.movement === "CARD_PURCHASE" &&
				(merged.originFinancialAccountId || merged.destinationFinancialAccountId)) ||
			(merged.movement === "CARD_PAYMENT" && merged.destinationFinancialAccountId)
		)
			throw new Error("Contas incompatíveis com movimentação.");
		const hasDebt = merged.movement !== "TRANSFER" && merged.movement !== "CARD_PAYMENT";
		if (!hasDebt && input.debtSplit) throw new Error("Esta movimentação não aceita vínculo de dívida.");
		const splitInput =
			input.debtSplit === undefined
				? existing?.debtSplit
					? debtSplitToInput(existing.debtSplit)
					: null
				: input.debtSplit;
		const tags = validateTags(merged.tags);
		const now = new Date().toISOString();
		const today = await localFinancialDate(owner);
		const recurrence: Recurrence = {
			...merged,
			createdAt: existing?.createdAt ?? now,
			debtSplit:
				hasDebt && splitInput ? await deps.hydrateLocalDebtSplit(merged.amount, splitInput) : null,
			id: id ?? crypto.randomUUID(),
			materializedThrough:
				existing && existing.materializedThrough > shiftRecurrenceDate(today, -1)
					? existing.materializedThrough
					: shiftRecurrenceDate(today, -1),
			needsConfiguration: recurrenceNeedsConfiguration(merged),
			tags,
			updatedAt: now,
			userId: deps.getUserId(),
		};
		await localRecurrences.put(recurrence, recurrence.id, owner);
		if (existing) {
			const history = (await localMeta.get(`recurrence-history:${id}`, owner)) as unknown[] | null;
			await localMeta.set(
				`recurrence-history:${id}`,
				[
					...(history ?? []),
					{
						changedAt: now,
						id: crypto.randomUUID(),
						newValue: recurrence,
						oldValue: existing,
						recurrenceId: id,
					},
				],
				owner,
			);
		}
		return recurrence;
	};
	return {
		async advance(id: string, time?: string): Promise<{ created: number }> {
			if (!deps.isGuestMode())
				return deps.remote
					.postRecurringByIdAdvance({ body: { time }, path: { id } })
					.then(result => result.data);
			const owner = getCurrentCacheIdentity()!;
			return {
				created: await materializeLocalRecurrences(owner, undefined, undefined, { id, time }),
			};
		},
		async associate(id: string, input: PostRecurringByIdAssociateBody) {
			if (!deps.isGuestMode()) {
				const { postRecurringByIdAssociate } = await import("./api");
				return postRecurringByIdAssociate({ body: input, path: { id } }).then(result => result.data);
			}
			await associateLocalRecurrence(getCurrentCacheIdentity()!, id, input);
			return { success: true };
		},
		async create(draft: RecurrenceInput): Promise<Recurrence> {
			const input = withoutGuestOwner(draft);
			if (deps.isGuestMode()) return saveLocal(input);
			const owner = getCurrentCacheIdentity()!;
			const record = await deps.remote.postRecurring({ body: input }).then(result => result.data);
			cacheRemoteData(localRecurrences.put(record, record.id, owner));
			return record;
		},
		async delete(id: string, deleteTransactions = false) {
			const owner = getCurrentCacheIdentity()!;
			if (!deps.isGuestMode()) {
				await deps.remote
					.deleteRecurringById({ path: { id }, query: { deleteTransactions } })
					.then(result => result.data);
				cacheRemoteData(deleteLocalRecurrence(owner, id, deleteTransactions));
				return;
			}
			await deleteLocalRecurrence(owner, id, deleteTransactions);
		},
		async disassociate(id: string, input: { kind: "PURCHASE" | "TRANSACTION"; recordId: string }) {
			if (!deps.isGuestMode()) {
				const { postRecurringByIdDisassociate } = await import("./api");
				return postRecurringByIdDisassociate({ body: input, path: { id } }).then(
					result => result.data,
				);
			}
			await disassociateLocalRecurrence(getCurrentCacheIdentity()!, id, input);
			return { success: true };
		},
		async get(id: string): Promise<Recurrence> {
			const owner = getCurrentCacheIdentity()!;
			if (deps.isGuestMode()) {
				const record = await localRecurrences.getById(id, owner);
				if (!record) throw new Error("Recorrência não encontrada.");
				return record.data;
			}
			const record = await deps.remote.getRecurringById({ path: { id } }).then(result => result.data);
			cacheRemoteData(localRecurrences.put(record, id, owner));
			return record;
		},
		async getAll(): Promise<Recurrence[]> {
			if (deps.isGuestMode())
				return (await localRecurrences.getAll()).map(
					({ data: { debtSplit: _, ...summary } }) => summary,
				);
			const owner = getCurrentCacheIdentity()!;
			const records = await deps.remote.getRecurring({}).then(result => result.data);
			cacheRemoteData(
				(async () => {
					const existing = new Map(
						(await localRecurrences.getAll(owner)).map(row => [row.data.id, row.data]),
					);
					await localRecurrences.replaceSnapshot(
						records.map(data => ({
							data: { ...existing.get(data.id), ...data },
							localId: data.id,
							syncedAt: Date.now(),
						})),
						owner,
					);
				})(),
			);
			return records;
		},
		async getHistory(id: string, options: LocalPageOptions = {}): Promise<RecurrenceHistoryPage> {
			if (!deps.isGuestMode()) {
				return deps.remote
					.getRecurringByIdHistory({
						path: { id },
						query: {
							...options,
							cursor: options.cursor ?? undefined,
						},
					})
					.then(result => result.data);
			}
			const owner = getCurrentCacheIdentity()!;
			if (!(await localRecurrences.getById(id, owner))) throw new Error("Recorrência não encontrada.");
			const stored =
				((await localMeta.get(`recurrence-history:${id}`, owner)) as Record<string, unknown>[]) ?? [];
			const rows: RecurrenceHistoryItem[] = stored.map(row => ({
				changedAt: String(row.changedAt),
				field: typeof row.field === "string" ? row.field : "record",
				id: String(row.id),
				newValue:
					row.newValue == null
						? null
						: typeof row.newValue === "string"
							? row.newValue
							: JSON.stringify(row.newValue),
				oldValue:
					row.oldValue == null
						? null
						: typeof row.oldValue === "string"
							? row.oldValue
							: JSON.stringify(row.oldValue),
				recurrenceId: id,
			}));
			return localCursorPage(
				rows,
				deps.getUserId(),
				{ domain: "recurrence-history", id },
				row => [row.changedAt, row.id],
				options,
			);
		},
		async replay(id: string, from: string, through: string): Promise<{ created: number }> {
			if (!deps.isGuestMode())
				return deps.remote
					.postRecurringByIdReplay({ body: { from, through }, path: { id } })
					.then(result => result.data);
			return {
				created: await materializeLocalRecurrences(getCurrentCacheIdentity()!, undefined, {
					from,
					id,
					through,
				}),
			};
		},
		async update(id: string, input: Partial<RecurrenceInput>): Promise<Recurrence> {
			if (deps.isGuestMode()) return saveLocal(input, id);
			const owner = getCurrentCacheIdentity()!;
			const record = await deps.remote
				.patchRecurringById({ body: input, path: { id } })
				.then(result => result.data);
			cacheRemoteData(localRecurrences.put(record, id, owner));
			return record;
		},
	};
}
