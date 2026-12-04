import { shareRecipientIds } from "~/modules/sharing/application/data-shares";
import { namespacesForEvent } from "~/shared/application/cache-invalidation";
import type { EventEnvelope } from "~/shared/application/events";
import { queryRaw } from "~/shared/infra/sql";
import type { CacheNamespace } from "./DistributedCache";
import { withWorkerCacheFence, withWorkerCacheWrite } from "./worker-cache-write";

interface Dependencies {
	fence: (
		userIds: string[],
		namespaces: CacheNamespace[],
		operation: () => Promise<unknown>,
	) => Promise<unknown>;
	nonCardOwners: () => Promise<string[]>;
	ownersOfAccount: (accountId: string | undefined) => Promise<string[]>;
	recipients: (ownerIds: string[]) => Promise<string[]>;
	write: (
		userIds: string[],
		namespaces: CacheNamespace[],
		operation: () => Promise<unknown>,
	) => Promise<unknown>;
}

const defaults: Dependencies = {
	fence: (userIds, namespaces, operation) => withWorkerCacheFence(userIds, namespaces, operation),
	nonCardOwners: async () =>
		(
			await queryRaw<{ userId: string }>(
				`SELECT DISTINCT "userId" FROM "FinancialAccount" WHERE "type" <> 'CREDIT_CARD'`,
			)
		).map(row => row.userId),
	ownersOfAccount: async accountId =>
		(
			await queryRaw<{ userId: string }>('SELECT "userId" FROM "FinancialAccount" WHERE "id"=$1', [
				accountId,
			])
		).map(row => row.userId),
	recipients: shareRecipientIds,
	write: (userIds, namespaces, operation) => withWorkerCacheWrite(userIds, namespaces, operation),
};

/** Owners plus the recipients who read their data through accepted shares (their cache is keyed by their own id). */
export const withShareRecipients = async (
	ownerIds: string[],
	recipients: Dependencies["recipients"] = shareRecipientIds,
) => [...new Set([...ownerIds, ...(await recipients(ownerIds))])];

/**
 * Account yield recalculation: the invalidation runs when the job finishes, after its transaction
 * committed (not when it was enqueued), for the owner and for everyone who sees the account through a share.
 */
export async function runAccountYieldRecalculation(
	event: EventEnvelope,
	operation: () => Promise<unknown>,
	dependencies: Partial<Dependencies> = {},
) {
	const deps = { ...defaults, ...dependencies };
	const accountId = (event.payload as { financialAccountId?: string }).financialAccountId;
	const owners = await deps.ownersOfAccount(accountId);
	await deps.write(
		await withShareRecipients(owners, deps.recipients),
		namespacesForEvent({ ...event, aggregateType: "financialAccount" }),
		operation,
	);
}

/** Global reference rates change every account owner's yields, and their share recipients' views. */
export async function runReferenceRateWrite(
	event: EventEnvelope,
	operation: () => Promise<unknown>,
	dependencies: Partial<Dependencies> = {},
) {
	const deps = { ...defaults, ...dependencies };
	const owners = await deps.nonCardOwners();
	await deps.fence(
		await withShareRecipients(owners, deps.recipients),
		[...new Set(namespacesForEvent({ ...event, aggregateType: "referenceRate" }))],
		operation,
	);
}
