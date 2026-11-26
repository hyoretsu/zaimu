/**
 * In-process profile and output dump of /dashboard/comparison against the dedicated performance database.
 *
 *   bun [--cpu-prof-md] performance/profile-comparison.ts [userId] [runs]
 *   bun performance/profile-comparison.ts --dump out.json [users]
 *
 * `--dump` computes several query shapes for every fixture user and writes them as JSON so that two revisions
 * of the code can be compared byte for byte (`cmp before.json after.json`).
 */
import { installPerformanceClock, PERFORMANCE_REFERENCE_DATE } from "./clock";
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
const started = performance.now();
const { getDashboardComparison } =
	await import("../src/modules/dashboard/application/get-dashboard-comparison");
const { loadDashboardData } = await import("../src/modules/dashboard/application/load-dashboard-data");
const { closeDatabase } = await import("sql");
console.error(`import ${(performance.now() - started).toFixed(0)} ms`);

const dumpIndex = process.argv.indexOf("--dump");
try {
	if (dumpIndex >= 0) {
		const path = process.argv[dumpIndex + 1];
		if (!path) throw new Error("--dump requires an output path");
		const users = Number(process.argv[dumpIndex + 2] ?? 20);
		const queries = [
			{ periodsAfter: 0, periodsBefore: 1 },
			{ periodsAfter: 2, periodsBefore: 2 },
			{ excludeYields: true, periodsAfter: 1, periodsBefore: 1 },
			{ endDate: "2026-12-31", periodsAfter: 0, periodsBefore: 3, startDate: "2026-10-01" },
		];
		const output: Record<string, unknown> = {};
		for (let index = 0; index < users; index++) {
			const userId = index === 0 ? "performance-user" : `performance-user-${index}`;
			for (const [position, query] of queries.entries())
				for (const currency of ["BRL", "USD"])
					output[`${userId}:${position}:${currency}`] = await getDashboardComparison(
						userId,
						query,
						undefined,
						currency,
					);
		}
		await Bun.write(path, JSON.stringify(output));
		console.error(`wrote ${Object.keys(output).length} results to ${path}`);
	} else {
		const userId = process.argv[2] ?? "performance-user";
		const runs = Number(process.argv[3] ?? 3);
		for (let run = 0; run < runs; run++) {
			const begin = performance.now();
			let loadMs = 0;
			await getDashboardComparison(
				userId,
				{ periodsAfter: 0, periodsBefore: 1 },
				async (...args: Parameters<typeof loadDashboardData>) => {
					const loadStart = performance.now();
					const loaded = await loadDashboardData(...args);
					loadMs = performance.now() - loadStart;
					return loaded;
				},
				"BRL",
			);
			console.error(
				`run ${run}: total ${(performance.now() - begin).toFixed(0)} ms, load ${loadMs.toFixed(0)} ms`,
			);
		}
	}
} finally {
	await closeDatabase();
}
