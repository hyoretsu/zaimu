import {
	installPerformanceClock,
	PERFORMANCE_REFERENCE_DATE,
	PERFORMANCE_REFERENCE_TIMESTAMP,
} from "./clock";
/**
 * Proves the standby comparison worker returns the same `periods` as the per-job spawn path (and, optionally, as the
 * in-process `profile-comparison.ts --dump` file, which holds `periods` only) for the same 160 results: 20 users x 4 query shapes x BRL/USD.
 * Users are submitted interleaved on one standby worker, so any state leaking between jobs would show up.
 *
 *   bun performance/standby-equivalence.ts [users] [dump.json]
 */
import { PERFORMANCE_DATABASE, PERFORMANCE_POSTGRES_PORT, PERFORMANCE_REDIS_URL } from "./endpoints";

installPerformanceClock();
const target = new URL(process.env.PERFORMANCE_DATABASE_URL ?? "");
if (
	target.hostname !== "127.0.0.1" ||
	target.port !== String(PERFORMANCE_POSTGRES_PORT) ||
	target.pathname !== `/${PERFORMANCE_DATABASE}`
)
	throw new Error("Dedicated DB required");
target.searchParams.set("options", `-c zaimu.business_date=${PERFORMANCE_REFERENCE_DATE}`);
process.env.DATABASE_URL = target.href;
process.env.REDIS_URL = PERFORMANCE_REDIS_URL;
process.env.SERVICE_NAMESPACE = "zaimu_performance";
process.env.BETTER_AUTH_SECRET = "local-performance-profile-secret-at-least-32";
process.env.NODE_ENV = "test";

const { offload } = await import("../src/shared/infra/compute/offload");
const { comparisonStandby, createComparisonWorker } =
	await import("../src/modules/dashboard/infra/workers/comparison-standby");
type Job = import("../src/modules/dashboard/infra/workers/comparison.worker").ComparisonJob;

const users = Number(process.argv[2] ?? 20);
const dumpPath = process.argv[3];
const queries = [
	{ periodsAfter: 0, periodsBefore: 1 },
	{ periodsAfter: 2, periodsBefore: 2 },
	{ excludeYields: true, periodsAfter: 1, periodsBefore: 1 },
	{ endDate: "2026-12-31", periodsAfter: 0, periodsBefore: 3, startDate: "2026-10-01" },
];
const jobs: [string, Job][] = [];
for (let index = 0; index < users; index++) {
	const userId = index === 0 ? "performance-user" : `performance-user-${index}`;
	for (const [position, query] of queries.entries())
		for (const currency of ["BRL", "USD"])
			jobs.push([
				`${userId}:${position}:${currency}`,
				{ businessTimestamp: PERFORMANCE_REFERENCE_TIMESTAMP, currency, query, userId },
			]);
}

const options = { maxConcurrent: 1, queueMs: 600_000, timeoutMs: 300_000 };
const spawned: Record<string, unknown> = {};
let started = performance.now();
for (const [key, job] of jobs)
	spawned[key] = await offload(() => createComparisonWorker(false), job, options);
const spawnMs = performance.now() - started;

started = performance.now();
await comparisonStandby.start();
const bootMs = performance.now() - started;
const standby: Record<string, unknown> = {};
started = performance.now();
const standbyStates: string[] = [];
for (const [key, job] of jobs) {
	standby[key] = await offload(() => createComparisonWorker(false), job, {
		...options,
		standby: comparisonStandby,
	});
	standbyStates.push(comparisonStandby.inspect()[0]!.state);
}
const standbyMs = performance.now() - started;
await comparisonStandby.stop();

// Workers answer `{ inputs, periods }` (cache freshness state + response body); only `periods` is the response.
const periodsOf = (results: Record<string, unknown>) =>
	Object.fromEntries(
		Object.entries(results).map(([key, value]) => [key, (value as { periods: unknown }).periods]),
	);
const serializedSpawn = JSON.stringify(periodsOf(spawned));
const serializedStandby = JSON.stringify(periodsOf(standby));
console.log(
	JSON.stringify({
		bootMs: Math.round(bootMs),
		identicalToSpawn: serializedSpawn === serializedStandby,
		results: jobs.length,
		spawnMs: Math.round(spawnMs),
		standbyMs: Math.round(standbyMs),
	}),
);
if (dumpPath) {
	const dump = await Bun.file(dumpPath).text();
	console.log(JSON.stringify({ dumpPath, identicalToInProcessDump: dump === serializedStandby }));
}
process.exit(serializedSpawn === serializedStandby ? 0 : 1);
