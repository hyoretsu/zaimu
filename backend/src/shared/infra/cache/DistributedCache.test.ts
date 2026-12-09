import { describe, expect, test } from "bun:test";
import { namespacesForEvent } from "~/shared/application/cache-invalidation";
import { createEventEnvelope } from "~/shared/application/events";
import type { CacheGuard, CachePort } from "~/shared/application/ports";
import { cacheKey } from "../service-namespace";
import {
	CACHE_MAX_AGE_MS,
	cacheMetricNamespace,
	DistributedCache,
	eventBoundedMaxAgeMs,
} from "./DistributedCache";
import { RedisUnavailableError } from "./RedisBudget";

class MemoryCache implements CachePort {
	data = new Map<string, string>();
	registries = new Map<string, Set<string>>();
	async getRegistered(key: string, guards: CacheGuard[]) {
		for (const guard of guards) {
			if (
				((await this.get(guard.generationKey)) ?? "0") !== guard.generation ||
				(guard.fenceKey && (await this.hasFence(guard.fenceKey)))
			)
				return null;
		}
		return this.get(key);
	}
	async setRegistered(key: string, value: string, guards: CacheGuard[]) {
		for (const guard of guards) {
			if (
				((await this.get(guard.generationKey)) ?? "0") !== guard.generation ||
				(guard.fenceKey && (await this.hasFence(guard.fenceKey)))
			)
				return false;
		}
		await this.set(key, value);
		for (const guard of guards) {
			const registryKey = `${guard.generationKey}:entries:${guard.generation}`;
			const registry = this.registries.get(registryKey) ?? new Set<string>();
			registry.add(key);
			this.registries.set(registryKey, registry);
		}
		return true;
	}
	fences = new Map<string, Set<string>>();
	async beginFence(key: string, token: string, _leaseMs: number) {
		const tokens = this.fences.get(key) ?? new Set<string>();
		tokens.add(token);
		this.fences.set(key, tokens);
	}
	async hasFence(key: string) {
		return Boolean(this.fences.get(key)?.size);
	}
	async finishFence(generationKey: string, fenceKey: string, token?: string) {
		await this.increment(generationKey);
		if (token) this.fences.get(fenceKey)?.delete(token);
	}
	async delete(key: string) {
		this.data.delete(key);
	}
	async get(key: string) {
		return this.data.get(key) ?? null;
	}
	async increment(key: string) {
		const previous = this.data.get(key) ?? "0";
		const registryKey = `${key}:entries:${previous}`;
		for (const entry of this.registries.get(registryKey) ?? []) this.data.delete(entry);
		this.registries.delete(registryKey);
		const next = Number(previous) + 1;
		this.data.set(key, String(next));
		return next;
	}
	async renewLock(key: string, owner: string, _leaseMs: number) {
		return this.data.get(key) === owner;
	}
	async releaseLock(key: string, owner: string) {
		if (this.data.get(key) === owner) this.data.delete(key);
	}
	async set(key: string, value: string, options: { onlyIfAbsent?: boolean } = {}) {
		if (options.onlyIfAbsent && this.data.has(key)) return false;
		this.data.set(key, value);
		return true;
	}
}

class FlakyCache extends MemoryCache {
	available = true;
	override async hasFence(key: string) {
		this.assertAvailable();
		return super.hasFence(key);
	}
	private assertAvailable() {
		if (!this.available) throw new Error("Redis unavailable");
	}
	override async delete(key: string) {
		this.assertAvailable();
		return super.delete(key);
	}
	override async get(key: string) {
		this.assertAvailable();
		return super.get(key);
	}
	override async increment(key: string) {
		this.assertAvailable();
		return super.increment(key);
	}
	override async releaseLock(key: string, owner: string) {
		this.assertAvailable();
		return super.releaseLock(key, owner);
	}
	override async set(key: string, value: string, options: { onlyIfAbsent?: boolean } = {}) {
		this.assertAvailable();
		return super.set(key, value, options);
	}
}

describe("cache metric namespace label", () => {
	test("keeps fixed namespaces and collapses per-entity ones to a bounded family", () => {
		expect(cacheMetricNamespace("dashboard")).toBe("dashboard");
		expect(cacheMetricNamespace("transactions:detail:abc")).toBe("transactions:detail");
		expect(cacheMetricNamespace("imports:detail:abc")).toBe("imports:detail");
		expect(cacheMetricNamespace("credit-cards:abc:statements")).toBe("credit-cards:statements");
		expect(cacheMetricNamespace("credit-cards:statements")).toBe("credit-cards:statements");
	});
});

describe("DistributedCache", () => {
	test("contended distributed lock falls back without publishing or releasing another owner", async () => {
		const storage = new MemoryCache();
		const cache = new DistributedCache(storage);
		const key = await cache.key("contended", "dashboard", {});
		await storage.set(`${key}:lock`, "other-process");
		const start = performance.now();
		const result = await cache.remember("contended", "dashboard", {}, async () => "fresh");
		expect(result.value).toBe("fresh");
		expect(result.hit).toBeFalse();
		expect(performance.now() - start).toBeLessThan(1000);
		expect(storage.data.get(`${key}:lock`)).toBe("other-process");
		expect(storage.data.has(key)).toBeFalse();
	});

	test("contended reader observes a new generation rather than a retired entry", async () => {
		const storage = new MemoryCache();
		const cache = new DistributedCache(storage);
		const key = await cache.key("contended-generation", "dashboard", {});
		await storage.set(`${key}:lock`, "other-process");
		const pending = cache.remember("contended-generation", "dashboard", {}, async () => "fresh");
		await Bun.sleep(10);
		const token = await cache.beginWrite("contended-generation", ["dashboard"]);
		await cache.finishWrite("contended-generation", ["dashboard"], token);
		await storage.set(key, JSON.stringify({ etag: "old", value: "stale" }));
		expect((await pending).value).toBe("fresh");
		expect(storage.data.get(`${key}:lock`)).toBe("other-process");
	});

	test("a value published during contention avoids fallback", async () => {
		const storage = new MemoryCache();
		const cache = new DistributedCache(storage);
		const key = await cache.key("published", "dashboard", {});
		await storage.set(`${key}:lock`, "other-process");
		let loads = 0;
		const pending = cache.remember("published", "dashboard", {}, async () => ++loads);
		await Bun.sleep(10);
		await storage.set(
			key,
			JSON.stringify({
				createdAt: Date.now(),
				etag: `"${new Bun.CryptoHasher("sha256").update("42").digest("hex")}"`,
				value: 42,
			}),
		);
		expect((await pending).value).toBe(42);
		expect(loads).toBe(0);
	});

	test("a loader finishing after invalidation cannot repopulate the retired generation", async () => {
		const storage = new MemoryCache();
		const cache = new DistributedCache(storage);
		let release!: () => void;
		let started!: () => void;
		const loading = new Promise<void>(resolve => {
			started = resolve;
		});
		const blocked = new Promise<void>(resolve => {
			release = resolve;
		});
		const pending = cache.remember("user", "transactions:detail:purchase", {}, async () => {
			started();
			await blocked;
			return "old";
		});
		await loading;
		const oldKey = await cache.key("user", "transactions:detail:purchase", {});
		const token = await cache.beginWrite("user", ["transactions:detail"]);
		await cache.finishWrite("user", ["transactions:detail"], token);
		release();
		await pending;
		expect(storage.data.has(oldKey)).toBe(false);
		expect(
			(await cache.remember("user", "transactions:detail:purchase", {}, async () => "new")).value,
		).toBe("new");
	});
	test("canonicalizes parameters and returns cache hits without loading", async () => {
		const cache = new DistributedCache(new MemoryCache());
		let loads = 0;
		const first = await cache.remember("user", "dashboard", { a: 1, b: 2 }, async () => ({
			loads: ++loads,
		}));
		const second = await cache.remember("user", "dashboard", { a: 1, b: 2 }, async () => ({
			loads: ++loads,
		}));
		expect(first.hit).toBe(false);
		expect(second).toEqual({ ...first, hit: true });
		expect(loads).toBe(1);
	});

	test("coalesces concurrent cold reads", async () => {
		const cache = new DistributedCache(new MemoryCache());
		let loads = 0;
		const load = async () => {
			loads += 1;
			await Bun.sleep(5);
			return "value";
		};
		await Promise.all([
			cache.remember("user", "transactions:list", {}, load),
			cache.remember("user", "transactions:list", {}, load),
		]);
		expect(loads).toBe(1);
	});

	test("coalesces cold reads across cache instances with a distributed lock", async () => {
		const storage = new MemoryCache();
		const firstCache = new DistributedCache(storage);
		const secondCache = new DistributedCache(storage);
		let loads = 0;
		const load = async () => {
			loads += 1;
			await Bun.sleep(20);
			return "value";
		};
		const [first, second] = await Promise.all([
			firstCache.remember("user", "dashboard", {}, load),
			secondCache.remember("user", "dashboard", {}, load),
		]);
		expect(first.value).toBe("value");
		expect(second.value).toBe("value");
		expect(loads).toBe(1);
	});

	test("write fence bypasses old value and generation invalidates it", async () => {
		const cache = new DistributedCache(new MemoryCache());
		await cache.remember("user", "accounts:list", {}, async () => "old");
		const token = await cache.beginWrite("user", ["accounts:list"]);
		const duringWrite = await cache.read("user", "accounts:list", {});
		expect(duringWrite).toBeUndefined();
		await cache.finishWrite("user", ["accounts:list"], token);
		const afterWrite = await cache.remember("user", "accounts:list", {}, async () => "new");
		expect(afterWrite.value).toBe("new");
	});

	test("bypasses failures and advances the epoch after reconnecting", async () => {
		const storage = new FlakyCache();
		const cache = new DistributedCache(storage);
		let loads = 0;
		await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		storage.available = false;
		const startedAt = performance.now();
		const bypassed = await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		expect(bypassed.value).toBe("value-2");
		expect(performance.now() - startedAt).toBeLessThan(100);
		storage.available = true;
		await Bun.sleep(1010);
		const reconnected = await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		const hit = await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		expect(storage.data.get(cacheKey("cache:epoch"))).toBe("2");
		expect(reconnected.value).toBe("value-3");
		expect(hit).toEqual({ ...reconnected, hit: true });
		expect(loads).toBe(3);
	});

	test("a read that times out does not retire cached entries of every user", async () => {
		const storage = new FlakyCache();
		const cache = new DistributedCache(storage);
		let loads = 0;
		await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		const get = storage.get.bind(storage);
		storage.get = async key => {
			throw new RedisUnavailableError("timeout");
		};
		await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		storage.get = get;
		await Bun.sleep(1010);
		const warm = await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		expect(storage.data.get(cacheKey("cache:epoch"))).toBe("1");
		expect(warm.hit).toBe(true);
		expect(loads).toBe(2);
	});

	test("a timed out invalidation retires every cached entry once Redis answers again", async () => {
		const storage = new FlakyCache();
		const cache = new DistributedCache(storage);
		let loads = 0;
		await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		const finishFence = storage.finishFence.bind(storage);
		storage.finishFence = async () => {
			throw new RedisUnavailableError("timeout");
		};
		await cache.finishWrite("user", ["dashboard"]);
		storage.finishFence = finishFence;
		await Bun.sleep(1010);
		const afterWrite = await cache.remember("user", "dashboard", {}, async () => `value-${++loads}`);
		expect(storage.data.get(cacheKey("cache:epoch"))).toBe("2");
		expect(afterWrite.hit).toBe(false);
		expect(afterWrite.value).toBe("value-2");
	});
});

describe("catalog and loan read consistency", () => {
	test("loan payments invalidate detail and history together", async () => {
		const cache = new DistributedCache(new MemoryCache());
		await cache.remember("owner", "loans:detail", { id: "loan" }, async () => "unpaid");
		await cache.remember("owner", "loans:history", { limit: 50, loanId: "loan" }, async () => []);
		const namespaces = namespacesForEvent(
			createEventEnvelope({
				aggregateId: "loan",
				aggregateType: "loan",
				correlationId: "payment",
				eventType: "updated",
				payload: {},
				userIds: ["owner"],
			}),
		);
		const token = await cache.beginWrite("owner", namespaces);
		await cache.finishWrite("owner", namespaces, token);
		expect(await cache.read("owner", "loans:detail", { id: "loan" })).toBeUndefined();
		expect(await cache.read("owner", "loans:history", { limit: 50, loanId: "loan" })).toBeUndefined();
	});
});

test("schedule mutations fence and invalidate cached transaction details", async () => {
	const cache = new DistributedCache(new MemoryCache());
	await cache.remember("user", "transactions:detail:transaction", {}, async () => "old tags");
	const token = await cache.beginWrite("user", ["transactions:detail"]);
	expect(
		(await cache.remember("user", "transactions:detail:transaction", {}, async () => "new tags")).hit,
	).toBe(false);
	await cache.finishWrite("user", ["transactions:detail"], token);
	expect(
		(await cache.remember("user", "transactions:detail:transaction", {}, async () => "committed tags"))
			.value,
	).toBe("committed tags");
});

test("observes an epoch advanced by another process", async () => {
	const storage = new FlakyCache();
	const first = new DistributedCache(storage);
	const second = new DistributedCache(storage);
	await first.remember("user", "dashboard", {}, async () => "old");
	await second.read("user", "dashboard", {});
	storage.available = false;
	await second.read("user", "dashboard", {});
	storage.available = true;
	await Bun.sleep(1010);
	await second.read("user", "dashboard", {});
	expect(await first.read("user", "dashboard", {})).toBeUndefined();
});

test("one writer and delayed events cannot remove another writer's fence", async () => {
	const cache = new DistributedCache(new MemoryCache());
	const first = await cache.beginWrite("user", ["dashboard"]);
	const second = await cache.beginWrite("user", ["dashboard"]);
	await cache.finishWrite("user", ["dashboard"], first);
	await cache.finishWrite("user", ["dashboard"]);
	await cache.remember("user", "dashboard", {}, async () => "in progress");
	expect(await cache.read("user", "dashboard", {})).toBeUndefined();
	await cache.finishWrite("user", ["dashboard"], second);
	expect((await cache.remember("user", "dashboard", {}, async () => "committed")).value).toBe("committed");
});

test("missed invalidation recovers every cache namespace from its loader after bounded freshness", async () => {
	for (const namespace of ["dashboard", "credit-cards:card:statements", "transactions:list"] as const) {
		const storage = new MemoryCache();
		let now = 1_000;
		const cache = new DistributedCache(storage, () => now);
		let source = { paidAmount: 0 };
		await cache.remember("owner", namespace, {}, async () => source);
		source = { paidAmount: 178.38 };
		now += CACHE_MAX_AGE_MS - 1;
		expect((await cache.read<typeof source>("owner", namespace, {}))?.value.paidAmount).toBe(0);
		now++;
		expect(await cache.read("owner", namespace, {})).toBeUndefined();
		const rebuilt = await cache.remember("owner", namespace, {}, async () => source);
		expect(rebuilt.hit).toBeFalse();
		expect(rebuilt.value).toEqual(source);
		expect(
			(
				await cache.remember("owner", namespace, {}, async () => {
					throw new Error("unexpected reload");
				})
			).hit,
		).toBeTrue();
	}
});

test("legacy, malformed, future-dated and corrupted cache entries rebuild automatically", async () => {
	const storage = new MemoryCache();
	const cache = new DistributedCache(storage, () => 1_000);
	const key = await cache.key("owner", "dashboard", {});
	for (const raw of [
		"{",
		"null",
		"{}",
		JSON.stringify({ etag: '"old"', value: 1 }),
		JSON.stringify({ createdAt: 2_000, etag: '"old"', value: 1 }),
		JSON.stringify({ createdAt: 1_000, etag: '"wrong"', value: 1 }),
	]) {
		await storage.set(key, raw);
		expect(await cache.read("owner", "dashboard", {})).toBeUndefined();
		const rebuilt = await cache.remember("owner", "dashboard", {}, async () => 2);
		expect(rebuilt.hit).toBeFalse();
		expect(rebuilt.value).toBe(2);
	}
});

test("failed reconstruction never refreshes stale cache freshness", async () => {
	const storage = new MemoryCache();
	let now = 1_000;
	const cache = new DistributedCache(storage, () => now);
	await cache.remember("owner", "dashboard", {}, async () => 1);
	now += CACHE_MAX_AGE_MS;
	await expect(
		cache.remember("owner", "dashboard", {}, async () => {
			throw new Error("source unavailable");
		}),
	).rejects.toThrow("source unavailable");
	expect(await cache.read("owner", "dashboard", {})).toBeUndefined();
	expect((await cache.remember("owner", "dashboard", {}, async () => 2)).value).toBe(2);
});

test("slow reconstruction does not extend freshness beyond source read start", async () => {
	const storage = new MemoryCache();
	let now = 1_000;
	const cache = new DistributedCache(storage, () => now);
	await cache.remember("owner", "dashboard", {}, async () => {
		now += CACHE_MAX_AGE_MS;
		return 1;
	});
	expect(await cache.read("owner", "dashboard", {})).toBeUndefined();
	expect((await cache.remember("owner", "dashboard", {}, async () => 2)).value).toBe(2);
});

describe("event-bounded validity", () => {
	const day = 24 * 60 * 60 * 1000;
	const never = async (): Promise<number> => {
		throw new Error("unexpected reload");
	};

	test("a per-call ceiling keeps entries readable past the default age until the safety deadline", async () => {
		const storage = new MemoryCache();
		let now = 1_000;
		const cache = new DistributedCache(storage, () => now);
		const options = { maxAgeMs: eventBoundedMaxAgeMs() };
		await cache.remember("owner", "dashboard", {}, async () => 1, options);
		now += 10 * CACHE_MAX_AGE_MS;
		const hit = await cache.remember("owner", "dashboard", {}, never, options);
		expect([hit.hit, hit.value]).toEqual([true, 1]);
		now += day - 10 * CACHE_MAX_AGE_MS - 1;
		expect((await cache.remember("owner", "dashboard", {}, never, options)).hit).toBeTrue();
		now += 1;
		expect(await cache.read("owner", "dashboard", {}, options)).toBeUndefined();
		expect((await cache.remember("owner", "dashboard", {}, async () => 2, options)).hit).toBeFalse();
	});

	test("callers without the option keep the 60 s default even for an entry written with a longer one", async () => {
		const storage = new MemoryCache();
		let now = 1_000;
		const cache = new DistributedCache(storage, () => now);
		await cache.remember("owner", "dashboard", {}, async () => 1, { maxAgeMs: day });
		now += CACHE_MAX_AGE_MS;
		expect(await cache.read("owner", "dashboard", {})).toBeUndefined();
		expect((await cache.remember("owner", "dashboard", {}, async () => 2)).hit).toBeFalse();
		// Plain callers write the original entry shape, without a validity field.
		const raw = await storage.get(await cache.key("owner", "dashboard", {}));
		expect(JSON.parse(raw!)).not.toHaveProperty("maxAgeMs");
	});

	test("freshnessFor narrows a degraded result back to the default age", async () => {
		const storage = new MemoryCache();
		let now = 1_000;
		const cache = new DistributedCache(storage, () => now);
		const options = {
			freshnessFor: (value: number) => (value === 0 ? CACHE_MAX_AGE_MS : day),
			maxAgeMs: day,
		};
		await cache.remember("owner", "dashboard", { id: "degraded" }, async () => 0, options);
		await cache.remember("owner", "dashboard", { id: "settled" }, async () => 1, options);
		now += CACHE_MAX_AGE_MS;
		expect(await cache.read("owner", "dashboard", { id: "degraded" }, options)).toBeUndefined();
		expect((await cache.read<number>("owner", "dashboard", { id: "settled" }, options))?.value).toBe(1);
	});

	test("an invalidation still retires a long-lived entry", async () => {
		const storage = new MemoryCache();
		let now = 1_000;
		const cache = new DistributedCache(storage, () => now);
		const options = { maxAgeMs: day };
		await cache.remember("owner", "dashboard", {}, async () => 1, options);
		now += 5 * CACHE_MAX_AGE_MS;
		await cache.finishWrite("owner", ["dashboard"], await cache.beginWrite("owner", ["dashboard"]));
		expect(await cache.read("owner", "dashboard", {}, options)).toBeUndefined();
		expect((await cache.remember("owner", "dashboard", {}, async () => 2, options)).value).toBe(2);
	});

	test("the safety deadline is configurable and ignores invalid values", () => {
		const previous = process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS;
		try {
			process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS = "3600000";
			expect(eventBoundedMaxAgeMs()).toBe(3_600_000);
			for (const invalid of ["", "abc", "-5", "0"]) {
				process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS = invalid;
				expect(eventBoundedMaxAgeMs()).toBe(day);
			}
		} finally {
			if (previous === undefined) delete process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS;
			else process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS = previous;
		}
	});
});
