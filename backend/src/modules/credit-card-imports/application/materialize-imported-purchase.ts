import {
	addBookRefund,
	type BookPurchase,
	bookRefinancingLinks,
	type CreditBook,
	ensureBookStatement,
	findRefinancingOriginals,
	linkBookRefinancing,
	moneyCents,
	refinanceBookPurchase,
	resizePurchaseCashback,
	synchronizeImportedStatementDates,
} from "@zaimu/finance/credit-book";
import { distributePurchaseCents, installmentOccurrenceDate } from "@zaimu/finance/credit-purchase";
import {
	importedAnticipation,
	importedRefinancing,
	withoutImportedAnticipation,
} from "@zaimu/finance/imported-anticipation";
import {
	createRewardSnapshotLoader,
	rewardSnapshot,
} from "~/modules/creditCards/application/cashback-snapshot";
import { mutateCreditBook, newBookPurchase } from "~/modules/creditCards/application/normalized-credit-book";
import type { RawQuery } from "~/modules/creditCards/application/normalized-statement-replay";
import { HttpException } from "~/shared/errors";
import { db, queryRows, withRawTransaction } from "~/shared/infra/sql";
import { withoutFinancingReferences } from "../domain/financing-source-reference";
import type { ImportedPurchaseTax } from "../domain/import-purchase-taxes";
import {
	assertImportedInstallmentChronology,
	importedInstallmentDates,
} from "../domain/imported-installment-dates";
import { importedPurchaseTotalCents } from "../domain/imported-purchase-total";
import { rememberImportIdentities, rememberImportIdentity } from "./import-identities";

interface ImportedPurchaseInput {
	/** Reviewed foreign currency and amount; ignored unless the amount is set and the currency differs from the card's. */
	currency?: string;
	originalAmount?: null | number | string;
	taxes?: ImportedPurchaseTax[];
	taxSourceExternalIds?: string[];
	id?: string;
	pendingSourceItemId?: string | null;
	allowBankCorrection?: boolean;
	debtSplitRule?: BookPurchase["debtSplitRule"];
	isStatementCharge?: boolean;
	currentInstallment: number;
	description: string;
	dueDate: Date;
	externalId: string;
	existingRootId: null | string;
	installmentAmount: number;
	installments: number;
	purchaseDate: Date;
	statementDate: Date;
	storeName: null | string;
	tags: string[];
	time: null | string;
	totalAmount: number;
}

interface CardSnapshot {
	cashbackAccountId: null | string;
	cashbackRate: null | number;
	cashbackYieldPeriod: "MONTHLY" | "YEARLY" | null;
	cashbackYieldReferencePercentage: null | number;
	cashbackYieldReferenceRate: null | number;
	dueDay: number;
	id: string;
	statementDay: number;
	userId: string;
}

export async function materializeImportedPurchase(card: CardSnapshot, input: ImportedPurchaseInput) {
	return withRawTransaction(async query => {
		const id = await mutateCreditBook(card.userId, card.id, (book, query) =>
			materializePurchaseInBook(book, query, card, input),
		);
		if (input.installmentAmount > 0 && !input.isStatementCharge) {
			await rememberImportIdentity(query, input.externalId, id);
			for (const externalId of input.taxSourceExternalIds ?? [])
				await rememberImportIdentity(query, externalId, id);
		}
		return id;
	});
}

/** Persist a complete approval batch once, before consumers read CreditEntry. */
export async function materializeImportedPurchases(card: CardSnapshot, inputs: ImportedPurchaseInput[]) {
	if (!inputs.length) return [];
	return withRawTransaction(async query => {
		const ids = await mutateCreditBook(card.userId, card.id, async (book, query) => {
			const externalIds = inputs.map(input => input.externalId);
			const identities = await queryRows(
				db.sql.public.CreditPurchaseImportIdentity.innerJoin(
					db.sql.public.CreditPurchaseRecord,
					(f, fn) => fn.eq(f.CreditPurchaseImportIdentity.purchaseId, f.CreditPurchaseRecord.id),
				)
					.select(f => ({
						externalId: f.CreditPurchaseImportIdentity.externalId,
						purchaseId: f.CreditPurchaseImportIdentity.purchaseId,
					}))
					.where((f, fn) =>
						fn.and(
							fn.in(f.CreditPurchaseImportIdentity.externalId, externalIds),
							fn.eq(f.CreditPurchaseRecord.creditCardId, card.id),
							fn.eq(f.CreditPurchaseRecord.userId, card.userId),
						),
					)
					.build(),
			);
			const refunds = await queryRows(
				db.sql.public.CreditRefundRecord.innerJoin(db.sql.public.CreditPurchaseRecord, (f, fn) =>
					fn.eq(f.CreditRefundRecord.purchaseId, f.CreditPurchaseRecord.id),
				)
					.select(f => ({
						externalId: f.CreditRefundRecord.externalId,
						id: f.CreditRefundRecord.id,
					}))
					.where((f, fn) =>
						fn.and(
							fn.in(f.CreditRefundRecord.externalId, externalIds),
							fn.eq(f.CreditPurchaseRecord.creditCardId, card.id),
							fn.eq(f.CreditRefundRecord.deletedAt, null),
						),
					)
					.build(),
			);
			const sources = await query<{ itemId: string; currency: string; originalAmount: number }>(
				`SELECT "reviewItemId" AS "itemId", "snapshot"->>'currency' AS currency, abs(COALESCE(("snapshot"->>'totalAmount')::numeric,("snapshot"->>'amount')::numeric)) AS "originalAmount" FROM "BankSyncRecord" WHERE "reviewItemId"=ANY($1::text[])`,
				[inputs.flatMap(input => (input.id ? [input.id] : []))],
			);
			const context: ImportBatchContext = {
				identities: new Map(identities.map(row => [row.externalId, row.purchaseId])),
				refunds: new Map(
					refunds.flatMap(row => (row.externalId == null ? [] : [[row.externalId, row.id]])),
				),
				reward: createRewardSnapshotLoader(),
				sources: new Map(sources.map(row => [row.itemId, row])),
			};
			const ids: string[] = [];
			const roots = new Map<string, string>();
			for (const input of inputs) {
				const source = input.pendingSourceItemId ? roots.get(input.pendingSourceItemId) : null;
				if (input.pendingSourceItemId && !source)
					throw new HttpException("Compra original pendente não encontrada", 409);
				const id = await materializePurchaseInBook(
					book,
					query,
					card,
					{
						...input,
						existingRootId: source ?? input.existingRootId,
					},
					context,
				);
				ids.push(id);
				if (input.id) roots.set(input.id, id);
			}
			return ids;
		});
		await rememberImportIdentities(
			query,
			inputs.flatMap((input, index) =>
				input.installmentAmount > 0 && !input.isStatementCharge
					? [input.externalId, ...(input.taxSourceExternalIds ?? [])].map(externalId => ({
							externalId,
							purchaseId: ids[index]!,
						}))
					: [],
			),
		);
		return ids;
	});
}

interface ImportBatchContext {
	identities: Map<string, string>;
	refunds: Map<string, string>;
	sources: Map<string, { currency: string; originalAmount: number }>;
	reward: typeof rewardSnapshot;
}

async function materializePurchaseInBook(
	book: CreditBook,
	query: RawQuery,
	card: CardSnapshot,
	input: ImportedPurchaseInput,
	context?: ImportBatchContext,
) {
	synchronizeImportedStatementDates(book, {
		dueDate: input.dueDate.toISOString().slice(0, 10),
		statementDate: input.statementDate.toISOString().slice(0, 10),
	});
	const [identity] =
		input.installmentAmount > 0 && !input.isStatementCharge
			? context
				? context.identities.has(input.externalId)
					? [{ purchaseId: context.identities.get(input.externalId)! }]
					: []
				: await queryRows(
						db.sql.public.CreditPurchaseImportIdentity.innerJoin(
							db.sql.public.CreditPurchaseRecord,
							(f, fn) =>
								fn.eq(f.CreditPurchaseImportIdentity.purchaseId, f.CreditPurchaseRecord.id),
						)
							.select(f => ({ purchaseId: f.CreditPurchaseImportIdentity.purchaseId }))
							.where((f, fn) =>
								fn.and(
									fn.eq(f.CreditPurchaseImportIdentity.externalId, input.externalId),
									fn.eq(f.CreditPurchaseRecord.creditCardId, card.id),
									fn.eq(f.CreditPurchaseRecord.userId, card.userId),
								),
							)
							.build(),
					)
			: [];
	const duplicate = book.purchases.find(
		p => p.externalId === input.externalId || p.id === identity?.purchaseId,
	);
	const refundDuplicate = context
		? context.refunds.has(input.externalId)
			? [{ id: context.refunds.get(input.externalId)! }]
			: []
		: await queryRows(
				db.sql.public.CreditRefundRecord.innerJoin(db.sql.public.CreditPurchaseRecord, (f, fn) =>
					fn.eq(f.CreditRefundRecord.purchaseId, f.CreditPurchaseRecord.id),
				)
					.select(f => ({ id: f.CreditRefundRecord.id }))
					.where((f, fn) =>
						fn.and(
							fn.eq(f.CreditRefundRecord.externalId, input.externalId),
							fn.eq(f.CreditPurchaseRecord.creditCardId, card.id),
							fn.eq(f.CreditRefundRecord.deletedAt, null),
						),
					)
					.build(),
			);
	if (input.installmentAmount < 0) {
		if (refundDuplicate[0]) return refundDuplicate[0].id;
		const [reference] = input.existingRootId
			? await queryRows(
					db.sql.public.CreditEntryReference.select("purchaseId")
						.where((f, fn) => fn.eq(f.id, input.existingRootId!))
						.build(),
				)
			: [];
		const source = book.purchases.find(p => p.id === (reference?.purchaseId ?? input.existingRootId));
		if (!source) throw new HttpException("Crédito exige revisão e vínculo com compra original", 409);
		if (source.purchaseDate > input.purchaseDate.toISOString().slice(0, 10))
			throw new HttpException("A compra original não pode ser posterior ao reembolso", 400);
		const r = addBookRefund(book, source.id, {
			amount: Math.abs(input.installmentAmount),
			creditDate: input.purchaseDate.toISOString().slice(0, 10),
		});
		// External identity is saved after book persistence by the transaction wrapper below.
		r.externalId = input.externalId;
		r.time = input.time;
		return r.id;
	}
	if (input.isStatementCharge) {
		const existing = book.charges.find(ch => ch.externalId === input.externalId);
		if (existing) return existing.id;
		const s = ensureBookStatement(book, input.purchaseDate.toISOString().slice(0, 10), {
			dueDate: input.dueDate.toISOString().slice(0, 10),
			statementDate: input.statementDate.toISOString().slice(0, 10),
		});
		const id = crypto.randomUUID();
		book.charges.push({
			amountCents: moneyCents(input.installmentAmount, 1, book.card.currency),
			chargeDate: input.purchaseDate.toISOString().slice(0, 10),
			description: input.description,
			externalId: input.externalId,
			id,
			isSettled: false,
			settledByPurchaseId: null,
			statementId: s.id,
			time: input.time,
		});
		return id;
	}
	try {
		assertImportedInstallmentChronology(
			input.purchaseDate,
			input.statementDate,
			input.currentInstallment,
			book.card.statementClosingInclusive ?? false,
		);
	} catch (error) {
		throw new HttpException(
			error instanceof Error ? error.message : "Calendário de parcelas inválido",
			409,
		);
	}
	let existing = duplicate ?? book.purchases.find(p => p.id === input.existingRootId);
	if (
		existing &&
		importedAnticipation(input.description) &&
		existing.purchaseDate > input.purchaseDate.toISOString().slice(0, 10)
	)
		throw new HttpException("A compra original não pode ser posterior à antecipação", 400);
	const refinancing =
		existing &&
		!duplicate &&
		(existing.installmentAmountsCents.length !== input.installments ||
			importedRefinancing(input.description) !== null);
	if (refinancing) {
		const previousIds = new Set(book.purchases.map(p => p.id));
		refinanceBookPurchase(book, existing!.id, {
			installments: input.installments,
			purchaseDate: input.purchaseDate.toISOString().slice(0, 10),
			totalAmount: input.totalAmount,
		});
		existing = book.purchases.find(p => !previousIds.has(p.id));
		if (!existing) throw new HttpException("Não foi possível criar o reparcelamento", 409);
		existing.externalId = input.externalId;
	}
	const refinancedBalance = importedRefinancing(input.description);
	if (existing && duplicate && refinancedBalance) {
		// The plan was approved before its original: associate it now when exactly one purchase fits the cancelled balance.
		const links = bookRefinancingLinks(book).get(existing.id);
		const originals = links?.refinancedFromPurchaseId
			? []
			: findRefinancingOriginals(book, existing.id, refinancedBalance);
		if (originals.length === 1)
			linkBookRefinancing(book, originals[0]!.id, existing.id, refinancedBalance);
	}
	const anticipated = importedAnticipation(input.description)?.map(item => ({
		...item,
		amountCents: moneyCents(item.amountCents / 100, 1, book.card.currency),
	}));
	if (anticipated && !existing) throw new HttpException("Vincule a antecipação à compra original", 409);
	const known = new Map(
		book.installments
			.filter(i => i.purchaseId === existing?.id && i.hasImportedAmount)
			.map(i => [i.number, i.amountCents]),
	);
	if (anticipated?.some(i => i.number > input.installments))
		throw new HttpException("Antecipação incompatível com o parcelamento", 409);
	for (const i of anticipated ?? []) {
		if (known.has(i.number) && known.get(i.number) !== i.amountCents)
			throw new HttpException("Valor importado já registrado para esta parcela", 409);
		known.set(i.number, i.amountCents);
	}
	if (
		known.has(input.currentInstallment) &&
		known.get(input.currentInstallment) !== moneyCents(input.installmentAmount, 1, book.card.currency) &&
		!input.allowBankCorrection
	)
		throw new HttpException("Valor importado já registrado para esta parcela", 409);
	known.set(input.currentInstallment, moneyCents(input.installmentAmount, 1, book.card.currency));
	const totalCents = importedPurchaseTotalCents(
		anticipated ? existing!.totalAmountCents : moneyCents(input.totalAmount, 1, book.card.currency),
		input.installments,
		known,
	);
	const amounts = distributePurchaseCents(
		totalCents,
		input.installments,
		known,
		book.card.installmentRemainderOnFirst,
	);
	const [source] = input.id
		? context
			? context.sources.has(input.id)
				? [context.sources.get(input.id)!]
				: []
			: await query<{ currency: string; originalAmount: number }>(
					`SELECT "snapshot"->>'currency' AS currency, abs(COALESCE(("snapshot"->>'totalAmount')::numeric,("snapshot"->>'amount')::numeric)) AS "originalAmount" FROM "BankSyncRecord" WHERE "reviewItemId"=$1 LIMIT 1`,
					[input.id],
				)
		: [];
	const reviewedOriginal = Number(input.originalAmount ?? 0);
	const reviewedMoney =
		reviewedOriginal > 0 && input.currency && input.currency !== (book.card.currency ?? "BRL")
			? {
					currency: input.currency,
					exchangeRate: input.totalAmount / reviewedOriginal,
					originalAmount: reviewedOriginal,
				}
			: undefined;
	const originalMoney =
		reviewedMoney ??
		(source && Number(source.originalAmount) > 0
			? {
					currency: source.currency,
					exchangeRate: input.totalAmount / Number(source.originalAmount),
					originalAmount: Number(source.originalAmount),
				}
			: {});
	const p =
		existing ??
		newBookPurchase(
			book,
			{
				...originalMoney,
				...(await (context?.reward ?? rewardSnapshot)(
					card,
					input.totalAmount,
					book.card.currency ?? "BRL",
					input.purchaseDate.toISOString().slice(0, 10),
					card.userId,
				)),
				description: withoutImportedAnticipation(withoutFinancingReferences(input.description)),
				externalId: input.externalId,
				installmentAmountsCents: amounts,
				installments: input.installments,
				purchaseDate: input.purchaseDate.toISOString().slice(0, 10),
				totalAmount: input.totalAmount,
			},
			undefined,
			{ materialize: false },
		);
	const relation = bookRefinancingLinks(book).get(p.id);
	const original = relation?.refinancedFromPurchaseId
		? book.purchases.find(row => row.id === relation.refinancingOriginalPurchaseId)
		: undefined;
	const previousTotal = p.totalAmountCents;
	Object.assign(
		p,
		anticipated
			? {
					installmentAmountsCents: amounts,
					installmentImportedNumbers: [...known.keys()],
					totalAmountCents: totalCents,
					updatedAt: new Date().toISOString(),
				}
			: {
					debtSplitRule: input.debtSplitRule === undefined ? p.debtSplitRule : input.debtSplitRule,
					// A reviewed currency must also reach purchases that already exist (e.g. synced ones).
					...(existing ? reviewedMoney : {}),
					...(input.taxes?.length
						? {
								...(!source
									? {
											currency: book.card.currency ?? "BRL",
											exchangeRate: 1,
											originalAmount:
												input.totalAmount -
												input.taxes.reduce((sum, tax) => sum + tax.amount, 0),
										}
									: {}),
								fees: input.taxes.map(tax => ({
									amount: tax.amount,
									name: tax.name,
									type: "FIXED" as const,
								})),
							}
						: {}),
					description: original
						? `Parcelamento - ${original.description}`
						: withoutImportedAnticipation(withoutFinancingReferences(input.description)),
					externalId: existing?.externalId ?? input.externalId,
					installmentAmountsCents: amounts,
					installmentImportedNumbers: [...known.keys()],
					purchaseDate: input.purchaseDate.toISOString().slice(0, 10),
					storeName: input.storeName,
					tags: original ? [...original.tags] : input.tags,
					time: input.time,
					totalAmountCents: totalCents,
					updatedAt: new Date().toISOString(),
				},
	);
	resizePurchaseCashback(p, previousTotal);
	p.installmentStatementDates = amounts.map((_, index) => {
		const previous = existing?.installmentStatementDates?.[index];
		if (anticipated?.some(i => i.number === index + 1))
			return {
				dueDate: input.dueDate.toISOString().slice(0, 10),
				statementDate: input.statementDate.toISOString().slice(0, 10),
			};
		if (index + 1 === input.currentInstallment)
			return {
				dueDate: input.dueDate.toISOString().slice(0, 10),
				statementDate: input.statementDate.toISOString().slice(0, 10),
			};
		if (previous) return previous;
		const dates = importedInstallmentDates(
			input.statementDate,
			input.dueDate,
			input.currentInstallment,
			index + 1,
		);
		return {
			dueDate: dates.dueDate.toISOString().slice(0, 10),
			statementDate: dates.statementDate.toISOString().slice(0, 10),
		};
	});
	for (
		let number = 1;
		number <= Math.max(input.currentInstallment, ...(anticipated?.map(i => i.number) ?? []));
		number++
	) {
		const occurrence = book.installments.find(i => i.purchaseId === p.id && i.number === number);
		const s = ensureBookStatement(
			book,
			installmentOccurrenceDate(p.purchaseDate, number),
			p.installmentStatementDates[number - 1]!,
		);
		if (occurrence) {
			occurrence.statementId = s.id;
			occurrence.amountCents = amounts[number - 1]!;
			occurrence.hasImportedAmount = known.has(number);
		} else
			book.installments.push({
				amountCents: amounts[number - 1]!,
				hasImportedAmount: known.has(number),
				id: number === 1 ? p.id : crypto.randomUUID(),
				number,
				occurrenceDate: installmentOccurrenceDate(p.purchaseDate, number),
				purchaseId: p.id,
				settledByPurchaseId: null,
				statementId: s.id,
			});
	}
	for (const i of book.installments.filter(i => i.purchaseId === p.id)) {
		i.amountCents = amounts[i.number - 1]!;
		// Reconcile forecasts created before the imported calendar was installed.
		if (refinancing || !i.hasImportedAmount) {
			i.occurrenceDate = installmentOccurrenceDate(p.purchaseDate, i.number);
			i.statementId = ensureBookStatement(
				book,
				i.occurrenceDate,
				p.installmentStatementDates[i.number - 1]!,
			).id;
		}
	}
	return p.id;
}
