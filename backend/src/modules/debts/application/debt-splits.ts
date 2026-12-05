import type { DebtSplitInput } from "~/modules/debts/domain";
import { calculateDebtSplit, DebtSplitValidationError } from "~/modules/debts/domain";
import { HttpException } from "~/shared/errors";
import { db, executeStatement, queryFirst, queryRaw, queryRows, withTransaction } from "~/shared/infra/sql";
import type { DebtSplitReturnDTO } from "../infra/elysia/DebtSplitsDTO";

export type DebtSplitTarget =
	| { creditCardImportItemId: string }
	| { creditPurchaseId: string }
	| { recurrenceId: string }
	| { transactionImportItemId: string }
	| { transactionId: string };

export type DebtSplitTargetField =
	| "creditCardImportItemId"
	| "creditPurchaseId"
	| "recurrenceId"
	| "transactionImportItemId"
	| "transactionId";
const targetEntry = (target: DebtSplitTarget) => Object.entries(target)[0] as [DebtSplitTargetField, string];

export type DebtSplitReturn = typeof DebtSplitReturnDTO.static;

export function calculateDebtSplitOrThrow(amount: number, split: DebtSplitInput, currency = "BRL") {
	try {
		return calculateDebtSplit(amount, split, currency);
	} catch (error) {
		if (error instanceof DebtSplitValidationError) throw new HttpException(error.message, 400);
		throw error;
	}
}

async function assertParticipantsOwned(split: DebtSplitInput, userId: string) {
	const ids = split.participants.map(participant => participant.debtPersonId);
	const people = await queryRows(
		db.sql.public.DebtPerson.select("id")
			.where((fields, functions) =>
				functions.and(
					functions.eq(fields.userId, userId),
					functions.in(fields.id, ids),
					functions.eq(fields.hiddenAt, null),
				),
			)
			.build(),
	);
	if (people.length !== new Set(ids).size)
		throw new HttpException("Uma ou mais pessoas do rateio estão indisponíveis", 404);
}

async function findSplit(target: DebtSplitTarget, userId?: string) {
	const [field, id] = targetEntry(target);
	return queryFirst(
		db.sql.public.DebtSplit.select(
			"id",
			"mode",
			"ownerIncluded",
			"ownerShares",
			"remainderDebtPersonId",
			"userId",
			"creditCardImportItemId",
			"transactionId",
			"transactionImportItemId",
			"creditPurchaseId",
			"recurrenceId",
		)
			.where((fields, functions) => {
				if (field === "creditCardImportItemId")
					return functions.eq(fields.creditCardImportItemId, id);
				if (field === "creditPurchaseId")
					return userId
						? functions.and(
								functions.eq(fields.creditPurchaseId, id),
								functions.eq(fields.userId, userId),
							)
						: functions.eq(fields.creditPurchaseId, id);
				if (field === "recurrenceId") return functions.eq(fields.recurrenceId, id);
				if (field === "transactionImportItemId")
					return functions.eq(fields.transactionImportItemId, id);
				return functions.eq(fields.transactionId, id);
			})
			.limit(1)
			.build(),
	);
}

/**
 * One query for every purchase rule, including ordered participants. No per-purchase lookup.
 * A credit purchase holds one rule per user: `userId` selects whose rule is read.
 */
export async function getDebtSplitInputs(
	field: DebtSplitTargetField,
	ids: string[],
	userId?: string,
): Promise<Map<string, DebtSplitInput>> {
	if (ids.length === 0) return new Map();
	const splits = await queryRows(
		db.sql.public.DebtSplit.select(
			"id",
			"mode",
			"ownerIncluded",
			"ownerShares",
			"remainderDebtPersonId",
			field,
		)
			.where((fields, functions) =>
				userId
					? functions.and(
							functions.in(fields[field], [...new Set(ids)]),
							functions.eq(fields.userId, userId),
						)
					: functions.in(fields[field], [...new Set(ids)]),
			)
			.build(),
	);
	if (!splits.length) return new Map();
	const participants = await queryRows(
		db.sql.public.DebtSplitParticipant.select(
			"debtSplitId",
			"debtPersonId",
			"description",
			"shares",
			"percentage",
			"fixedAmount",
		)
			.where((fields, functions) =>
				functions.in(
					fields.debtSplitId,
					splits.map(split => split.id),
				),
			)
			.orderBy("sortOrder", { direction: "asc" })
			.orderBy("id", { direction: "asc" })
			.build(),
	);
	const grouped = Map.groupBy(participants, participant => participant.debtSplitId);
	const rows = splits.map(split => ({
		...split,
		participants: grouped.get(split.id) ?? [],
		targetId: split[field]!,
	}));
	return new Map(
		rows.map(split => {
			let input: DebtSplitInput;
			const common = {
				ownerIncluded: split.ownerIncluded,
				remainderDebtPersonId: split.remainderDebtPersonId ?? undefined,
			};
			if (split.mode === "SHARES")
				input = {
					mode: "SHARES",
					ownerShares: split.ownerIncluded ? (split.ownerShares ?? 1) : null,
					participants: split.participants.map(p => ({
						debtPersonId: p.debtPersonId,
						description: p.description ?? undefined,
						shares: p.shares ?? 1,
					})),
				};
			else if (split.mode === "PERCENTAGE")
				input = {
					...common,
					mode: "PERCENTAGE",
					participants: split.participants.map(p => ({
						debtPersonId: p.debtPersonId,
						description: p.description ?? undefined,
						percentage: Number(p.percentage),
					})),
				};
			else
				input = {
					...common,
					mode: "FIXED",
					participants: split.participants.map(p => ({
						debtPersonId: p.debtPersonId,
						description: p.description ?? undefined,
						fixedAmount: Number(p.fixedAmount),
					})),
				};
			return [split.targetId, input];
		}),
	);
}

export async function getDebtSplitInput(
	target: DebtSplitTarget,
	userId?: string,
): Promise<DebtSplitInput | undefined> {
	const split = await findSplit(target, userId);
	if (!split) return;
	const participants = await queryRows(
		db.sql.public.DebtSplitParticipant.select(
			"debtPersonId",
			"description",
			"shares",
			"percentage",
			"fixedAmount",
			"sortOrder",
		)
			.where((fields, functions) => functions.eq(fields.debtSplitId, split.id))
			.orderBy("sortOrder", { direction: "asc" })
			.build(),
	);
	if (split.mode === "SHARES") {
		return {
			mode: "SHARES",
			ownerShares: split.ownerIncluded ? (split.ownerShares ?? 1) : null,
			participants: participants.map(participant => ({
				debtPersonId: participant.debtPersonId,
				description: participant.description ?? undefined,
				shares: participant.shares ?? 1,
			})),
		};
	}
	if (split.mode === "PERCENTAGE") {
		return {
			mode: "PERCENTAGE",
			ownerIncluded: split.ownerIncluded,
			participants: participants.map(participant => ({
				debtPersonId: participant.debtPersonId,
				description: participant.description ?? undefined,
				percentage: Number(participant.percentage),
			})),
			remainderDebtPersonId: split.remainderDebtPersonId ?? undefined,
		};
	}
	return {
		mode: "FIXED",
		ownerIncluded: split.ownerIncluded,
		participants: participants.map(participant => ({
			debtPersonId: participant.debtPersonId,
			description: participant.description ?? undefined,
			fixedAmount: Number(participant.fixedAmount),
		})),
		remainderDebtPersonId: split.remainderDebtPersonId ?? undefined,
	};
}

/**
 * Drops the participants that are the connected account of `ownerUserId`: a purchase on that
 * user's own card is already theirs, so it owes no debt to them. Returns null when nobody is left.
 */
export async function withoutOwnerParticipants(split: DebtSplitInput, ownerUserId: string) {
	const ids = split.participants.map(participant => participant.debtPersonId);
	if (ids.length === 0) return split;
	const owners = await queryRaw<{ id: string }>(
		`SELECT p."id" FROM "DebtPerson" p JOIN "DebtConnection" c ON c."id"=p."connectionId"
		WHERE p."id" = ANY($1) AND (c."requesterId"=$2 OR c."recipientId"=$2)`,
		[ids, ownerUserId],
	);
	if (owners.length === 0) return split;
	const ownerIds = new Set(owners.map(owner => owner.id));
	const participants = split.participants.filter(participant => !ownerIds.has(participant.debtPersonId));
	if (participants.length === 0) return null;
	return { ...split, participants } as DebtSplitInput;
}

export async function replaceDebtSplit(input: {
	amount: number;
	currency?: string;
	split: DebtSplitInput | null;
	target: DebtSplitTarget;
	userId: string;
}) {
	return withTransaction(async () => {
		const [field, targetId] = targetEntry(input.target);
		let { split, userId } = input;
		const existing = await queryFirst(
			db.sql.public.DebtSplit.select("id", "userId", "currency")
				.where((fields, functions) =>
					field === "creditPurchaseId"
						? functions.and(
								functions.eq(fields.creditPurchaseId, targetId),
								functions.eq(fields.userId, input.userId),
							)
						: functions.eq(fields[field], targetId),
				)
				.forUpdate()
				.build(),
		);
		if (existing && existing.userId !== userId) {
			// Import items copy the purchase's split under its creator, who may be an editor of the
			// card; the card owner (the caller) keeps managing it under that same user.
			if (field !== "creditCardImportItemId") throw new HttpException("Rateio indisponível", 403);
			if (split) split = await withoutOwnerParticipants(split, userId);
			userId = existing.userId;
		}
		if (split === null) {
			if (existing)
				await executeStatement(
					db.sql.public.DebtSplit.delete()
						.where((fields, functions) => functions.eq(fields.id, existing.id))
						.build(),
				);
			return;
		}
		const next = split;
		const calculated = calculateDebtSplitOrThrow(
			input.amount,
			next,
			input.currency ?? existing?.currency ?? "BRL",
		);
		await assertParticipantsOwned(next, userId);
		const splitId = existing?.id ?? crypto.randomUUID();
		const ownerIncluded = next.mode === "SHARES" ? next.ownerShares !== null : next.ownerIncluded;
		const values = {
			currency: input.currency ?? existing?.currency ?? "BRL",
			mode: next.mode,
			ownerIncluded,
			ownerShares: next.mode === "SHARES" ? next.ownerShares : null,
			remainderDebtPersonId: next.mode === "SHARES" ? null : (next.remainderDebtPersonId ?? null),
			userId,
		};
		if (existing)
			await executeStatement(
				db.sql.public.DebtSplit.update({ ...values, updatedAt: new Date() })
					.where((fields, functions) => functions.eq(fields.id, splitId))
					.build(),
			);
		else
			await executeStatement(
				db.sql.public.DebtSplit.insert([{ ...values, id: splitId, [field]: targetId }]).build(),
			);
		const oldParticipants = await queryRows(
			db.sql.public.DebtSplitParticipant.select("id", "debtPersonId")
				.where((fields, functions) => functions.eq(fields.debtSplitId, splitId))
				.build(),
		);
		const retainedIds = new Set(next.participants.map(p => p.debtPersonId));
		const removedIds = oldParticipants.filter(p => !retainedIds.has(p.debtPersonId)).map(p => p.id);
		if (removedIds.length)
			await executeStatement(
				db.sql.public.DebtSplitParticipant.delete()
					.where((fields, functions) =>
						functions.and(
							functions.eq(fields.debtSplitId, splitId),
							functions.in(fields.id, removedIds),
						),
					)
					.build(),
			);
		const inserted = [];
		for (const [sortOrder, p] of next.participants.entries()) {
			const existingParticipant = oldParticipants.find(old => old.debtPersonId === p.debtPersonId);
			const participant = {
				description: p.description?.trim() || null,
				fixedAmount:
					next.mode === "FIXED" ? String((p as { fixedAmount: number }).fixedAmount) : null,
				percentage:
					next.mode === "PERCENTAGE" ? String((p as { percentage: number }).percentage) : null,
				shares: next.mode === "SHARES" ? (p as { shares: number }).shares : null,
				sortOrder,
			};
			if (existingParticipant)
				await executeStatement(
					db.sql.public.DebtSplitParticipant.update({ ...participant, updatedAt: new Date() })
						.where((fields, functions) => functions.eq(fields.id, existingParticipant.id))
						.build(),
				);
			else
				inserted.push({
					...participant,
					debtPersonId: p.debtPersonId,
					debtSplitId: splitId,
					id: crypto.randomUUID(),
				});
		}
		if (inserted.length)
			await executeStatement(db.sql.public.DebtSplitParticipant.insert(inserted).build());
		return calculated;
	});
}

export async function getDebtSplitReturn(target: DebtSplitTarget, amount: number, userId?: string) {
	const [field, id] = targetEntry(target);
	return (await getDebtSplitReturns(field, [{ amount, id }], userId)).get(id) ?? null;
}

export async function getDebtSplitReturns(
	field: DebtSplitTargetField,
	entries: ReadonlyArray<{ amount: number; id: string }>,
	userId?: string,
): Promise<Map<string, DebtSplitReturn>> {
	if (entries.length === 0) return new Map();
	const ids = [...new Set(entries.map(entry => entry.id))];
	const splits = await queryRows(
		db.sql.public.DebtSplit.select(
			"id",
			"mode",
			"currency",
			"ownerIncluded",
			"ownerShares",
			"remainderDebtPersonId",
			"creditCardImportItemId",
			"transactionId",
			"transactionImportItemId",
			"creditPurchaseId",
			"recurrenceId",
		)
			.where((fields, functions) =>
				userId
					? functions.and(functions.in(fields[field], ids), functions.eq(fields.userId, userId))
					: functions.in(fields[field], ids),
			)
			.build(),
	);
	if (splits.length === 0) return new Map();
	const participants = await queryRows(
		db.sql.public.DebtSplitParticipant.select(
			"debtSplitId",
			"debtPersonId",
			"description",
			"shares",
			"percentage",
			"fixedAmount",
			"sortOrder",
		)
			.where((fields, functions) =>
				functions.in(
					fields.debtSplitId,
					splits.map(split => split.id),
				),
			)
			.orderBy("sortOrder", { direction: "asc" })
			.build(),
	);
	const people = participants.length
		? await queryRows(
				db.sql.public.DebtPerson.select("id", "name")
					.where((fields, functions) =>
						functions.in(fields.id, [...new Set(participants.map(p => p.debtPersonId))]),
					)
					.build(),
			)
		: [];

	const participantsBySplit = Map.groupBy(participants, participant => participant.debtSplitId);
	const names = new Map(people.map(person => [person.id, person.name]));
	const amounts = new Map(entries.map(entry => [entry.id, entry.amount]));
	if (field === "creditPurchaseId") {
		const originals = await queryRows(
			db.sql.public.CreditPurchaseRecord.select("id", "totalAmount")
				.where((fields, functions) => functions.in(fields.id, ids))
				.build(),
		);
		for (const purchase of originals) amounts.set(purchase.id, Number(purchase.totalAmount));
	}

	const results = new Map<string, DebtSplitReturn>();
	for (const split of splits) {
		const targetId = split[field];
		if (!targetId) continue;
		const splitParticipants = participantsBySplit.get(split.id) ?? [];
		let input: DebtSplitInput;
		if (split.mode === "SHARES") {
			input = {
				mode: "SHARES",
				ownerShares: split.ownerIncluded ? (split.ownerShares ?? 1) : null,
				participants: splitParticipants.map(participant => ({
					debtPersonId: participant.debtPersonId,
					description: participant.description ?? undefined,
					shares: participant.shares ?? 1,
				})),
			};
		} else if (split.mode === "PERCENTAGE") {
			input = {
				mode: "PERCENTAGE",
				ownerIncluded: split.ownerIncluded,
				participants: splitParticipants.map(participant => ({
					debtPersonId: participant.debtPersonId,
					description: participant.description ?? undefined,
					percentage: Number(participant.percentage),
				})),
				remainderDebtPersonId: split.remainderDebtPersonId ?? undefined,
			};
		} else {
			input = {
				mode: "FIXED",
				ownerIncluded: split.ownerIncluded,
				participants: splitParticipants.map(participant => ({
					debtPersonId: participant.debtPersonId,
					description: participant.description ?? undefined,
					fixedAmount: Number(participant.fixedAmount),
				})),
				remainderDebtPersonId: split.remainderDebtPersonId ?? undefined,
			};
		}
		const calculated = calculateDebtSplitOrThrow(amounts.get(targetId) ?? 0, input, split.currency);
		results.set(targetId, {
			...calculated,
			participants: calculated.participants.map(participant => ({
				...participant,
				debtPersonName: names.get(participant.debtPersonId) ?? "Pessoa removida",
			})),
		} as DebtSplitReturn);
	}
	return results;
}

/**
 * Copies the split of a purchase onto an import item. Participants belong to whoever created the
 * source split (possibly an editor of a shared card, not the card owner), so the copy is stored
 * under that same user instead of the caller.
 */
export async function copySplitToImportItem(input: {
	amount: number;
	fallbackUserId: string;
	fromCreditPurchaseId: string;
	itemId: string;
}) {
	const source = await findSplit({ creditPurchaseId: input.fromCreditPurchaseId });
	const split = source
		? await getDebtSplitInput({ creditPurchaseId: input.fromCreditPurchaseId }, source.userId)
		: undefined;
	return replaceDebtSplit({
		amount: input.amount,
		split: split ? await withoutOwnerParticipants(split, input.fallbackUserId) : null,
		target: { creditCardImportItemId: input.itemId },
		userId: source?.userId ?? input.fallbackUserId,
	});
}

export async function copyDebtSplit(input: {
	amount: number;
	from: DebtSplitTarget;
	to: DebtSplitTarget;
	userId: string;
}) {
	const split = await getDebtSplitInput(input.from);
	if (!split) return;
	return replaceDebtSplit({ amount: input.amount, split, target: input.to, userId: input.userId });
}
