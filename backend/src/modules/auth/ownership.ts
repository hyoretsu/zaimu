import { HttpException } from "~/shared/errors";
import { db, queryFirst, queryRaw } from "~/shared/infra/sql";

/** Physical tables whose rows can be reached through data sharing rules. */
export type SharedEntity =
	| "Category"
	| "CreditCard"
	| "CreditPurchaseRecord"
	| "FinancialAccount"
	| "Loan"
	| "MonthlyBudget"
	| "Recurrence"
	| "Transaction";
export type DataAccess = "OWNER" | "EDIT" | "VIEW";

/** Owner and access level of a row for the actor; null when the row is missing or not visible. */
export const resolveAccess = async (entity: SharedEntity, id: string, actorId: string) => {
	const row = (
		await queryRaw<{ ownerId: string | null; shared: boolean | null }>(
			`SELECT public.zaimu_record_owner($1,to_jsonb(target)) AS "ownerId",public.zaimu_shared_access($3,$1,to_jsonb(target)) AS "shared" FROM public."${entity}" target WHERE target."id"=$2`,
			[entity, id, actorId],
		)
	)[0];
	if (!row?.ownerId) return null;
	if (row.ownerId === actorId) return { access: "OWNER" as DataAccess, ownerId: row.ownerId };
	if (row.shared === null) return null;
	return { access: (row.shared ? "EDIT" : "VIEW") as DataAccess, ownerId: row.ownerId };
};

/** Owner of a row the actor may change (own or shared with EDIT); 404 otherwise. */
export const requireEditableOwner = async (
	entity: SharedEntity,
	id: string,
	actorId: string,
	message = "Recurso não encontrado",
) => {
	const access = await resolveAccess(entity, id, actorId);
	if (!access) throw new HttpException(message, 404);
	if (access.access === "VIEW")
		throw new HttpException("Você tem acesso somente de leitura a este item compartilhado.", 403);
	return access.ownerId;
};

/** Owner of a row the actor may read (own or shared); 404 otherwise. */
export const requireVisibleOwner = async (
	entity: SharedEntity,
	id: string,
	actorId: string,
	message = "Recurso não encontrado",
) => {
	const access = await resolveAccess(entity, id, actorId);
	if (!access) throw new HttpException(message, 404);
	return access;
};

const canEditShared = async (entity: SharedEntity, id: string, actorId: string) =>
	(await resolveAccess(entity, id, actorId))?.access === "EDIT";

type DirectlyOwnedTable = "Category" | "FinancialAccount" | "Loan" | "Recurrence";

export const assertDirectOwnership = async (table: DirectlyOwnedTable, id: string, userId: string) => {
	const owns = async (owner: typeof db.sql.public.Category) =>
		queryFirst(
			owner
				.select("id")
				.where((fields, functions) =>
					functions.and(functions.eq(fields.id, id), functions.eq(fields.userId, userId)),
				)
				.limit(1)
				.build(),
		);
	let resource: { id: string } | undefined;
	switch (table) {
		case "Category":
			resource = await owns(db.sql.public.Category);
			break;
		case "FinancialAccount":
			resource = await owns(db.sql.public.FinancialAccount as unknown as typeof db.sql.public.Category);
			break;
		case "Loan":
			resource = await owns(db.sql.public.Loan as unknown as typeof db.sql.public.Category);
			break;
		case "Recurrence":
			resource = await owns(db.sql.public.Recurrence as unknown as typeof db.sql.public.Category);
			break;
	}

	if (!resource && !(await canEditShared(table, id, userId)))
		throw new HttpException("Recurso não encontrado", 404);
};

export const assertCreditCardOwnership = async (creditCardId: string, userId: string) => {
	const card = await queryFirst(
		db.sql.public.CreditCard.innerJoin(db.sql.public.FinancialAccount, (fields, functions) =>
			functions.eq(fields.CreditCard.financialAccountId, fields.FinancialAccount.id),
		)
			.select(fields => ({ id: fields.CreditCard.id }))
			.where((fields, functions) =>
				functions.and(
					functions.eq(fields.CreditCard.id, creditCardId),
					functions.eq(fields.FinancialAccount.userId, userId),
				),
			)
			.limit(1)
			.build(),
	);

	if (!card && !(await canEditShared("CreditCard", creditCardId, userId)))
		throw new HttpException("Cartão não encontrado", 404);
};

/** Crypto accounts only take part in ledger transactions; every fiat-only flow rejects them with this message. */
export const cryptoAccountRejection = "Contas cripto não podem ser usadas neste fluxo";

export const assertNotCryptoAccount = async (accountId: string | null | undefined) => {
	if (!accountId) return;
	const account = await queryFirst(
		db.sql.public.FinancialAccount.select("type")
			.where((fields, functions) => functions.eq(fields.id, accountId))
			.limit(1)
			.build(),
	);
	if (account?.type === "CRYPTO") throw new HttpException(cryptoAccountRejection, 400);
};

export const assertBalanceAccountOwnership = async (
	accountId: string,
	userId: string,
	{
		allowCashback = false,
		allowCrypto = false,
		allowPoints = false,
	}: { allowCashback?: boolean; allowCrypto?: boolean; allowPoints?: boolean } = {},
) => {
	const account = await queryFirst(
		db.sql.public.FinancialAccount.select("id", "type", "userId")
			.where((fields, functions) => functions.eq(fields.id, accountId))
			.limit(1)
			.build(),
	);

	if (
		!account ||
		(account.userId !== userId && !(await canEditShared("FinancialAccount", accountId, userId)))
	)
		throw new HttpException("Conta financeira não encontrada", 404);
	if (account.type === "CREDIT_CARD")
		throw new HttpException("Cartão de crédito não possui saldo próprio", 400);
	if (account.type === "CRYPTO" && !allowCrypto) throw new HttpException(cryptoAccountRejection, 400);
	if (account.type === "REWARDS") {
		const rewardsAccount = await queryFirst(
			db.sql.public.RewardsAccount.select("kind")
				.where((fields, functions) => functions.eq(fields.financialAccountId, accountId))
				.limit(1)
				.build(),
		);
		if (rewardsAccount?.kind === "CASHBACK" && !allowCashback)
			throw new HttpException("Conta de cashback não pode ser usada como saldo", 400);
		if (rewardsAccount?.kind === "POINTS" && !allowPoints)
			throw new HttpException("Conta de pontos não pode ser usada como saldo", 400);
	}
};

export const assertCheckingOrCashAccountOwnership = async (accountId: string, userId: string) => {
	const account = await queryFirst(
		db.sql.public.FinancialAccount.select("id", "userId")
			.where((fields, functions) =>
				functions.and(
					functions.eq(fields.id, accountId),
					functions.or(
						functions.eq(fields.type, "CHECKING"),
						functions.eq(fields.type, "SAVINGS"),
						functions.eq(fields.type, "CASH"),
					),
				),
			)
			.limit(1)
			.build(),
	);

	if (
		!account ||
		(account.userId !== userId && !(await canEditShared("FinancialAccount", accountId, userId)))
	)
		throw new HttpException("Selecione uma conta corrente, poupança ou Dinheiro", 400);
};

export const assertPaymentAccountOwnership = async (
	accountId: string,
	paymentMethod: "BOLETO" | "CASH" | "CREDIT" | "DEBIT" | "PIX" | "TRANSFER",
	userId: string,
) => {
	const account = await queryFirst(
		db.sql.public.FinancialAccount.select("id", "type", "userId")
			.where((fields, functions) => functions.eq(fields.id, accountId))
			.limit(1)
			.build(),
	);

	if (
		!account ||
		(account.userId !== userId && !(await canEditShared("FinancialAccount", accountId, userId)))
	)
		throw new HttpException("Conta financeira não encontrada", 404);
	if (paymentMethod === "CREDIT" && account.type !== "CREDIT_CARD")
		throw new HttpException("Selecione um cartão de crédito", 400);
	if (
		paymentMethod !== "CREDIT" &&
		account.type !== "CHECKING" &&
		account.type !== "SAVINGS" &&
		account.type !== "CASH"
	)
		throw new HttpException("Selecione uma conta corrente, poupança ou Dinheiro", 400);
};

export const assertTransactionOwnership = async (transactionId: string, userId: string) => {
	const origin = db.sql.public.FinancialAccount.select("id", "userId").as("origin");
	const destination = db.sql.public.FinancialAccount.select("id", "userId").as("destination");
	const transaction = await queryFirst(
		db.sql.public.Transaction.outerLeftJoin(origin, (fields, functions) =>
			functions.eq(fields.Transaction.originFinancialAccountId, fields.origin.id),
		)
			.outerLeftJoin(destination, (fields, functions) =>
				functions.eq(fields.Transaction.destinationFinancialAccountId, fields.destination.id),
			)
			.outerLeftJoin(db.sql.public.Recurrence, (fields, functions) =>
				functions.eq(fields.Transaction.recurrenceId, fields.Recurrence.id),
			)
			.select(fields => ({ id: fields.Transaction.id }))
			.where((fields, functions) =>
				functions.and(
					functions.eq(fields.Transaction.id, transactionId),
					functions.or(
						functions.eq(fields.origin.userId, userId),
						functions.eq(fields.destination.userId, userId),
						functions.eq(fields.Recurrence.userId, userId),
					),
				),
			)
			.limit(1)
			.build(),
	);

	if (!transaction && !(await canEditShared("Transaction", transactionId, userId)))
		throw new HttpException("Transação não encontrada", 404);
};

export const isPointsAccount = async (accountId?: null | string) => {
	if (!accountId) return false;
	const rewardsAccount = await queryFirst(
		db.sql.public.RewardsAccount.select("kind")
			.where((fields, functions) => functions.eq(fields.financialAccountId, accountId))
			.limit(1)
			.build(),
	);
	return rewardsAccount?.kind === "POINTS";
};

export interface CreateOwnerHint {
	/** Explicit owner for new root entities (accounts, loans, budgets…); omitted means the actor. */
	ownerId?: null | string;
	/** Existing financial accounts the new record points at; the owner follows them. */
	accountIds?: readonly (null | string | undefined)[];
	creditCardId?: null | string;
	recurrenceId?: null | string;
}

/**
 * Owner a new record is created for. A write on someone else's data needs an accepted share whose
 * EDIT rule covers the new row; the database trigger (`zaimu_shared_write_allowed`) enforces the
 * rule on insert, so this only resolves who the owner is and rejects mixed ownership early.
 */
export const resolveCreateOwner = async (actorId: string, hint: CreateOwnerHint = {}) => {
	const owners = new Set<string>();
	for (const accountId of hint.accountIds ?? [])
		if (accountId)
			owners.add((await requireVisibleOwner("FinancialAccount", accountId, actorId)).ownerId);
	if (hint.creditCardId)
		owners.add((await requireVisibleOwner("CreditCard", hint.creditCardId, actorId)).ownerId);
	if (hint.recurrenceId)
		owners.add((await requireVisibleOwner("Recurrence", hint.recurrenceId, actorId)).ownerId);
	if (hint.ownerId && hint.ownerId !== actorId) {
		const shared = await queryRaw(
			`SELECT 1 FROM "DataShare" WHERE "ownerId"=$1 AND "recipientId"=$2 AND "status"='ACCEPTED'`,
			[hint.ownerId, actorId],
		);
		if (!shared.length) throw new HttpException("Compartilhamento não encontrado", 404);
	}
	if (hint.ownerId) owners.add(hint.ownerId);
	if (owners.size > 1)
		throw new HttpException(
			"Não é possível combinar itens de pessoas diferentes na mesma operação.",
			400,
		);
	return [...owners][0] ?? actorId;
};
