import { businessNow } from "@zaimu/finance/time-zone";
import Elysia, { t } from "elysia";
import { requireViewContext } from "~/modules/auth/view-context";
import { defaultCurrency } from "~/modules/currencies/application/currency-defaults";
import { DashboardComparisonQuery, PeriodReturn } from "~/modules/dashboard/application/dashboard-dtos";
import { viewCacheParameters } from "~/modules/sharing/application/shared-scope";
import { distributedCache } from "~/shared/infra/cache";
import { ComputeBusyError, ComputeTimeoutError, offload } from "~/shared/infra/compute/offload";
import {
	dashboardCacheDay,
	dashboardCacheFreshness,
	dashboardInputsSettled,
} from "../../application/dashboard-cache-freshness";
import { comparisonStandby, createComparisonWorker } from "../workers/comparison-standby";
import type { ComparisonJob, ComparisonJobResult } from "../workers/comparison.worker";

export const DashboardComparisonReturn = t.Array(PeriodReturn);
export type DashboardComparisonReturn = typeof DashboardComparisonReturn.static;

const ComparisonUnavailableReturn = t.Object({ message: t.String() });

// Pre-loaded workers take the job when idle; otherwise (or when disabled) a disposable worker is spawned.
const compareInWorker = (job: ComparisonJob) =>
	offload<ComparisonJob, ComparisonJobResult>(() => createComparisonWorker(false), job, {
		standby: comparisonStandby,
	});

export const DashboardComparisonController = new Elysia().get(
	"/comparison",
	async ({ query, request, set }) => {
		const view = await requireViewContext(request);
		const userId = view.actorId;
		const locationCurrency = request.headers.get("X-Currency");
		// One reading of the business clock feeds both the key and the calculation, so they never disagree.
		const now = businessNow();
		let settled = false;
		const cached = await distributedCache
			.remember(
				userId,
				"dashboard",
				viewCacheParameters(view, {
					businessDay: dashboardCacheDay(now),
					resource: "comparison",
					...query,
					locationCurrency,
					view: "currency-context-v3",
				}),
				async (): Promise<DashboardComparisonReturn> => {
					const { inputs, periods } = await compareInWorker({
						businessTimestamp: now.toISOString(),
						currency: await defaultCurrency(userId, locationCurrency),
						query,
						userId,
						view,
					});
					settled = inputs ? dashboardInputsSettled(inputs, now) : false;
					return periods;
				},
				dashboardCacheFreshness(() => settled),
			)
			.catch(error => {
				if (error instanceof ComputeBusyError) {
					set.headers["retry-after"] = "30";
					set.status = 503;
				} else if (error instanceof ComputeTimeoutError) set.status = 504;
				else throw error;
				return error as Error;
			});
		if (cached instanceof Error) return { message: cached.message };
		set.headers.etag = cached.etag;
		set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
		if (request.headers.get("if-none-match") === cached.etag) {
			set.status = 304;
			return null;
		}
		return cached.value;
	},
	{
		detail: { tags: ["Dashboard"] },
		query: DashboardComparisonQuery,
		response: {
			200: DashboardComparisonReturn,
			304: t.Null(),
			503: ComparisonUnavailableReturn,
			504: ComparisonUnavailableReturn,
		},
	},
);
