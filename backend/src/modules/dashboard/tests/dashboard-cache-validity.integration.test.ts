import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { installBusinessClock } from "@zaimu/finance/time-zone";
import { Elysia } from "elysia";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import * as realCache from "~/shared/infra/cache";
import { CACHE_MAX_AGE_MS, DistributedCache, RedisCache } from "~/shared/infra/cache";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_TEST_URL");
requireFixtureUrl("CACHE_TEST_REDIS_URL");
const owner = "dcv-owner",
	recipient = "dcv-recipient";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
let currentUser = owner;
// The cache reads wall-clock time; tests move it explicitly instead of sleeping.
let wallClock = Date.now();
let businessClock = new Date("2026-03-10T15:00:00");
// The process-wide cache is rebuilt around the injected clock so no test sleeps.
const testCache = new DistributedCache(new RedisCache(), () => wallClock);
mock.module("~/shared/infra/cache", () => ({ ...realCache, distributedCache: testCache }));
const restoreBusinessClock = installBusinessClock(() => businessClock);

const realAuth = await import("~/modules/auth");
const realSession = await import("~/modules/auth/session");
const realRateJobs = await import("~/modules/reference-rates/application/reference-rate-jobs");
mock.module("~/modules/auth", () => ({ ...realAuth, requireUserId: async () => currentUser }));
mock.module("~/modules/auth/session", () => ({ ...realSession, requireUserId: async () => currentUser }));
mock.module("~/modules/reference-rates/application/reference-rate-jobs", () => ({
	...realRateJobs,
	enqueueAccountYieldRecalculation: async () => undefined,
}));

const { DashboardController } = await import("../infra/elysia/DashboardController");
const { BalanceAdjustmentsController } =
	await import("~/modules/accounts/infra/elysia/BalanceAdjustmentsController");
const { GlobalPlugin } = await import("~/shared/infra/elysia/global");
const { DataConsistencyPlugin } = await import("~/shared/infra/elysia/data-consistency");
// The same write fencing the real server applies to every mutation.
const app = new Elysia()
	.use(GlobalPlugin)
	.use(DataConsistencyPlugin)
	.use(DashboardController)
	.use(BalanceAdjustmentsController);

const call = (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) =>
	app.handle(
		new Request(`http://localhost${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: { "content-type": "application/json", ...headers },
			method,
		}),
	);
const comparison = (headers?: Record<string, string>) =>
	call("GET", "/dashboard/comparison?periodsBefore=1&periodsAfter=0", headers);
const main = (headers?: Record<string, string>) => call("GET", "/dashboard/", headers);
const outcome = async (response: Response) => ({
	body: response.status === 200 ? await response.json() : null,
	cache: response.headers.get("x-cache"),
	etag: response.headers.get("etag"),
	status: response.status,
});
let adjustment = 0;
const adjust = (user: string, accountId: string) => {
	currentUser = user;
	adjustment += 10;
	return call(
		"POST",
		"/balance-adjustments",
		{},
		{
			assetCode: "BRL",
			balance: String(adjustment),
			date: `2026-02-${String(adjustment / 10).padStart(2, "0")}`,
			financialAccountId: accountId,
		},
	);
};
const settle = async () => {
	// Writes release their fences after the response; wait until the cache is readable again.
	for (let attempt = 0; attempt < 50; attempt++) {
		if (
			!(await (testCache as unknown as { fenced: (u: string, n: string) => Promise<boolean> }).fenced(
				owner,
				"dashboard",
			))
		)
			return;
		await Bun.sleep(20);
	}
};
const advance = (ms: number) => {
	wallClock += ms;
};

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await installContractFixture(client, contract);
		await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
		await client.query(await sql("../../../../../packages/sql/scripts/data-sharing.sql"));
		await client.query(
			`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2) ON CONFLICT DO NOTHING`,
		);
		for (const id of [owner, recipient])
			await client.query(
				`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt","preferredCurrency") VALUES ($1,$1,$2,true,now(),now(),'BRL')`,
				[id, `${id}@example.test`],
			);
		await client.query(
			`INSERT INTO "FinancialAccount" ("id","userId","name","type","yieldCurrency") VALUES ('dcv-acc',$1,'Conta','CHECKING','BRL'),('dcv-own',$2,'Minha','CHECKING','BRL')`,
			[owner, recipient],
		);
		await client.query(
			`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('dcv-acc','BRL',0),('dcv-own','BRL',0)`,
		);
		await client.query(
			`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('dcv-share',$1,$2,'ACCEPTED')`,
			[owner, recipient],
		);
		await client.query(
			`INSERT INTO "DataShareRule" ("id","shareId","scope","entityType","entityId","permission") VALUES ('dcv-rule','dcv-share','ENTITY','FINANCIAL_ACCOUNT','dcv-acc','EDIT')`,
		);
	} finally {
		await client.end();
	}
});
afterAll(async () => {
	restoreBusinessClock();
	await closeDatabase();
});

test("(a) a second read long after 60 s without any event is still a HIT, with ETag/304", async () => {
	currentUser = owner;
	for (const read of [main, comparison]) {
		const first = await outcome(await read());
		expect(first.status).toBe(200);
		expect(first.cache).toBe("MISS");
		advance(10 * CACHE_MAX_AGE_MS);
		const second = await outcome(await read());
		expect(second.cache).toBe("HIT");
		expect(second.etag).toBe(first.etag);
		expect(second.body).toEqual(first.body);
		const notModified = await read({ "if-none-match": first.etag! });
		expect(notModified.status).toBe(304);
		expect(notModified.headers.get("x-cache")).toBe("HIT");
	}
});

test("(b) a mutation invalidates and the next read is a MISS with the new result", async () => {
	currentUser = owner;
	for (const read of [main, comparison]) {
		// A previous iteration's mutation retired every dashboard entry: warm this endpoint first.
		await read();
		const before = await outcome(await read());
		expect(before.cache).toBe("HIT");
		expect((await adjust(owner, "dcv-acc")).status).toBe(200);
		await settle();
		const after = await outcome(await read());
		expect(after.cache).toBe("MISS");
		expect(after.etag).not.toBe(before.etag);
		expect(after.body).not.toEqual(before.body);
		expect((await outcome(await read())).cache).toBe("HIT");
	}
});

test("(c) the business day turning is a MISS without any event", async () => {
	currentUser = owner;
	for (const read of [main, comparison]) {
		await read();
		expect((await outcome(await read())).cache).toBe("HIT");
		businessClock = new Date(businessClock.getTime() + 24 * 60 * 60 * 1000);
		advance(60_000);
		expect((await outcome(await read())).cache).toBe("MISS");
		expect((await outcome(await read())).cache).toBe("HIT");
		// Same day later on keeps hitting: only the calendar day is part of the key.
		businessClock = new Date(businessClock.getTime() + 3 * 60 * 60 * 1000);
		expect((await outcome(await read())).cache).toBe("HIT");
	}
});

test("(d) other namespaces keep the 60 s validity", async () => {
	const cache = testCache;
	for (const namespace of ["transactions:list", "accounts:list", "credit-cards:overview"] as const) {
		await cache.remember(owner, namespace, { probe: "d" }, async () => 1);
		advance(CACHE_MAX_AGE_MS - 1);
		expect((await cache.remember(owner, namespace, { probe: "d" }, async () => 2)).hit).toBeTrue();
		advance(1);
		expect((await cache.remember(owner, namespace, { probe: "d" }, async () => 3)).value).toBe(3);
	}
});

test("(e) the safety deadline expires the dashboard entries", async () => {
	currentUser = owner;
	const previous = process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS;
	process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS = String(2 * 60 * 60 * 1000);
	try {
		for (const read of [main, comparison]) {
			// Entries written before the shorter deadline was configured do not count: start from a fresh one.
			advance(24 * 60 * 60 * 1000);
			expect((await outcome(await read())).cache).toBe("MISS");
			expect((await outcome(await read())).cache).toBe("HIT");
			advance(2 * 60 * 60 * 1000 - 1);
			expect((await outcome(await read())).cache).toBe("HIT");
			advance(1);
			expect((await outcome(await read())).cache).toBe("MISS");
			expect((await outcome(await read())).cache).toBe("HIT");
		}
	} finally {
		if (previous === undefined) delete process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS;
		else process.env.CACHE_EVENT_BOUNDED_MAX_AGE_MS = previous;
	}
});

test("(f) shared view: the owner's mutation invalidates the recipient's entry", async () => {
	const shared = { "x-zaimu-view": "all" };
	currentUser = recipient;
	for (const read of [main, comparison]) {
		currentUser = recipient;
		expect((await outcome(await read(shared))).status).toBe(200);
		const before = await outcome(await read(shared));
		expect(before.cache).toBe("HIT");
		expect((await adjust(owner, "dcv-acc")).status).toBe(200);
		await settle();
		currentUser = recipient;
		const after = await outcome(await read(shared));
		expect(after.cache).toBe("MISS");
		expect(after.body).not.toEqual(before.body);
		expect((await outcome(await read(shared))).cache).toBe("HIT");
	}
});

test("an unsettled exchange rate or history keeps the 60 s validity", async () => {
	const { dashboardInputsSettled } = await import("../application/dashboard-cache-freshness");
	const now = new Date("2026-03-10T15:00:00.000Z");
	const settled = {
		forecastAvailable: true,
		historyStates: ["COMPLETED"],
		publishedDates: { USD: "2026-03-10" },
	};
	expect(dashboardInputsSettled(settled, now)).toBeTrue();
	expect(dashboardInputsSettled({ ...settled, publishedDates: { USD: "2026-03-09" } }, now)).toBeFalse();
	expect(dashboardInputsSettled({ ...settled, historyStates: ["RUNNING"] }, now)).toBeFalse();
	expect(dashboardInputsSettled({ ...settled, historyStates: ["COMPLETED_WITH_GAPS"] }, now)).toBeFalse();
	expect(dashboardInputsSettled({ ...settled, forecastAvailable: false }, now)).toBeFalse();
	expect(dashboardInputsSettled({ ...settled, unavailable: true }, now)).toBeFalse();
	await queryRaw("SELECT 1");
});
