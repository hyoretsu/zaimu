import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import Elysia from "elysia";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import { createEventEnvelope } from "~/shared/application/events";
import contract from "../../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../../scripts/testing/fixture";
import { cacheKey } from "../../service-namespace";
import { CacheInvalidationConsumer } from "../CacheInvalidationConsumer";
import { DistributedCache } from "../DistributedCache";
import { RedisCache } from "../RedisCache";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const redisUrl = requireFixtureUrl("CACHE_TEST_REDIS_URL");

// Authentication is not under test: the plugin only needs to know which user performs the write.
const auth = await import("~/modules/auth");
mock.module("~/modules/auth", () => ({
	...auth,
	requireUserId: async (request: Request) => {
		const userId = request.headers.get("x-user");
		if (!userId) throw new Error("missing x-user");
		return userId;
	},
}));
const { DataConsistencyPlugin } = await import("~/shared/infra/elysia/data-consistency");
const { distributedCache } = await import("~/shared/infra/cache/runtime");
const { runAccountYieldRecalculation, runReferenceRateWrite } = await import("../worker-cache-commands");
const { invalidateUserCaches, appendGlobalCacheInvalidation, invalidateAllCaches } =
	await import("../global-invalidation");
const { currencyRateStore } = await import("~/modules/currencies/infra/currency-exchange");
const { assetQuoteStore } = await import("~/modules/currencies/infra/asset-exchange");
const { handleCurrencyHistoryCommand } =
	await import("~/modules/financial-history/application/currency-history-jobs");
const { requestHistoryCollection } =
	await import("~/modules/financial-history/application/history-collections");

const users = ["u-owner", "u-recipient", "u-peer", "u-other", "u-admin"] as const;
const [owner, recipient, peer, other, admin] = users;
const params = { startDate: "2026-12-01" };

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await installContractFixture(client, contract);
	} finally {
		await client.end();
	}
	await queryRaw(
		`INSERT INTO "user" (id,email,name,role) VALUES ${users.map(id => `('${id}','${id}@test.invalid','${id}','${id === admin ? "ADMIN" : "USER"}')`).join(",")}`,
	);
	await queryRaw(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('inval-share',$1,$2,'ACCEPTED')`,
		[owner, recipient],
	);
	await queryRaw(
		`INSERT INTO "DebtConnection" ("id","requesterId","recipientId","status") VALUES ('inval-connection',$1,$2,'ACCEPTED')`,
		[owner, peer],
	);
});
afterAll(() => closeDatabase());

const warm = async () => {
	for (const id of users) await distributedCache.remember(id, "dashboard", params, async () => `old-${id}`);
};
const cached = async () => {
	const rows = await Promise.all(
		users.map(
			async id => [id, (await distributedCache.read(id, "dashboard", params)) !== undefined] as const,
		),
	);
	return Object.fromEntries(rows) as Record<(typeof users)[number], boolean>;
};
const allCached = { "u-admin": true, "u-other": true, "u-owner": true, "u-peer": true, "u-recipient": true };
const noneCached = {
	"u-admin": false,
	"u-other": false,
	"u-owner": false,
	"u-peer": false,
	"u-recipient": false,
};

beforeEach(async () => {
	await queryRaw(`DELETE FROM "OutboxEvent"`);
	await warm();
});

const app = new Elysia()
	.use(DataConsistencyPlugin)
	.patch("/admin/taxes/:id", ({ params: { id }, set }) => {
		if (id === "fail") {
			set.status = 422;
			return { error: "rejected" };
		}
		return { ok: true };
	})
	.post("/admin/yield-calendar/countries/:code/holidays", () => ({ ok: true }))
	.post("/financial-institutions/:id/policies", () => ({ ok: true }))
	.patch("/time-zone-preferences", () => ({ ok: true }))
	.patch("/loans/:id/contract", () => ({ ok: true }))
	.patch("/country-preferences", () => ({ ok: true }));
const call = (method: string, path: string, user?: string) =>
	app.handle(new Request(`http://localhost${path}`, { headers: user ? { "x-user": user } : {}, method }));
const outbox = () =>
	queryRaw<{ aggregateType: string; eventType: string; payload: { reason?: string } }>(
		`SELECT "aggregateType","eventType","payload" FROM "OutboxEvent" WHERE "aggregateType"='cache'`,
	);

test("baseline: warm entries are readable for every user", async () => {
	expect(await cached()).toEqual(allCached);
});

test("an admin write to the tax catalog retires every user's dashboard and leaves a durable event", async () => {
	expect((await call("PATCH", "/admin/taxes/t1", admin)).status).toBe(200);
	expect(await cached()).toEqual(noneCached);
	expect(await outbox()).toEqual([
		{ aggregateType: "cache", eventType: "invalidate-all", payload: { reason: "taxes" } },
	]);
});

test("a yield-calendar edit retires every dashboard", async () => {
	expect((await call("POST", "/admin/yield-calendar/countries/BR/holidays", admin)).status).toBe(200);
	expect(await cached()).toEqual(noneCached);
	expect((await outbox())[0]?.payload.reason).toBe("yield-calendar");
});

test("a rejected admin write changes nothing and invalidates nothing", async () => {
	expect((await call("PATCH", "/admin/taxes/fail", admin)).status).toBe(422);
	expect(await cached()).toEqual(allCached);
	expect(await outbox()).toEqual([]);
});

test("institution proposals invalidate globally only when an administrator makes them", async () => {
	expect((await call("POST", "/financial-institutions/i1/policies", other)).status).toBe(200);
	// A member's proposal only waits for review: just the caller's own entries are retired.
	expect(await cached()).toEqual({ ...allCached, "u-other": false });
	expect(await outbox()).toEqual([]);
	expect((await call("POST", "/financial-institutions/i1/policies", admin)).status).toBe(200);
	expect(await cached()).toEqual(noneCached);
	expect((await outbox())[0]?.payload.reason).toBe("institution-catalog");
});

test("a time zone change retires the user and the recipients of their shares, not strangers", async () => {
	expect((await call("PATCH", "/time-zone-preferences", owner)).status).toBe(200);
	const after = await cached();
	expect(after["u-owner"]).toBe(false);
	expect(after["u-recipient"]).toBe(false);
	expect(after["u-other"]).toBe(true);
	expect(after["u-admin"]).toBe(true);
	expect(await outbox()).toEqual([]);
});

test("a country change retires every namespace of the user, not only the dashboard", async () => {
	await distributedCache.remember(owner, "accounts:yields", params, async () => "yields");
	await distributedCache.remember(owner, "credit-cards:statements", params, async () => "statements");
	expect((await call("PATCH", "/country-preferences", owner)).status).toBe(200);
	expect(await distributedCache.read(owner, "accounts:yields", params)).toBeUndefined();
	expect(await distributedCache.read(owner, "credit-cards:statements", params)).toBeUndefined();
	expect((await cached())["u-other"]).toBe(true);
});

test("a loan write retires the debt counterpart's dashboard along with the owner and share recipients", async () => {
	expect((await call("PATCH", "/loans/loan-1/contract", owner)).status).toBe(200);
	const after = await cached();
	expect(after["u-owner"]).toBe(false);
	expect(after["u-recipient"]).toBe(false);
	expect(after["u-peer"]).toBe(false);
	expect(after["u-other"]).toBe(true);
});

test("account yield recalculation invalidates when the job finishes, for the owner and the share recipients", async () => {
	const order: string[] = [];
	const event = createEventEnvelope({
		aggregateId: "account-1",
		aggregateType: "financialAccount",
		correlationId: "c",
		eventType: "command.account-yield-recalculation",
		payload: { financialAccountId: "account-1" },
		userIds: [],
	});
	await runAccountYieldRecalculation(
		event,
		async () => {
			// While the job runs, recipients' cached dashboards are fenced and must not be served.
			order.push(
				`running:${(await distributedCache.read(recipient, "dashboard", params)) === undefined}`,
			);
		},
		{ ownersOfAccount: async () => [owner] },
	);
	order.push("finished");
	expect(order).toEqual(["running:true", "finished"]);
	const after = await cached();
	expect(after["u-owner"]).toBe(false);
	expect(after["u-recipient"]).toBe(false);
	expect(after["u-other"]).toBe(true);
	// A job that fails rolls back: nothing changed, so the entries stay.
	await warm();
	await expect(
		runAccountYieldRecalculation(
			event,
			async () => {
				throw new Error("job failed");
			},
			{ ownersOfAccount: async () => [owner] },
		),
	).rejects.toThrow("job failed");
	expect((await cached())["u-other"]).toBe(true);
});

test("global reference-rate writes reach the owners' share recipients", async () => {
	const event = createEventEnvelope({
		aggregateId: "rates",
		aggregateType: "referenceRate",
		correlationId: "c",
		eventType: "command.reference-rate-fetch",
		payload: {},
		userIds: [],
	});
	await runReferenceRateWrite(event, async () => {}, { nonCardOwners: async () => [owner] });
	const after = await cached();
	expect(after["u-owner"]).toBe(false);
	expect(after["u-recipient"]).toBe(false);
	expect(after["u-other"]).toBe(true);
});

test("repair scripts and raw SQL can retire a user (and their recipients) with one helper", async () => {
	expect(await invalidateUserCaches([owner])).toEqual([owner, recipient]);
	const after = await cached();
	expect(after["u-owner"]).toBe(false);
	expect(after["u-recipient"]).toBe(false);
	expect(after["u-peer"]).toBe(true);
	await warm();
	await invalidateAllCaches();
	expect(await cached()).toEqual(noneCached);
});

test("an invalidate-all event retires every entry and bursts collapse into one trailing run", async () => {
	const cache = new DistributedCache(new RedisCache(redisUrl));
	const epoch = new RedisCache(redisUrl);
	const read = async () => Number((await epoch.get(cacheKey("cache:epoch"))) ?? "0");
	const consumer = new CacheInvalidationConsumer(cache, { publish: async () => {} }, 60);
	const event = () =>
		createEventEnvelope({
			aggregateId: "all",
			aggregateType: "cache",
			correlationId: "c",
			eventType: "invalidate-all",
			payload: {},
			userIds: [],
		});
	const before = await read();
	await consumer.handle(event());
	expect(await cached()).toEqual(noneCached);
	expect(await read()).toBe(before + 1);
	await Promise.all([consumer.handle(event()), consumer.handle(event()), consumer.handle(event())]);
	expect(await read()).toBe(before + 1);
	await Bun.sleep(150);
	expect(await read()).toBe(before + 2);
	await Bun.sleep(150);
	expect(await read()).toBe(before + 2);
	// Shutdown flushes a pending trailing run.
	await consumer.handle(event());
	await consumer.handle(event());
	await consumer.flush();
	expect(await read()).toBe(before + 4);
});

test("a read that started before the global invalidation cannot repopulate the cache afterwards", async () => {
	const release = Promise.withResolvers<void>();
	const inFlight = distributedCache.remember(owner, "dashboard", { startDate: "inflight" }, async () => {
		await release.promise;
		return "computed-from-old-data";
	});
	await Bun.sleep(30);
	await invalidateAllCaches();
	release.resolve();
	await inFlight;
	expect(await distributedCache.read(owner, "dashboard", { startDate: "inflight" })).toBeUndefined();
});

test("a missing exchange snapshot of any date retires every cache; repeats do not", async () => {
	const today = new Date().toISOString().slice(0, 10);
	await currencyRateStore.save("2001-02-03", "USD", { BRL: 5 });
	expect((await outbox()).map(event => event.payload.reason)).toEqual(["currency-rate:USD"]);
	await queryRaw(`DELETE FROM "OutboxEvent"`);
	await currencyRateStore.save(today, "USD", { BRL: 5.5 });
	expect((await outbox()).map(event => event.payload.reason)).toEqual(["currency-rate:USD"]);
	await queryRaw(`DELETE FROM "OutboxEvent"`);
	await currencyRateStore.save(today, "USD", { BRL: 9 });
	expect(await outbox()).toEqual([]);
	await queryRaw(`DELETE FROM "CurrencyRateSnapshot" WHERE "baseCurrency"='USD'`);
});

test("a new asset quote retires every cache once; the same quote again does not", async () => {
	await queryRaw(
		`INSERT INTO "Asset" ("code","kind","name","decimals","quoteProvider") VALUES ('TST','CRYPTO','Test coin',8,'coinbase:TST') ON CONFLICT DO NOTHING`,
	);
	const today = new Date().toISOString().slice(0, 10);
	const quote = {
		assetCode: "TST",
		date: today,
		price: "10",
		quoteCurrency: "USD",
		sourceTime: `${today}T10:00:00.000Z`,
	};
	await assetQuoteStore.save(quote, "coinbase");
	expect((await outbox()).map(event => event.payload.reason)).toEqual(["asset-quote:TST"]);
	await queryRaw(`DELETE FROM "OutboxEvent"`);
	await assetQuoteStore.save(quote, "coinbase");
	expect(await outbox()).toEqual([]);
	await assetQuoteStore.save({ ...quote, date: "2001-02-03" }, "coinbase");
	expect((await outbox()).map(event => event.payload.reason)).toEqual(["asset-quote:TST"]);
});

test("completing a currency history unit publishes a durable global invalidation in the same commit", async () => {
	const collection = await requestHistoryCollection(
		"CURRENCY",
		["USD"],
		"2001-02-04",
		undefined,
		undefined,
	);
	expect(collection).toBeTruthy();
	await queryRaw(`DELETE FROM "OutboxEvent"`);
	await queryRaw(
		`INSERT INTO "CurrencyRateSnapshot" ("date","baseCurrency","rates") VALUES ('2001-02-02','USD','{"BRL":5}'::jsonb) ON CONFLICT DO NOTHING`,
	);
	const [unit] = await queryRaw<{ id: string; generation: number }>(
		`SELECT "id","generation" FROM "FinancialHistoryUnit" WHERE "kind"='CURRENCY' AND "series"='USD' AND "startDate"='2001-02-02'`,
	);
	expect(unit).toBeTruthy();
	await handleCurrencyHistoryCommand(
		createEventEnvelope({
			aggregateId: unit!.id,
			aggregateType: "financialHistory",
			correlationId: "c",
			eventType: "command.currency-rate-history-fetch",
			payload: { generation: unit!.generation, unitId: unit!.id },
			userIds: [],
		}),
	);
	const [state] = await queryRaw<{ state: string }>(
		`SELECT "state" FROM "FinancialHistoryUnit" WHERE "id"=$1`,
		[unit!.id],
	);
	expect(state?.state).toBe("COMPLETED");
	expect((await outbox()).map(event => event.payload.reason)).toEqual(["currency-history:USD"]);
	await queryRaw(`DELETE FROM "CurrencyRateSnapshot" WHERE "baseCurrency"='USD'`);
});

test("the durable event is helper-produced and consumed like any other outbox event", async () => {
	await appendGlobalCacheInvalidation("manual");
	const [row] = await outbox();
	expect(row).toEqual({
		aggregateType: "cache",
		eventType: "invalidate-all",
		payload: { reason: "manual" },
	});
});
