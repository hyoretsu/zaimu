import { StandbyWorkerPool } from "~/shared/infra/compute/standby-worker";

// The bundle emits the worker next to main.js (see the `build` script); source runs load the .ts file.
const comparisonWorkerUrl = import.meta.url.endsWith(".ts")
	? new URL("./comparison.worker.ts", import.meta.url)
	: new URL("./modules/dashboard/infra/workers/comparison.worker.js", import.meta.url);

/** Creates a comparison worker; `standby` workers stay alive between jobs and flush telemetry on shutdown. */
export function createComparisonWorker(standby: boolean) {
	return new Worker(comparisonWorkerUrl, {
		env: {
			...Object.fromEntries(
				Object.entries(process.env).filter(
					(entry): entry is [string, string] => typeof entry[1] === "string",
				),
			),
			ZAIMU_COMPUTE_STANDBY: standby ? "1" : "0",
		},
		preload: import.meta.url.endsWith(".ts")
			? [new URL("../../../../../scripts/otel-preload.ts", import.meta.url).pathname]
			: undefined,
	});
}

export const comparisonStandby = new StandbyWorkerPool({
	create: () => createComparisonWorker(true),
	name: "dashboard-comparison",
	size: Math.max(1, Number(process.env.COMPARISON_WORKER_STANDBY_SIZE ?? 1) || 1),
});

/** Starts the pre-loaded comparison workers unless `COMPARISON_WORKER_STANDBY=false`. Never throws. */
export function startComparisonStandby() {
	if (process.env.COMPARISON_WORKER_STANDBY === "false") return Promise.resolve();
	return comparisonStandby.start().catch(() => undefined);
}
