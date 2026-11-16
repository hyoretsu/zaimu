/**
 * Read-only diagnostic route sweep (plan 0018). Calls every inventoried GET route (plus provably
 * read-only POSTs) against the seeded fixture and records cold (cache MISS), warm (HIT) and 304
 * latency, status, bytes and SQL counts. It never marks coverage as passed and never mutates data.
 *
 *   PERFORMANCE_REPORT_PATH=/tmp/sweep.json bun backend/performance/sweep.ts [--samples=5]
 *
 * Honors the same PERFORMANCE_* stack variables as the rest of the harness (see README).
 */
import { cpus, freemem, loadavg, totalmem } from "node:os";
import { RedisClient } from "bun";
import coverage from "./coverage.json";
import {
	PERFORMANCE_API_ORIGIN,
	PERFORMANCE_API_PORT,
	PERFORMANCE_REDIS_PORT,
	PERFORMANCE_REDIS_URL,
} from "./endpoints";
import { inventorySourceHash } from "./inventory-source";
import { captureRequest } from "./runner";
import {
	classifyRoute,
	failureOf,
	failures,
	firstId,
	formatRow,
	hotOffenders,
	listOf,
	quantile,
	rankLargestPayload,
	rankMostQueries,
	rankSlowestCold,
	resolvePath,
	routeParams,
	type RouteResult,
	summarizeMode,
	type SweepFixture,
	type SweepSample,
} from "./sweep-core";

const samplesArg = process.argv.find(arg => arg.startsWith("--samples="));
const samples = samplesArg ? Number(samplesArg.split("=")[1]) : 5;
if (!Number.isInteger(samples) || samples < 5) throw new Error("--samples must be an integer >= 5");
const timeoutMs = Number(process.env.SWEEP_TIMEOUT_MS ?? 30000);
const only = process.env.SWEEP_ONLY ? new RegExp(process.env.SWEEP_ONLY) : null;
const reportPath =
	process.env.PERFORMANCE_REPORT_PATH ?? new URL("./sweep-result.json", import.meta.url).pathname;
const namespace = "zaimu_performance";
const base = new URL(PERFORMANCE_API_ORIGIN);
const redisUrl = new URL(PERFORMANCE_REDIS_URL);
if (
	base.port !== String(PERFORMANCE_API_PORT) ||
	redisUrl.hostname !== "127.0.0.1" ||
	redisUrl.port !== String(PERFORMANCE_REDIS_PORT)
)
	throw new Error("Dedicated loopback stack required");
// Diagnostic only: a stale inventory is reported, not fatal (it may merely lack newer routes).
const inventoryStale = coverage.sourceHash !== (await inventorySourceHash());
if (inventoryStale)
	console.warn(
		"Inventory fingerprint is stale; run backend/performance/inventory.ts to refresh the route list.",
	);

const hostStart = { freeMemoryBytes: freemem(), loadAverage: loadavg() };
const redis = new RedisClient(redisUrl.href);
const clearDataCache = async () => {
	let cursor = "0";
	do {
		const [next, keys] = (await redis.send("SCAN", [
			cursor,
			"MATCH",
			`${namespace}:v2:*`,
			"COUNT",
			"1000",
		])) as [string, string[]];
		if (keys.length) await redis.send("UNLINK", keys);
		cursor = next;
	} while (cursor !== "0");
};

async function login() {
	const request = () =>
		fetch(new URL("/api/auth/sign-in/email", base), {
			body: JSON.stringify({ email: "performance0@zaimu.local", password: "Performance-local-2026" }),
			headers: {
				"content-type": "application/json",
				origin: "http://127.0.0.1:5173",
				"x-forwarded-for": "127.0.2.1",
			},
			method: "POST",
			redirect: "error",
			signal: AbortSignal.timeout(60000),
		});
	let response = await request();
	// The API Redis client has a short connect timeout: the first login can 503 on a cold start.
	for (let attempt = 0; attempt < 3 && response.status === 503; attempt++) {
		await response.arrayBuffer();
		await Bun.sleep(2000);
		response = await request();
	}
	await response.arrayBuffer();
	if (response.headers.get("x-performance-namespace") !== namespace)
		throw new Error("API is not the dedicated performance environment");
	if (!response.ok) throw new Error(`Fixture login failed: HTTP ${response.status}`);
	return response.headers
		.getSetCookie()
		.map(cookie => cookie.split(";")[0])
		.join("; ");
}

const cookie = await login();
const call = async (
	method: string,
	path: string,
	options: { body?: unknown; headers?: Record<string, string> } = {},
) => {
	const headers = new Headers({ cookie, ...options.headers });
	if (method !== "GET") {
		headers.set("content-type", "application/json");
		headers.set("origin", "http://127.0.0.1:5173");
	}
	const { sample, text } = await captureRequest(
		new URL(path, base),
		{
			body: options.body === undefined ? undefined : JSON.stringify(options.body),
			headers,
			method,
		},
		fetch,
		{ timeoutMs },
	);
	return { sample, text };
};
const json = async (path: string) => {
	const { sample, text } = await call("GET", path);
	if (sample.status !== 200) return undefined;
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return undefined;
	}
};

async function discoverFixture(): Promise<SweepFixture> {
	const fixture: SweepFixture = {};
	fixture.account = firstId(await json("/financial-accounts/"));
	fixture.card = firstId(await json("/credit-cards/"));
	fixture.category = firstId(await json("/categories/"));
	fixture.loan = firstId(await json("/loans/"));
	fixture.recurrence = firstId(await json("/recurring/"));
	const days = (
		(await json("/transactions/?limit=1")) as
			{ days?: { transactions?: { id?: string }[] }[] } | undefined
	)?.days;
	fixture.transaction = days?.find(day => day.transactions?.length)?.transactions?.[0]?.id;
	fixture.institution = firstId(await json("/financial-institutions/"));
	fixture.transactionImport = firstId(await json("/transaction-imports/"));
	fixture.creditCardImport = firstId(await json("/credit-card-imports/"));
	fixture.transfer = firstId(await json("/account-transfers/"));
	fixture.collection = undefined;
	const debts = (await json("/debts/")) as unknown;
	fixture.debtPerson =
		firstId(debts) ??
		firstId((debts as { people?: unknown } | undefined)?.people) ??
		"perf-debt-person-owner";
	// Previews need a pending invitation; the fixture has none, so leave it undefined.
	if (fixture.card) {
		// Skip synthetic forecast statements: they have no persisted row to resolve.
		const statements = listOf(await json(`/credit-cards/${fixture.card}/statements?limit=12`)) as {
			id?: string;
			isForecast?: boolean;
		}[];
		fixture.statement = statements.find(item => item.id && !item.isForecast)?.id;
		const book = (await json(`/credit-cards/${fixture.card}/book`)) as
			{ purchases?: { id?: string }[] } | undefined;
		fixture.purchase = book?.purchases?.[0]?.id ?? "perf-purchase-01-01-1";
	}
	return fixture;
}

/** Stop repeating a request that already errored or timed out: more samples only waste time. */
const broken = (sample: SweepSample) => Boolean(sample.error) || sample.status >= 500 || sample.status === 0;

async function measure(method: "GET" | "POST", path: string, body?: unknown) {
	const run = async (
		headers?: Record<string, string>,
	): Promise<{ sample: SweepSample; etag: string | null }> => {
		const { sample } = await call(method, path, { body, headers });
		return { etag: null, sample: sample as SweepSample };
	};
	const cold: SweepSample[] = [];
	for (let index = 0; index < samples; index++) {
		await clearDataCache();
		cold.push((await run()).sample);
		if (broken(cold.at(-1)!)) break;
	}
	// Warm up once (fills the cache and gives the entity tag), then sample HIT and 304.
	let etag: string | null = null;
	try {
		const warm = await fetch(new URL(path, base), {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: {
				cookie,
				...(method === "POST"
					? { "content-type": "application/json", origin: "http://127.0.0.1:5173" }
					: {}),
			},
			method,
			redirect: "error",
			signal: AbortSignal.timeout(timeoutMs),
		});
		await warm.arrayBuffer();
		etag = warm.headers.get("etag");
	} catch {
		// Leave the entity tag unset; the hot samples below record the failure.
	}
	const hot: SweepSample[] = [];
	for (let index = 0; index < samples; index++) {
		hot.push((await run()).sample);
		if (broken(hot.at(-1)!)) break;
	}
	const notModified: SweepSample[] = [];
	if (etag && method === "GET" && !hot.some(broken))
		for (let index = 0; index < samples; index++)
			notModified.push((await run({ "if-none-match": etag })).sample);
	return { cold, hot, notModified };
}

const fixture = await discoverFixture();
const results: RouteResult[] = [];
const skipped: { method: string; path: string; reason: string }[] = [];
for (const route of coverage.routes) {
	if (only && !only.test(`${route.method} ${route.path}`)) continue;
	const decision = classifyRoute(route);
	if (decision.action === "skip") {
		skipped.push({ method: route.method, path: route.path, reason: decision.reason });
		continue;
	}
	const resolved = resolvePath(route.path, routeParams(route.path, fixture));
	if (!resolved.path) {
		skipped.push({
			method: route.method,
			path: route.path,
			reason: `no fixture value for :${resolved.missing.join(", :")}`,
		});
		continue;
	}
	const { cold, hot, notModified } = await measure(decision.method, resolved.path, decision.body);
	const coldSummary = summarizeMode(cold);
	const hotSummary = summarizeMode(hot);
	const result: RouteResult = {
		cold: coldSummary,
		failure: null,
		hot: hotSummary,
		method: route.method,
		notModified: notModified.length ? summarizeMode(notModified) : null,
		path: resolved.path,
		template: route.path,
	};
	result.failure = failureOf(coldSummary, hotSummary);
	results.push(result);
	console.info(formatRow(result) + (result.failure ? ` | FAILED ${result.failure}` : ""));
}
redis.close();

const trim = (list: RouteResult[]) => list.map(item => ({ ...item, row: formatRow(item) }));
const report = {
	configuration: {
		diagnostic: true,
		inventoryStale,
		machine: {
			bun: Bun.version,
			cpu: cpus()[0]?.model,
			cpus: cpus().length,
			hostEnd: { freeMemoryBytes: freemem(), loadAverage: loadavg() },
			hostStart,
			memoryBytes: totalmem(),
		},
		namespace,
		samples,
	},
	fixture,
	generatedAt: new Date().toISOString(),
	note: "Diagnostic only: not acceptance evidence; coverage.json is untouched. Host load inflates timings.",
	rankings: {
		errors: trim(failures(results)),
		hotPathOffenders: trim(hotOffenders(results)),
		largestPayload: trim(rankLargestPayload(results)),
		mostQueries: trim(rankMostQueries(results)),
		slowestColdP95: trim(rankSlowestCold(results)),
	},
	results,
	skipped,
	totals: {
		inventoryRoutes: coverage.routes.length,
		measured: results.length,
		median: quantile(
			results.map(item => item.cold.medianMs ?? 0),
			0.5,
		),
		skipped: skipped.length,
	},
};
await Bun.write(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.info(JSON.stringify(report.totals));
