import { installBusinessClock } from "@zaimu/finance/time-zone";
import { shutdown } from "@zaimu/observability/sdk";
import type { ViewContext } from "~/modules/auth/view-context";
import { serveWorker } from "~/shared/infra/compute/offload";
import { getDashboardComparison } from "../../application";
import type { DashboardComparisonQuery } from "../../application/dashboard-dtos";

export interface ComparisonJob {
	businessTimestamp: string;
	currency: string;
	query: DashboardComparisonQuery;
	userId: string;
	view?: ViewContext;
}

serveWorker(
	async ({ businessTimestamp, currency, query, userId, view }: ComparisonJob) => {
		const timestamp = new Date(businessTimestamp);
		const restore = installBusinessClock(() => timestamp);
		try {
			return await getDashboardComparison(userId, query, undefined, currency, view);
		} finally {
			restore();
		}
	},
	shutdown,
	{ standby: process.env.ZAIMU_COMPUTE_STANDBY === "1" },
);
