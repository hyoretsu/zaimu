import { requireVisibleOwner, resolveAccess } from "~/modules/auth/ownership";
import { replaceEntityTags, tagEntityType } from "~/modules/tags/application/tag-assignments";
import { HttpException } from "~/shared/errors";
import { db, executeStatement, nullableNumeric, numeric, queryFirst } from "~/shared/infra/sql";

/**
 * A transfer between two people cannot be one row (a row has one owner). Each owner keeps a one-sided TRANSFER
 * on their own account; the rows point at each other through `counterpartTransactionId` so edits can be mirrored,
 * and at the other person's account through `counterpartFinancialAccountId` so the row still names the person
 * after the share ends (the link then stays, but nobody can write through it).
 */

/** Owners of both accounts when they differ (the transfer must be split in two), `null` when one person owns both. */
export async function crossOwnerTransferOwners(
	actor: string,
	originAccountId: string,
	destinationAccountId: string,
) {
	const [origin, destination] = await Promise.all([
		requireVisibleOwner("FinancialAccount", originAccountId, actor, "Conta de origem não encontrada"),
		requireVisibleOwner(
			"FinancialAccount",
			destinationAccountId,
			actor,
			"Conta de destino não encontrada",
		),
	]);
	return origin.ownerId === destination.ownerId
		? null
		: { destinationOwnerId: destination.ownerId, originOwnerId: origin.ownerId };
}

type Numeric = number | string;

/** Date-only columns take `YYYY-MM-DD`. */
const day = (value: Date | string) =>
	typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);

export interface SplitTransferInput {
	amount: Numeric;
	bookingCurrency: string;
	conversionSource?: null | string;
	currency: string;
	date: string | Date;
	description?: string | null;
	destination: { accountId: string; networkId?: string | null; ownerId: string };
	destinationAmount?: Numeric | null;
	destinationCurrency?: string | null;
	exchangeRate?: Numeric | null;
	fees: readonly object[];
	isHidden?: boolean;
	linkedByUserId: string;
	origin: { accountId: string; networkId?: string | null; ownerId: string };
	originalAmount: Numeric;
	time?: string | null;
}

/** The two linked one-sided rows (insert payloads) of a transfer between two owners. */
export function splitTransferRows(input: SplitTransferInput) {
	const originId = crypto.randomUUID();
	const destinationId = crypto.randomUUID();
	const shared = {
		conversionSource: input.conversionSource ?? undefined,
		date: day(input.date),
		description: input.description ?? undefined,
		isHidden: input.isHidden ?? false,
		linkedByUserId: input.linkedByUserId,
		time: input.time ?? null,
		type: "TRANSFER" as const,
	};
	const received = input.destinationAmount ?? input.amount;
	const receivedCurrency = input.destinationCurrency ?? input.bookingCurrency;
	return {
		destinationRow: {
			...shared,
			amount: numeric<38, 18>(received),
			bookingCurrency: receivedCurrency,
			counterpartFinancialAccountId: input.origin.accountId,
			counterpartTransactionId: originId,
			currency: receivedCurrency,
			destinationFinancialAccountId: input.destination.accountId,
			destinationNetworkId: input.destination.networkId ?? null,
			fees: [] as never,
			id: destinationId,
			originalAmount: numeric<38, 18>(received),
			userId: input.destination.ownerId,
		},
		originRow: {
			...shared,
			amount: numeric<38, 18>(input.amount),
			bookingCurrency: input.bookingCurrency,
			counterpartFinancialAccountId: input.destination.accountId,
			counterpartTransactionId: destinationId,
			currency: input.currency,
			exchangeRate: nullableNumeric<38, 18>(input.exchangeRate ?? null),
			fees: input.fees.map(fee => ({ ...fee })) as never,
			id: originId,
			originalAmount: numeric<38, 18>(input.originalAmount),
			originFinancialAccountId: input.origin.accountId,
			originNetworkId: input.origin.networkId ?? null,
			userId: input.origin.ownerId,
		},
	};
}

/** Link row for the other side of an existing one-sided transfer row (used when an edit makes a transfer cross owners). */
export function counterpartRowOf(
	row: {
		amount: unknown;
		bookingCurrency: string;
		conversionSource?: null | string;
		date: string | Date;
		description?: string | null;
		id: string;
		isHidden?: boolean;
		time?: string | null;
	},
	side: { accountId: string; networkId?: string | null; ownerId: string; role: "destination" | "origin" },
	ownAccountId: string,
	linkedByUserId: string,
) {
	const amount = String(row.amount);
	return {
		amount: numeric<38, 18>(amount),
		bookingCurrency: row.bookingCurrency,
		conversionSource: row.conversionSource ?? undefined,
		counterpartFinancialAccountId: ownAccountId,
		counterpartTransactionId: row.id,
		currency: row.bookingCurrency,
		date: day(row.date),
		description: row.description ?? undefined,
		fees: [] as never,
		id: crypto.randomUUID(),
		isHidden: row.isHidden ?? false,
		linkedByUserId,
		originalAmount: numeric<38, 18>(amount),
		time: row.time ?? null,
		type: "TRANSFER" as const,
		userId: side.ownerId,
		...(side.role === "origin"
			? { originFinancialAccountId: side.accountId, originNetworkId: side.networkId ?? null }
			: {
					destinationFinancialAccountId: side.accountId,
					destinationNetworkId: side.networkId ?? null,
				}),
	};
}

/** The linked row, when it still exists and the actor may still change it (the share can have ended). */
export async function editableCounterpart(actor: string, counterpartTransactionId?: string | null) {
	if (!counterpartTransactionId) return null;
	const access = await resolveAccess("Transaction", counterpartTransactionId, actor);
	if (!access || access.access === "VIEW") return null;
	const row = await queryFirst(
		db.sql.public.Transaction.select(
			"id",
			"amount",
			"originalAmount",
			"bookingCurrency",
			"originFinancialAccountId",
			"destinationFinancialAccountId",
		)
			.where((fields, functions) => functions.eq(fields.id, counterpartTransactionId))
			.limit(1)
			.build(),
	);
	return row ? { ...row, ownerId: access.ownerId } : null;
}

/** Mirrors what both people see of the same transfer (when, what and how much) onto the linked row. */
export async function mirrorTransferEdit(
	actor: string,
	row: {
		amount: unknown;
		bookingCurrency: string;
		counterpartTransactionId?: string | null;
		date: string | Date;
		description?: string | null;
		originalAmount: unknown;
		originFinancialAccountId?: string | null;
		time?: string | null;
	},
) {
	const counterpart = await editableCounterpart(actor, row.counterpartTransactionId);
	if (!counterpart) return null;
	const sameAsset = counterpart.bookingCurrency === row.bookingCurrency;
	const originSide = Boolean(row.originFinancialAccountId);
	let amounts = {};
	if (sameAsset) {
		// Fees belong to the paying side: the received amount is the principal, the paid amount keeps its fee delta.
		const fee = Number(counterpart.amount) - Number(counterpart.originalAmount);
		const principal = originSide ? String(row.originalAmount) : String(row.amount);
		amounts = originSide
			? { amount: numeric<38, 18>(principal), originalAmount: numeric<38, 18>(principal) }
			: {
					amount: numeric<38, 18>(String(Number(principal) + Math.max(fee, 0))),
					originalAmount: numeric<38, 18>(principal),
				};
	}
	await executeStatement(
		db.sql.public.Transaction.update({
			...amounts,
			date: day(row.date),
			description: row.description ?? null,
			time: row.time ?? null,
			updatedAt: new Date(),
		})
			.where((fields, functions) => functions.eq(fields.id, counterpart.id))
			.build(),
	);
	return counterpart;
}

/** Tags are per person: the new row starts with the same tags, afterwards each owner keeps their own. */
export async function copyTransactionTags(ownerId: string, transactionId: string, tags: readonly string[]) {
	if (!tags.length) return;
	await replaceEntityTags({
		entityIds: [transactionId],
		entityType: tagEntityType.transaction,
		tags,
		userId: ownerId,
	});
}

export function assertSameAsset(left: string, right: string) {
	if (left !== right)
		throw new HttpException("Transferências entre pessoas exigem contas na mesma moeda", 400);
}
