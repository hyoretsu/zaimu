import { initialize, shutdown } from "@zaimu/observability/sdk";

initialize("api", "zaimu");
const stop = async () => {
	// Standby workers flush their own telemetry before the API's exporters shut down.
	const { stopStandbyWorkers } = await import("./shared/infra/compute/standby-worker");
	await stopStandbyWorkers().catch(() => undefined);
	await shutdown();
	process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
await import("./api");
