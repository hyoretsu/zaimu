import { assertFiatHolding } from "~/modules/accounts/application/account-assets";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { ensureAccountCoverage } from "~/modules/yield-calendar/ensure-coverage";
import { createEventEnvelope, type EventEnvelope } from "~/shared/application/events";
import { HttpException } from "~/shared/errors";
import type { CacheNamespace } from "~/shared/infra/cache";
import { withShareRecipients } from "~/shared/infra/cache/worker-cache-commands";
import { withWorkerCacheWrite } from "~/shared/infra/cache/worker-cache-write";
import { PostgresOutbox } from "~/shared/infra/outbox";
import { executeRaw, queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { incrementalWindow } from "../domain/incremental-window";
import { withInstallmentTotals } from "../domain/installment-totals";
import { normalizeTransaction } from "../domain/normalize";
import { previousDay } from "../domain/previous-day";
import type { BankSyncProvider } from "../domain/provider";
import type { RemoteAccount, RemoteBill, TransactionWindow } from "../domain/remote";
import { bankSyncAvailable, findProvider } from "../infra/providers";
import type { Binding } from "./candidates";
import { loadCardCalendar, withCardCalendar } from "./card-calendar";
import { fillAccountIdentity, fillCardIdentity } from "./card-identity";
import { applyClosedBillTotals } from "./closed-bill-totals";
import { applyRemoteConnection, lockConfiguration, userCountry } from "./configuration";
import { processRecord } from "./process-record";
import { indexTwins, type RecordContext } from "./record-context";
import { reallocateUnbilledDrafts } from "./review-snapshot";
import { RunEvents } from "./run-events";
import type { SyncError } from "./run-status";
import { YieldRecalculations } from "./yield-recalculations";

class LockLost extends Error {
	constructor() {
		super("Busca perdeu bloqueio");
	}
}

/** Narrows a run to one remote account; its window is a hint, widened back to the binding's checkpoint. */
export interface RunScope {
	remoteAccountId: string;
	window?: TransactionWindow | null;
}
export const SYNC_NAMESPACES: CacheNamespace[] = [
	"transactions:list",
	"transactions:detail",
	"imports:pending",
	"imports:detail",
	"accounts:list",
	"accounts:detail",
	"accounts:yields",
	"dashboard",
	"credit-cards:overview",
	"credit-cards:statements",
	"debts:events",
	"debts:overview",
];
const lease = "now()+interval '2 minutes'";
export async function startSync(userId: string, force = false, full = false) {
	if (!bankSyncAvailable()) return { runId: null };
	return withRawTransaction(async () => {
		await lockConfiguration(userId);
		const [config] = await queryRaw<{ eligible: boolean }>(
			`SELECT ("lastQueriedAt" IS NULL OR "lastQueriedAt" < now()-interval '15 minutes') AS "eligible" FROM "BankSyncConfig" WHERE "userId"=$1`,
			[userId],
		);
		const [active] = await queryRaw<{ id: string }>(
			`SELECT "id" FROM "BankSyncRun" WHERE "userId"=$1 AND "scope" IS NULL AND "status" IN ('QUEUED','RUNNING')`,
			[userId],
		);
		if (active) {
			// A full request upgrades a run that has not started yet; a running one keeps its mode.
			if (full)
				await executeRaw(
					'UPDATE "BankSyncRun" SET "full"=true WHERE "id"=$1 AND "status"=\'QUEUED\'',
					[active.id],
				);
			return { runId: active.id };
		}
		if (!force && !config?.eligible) return { runId: null };
		const [binding] = await queryRaw<{ id: string }>(
			`SELECT b."id" FROM "BankSyncBinding" b JOIN "BankSyncConnection" c ON c."id"=b."connectionId" WHERE c."userId"=$1 AND NOT b."paused" LIMIT 1`,
			[userId],
		);
		if (!binding) return { runId: null };
		const runId = crypto.randomUUID();
		await executeRaw(
			`INSERT INTO "BankSyncRun" ("id", "userId", "status", "full") VALUES ($1,$2,'QUEUED',$3)`,
			[runId, userId, full],
		);
		await executeRaw('UPDATE "BankSyncConfig" SET "lastQueriedAt"=now() WHERE "userId"=$1', [userId]);
		await new PostgresOutbox().append(
			createEventEnvelope({
				aggregateId: runId,
				aggregateType: "bankSync",
				correlationId: runId,
				eventType: "command.bank-sync-sync",
				payload: { runId, userId },
				userIds: [userId],
			}),
		);
		return { runId };
	});
}
export { syncStatus } from "./run-status";
/** Queues a run limited to one remote account, deduplicated against an identical queued run. */
export async function enqueueScopedRun(userId: string, scope: RunScope) {
	return withRawTransaction(async () => {
		await lockConfiguration(userId);
		const serialized = JSON.stringify({
			remoteAccountId: scope.remoteAccountId,
			window: scope.window ?? null,
		});
		const [duplicate] = await queryRaw<{ id: string }>(
			`SELECT "id" FROM "BankSyncRun" WHERE "userId"=$1 AND "status"='QUEUED' AND "scope"::jsonb=$2::jsonb`,
			[userId, serialized],
		);
		if (duplicate) return duplicate.id;
		const runId = crypto.randomUUID();
		await executeRaw(
			`INSERT INTO "BankSyncRun" ("id", "userId", "status", "scope") VALUES ($1,$2,'QUEUED',$3::jsonb)`,
			[runId, userId, serialized],
		);
		await new PostgresOutbox().append(
			createEventEnvelope({
				aggregateId: runId,
				aggregateType: "bankSync",
				correlationId: runId,
				eventType: "command.bank-sync-sync",
				payload: { runId, userId },
				userIds: [userId],
			}),
		);
		return runId;
	});
}
const failureMessage = (error: unknown, fallback: string) =>
	error instanceof HttpException ? error.message : fallback;

/**
 * Records the bank's balance as a checkpoint at the end of the previous day: the provider only reports the current
 * balance, so the movements already imported for the reading day are taken out of it.
 */
async function syncPosition(input: {
	userId: string;
	runId: string;
	token: string;
	provider: BankSyncProvider;
	accountId: string;
	remoteAccountId: string;
	currency: string;
	namespaces: CacheNamespace[];
	events: RunEvents;
}) {
	const { userId, accountId } = input;
	const position = await input.provider.positionBalance({ id: input.remoteAccountId });
	if (!position || position.currencyCode !== input.currency) return;
	const affected = await withShareRecipients([userId]);
	const changed = await withWorkerCacheWrite(affected, input.namespaces, async () => {
		const [current] = await queryRaw<{ id: string }>(
			`SELECT "id" FROM "BankSyncRun" WHERE "id"=$1 AND "workerToken"=$2 AND "status"='RUNNING' AND "lockedUntil">now() FOR UPDATE`,
			[input.runId, input.token],
		);
		if (!current) throw new LockLost();
		// The checkpoint sits on the last day with a movement before the reading day (the day before when there is none).
		const [last] = await queryRaw<{ date: string | null }>(
			`SELECT max("date")::text AS "date" FROM "Transaction" WHERE "userId"=$1 AND "date"<$3::date AND ("originFinancialAccountId"=$2 OR "destinationFinancialAccountId"=$2)`,
			[userId, accountId, position.date],
		);
		const date = last?.date ?? previousDay(position.date);
		const [today] = await queryRaw<{ net: string }>(
			`SELECT COALESCE(SUM(CASE WHEN "destinationFinancialAccountId"=$2 AND COALESCE("destinationCurrency","bookingCurrency")=$3 THEN COALESCE("destinationAmount","amount") ELSE 0 END)
			 - SUM(CASE WHEN "originFinancialAccountId"=$2 AND "bookingCurrency"=$3 THEN "amount" ELSE 0 END),0)::text AS "net"
			 FROM "Transaction" WHERE "userId"=$1 AND "date">$4::date AND ("originFinancialAccountId"=$2 OR "destinationFinancialAccountId"=$2)`,
			[userId, accountId, position.currencyCode, date],
		);
		const balance = (Number(position.amount) - Number(today?.net ?? 0)).toFixed(2);
		const params = [userId, accountId, position.currencyCode, balance, date];
		const [previous] = await queryRaw<{ same: boolean }>(
			`SELECT "balance"=$4::numeric AS "same" FROM "BalanceAdjustment" WHERE "userId"=$1 AND "financialAccountId"=$2 AND "assetCode"=$3 AND "networkId" IS NULL AND "date"=$5::date`,
			params,
		);
		const updated = await queryRaw<{ id: string }>(
			`UPDATE "BalanceAdjustment" SET "balance"=$4::numeric, "updatedAt"=now() WHERE "userId"=$1 AND "financialAccountId"=$2 AND "assetCode"=$3 AND "networkId" IS NULL AND "date"=$5::date RETURNING "id"`,
			params,
		);
		if (!updated.length)
			await executeRaw(
				`INSERT INTO "BalanceAdjustment" ("id","userId","financialAccountId","assetCode","balance","date","createdAt","updatedAt") VALUES ($6,$1,$2,$3,$4::numeric,$5::date,now(),now())`,
				[...params, crypto.randomUUID()],
			);
		await enqueueAccountYieldRecalculation(
			accountId,
			new Date(`${date}T12:00:00Z`),
			`bank-sync-position:${input.runId}`,
		);
		return !previous?.same;
	});
	if (changed) input.events.touch("ledger", affected);
}

async function processBinding(input: {
	userId: string;
	runId: string;
	token: string;
	provider: BankSyncProvider;
	binding: Binding;
	account: RemoteAccount;
	connectionId: string;
	full: boolean;
	scopeWindow: TransactionWindow | null;
	renew: () => Promise<void>;
	errors: SyncError[];
	yields: YieldRecalculations;
	events: RunEvents;
}) {
	const { userId, runId, token, provider, binding, account, renew, events } = input;
	// Taken before the first request: anything the provider changes later is read by the next run.
	const readStartedAt = new Date();
	const errorsBefore = input.errors.length;
	const window = incrementalWindow(binding.syncedThrough, input.full, input.scopeWindow);
	const [local] = await queryRaw<{ currency: string | null; countryCode: string | null }>(
		`SELECT c."currency",a."countryCode" FROM "FinancialAccount" a LEFT JOIN "CreditCard" c ON c."financialAccountId"=a."id" WHERE a."userId"=$1 AND (a."id"=$2 OR c."id"=$3)`,
		[userId, binding.financialAccountId, binding.creditCardId],
	);
	if (local) {
		const currency = binding.creditCardId
			? local.currency
			: (await assertFiatHolding(binding.financialAccountId!, account.currencyCode ?? "BRL", userId))
					.assetCode;
		if (!currency) throw new Error("Moeda do destino indisponível");
		await ensureAccountCoverage(currency, local.countryCode);
	}
	const namespaces: CacheNamespace[] = [...SYNC_NAMESPACES];
	const creditCardId = binding.creditCardId;
	if (local && creditCardId && (account.cardNetwork || account.lastFourDigits)) {
		const affected = await withShareRecipients([userId]);
		const filled = await withWorkerCacheWrite(
			affected,
			["credit-cards:overview", "accounts:list", "accounts:detail"],
			() => fillCardIdentity(creditCardId, account),
		);
		if (filled) events.touch("card", affected);
	}
	const financialAccountId = binding.financialAccountId;
	if (local && financialAccountId && (account.branchCode || account.accountNumber)) {
		const affected = await withShareRecipients([userId]);
		const filled = await withWorkerCacheWrite(affected, ["accounts:list", "accounts:detail"], () =>
			fillAccountIdentity(financialAccountId, account),
		);
		if (filled) events.touch("ledger", affected);
	}
	// Fixed-income movements are only previewed; the sync neither imports them nor adjusts the balance.
	if (account.kind === "INVESTMENT") return;
	let bills: RemoteBill[] = [];
	if (binding.creditCardId) {
		try {
			await renew();
			bills = await provider.bills({ id: binding.remoteAccountId });
		} catch (error) {
			input.errors.push({
				connectionId: input.connectionId,
				message: failureMessage(error, "Não foi possível consultar faturas"),
				remoteAccountId: binding.remoteAccountId,
			});
		}
	}
	// Entries bound during this run: identical records of the bank (same value, a minute apart) stay distinct.
	const claimed = new Set<string>();
	const country = await userCountry(userId);
	if (binding.creditCardId) namespaces.push(`credit-cards:${binding.creditCardId}:statements`);
	const cardCalendar = binding.creditCardId ? await loadCardCalendar(binding.creditCardId) : null;
	const card = { id: binding.remoteAccountId };
	const entries = binding.creditCardId ? "card" : "ledger";
	// Every card purchase belongs to a bill: read the bank's bills one by one, then only what no bill holds yet.
	async function* feed() {
		const kind = binding.creditCardId ? "CREDIT" : account.kind;
		if (!binding.creditCardId || bills.length === 0) {
			yield* provider.transactions({ id: binding.remoteAccountId, kind }, window);
			return;
		}
		const billIds = new Set(bills.map(bill => bill.id));
		for (const bill of bills) yield* provider.billTransactions(card, bill, window);
		for await (const page of provider.transactions({ id: binding.remoteAccountId, kind }, window)) {
			const unbilled = page.filter(
				transaction => !transaction.billId || !billIds.has(transaction.billId),
			);
			if (unbilled.length) yield unbilled;
		}
	}
	// A closed bill is final at the bank: its total is the statement total, even for purchases still in review. It does not depend on the purchases, so it is recorded before them: a failure while importing them cannot leave the statement without it.
	if (binding.creditCardId && bills.length) {
		const cardId = binding.creditCardId;
		try {
			const affected = await withShareRecipients([userId]);
			if (
				await withWorkerCacheWrite(affected, namespaces, () =>
					applyClosedBillTotals(userId, cardId, bills),
				)
			)
				events.touch("card", affected);
		} catch (error) {
			if (error instanceof LockLost) throw error;
			input.errors.push({
				connectionId: input.connectionId,
				message: failureMessage(error, "Não foi possível gravar o total das faturas"),
				remoteAccountId: binding.remoteAccountId,
			});
		}
	}
	// The bank omits an installment purchase's total but lists all its installments: read the card's whole feed first.
	for await (const page of binding.creditCardId ? withInstallmentTotals(feed(), renew) : feed()) {
		await renew();
		for (const transaction of page)
			if (transaction.accountId !== binding.remoteAccountId)
				throw new Error("Transação de conta incompatível");
		const remotes = page.map(transaction =>
			withCardCalendar(
				normalizeTransaction(transaction, Boolean(binding.creditCardId), bills, country),
				cardCalendar,
			),
		);
		const twinsOf = indexTwins(remotes);
		for (const remote of remotes) {
			const touches = new Set<"entries" | "reviews">();
			const context: RecordContext = {
				claimed,
				touch: kind => touches.add(kind),
				twins: twinsOf(remote),
			};
			const debtUsers = await queryRaw<{ userId: string }>(
				`SELECT CASE WHEN "requesterId"=$1 THEN "recipientId" ELSE "requesterId" END AS "userId" FROM "DebtConnection" WHERE "status" IN ('PENDING','ACCEPTED') AND ("requesterId"=$1 OR "recipientId"=$1)`,
				[userId],
			);
			const affected = await withShareRecipients([userId, ...debtUsers.map(u => u.userId)]);
			const outcome = await withWorkerCacheWrite(affected, namespaces, async () => {
				await queryRaw('SELECT "userId" FROM "BankSyncConfig" WHERE "userId"=$1 FOR UPDATE', [
					userId,
				]);
				const [current] = await queryRaw<{ id: string }>(
					`SELECT "id" FROM "BankSyncRun" WHERE "id"=$1 AND "workerToken"=$2 AND "status"='RUNNING' AND "lockedUntil">now() FOR UPDATE`,
					[runId, token],
				);
				if (!current) throw new LockLost();
				const [currentBinding] = await queryRaw<Binding>(
					`SELECT b.* FROM "BankSyncBinding" b JOIN "BankSyncConnection" c ON c."id"=b."connectionId" WHERE b."id"=$1 AND c."userId"=$2 AND NOT b."paused"`,
					[binding.id, userId],
				);
				if (
					!currentBinding ||
					currentBinding.financialAccountId !== binding.financialAccountId ||
					currentBinding.creditCardId !== binding.creditCardId
				)
					return null;
				const result = await processRecord(userId, binding, remote, input.yields, context);
				await executeRaw(
					`UPDATE "BankSyncRun" SET "processed"="processed"+1, "imported"="imported"+$2, "linked"="linked"+$3, "pending"="pending"+$4, "lockedUntil"=${lease} WHERE "id"=$1 AND "workerToken"=$5`,
					[
						runId,
						result === "imported" ? 1 : 0,
						result === "linked" ? 1 : 0,
						result === "pending" ? 1 : 0,
						token,
					],
				);
				return result;
			});
			if (outcome === "imported" || outcome === "linked") touches.add("entries");
			else if (outcome === "pending") touches.add("reviews");
			if (touches.has("entries")) events.touch(entries, affected);
			if (touches.has("reviews")) events.touch("reviews", affected);
			await events.progress();
		}
	}
	// Drafts the bank had no bill for yet follow the card's own calendar, even when this read did not return them.
	if (binding.creditCardId && cardCalendar) {
		const cardId = binding.creditCardId;
		const affected = await withShareRecipients([userId]);
		if (
			await withWorkerCacheWrite(affected, namespaces, () =>
				reallocateUnbilledDrafts(cardId, cardCalendar),
			)
		)
			events.touch("reviews", affected);
	}
	// After the history: the checkpoint is the provider's balance, so partial history still ends right.
	if (!binding.creditCardId && binding.financialAccountId && local) {
		await renew();
		try {
			await syncPosition({
				accountId: binding.financialAccountId,
				currency: (
					await assertFiatHolding(binding.financialAccountId, account.currencyCode ?? "BRL", userId)
				).assetCode,
				events,
				namespaces,
				provider,
				remoteAccountId: binding.remoteAccountId,
				runId,
				token,
				userId,
			});
		} catch (error) {
			input.errors.push({
				connectionId: input.connectionId,
				message: failureMessage(error, "Não foi possível consultar o saldo"),
				remoteAccountId: binding.remoteAccountId,
			});
		}
	}
	// A read with failures proves nothing about the history; a webhook read is open-ended and counts.
	if (input.errors.length > errorsBefore) return;
	await executeRaw(
		`UPDATE "BankSyncBinding" SET "syncedThrough"=$2 WHERE "id"=$1 AND "financialAccountId" IS NOT DISTINCT FROM $3 AND "creditCardId" IS NOT DISTINCT FROM $4`,
		[binding.id, readStartedAt, binding.financialAccountId, binding.creditCardId],
	);
}

async function processConnection(
	userId: string,
	runId: string,
	token: string,
	connection: { id: string; provider: string; externalId: string; remoteAccounts: RemoteAccount[] },
	scope: RunScope | null,
	full: boolean,
	errors: SyncError[],
	yields: YieldRecalculations,
	events: RunEvents,
	seen: Set<string>,
) {
	const provider = findProvider(connection.provider);
	if (!provider?.available())
		throw new HttpException("Sincronização bancária indisponível neste servidor", 503);
	const renew = async () => {
		const result = await queryRaw<{ id: string }>(
			`UPDATE "BankSyncRun" SET "lockedUntil"=${lease} WHERE "id"=$1 AND "workerToken"=$2 AND "status"='RUNNING' RETURNING "id"`,
			[runId, token],
		);
		if (!result.length) throw new LockLost();
	};
	await renew();
	let accounts = connection.remoteAccounts;
	// Signal runs trust the stored account list; the signal itself has already refreshed it when needed.
	if (!scope) {
		const remote = await provider.connection(connection.externalId);
		await applyRemoteConnection(userId, connection.id, remote);
		if (remote.status !== "AUTHORISED")
			throw new HttpException("Autorização do banco inválida ou expirada. Reconecte o banco.", 409);
		accounts = remote.accounts;
	}
	const bindings = await queryRaw<Binding>(
		`SELECT * FROM "BankSyncBinding" WHERE "connectionId"=$1 AND NOT "paused" ${scope ? 'AND "remoteAccountId"=$2' : ""}`,
		scope ? [connection.id, scope.remoteAccountId] : [connection.id],
	);
	for (const binding of bindings) {
		if (seen.has(binding.id)) continue;
		seen.add(binding.id);
		try {
			const account = accounts.find(a => a.id === binding.remoteAccountId);
			if (
				!account ||
				(binding.creditCardId
					? account.kind !== "CREDIT"
					: account.kind !== "BANK" && account.kind !== "INVESTMENT")
			)
				throw new Error("Conta remota indisponível");
			await processBinding({
				account,
				binding,
				connectionId: connection.id,
				errors,
				events,
				full,
				provider,
				renew,
				runId,
				scopeWindow: scope?.window ?? null,
				token,
				userId,
				yields,
			});
		} catch (error) {
			if (error instanceof LockLost) throw error;
			// One account failing must not hide or skip its siblings: the failure belongs to that account.
			errors.push({
				connectionId: connection.id,
				message: failureMessage(error, "Falha ao processar conta. Tente buscar novamente."),
				remoteAccountId: binding.remoteAccountId,
			});
		}
	}
}
export async function handleBankSyncSync(event: EventEnvelope) {
	const { runId, userId } = event.payload as { runId: string; userId: string };
	const token = crypto.randomUUID();
	// One active run per user: a signal run waits (via broker retry) instead of racing a running one.
	const [claimed] = await queryRaw<{ id: string; scope: RunScope | null; full: boolean }>(
		`UPDATE "BankSyncRun" r SET "status"='RUNNING', "workerToken"=$3, "lockedUntil"=${lease} WHERE r."id"=$1 AND r."userId"=$2 AND (r."status"='QUEUED' OR (r."status"='RUNNING' AND (r."lockedUntil" IS NULL OR r."lockedUntil"<now())))
   AND NOT EXISTS (SELECT 1 FROM "BankSyncRun" o WHERE o."userId"=$2 AND o."id"<>$1 AND o."status"='RUNNING' AND o."lockedUntil">now()) RETURNING r."id", r."scope", r."full"`,
		[runId, userId, token],
	);
	if (!claimed) {
		const [active] = await queryRaw<{ status: string }>(
			'SELECT "status" FROM "BankSyncRun" WHERE "id"=$1 AND "userId"=$2',
			[runId, userId],
		);
		if (active?.status === "RUNNING" || active?.status === "QUEUED")
			throw new Error("Busca já em execução");
		return;
	}
	const scope = claimed.scope;
	const full = claimed.full;
	const events = new RunEvents(userId, runId, Boolean(scope));
	await events.progress(true);
	const errors: SyncError[] = [];
	const yields = new YieldRecalculations();
	const yieldCause = `bank-sync:${runId}`;
	try {
		interface ConnectionRow extends Record<string, unknown> {
			id: string;
			provider: string;
			externalId: string;
			remoteAccounts: RemoteAccount[];
		}
		const seen = new Set<string>();
		// Bindings saved while the run is going are picked up by another pass instead of waiting for the next search.
		for (;;) {
			const connections = await queryRaw<ConnectionRow>(
				scope
					? `SELECT DISTINCT ON (c."id") c."id", c."provider", c."externalId", c."remoteAccounts" FROM "BankSyncConnection" c JOIN "BankSyncBinding" b ON b."connectionId"=c."id" WHERE c."userId"=$1 AND b."remoteAccountId"=$2 AND c."status"='AUTHORISED'`
					: `SELECT c."id", c."provider", c."externalId", c."remoteAccounts" FROM "BankSyncConnection" c WHERE c."userId"=$1 AND ($2::boolean OR EXISTS (SELECT 1 FROM "BankSyncBinding" b WHERE b."connectionId"=c."id" AND NOT b."paused" AND b."id"::text <> ALL($3::text[])))`,
				scope ? [userId, scope.remoteAccountId] : [userId, seen.size === 0, [...seen]],
			);
			if (!connections.length) break;
			const before = seen.size;
			for (const connection of connections) {
				try {
					await processConnection(
						userId,
						runId,
						token,
						connection,
						scope,
						full,
						errors,
						yields,
						events,
						seen,
					);
				} catch (error) {
					errors.push({
						connectionId: connection.id,
						message: failureMessage(error, "Falha ao processar conexão. Tente buscar novamente."),
					});
				}
			}
			if (scope || seen.size === before) break;
		}
		await yields.flush(yieldCause);
		await executeRaw(
			`UPDATE "BankSyncRun" SET "status"=$3, "errors"=$4::jsonb, "finishedAt"=now(), "lockedUntil"=NULL WHERE "id"=$1 AND "workerToken"=$2`,
			[runId, token, errors.length ? "PARTIAL" : "COMPLETED", JSON.stringify(errors)],
		);
	} catch (error) {
		// Records already committed still need their yields replayed.
		await yields.flush(yieldCause).catch(() => undefined);
		await executeRaw(
			`UPDATE "BankSyncRun" SET "status"='FAILED', "finishedAt"=now(), "lockedUntil"=NULL, "errors"=$3::jsonb WHERE "id"=$1 AND "workerToken"=$2`,
			[
				runId,
				token,
				JSON.stringify([
					{
						connectionId: "",
						message: failureMessage(error, "Busca interrompida. Tente novamente."),
					},
				]),
			],
		);
	}
	await events.finished();
}

// Re-enqueue leases abandoned by a terminated worker or lost broker delivery.
export async function recoverBankSyncRuns() {
	if (!bankSyncAvailable()) return;
	await withRawTransaction(async () => {
		const runs = await queryRaw<{ id: string; userId: string }>(
			`SELECT "id", "userId" FROM "BankSyncRun" WHERE "status" IN ('RUNNING','QUEUED') AND COALESCE("lockedUntil", "startedAt"+interval '5 minutes')<now() FOR UPDATE SKIP LOCKED`,
		);
		for (const run of runs) {
			await executeRaw(
				`UPDATE "BankSyncRun" SET "status"='QUEUED', "workerToken"=NULL, "lockedUntil"=now()+interval '5 minutes' WHERE "id"=$1`,
				[run.id],
			);
			await new PostgresOutbox().append(
				createEventEnvelope({
					aggregateId: run.id,
					aggregateType: "bankSync",
					correlationId: run.id,
					eventType: "command.bank-sync-sync",
					payload: { runId: run.id, userId: run.userId },
					userIds: [run.userId],
				}),
			);
		}
	});
}
