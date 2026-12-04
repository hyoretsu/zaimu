import { shareAffectedUserIds } from "~/modules/sharing/application/data-shares";
import { syncCacheNamespaces } from "~/shared/application/cache-invalidation";
import { createEventEnvelope } from "~/shared/application/events";
import type { OutboxPort } from "~/shared/application/ports";
import { PostgresOutbox } from "../outbox/PostgresOutbox";
import type { CacheNamespace, DistributedCache } from "./DistributedCache";
import { distributedCache } from "./runtime";

/** Outbox event that retires every cached entry (`cache:epoch`); consumed by `CacheInvalidationConsumer`. */
export const GLOBAL_INVALIDATION = { aggregateType: "cache", eventType: "invalidate-all" } as const;

export const isGlobalInvalidationEvent = (event: { aggregateType: string; eventType: string }) =>
	event.aggregateType === GLOBAL_INVALIDATION.aggregateType &&
	event.eventType === GLOBAL_INVALIDATION.eventType;

/**
 * Durable global invalidation for writes whose affected users cannot be enumerated (global catalogs,
 * exchange snapshots). It joins the surrounding database transaction, so it is published only once the
 * data is committed, and it survives a crash of the process that wrote it.
 */
export async function appendGlobalCacheInvalidation(
	reason: string,
	outbox: Pick<OutboxPort, "append"> = new PostgresOutbox(),
) {
	await outbox.append(
		createEventEnvelope({
			aggregateId: "all",
			aggregateType: GLOBAL_INVALIDATION.aggregateType,
			correlationId: crypto.randomUUID(),
			eventType: GLOBAL_INVALIDATION.eventType,
			payload: { reason },
			userIds: [],
		}),
	);
}

/** Immediate global invalidation. Call it only after the write is committed. */
export async function invalidateAllCaches(cache: Pick<DistributedCache, "invalidateAll"> = distributedCache) {
	await cache.invalidateAll();
}

/**
 * Invalidation for code that writes outside the HTTP plugin and the worker commands (repair scripts,
 * raw SQL). Run it after the write is committed: it fences, then advances the generation of each
 * namespace for every user, plus the users who see their data through accepted shares.
 */
export async function invalidateUserCaches(
	userIds: readonly string[],
	options: {
		cache?: Pick<DistributedCache, "beginWrite" | "finishWrite">;
		includeShared?: boolean;
		namespaces?: readonly CacheNamespace[];
		sharedUsers?: (userId: string) => Promise<string[]>;
	} = {},
) {
	const cache = options.cache ?? distributedCache;
	const namespaces = options.namespaces ?? syncCacheNamespaces;
	const resolveShared = options.sharedUsers ?? shareAffectedUserIds;
	const owners = new Set(userIds);
	if (options.includeShared ?? true)
		for (const userId of userIds) for (const shared of await resolveShared(userId)) owners.add(shared);
	const users = [...owners];
	if (users.length === 0) return users;
	const token = await cache.beginWrite(users, namespaces);
	await cache.finishWrite(users, namespaces, token);
	return users;
}
