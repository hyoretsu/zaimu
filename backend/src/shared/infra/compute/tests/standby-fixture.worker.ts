import { businessNow, installBusinessClock } from "@zaimu/finance/time-zone";
import { serveWorker } from "../offload";

export type FixtureJob =
	| { kind: "clock"; timestamp: string }
	| { kind: "crash" }
	| { kind: "echo"; user: string }
	| { kind: "hang" }
	| { kind: "peek" }
	| { kind: "sleep"; ms: number }
	| { kind: "throw" };

let jobsHandled = 0;

serveWorker(
	async (job: FixtureJob) => {
		jobsHandled++;
		if (job.kind === "crash") process.exit(7);
		if (job.kind === "hang") return new Promise<never>(() => undefined);
		if (job.kind === "throw") throw Object.assign(new Error("fixture failure"), { name: "FixtureError" });
		if (job.kind === "sleep") await new Promise(resolve => setTimeout(resolve, job.ms));
		if (job.kind === "clock") {
			const restore = installBusinessClock(() => new Date(job.timestamp));
			try {
				await Bun.sleep(5);
				return { businessNow: businessNow().toISOString() };
			} finally {
				restore();
			}
		}
		return {
			businessNowIsReal: Math.abs(businessNow().getTime() - Date.now()) < 5_000,
			jobsHandled,
			pid: process.pid,
			user: job.kind === "echo" ? job.user : null,
		};
	},
	async () => {
		await Bun.write(process.env.STANDBY_FIXTURE_FLUSH ?? "/dev/null", "flushed");
	},
	{ standby: process.env.ZAIMU_COMPUTE_STANDBY === "1" },
);
