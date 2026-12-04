import { startOfDay } from "date-fns";
import { CACHE_MAX_AGE_MS, type CacheFreshness, eventBoundedMaxAgeMs } from "~/shared/infra/cache";
import { dateKey } from "./dashboard-calculations";

/**
 * Business day the dashboard calculations use as `today` (`startOfDay(businessNow())`). It is part of
 * the cache key of every response that depends on `today`, so the key and the calculation can never
 * disagree and the key changes by itself when the day turns.
 */
export const dashboardCacheDay = (now: Date) => dateKey(startOfDay(now));

/** The part of a dashboard result that can still move without any invalidation event. */
export interface DashboardInputState {
	forecastAvailable: boolean;
	/** History collection states feeding the forecast (`PENDING`, `RUNNING`, `COMPLETED`, ...). */
	historyStates: readonly string[];
	/** Provider date of the "latest" exchange rate used per source currency. */
	publishedDates: Readonly<Record<string, string>>;
	unavailable?: boolean;
}

// COMPLETED_WITH_GAPS may include failed units that the worker retries without invalidating the cache.
const settledHistoryStates = new Set(["COMPLETED"]);

/**
 * True when nothing the calculation read can change before the next invalidation event or the
 * next day. A conversion failure, a forecast still waiting for its history collection and a
 * "latest" exchange rate the provider has not yet published for today (the same UTC day the
 * exchange service compares against) keep changing in the background without an event.
 */
export const dashboardInputsSettled = (state: DashboardInputState, now: Date) => {
	const today = now.toISOString().slice(0, 10);
	return (
		!state.unavailable &&
		state.forecastAvailable &&
		state.historyStates.every(value => settledHistoryStates.has(value)) &&
		Object.values(state.publishedDates).every(date => date >= today)
	);
};

/** Cache options for dashboard responses: valid until an event or the safety deadline when settled. */
export const dashboardCacheFreshness = <Value>(settled: () => boolean): CacheFreshness<Value> => ({
	freshnessFor: () => (settled() ? eventBoundedMaxAgeMs() : CACHE_MAX_AGE_MS),
	maxAgeMs: eventBoundedMaxAgeMs(),
});
