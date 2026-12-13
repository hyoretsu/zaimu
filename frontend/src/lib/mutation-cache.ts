import type { MutationMeta, Query, QueryClient } from "@tanstack/react-query";
import { activeCurrency } from "./currency-context";
import {
	type CacheIdentity,
	type CacheOperation,
	cacheOperationDomains,
	getCurrentCacheIdentity,
	queryKeys,
} from "./query-cache";
import { type ApiTag, type auxiliaryQueryTags, cacheDomainTags } from "./query-tags";
import { refreshQueries } from "./refresh-queries";

const auxiliaryOperations = {
	accountNickname: ["account-nicknames"],
	accountTransfer: ["account-transfers", "institution-notifications"],
	adminUser: ["admin-users"],
	bankSync: ["bank-sync"],
	dataShare: ["data-shares", "institution-notifications"],
	history: ["admin-history-coverage", "admin-history-completion"],
	institution: [
		"suggestion-institutions",
		"institution-profiles",
		"institution-policies",
		"institution-profile-history",
		"institutions",
		"institution-review",
		"admin-institution-catalog",
		"admin-institution-card-profiles",
		"merge-profiles",
		"merge-history",
		"institution-notifications",
	],
	network: ["suggestion-networks", "admin-network-catalog", "network-review", "institution-notifications"],
	notification: ["institution-notifications"],
	tax: ["tax-definitions"],
} as const satisfies Record<string, readonly (keyof typeof auxiliaryQueryTags)[]>;
type MutationOperation = CacheOperation | keyof typeof auxiliaryOperations;
function isDomainOperation(operation: MutationOperation): operation is CacheOperation {
	return Object.hasOwn(cacheOperationDomains, operation);
}
export interface CacheMutationMeta extends Record<string, unknown> {
	cacheOperations?: readonly MutationOperation[];
	awaitRefetch?: boolean;
}

declare module "@tanstack/react-query" {
	interface Register {
		mutationMeta: CacheMutationMeta;
	}
}

export const mutationCacheMeta = (...cacheOperations: MutationOperation[]): MutationMeta => ({
	cacheOperations,
});

function queryCurrency(key: readonly unknown[]): string | undefined {
	const hasCurrency = key[2] === "dashboard" || (key[2] === "budgets" && key[3] === "summary");
	return hasCurrency && typeof key[4] === "string" ? key[4] : undefined;
}

/** Install once per client. Success runs after the mutation's persisted work resolves. */
export function configureMutationInvalidation(
	client: QueryClient,
	context: {
		identity: () => CacheIdentity | null;
		currency: () => string;
	} = { currency: activeCurrency, identity: getCurrentCacheIdentity },
): void {
	const cache = client.getMutationCache();
	const starts = new WeakMap<object, { identity: CacheIdentity | null; currency: string }>();
	const previous = cache.config;
	cache.config = {
		...previous,
		onMutate: async (variables, mutation, mutationContext) => {
			starts.set(mutation, { currency: context.currency(), identity: context.identity() });
			await previous.onMutate?.(variables, mutation, mutationContext);
		},
		onSuccess: async (data, variables, result, mutation, mutationContext) => {
			await previous.onSuccess?.(data, variables, result, mutation, mutationContext);
			const start = starts.get(mutation);
			if (start) await invalidateMutationCache(client, start, mutation.meta, context.identity);
		},
	};
}

export interface CacheMutationStart {
	identity: CacheIdentity | null;
	currency: string;
}

export const captureCacheMutation = (): CacheMutationStart => ({
	currency: activeCurrency(),
	identity: getCurrentCacheIdentity(),
});

/** Mutations settling within this window (e.g. the results of one /batch response) share one refetch. */
const INVALIDATION_COALESCE_MS = 50;

interface PendingInvalidation {
	operations: Set<MutationOperation>;
	promise: Promise<void>;
}

const pendingInvalidations = new WeakMap<QueryClient, Map<string, PendingInvalidation>>();

/** Shared completion policy for React mutations and persisted background actions. */
export async function invalidateMutationCache(
	client: QueryClient,
	start: CacheMutationStart,
	meta?: CacheMutationMeta,
	identity: () => CacheIdentity | null = getCurrentCacheIdentity,
): Promise<void> {
	if (!start.identity || start.identity !== identity() || !meta?.cacheOperations?.length) return;
	const byClient = pendingInvalidations.get(client) ?? new Map<string, PendingInvalidation>();
	pendingInvalidations.set(client, byClient);
	const key = JSON.stringify([start.identity, start.currency]);
	let pending = byClient.get(key);
	if (pending) for (const operation of meta.cacheOperations) pending.operations.add(operation);
	else {
		const operations = new Set<MutationOperation>(meta.cacheOperations);
		const created: PendingInvalidation = {
			operations,
			promise: new Promise<void>((resolve, reject) => {
				setTimeout(() => {
					byClient.delete(key);
					// A session change while waiting makes the refresh stale; drop it.
					if (start.identity !== identity()) return resolve();
					refreshMutationCache(client, start, [...operations]).then(resolve, reject);
				}, INVALIDATION_COALESCE_MS);
			}),
		};
		byClient.set(key, created);
		pending = created;
	}
	// Refetch failures stay observable only to callers that asked to await them.
	if (meta.awaitRefetch) await pending.promise;
	else void pending.promise.catch(() => undefined);
}

/**
 * For writes whose result the client already applied: the related queries are only marked stale, so they
 * refetch when next used (mount, focus) instead of all at once now.
 */
export async function markMutationCacheStale(
	client: QueryClient,
	start: CacheMutationStart,
	meta?: CacheMutationMeta,
	identity: () => CacheIdentity | null = getCurrentCacheIdentity,
): Promise<void> {
	if (!start.identity || start.identity !== identity() || !meta?.cacheOperations?.length) return;
	await client.invalidateQueries({
		predicate: mutationCachePredicate(start, meta.cacheOperations),
		refetchType: "none",
	});
}

async function refreshMutationCache(
	client: QueryClient,
	start: CacheMutationStart,
	cacheOperations: readonly MutationOperation[],
): Promise<void> {
	await refreshQueries(client, {
		predicate: mutationCachePredicate(start, cacheOperations),
		refetchType: "active",
	});
}

function mutationCachePredicate(start: CacheMutationStart, cacheOperations: readonly MutationOperation[]) {
	const owner = start.identity!;
	const domains = new Set(
		cacheOperations.filter(isDomainOperation).flatMap(operation => [...cacheOperationDomains[operation]]),
	);
	const roots = [...domains].map(domain => queryKeys[domain].all(owner));
	const tags = new Set<ApiTag>([...domains].flatMap(domain => [...cacheDomainTags[domain]]));
	const auxiliaryRoots = cacheOperations.flatMap(operation =>
		Object.hasOwn(auxiliaryOperations, operation)
			? [...auxiliaryOperations[operation as keyof typeof auxiliaryOperations]]
			: [],
	);
	return (query: Query) => {
		const currency = query.meta?.cacheCurrency ?? queryCurrency(query.queryKey);
		const relatedTag = !query.meta?.apiTags || query.meta.apiTags.some(tag => tags.has(tag));
		const auxiliary = auxiliaryRoots.some(root => {
			const publicCatalog = root === "tax-definitions" && query.queryKey.length === 1;
			return (
				(publicCatalog || query.meta?.cacheIdentity === owner) &&
				(query.queryKey[0] === root ||
					(query.queryKey[0] === "identity" &&
						query.queryKey[1] === owner &&
						query.queryKey[2] === root))
			);
		});
		return (
			auxiliary ||
			(relatedTag &&
				(!currency || currency === start.currency) &&
				roots.some(root => root.every((value, index) => query.queryKey[index] === value)))
		);
	};
}
