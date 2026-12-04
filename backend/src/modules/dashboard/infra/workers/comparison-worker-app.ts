import { installBusinessClock } from "@zaimu/finance/time-zone";
import { shutdown } from "@zaimu/observability/sdk";
import type { ViewContext } from "~/modules/auth/view-context";
import { serveWorker } from "~/shared/infra/compute/offload";
import { getDashboardComparison } from "../../application";
import type { DashboardInputState } from "../../application/dashboard-cache-freshness";
import type { DashboardComparisonQuery } from "../../application/dashboard-dtos";

export interface ComparisonJob {
	businessTimestamp: string;
	currency: string;
	query: DashboardComparisonQuery;
	userId: string;
	view?: ViewContext;
}

export interface ComparisonJobResult {
	/** Absent when no currency context was built; then only an event can change the result. */
	inputs?: DashboardInputState;
	periods: Awaited<ReturnType<typeof getDashboardComparison>>;
}

serveWorker(
	async ({ businessTimestamp, currency, query, userId, view }: ComparisonJob) => {
		const timestamp = new Date(businessTimestamp);
		const restore = installBusinessClock(() => timestamp);
		try {
			let inputs: DashboardInputState | undefined;
			const periods = await getDashboardComparison(userId, query, undefined, currency, view, money => {
				inputs = {
					forecastAvailable: money.forecastAvailable,
					historyStates: money.collections.map(row => row.progress.state),
					publishedDates: money.publishedDates,
				};
			});
			return { inputs, periods } satisfies ComparisonJobResult;
		} finally {
			restore();
		}
	},
	shutdown,
	{ standby: process.env.ZAIMU_COMPUTE_STANDBY === "1" },
);
