import { recordCacheResult } from "@zaimu/observability";
import { getQueryMetrics, measureOperation } from "sql";
import type { CacheGuard, CachePort } from "~/shared/application/ports";
import { cacheKey } from "../service-namespace";
import { RedisBudget, RedisUnavailableError } from "./RedisBudget";

export const cacheNamespaces = [
	"accounts:detail",
	"accounts:list",
	"accounts:rate-history",
	"accounts:yields",
	"credit-cards:overview",
	"credit-cards:statements",
	"currencies:preferences",
	"dashboard",
	"debts:invitations",
	"debts:events",
	"debts:overview",
	"imports:pending",
	"imports:detail",
	"loans:list",
	"loans:detail",
	"loans:history",
	"loans:installments",
	"schedules:detail",
	"schedules:history",
	"schedules:overview",
	"stores:list",
	"transactions:list",
	"transactions:detail",
] as const;
export type CacheNamespace =
	| (typeof cacheNamespaces)[number]
	| `credit-cards:${string}:statements`
	| `imports:detail:${string}`
	| `transactions:detail:${string}`;

export const CACHE_MAX_AGE_MS = 60_000;
const DEFAULT_EVENT_BOUNDED_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Safety deadline for responses cached "until an invalidation event" (opt-in per call through
 * `remember(..., { maxAgeMs })`). It bounds the damage of a forgotten invalidation instead of
 * leaving an entry readable forever. Configurable with `CACHE_EVENT_BOUNDED_MAX_AGE_MS` (positive
 * milliseconds; invalid values fall back to 24 h).
 */
export const eventBoundedMaxAgeMs = () => {
	const configured = Number(process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS);
	return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_EVENT_BOUNDED_MAX_AGE_MS;
};

export interface CacheFreshness<Value = unknown> {
	/**
	 * Narrows the validity of one freshly built entry to at most `maxAgeMs`, e.g. back to
	 * `CACHE_MAX_AGE_MS` for degraded results or inputs that change without an invalidation event.
	 */
	freshnessFor?: (value: Value) => number;
	/** Ceiling for entries this caller accepts. Defaults to `CACHE_MAX_AGE_MS`. */
	maxAgeMs?: number;
}

interface CacheEntry<Value> {
	createdAt: number;
	etag: string;
	/** Validity chosen when the entry was written; readers never accept more than their own ceiling. */
	maxAgeMs?: number;
	value: Value;
}
const localCoalescing = new Map<string, Promise<unknown>>();
const LOCK_LEASE_MS = 10_000;
const LOCK_WAIT_MS = 250;

/**
 * Metric label for a namespace. Dynamic namespaces (`transactions:detail:<id>`, `imports:detail:<id>`,
 * `credit-cards:<id>:statements`) collapse to their fixed family so the label stays bounded.
 */
export const cacheMetricNamespace = (namespace: CacheNamespace): string => {
	if (namespace.startsWith("transactions:detail:")) return "transactions:detail";
	if (namespace.startsWith("imports:detail:")) return "imports:detail";
	if (namespace.startsWith("credit-cards:") && namespace.endsWith(":statements"))
		return "credit-cards:statements";
	return namespace;
};

const logCacheOperation = (
	namespace: CacheNamespace,
	result: "bypass" | "hit" | "miss",
	startedAt: number,
) => {
	recordCacheResult(result, cacheMetricNamespace(namespace));
	console.info(
		JSON.stringify({
			durationMs: Number((performance.now() - startedAt).toFixed(2)),
			namespace,
			requestId: getQueryMetrics()?.requestId,
			result,
			type: "cache_operation",
		}),
	);
};

const stableValue = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map(stableValue);
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value)
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, item]) => [key, stableValue(item)]),
		);
	return value;
};
const hash = (value: string) => new Bun.CryptoHasher("sha256").update(value).digest("hex");

export class DistributedCache {
	private available = true;
	private staleRisk = false;
	private readonly budget = new RedisBudget();
	private bypassReason: string | undefined;
	constructor(
		private readonly cache: CachePort,
		private readonly now: () => number = Date.now,
	) {}
	/** Opens the underlying connection ahead of traffic when the port supports it. */
	async connect() {
		await this.cache.connect?.();
	}
	private decode<Value>(raw: string, ceilingMs = CACHE_MAX_AGE_MS): CacheEntry<Value> | undefined {
		try {
			const entry = JSON.parse(raw) as CacheEntry<Value>;
			const age = this.now() - entry?.createdAt;
			const written =
				typeof entry?.maxAgeMs === "number" && Number.isFinite(entry.maxAgeMs) && entry.maxAgeMs > 0
					? entry.maxAgeMs
					: CACHE_MAX_AGE_MS;
			if (
				!Number.isFinite(entry?.createdAt) ||
				age < 0 ||
				age >= Math.min(written, ceilingMs) ||
				!("value" in entry) ||
				entry.etag !== `"${hash(JSON.stringify(entry.value))}"`
			)
				return undefined;
			return entry;
		} catch {
			return undefined;
		}
	}
	/**
	 * `invalidating` marks operations whose failure can leave a stale entry readable (fence and
	 * generation writes). Failing read-side operations only bypass the cache for that call.
	 */
	private async safely<Result>(
		operation: () => Promise<Result>,
		invalidating = false,
	): Promise<Result | undefined> {
		try {
			const result = await this.budget.run(operation);
			this.available = true;
			if (!this.staleRisk) return result;
			// An invalidation may have been lost while Redis was unreachable: retire every entry.
			this.staleRisk = false;
			try {
				await this.budget.run(() => this.cache.increment(cacheKey("cache:epoch")));
			} catch (error) {
				this.staleRisk = true;
				throw error;
			}
			return await this.budget.run(operation);
		} catch (error) {
			this.bypassReason = error instanceof RedisUnavailableError ? error.reason : "unavailable";
			// A timeout or exhausted budget on a read cannot hide a write, so it must not retire the
			// cache for every user; connection errors and any failed invalidation still do.
			if (invalidating || this.bypassReason === "unavailable") this.staleRisk = true;
			const metrics = getQueryMetrics();
			if (metrics && metrics.spans.length < 256)
				metrics.spans.push({
					durationMs: 0,
					name: `cache:${this.bypassReason}`,
					outcome: "error",
					startMs: performance.now() - metrics.startedAt,
				});
			this.available = false;
			return undefined;
		}
	}
	private async getEpoch() {
		const current = await this.safely(() => this.cache.get(cacheKey("cache:epoch")));
		if (current) {
			return current;
		}
		await this.safely(() => this.cache.set(cacheKey("cache:epoch"), "1", { onlyIfAbsent: true }));
		const created = await this.safely(() => this.cache.get(cacheKey("cache:epoch")));
		const epoch = created ?? crypto.randomUUID();
		return epoch;
	}
	private generationKey(userId: string, namespace: CacheNamespace) {
		return cacheKey(`generation:${userId}:${namespace}`);
	}
	private fenceKey(userId: string, namespace: CacheNamespace) {
		return cacheKey(`fence:${userId}:${namespace}`);
	}
	private dependencies(namespace: CacheNamespace): CacheNamespace[] {
		if (namespace.startsWith("transactions:detail:")) return ["transactions:detail", namespace];
		if (namespace.startsWith("imports:detail:")) return ["imports:detail", namespace];
		if (namespace.startsWith("credit-cards:") && namespace.endsWith(":statements"))
			return namespace === "credit-cards:statements"
				? [namespace]
				: ["credit-cards:statements", namespace];
		return [namespace];
	}
	private async fenced(userId: string, namespace: CacheNamespace) {
		const fences = await Promise.all(
			this.dependencies(namespace).map(dependency =>
				this.safely(() => this.cache.hasFence(this.fenceKey(userId, dependency))),
			),
		);
		return fences.some(fence => fence !== false);
	}
	private async snapshot(userId: string, namespace: CacheNamespace, parameters: unknown) {
		const dependencies = this.dependencies(namespace);
		const state = this.cache.readState
			? await this.safely(() =>
					this.cache.readState!(
						cacheKey("cache:epoch"),
						dependencies.map(dependency => ({
							fenceKey: this.fenceKey(userId, dependency),
							generationKey: this.generationKey(userId, dependency),
						})),
					),
				)
			: undefined;
		const fallbackFenced = this.cache.readState ? false : await this.fenced(userId, namespace);
		const [epoch, generation, fenced] = this.cache.readState
			? ([
					state?.epoch ?? crypto.randomUUID(),
					state?.generations ?? dependencies.map(() => "0"),
					state?.fenced ?? true,
				] as const)
			: await Promise.all([
					this.getEpoch(),
					Promise.all(
						dependencies.map(dependency =>
							this.safely(() => this.cache.get(this.generationKey(userId, dependency))),
						),
					),
					Promise.resolve(fallbackFenced),
				]);

		const guards: CacheGuard[] = [
			{ generation: epoch, generationKey: cacheKey("cache:epoch") },
			...dependencies.map((dependency, index) => ({
				fenceKey: this.fenceKey(userId, dependency),
				generation: generation[index] ?? "0",
				generationKey: this.generationKey(userId, dependency),
			})),
		];
		return {
			fenced,
			guards,
			key: cacheKey(
				`v2:${epoch}:${userId}:${namespace}:${generation.map(value => value ?? "0").join(".")}:${hash(JSON.stringify(stableValue(parameters)))}`,
			),
		};
	}
	async key(userId: string, namespace: CacheNamespace, parameters: unknown) {
		return (await this.snapshot(userId, namespace, parameters)).key;
	}
	async read<Value>(
		userId: string,
		namespace: CacheNamespace,
		parameters: unknown,
		freshness: Pick<CacheFreshness, "maxAgeMs"> = {},
	): Promise<CacheEntry<Value> | undefined> {
		const { key, guards, fenced } = await this.snapshot(userId, namespace, parameters);
		if (fenced) return undefined;
		const raw = await this.safely(() => this.cache.getRegistered(key, guards));
		if (!raw) return undefined;
		return this.decode<Value>(raw, freshness.maxAgeMs);
	}
	async remember<Value>(
		userId: string,
		namespace: CacheNamespace,
		parameters: unknown,
		load: () => Promise<Value>,
		freshness: CacheFreshness<Value> = {},
	): Promise<{ etag: string; hit: boolean; value: Value }> {
		const startedAt = performance.now();
		const ceilingMs = freshness.maxAgeMs ?? CACHE_MAX_AGE_MS;
		const { key, guards, fenced } = await this.snapshot(userId, namespace, parameters);
		const raw = fenced ? undefined : await this.safely(() => this.cache.getRegistered(key, guards));
		const cached = raw ? this.decode<Value>(raw, ceilingMs) : undefined;
		if (cached) {
			logCacheOperation(namespace, "hit", startedAt);
			return { ...cached, hit: true as const };
		}
		if (fenced) {
			const value = await measureOperation("loader", load);
			logCacheOperation(namespace, "bypass", startedAt);
			return { etag: `"${hash(JSON.stringify(value))}"`, hit: false as const, value };
		}
		const existing = localCoalescing.get(key) as Promise<CacheEntry<Value>> | undefined;
		if (existing) {
			const entry = await existing;
			logCacheOperation(namespace, "miss", startedAt);
			return { ...entry, hit: false as const };
		}
		const lockKey = `${key}:lock`;
		const lockOwner = crypto.randomUUID();
		const lockResult = await this.safely(() =>
			this.cache.set(lockKey, lockOwner, { onlyIfAbsent: true, ttlMs: LOCK_LEASE_MS }),
		);
		const ownsLock = lockResult === true;
		if (lockResult === false) {
			const deadline = performance.now() + LOCK_WAIT_MS;
			let pollMs = 25;
			while (performance.now() < deadline) {
				await Bun.sleep(Math.min(pollMs, Math.max(0, deadline - performance.now())));
				pollMs = Math.min(500, pollMs * 2);
				const filled = await this.read<Value>(userId, namespace, parameters, { maxAgeMs: ceilingMs });
				if (!this.available) break;
				if (filled) {
					logCacheOperation(namespace, "hit", startedAt);
					return { ...filled, hit: true as const };
				}
			}
			// Another process may be slow or dead. Never publish without its lease.
			const value = await measureOperation("loader:lock-bypass", load);
			logCacheOperation(namespace, "bypass", startedAt);
			return { etag: `"${hash(JSON.stringify(value))}"`, hit: false as const, value };
		}
		let leaseValid = ownsLock;
		let renewing = Promise.resolve();
		const renewal = ownsLock
			? setInterval(() => {
					renewing = this.safely(() =>
						this.cache.renewLock(lockKey, lockOwner, LOCK_LEASE_MS),
					).then(valid => {
						leaseValid = leaseValid && valid === true;
					});
				}, LOCK_LEASE_MS / 3)
			: undefined;
		const pending = (async () => {
			const createdAt = this.now();
			const value = await measureOperation("loader", load);
			const encoded = JSON.stringify(value);
			const validityMs = Math.min(ceilingMs, freshness.freshnessFor?.(value) ?? ceilingMs);
			const entry: CacheEntry<Value> = {
				createdAt,
				etag: `"${hash(encoded)}"`,
				// Omitted for the default so existing entries and keys keep their exact shape.
				...(validityMs !== CACHE_MAX_AGE_MS && validityMs > 0 ? { maxAgeMs: validityMs } : {}),
				value,
			};
			if (leaseValid)
				await this.safely(() => this.cache.setRegistered(key, JSON.stringify(entry), guards));
			return entry;
		})();
		localCoalescing.set(key, pending);
		try {
			const entry = await pending;
			logCacheOperation(namespace, this.available ? "miss" : "bypass", startedAt);
			return { ...entry, hit: false as const };
		} finally {
			if (renewal) clearInterval(renewal);
			await renewing;
			localCoalescing.delete(key);
			if (ownsLock) await this.safely(() => this.cache.releaseLock(lockKey, lockOwner));
		}
	}
	async beginWrite(
		userId: string | readonly string[],
		namespaces: readonly CacheNamespace[],
		token: string = crypto.randomUUID(),
	) {
		const fences = this.fencePairs(userId, namespaces).map(pair => ({
			key: pair.fenceKey,
			leaseMs: 120_000,
			token,
		}));
		const { beginFences } = this.cache;
		if (beginFences) await this.safely(() => beginFences.call(this.cache, fences), true);
		else
			await Promise.all(
				fences.map(fence =>
					this.safely(() => this.cache.beginFence(fence.key, fence.token, fence.leaseMs), true),
				),
			);
		return token;
	}
	async finishWrite(
		userId: string | readonly string[],
		namespaces: readonly CacheNamespace[],
		token?: string,
	) {
		const fences = this.fencePairs(userId, namespaces).map(pair => ({ ...pair, token }));
		const { finishFences } = this.cache;
		if (finishFences) await this.safely(() => finishFences.call(this.cache, fences), true);
		else
			await Promise.all(
				fences.map(fence =>
					this.safely(
						() => this.cache.finishFence(fence.generationKey, fence.fenceKey, fence.token),
						true,
					),
				),
			);
	}
	/**
	 * Retires every entry of every user (the key and the store guard both carry `cache:epoch`).
	 * For writes whose affected users cannot be enumerated; call it only after the write is
	 * committed, otherwise a reader that starts in between would cache the old data under the new epoch.
	 * A failed increment marks the cache stale-risky, so the next successful call increments again.
	 */
	async invalidateAll() {
		await this.safely(() => this.cache.increment(cacheKey("cache:epoch")), true);
	}
	private fencePairs(userId: string | readonly string[], namespaces: readonly CacheNamespace[]) {
		const users = typeof userId === "string" ? [userId] : [...new Set(userId)];
		return users.flatMap(owner =>
			namespaces.map(namespace => ({
				fenceKey: this.fenceKey(owner, namespace),
				generationKey: this.generationKey(owner, namespace),
			})),
		);
	}
}
