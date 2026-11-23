/**
 * Write probe sweep (plan 0018): runs the write probes of `write-probes.ts` against the dedicated
 * stack, measuring latency, queries total/auth/business, bytes and write amplification. Setup and
 * cleanup are never measured and always run; base fixture rows are never modified.
 *
 *   PERFORMANCE_REPORT_PATH=/tmp/write-sweep.json bun backend/performance/write-sweep.ts [--samples=5] [--users=2]
 *   WRITE_SWEEP_ONLY='^(monthlyBudget|purchaseFanout)$' ...
 *
 * Diagnostic only: never edits coverage.json (use coverage-write.ts with an official acceptance run).
 */
import { cpus, freemem, loadavg, totalmem } from "node:os";
import { Client } from "pg";
import { coverageAccounting } from "./coverage";
import coverage from "./coverage.json";
import { PERFORMANCE_API_ORIGIN, PERFORMANCE_API_PORT, PERFORMANCE_DATABASE_URL } from "./endpoints";
import { inventorySourceHash } from "./inventory-source";
import { writeProbes } from "./write-probes";
import { type RowCounter, runWriteProbe } from "./write-sweep-core";

const arg = (name: string, fallback: number) => {
	const value = process.argv.find(item => item.startsWith(`--${name}=`));
	return value ? Number(value.split("=")[1]) : fallback;
};
const samples = arg("samples", 5);
const users = arg("users", 1);
if (!Number.isInteger(samples) || samples < 5) throw new Error("--samples must be an integer >= 5");
if (!Number.isInteger(users) || users < 1) throw new Error("--users must be a positive integer");
const only = process.env.WRITE_SWEEP_ONLY ? new RegExp(process.env.WRITE_SWEEP_ONLY) : null;
const reportPath =
	process.env.PERFORMANCE_REPORT_PATH ?? new URL("./write-sweep-result.json", import.meta.url).pathname;
const base = new URL(PERFORMANCE_API_ORIGIN);
if (base.port !== String(PERFORMANCE_API_PORT)) throw new Error("Dedicated loopback stack required");
const inventoryStale = coverage.sourceHash !== (await inventorySourceHash());
const hostStart = { freeMemoryBytes: freemem(), loadAverage: loadavg() };

const cookies: string[] = [];
for (let user = 0; user < users; user++) {
	const response = await fetch(new URL("/api/auth/sign-in/email", base), {
		body: JSON.stringify({ email: `performance${user}@zaimu.local`, password: "Performance-local-2026" }),
		headers: {
			"content-type": "application/json",
			origin: "http://127.0.0.1:5173",
			"x-forwarded-for": `127.0.2.${user + 1}`,
		},
		method: "POST",
		redirect: "error",
		signal: AbortSignal.timeout(60000),
	});
	await response.arrayBuffer();
	if (response.headers.get("x-performance-namespace") !== "zaimu_performance")
		throw new Error("API is not the dedicated performance environment");
	if (!response.ok) throw new Error(`Fixture login failed: HTTP ${response.status}`);
	cookies.push(
		response.headers
			.getSetCookie()
			.map(cookie => cookie.split(";")[0])
			.join("; "),
	);
}

/** Rows written (inserts + updates + deletes) as seen by pg_stat; waits for stats to settle. */
const client = new Client({ connectionString: PERFORMANCE_DATABASE_URL, connectionTimeoutMillis: 5000 });
let rows: RowCounter | undefined;
try {
	await client.connect();
	const total = async () =>
		Number(
			(
				await client.query(
					"SELECT coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0) AS total FROM pg_stat_user_tables",
				)
			).rows[0].total,
		);
	rows = {
		snapshot: async () => {
			let previous = await total();
			for (let attempt = 0; attempt < 12; attempt++) {
				await Bun.sleep(600);
				const current = await total();
				if (current === previous) return current;
				previous = current;
			}
			throw new Error("pg_stat counters never settled");
		},
	};
} catch (error) {
	console.warn(`Rows written unavailable: ${error instanceof Error ? error.message : error}`);
}

const results: Record<string, unknown> = {};
for (const probe of writeProbes) {
	if (only && !only.test(probe.name)) continue;
	// Concurrent runs would contaminate the pg_stat deltas, so rows are measured at load 1 only.
	const result = await runWriteProbe(probe, { base, cookies, iterations: samples, load: users, rows });
	results[probe.name] = result;
	console.info(
		JSON.stringify({
			amplification: result.amplification,
			errors: result.errors.slice(0, 2),
			name: probe.name,
			p95Ms: result.p95Ms,
			passed: result.passed,
		}),
	);
}
await client.end().catch(() => undefined);

const violations = Object.entries(results).flatMap(([name, value]) => {
	const result = value as Awaited<ReturnType<typeof runWriteProbe>>;
	return Object.entries(result.actions)
		.filter(([, action]) => !action.passed)
		.map(([action, summary]) => ({
			action,
			p95Ms: summary.p95Ms,
			probe: name,
			queries: summary.maxQueries,
		}));
});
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
		rowsMeasured: Boolean(rows),
		samples,
		users,
	},
	coverageAccounting: coverageAccounting(coverage),
	generatedAt: new Date().toISOString(),
	note: "Diagnostic only: not acceptance evidence; coverage.json is untouched. Host load inflates timings.",
	results,
	violations,
};
await Bun.write(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.info(JSON.stringify({ probes: Object.keys(results).length, violations: violations.length }));
