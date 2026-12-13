import { createEventEnvelope, type EventEnvelope } from "~/shared/application/events";
import { PostgresOutbox } from "~/shared/infra/outbox";
import { queryRaw, withRawTransaction } from "~/shared/infra/sql";
import type { BankSyncProvider } from "../domain/provider";
import { FIXED_INCOME_ACCOUNT_PREFIX, type WebhookSignal } from "../domain/remote";
import { findProvider } from "../infra/providers";
import { applyRemoteConnection } from "./configuration";
import { publishConnectionChange } from "./run-events";
import { enqueueScopedRun } from "./sync";

interface Owner {
	connectionId: string;
	userId: string;
	externalId: string;
	byConnection: boolean;
}
/** Webhook ids are hints: the owner comes from our own tables, never from the payload. */
export async function resolveOwner(provider: string, resourceId: string): Promise<Owner | null> {
	const [row] = await queryRaw<{ id: string; userId: string; externalId: string }>(
		`SELECT "id", "userId", "externalId" FROM "BankSyncConnection" WHERE "provider"=$1 AND ("externalId"=$2 OR "remoteAccounts"::jsonb @> $3::jsonb) ORDER BY ("externalId"=$2) DESC LIMIT 1`,
		[provider, resourceId, JSON.stringify([{ id: resourceId }])],
	);
	return row
		? {
				byConnection: row.externalId === resourceId,
				connectionId: row.id,
				externalId: row.externalId,
				userId: row.userId,
			}
		: null;
}
/** Verifies nothing beyond routing: the caller already checked the path secret. Unknown ids are dropped. */
export async function acceptWebhook(provider: BankSyncProvider, body: unknown) {
	const signal = provider.parseWebhook(body);
	if (!signal) return false;
	const owner = await resolveOwner(signal.provider, signal.resourceId);
	if (!owner) return false;
	await withRawTransaction(async () => {
		await new PostgresOutbox().append(
			createEventEnvelope({
				aggregateId: owner.connectionId,
				aggregateType: "bankSync",
				correlationId: crypto.randomUUID(),
				eventType: "command.bank-sync-signal",
				payload: { signal, userId: owner.userId },
				userIds: [owner.userId],
			}),
		);
	});
	return true;
}
const isTransactions = (kind: WebhookSignal["kind"]) => kind.endsWith(".transactions");

/** Idempotent: webhooks may be duplicated, delayed or reordered. */
export async function handleBankSyncSignal(event: EventEnvelope) {
	const { signal } = event.payload as { signal: WebhookSignal; userId: string };
	const provider = findProvider(signal.provider);
	if (!provider?.available()) return;
	const owner = await resolveOwner(signal.provider, signal.resourceId);
	if (!owner) return;
	if (!isTransactions(signal.kind) && signal.kind !== "bills") {
		const remote = await provider.connection(owner.externalId);
		await applyRemoteConnection(owner.userId, owner.connectionId, remote);
		// Committed: an open bank sync screen refetches the connection (e.g. authorization finished at the bank).
		await publishConnectionChange(owner.userId, owner.connectionId, remote.status);
		if (signal.kind === "bank_fixed_incomes" || signal.kind === "credit_fixed_incomes") {
			const positions = await queryRaw<{ remoteAccountId: string }>(
				`SELECT b."remoteAccountId" FROM "BankSyncBinding" b WHERE b."connectionId"=$1 AND NOT b."paused" AND b."remoteAccountId" LIKE $2`,
				[owner.connectionId, `${FIXED_INCOME_ACCOUNT_PREFIX}%`],
			);
			for (const position of positions)
				await enqueueScopedRun(owner.userId, { remoteAccountId: position.remoteAccountId });
		}
		return;
	}
	const card = signal.kind !== "accounts.transactions";
	const bindings = await queryRaw<{ remoteAccountId: string }>(
		`SELECT b."remoteAccountId" FROM "BankSyncBinding" b WHERE b."connectionId"=$1 AND NOT b."paused" AND (b."creditCardId" IS NOT NULL)=$2 ${owner.byConnection ? "" : 'AND b."remoteAccountId"=$3'}`,
		owner.byConnection ? [owner.connectionId, card] : [owner.connectionId, card, signal.resourceId],
	);
	for (const binding of bindings)
		await enqueueScopedRun(owner.userId, {
			remoteAccountId: binding.remoteAccountId,
			window: isTransactions(signal.kind) ? signal.window : null,
		});
}
