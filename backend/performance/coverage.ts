import { completeMetrics, type RequestSample } from "./runner";

interface CoverageItem {
	result: string;
	reason?: string;
}
interface Route extends CoverageItem {
	method: string;
	path: string;
}
interface Coverage {
	routes: Route[];
	screens: CoverageItem[];
	journeys: CoverageItem[];
}
interface Result {
	passed?: boolean;
	samples?: Partial<RequestSample>[];
}

const routePattern = (path: string) =>
	new RegExp(
		`^${path
			.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
			.replace(/:[A-Za-z]+/g, "[^/]+")
			.replace(/\/$/, "")}/?$`,
	);

/**
 * Routes are covered only by executed scenarios; absent screens/jobs cannot become green.
 * `strict` (always used for acceptance and coverage updates) also requires every matching sample
 * to carry complete metrics: an HTTP success with missing telemetry stays "failed", never passed.
 */
export function evaluateCoverage<C extends Coverage>(
	coverage: C,
	results: Record<string, unknown>,
	options: { strict?: boolean } = {},
) {
	const routes = coverage.routes.map(route => {
		const pattern = routePattern(route.path);
		const matches = (sample: Partial<RequestSample>) =>
			sample.method === route.method && Boolean(sample.path) && pattern.test(sample.path!);
		const matching = Object.values(results)
			.map(value => value as Result)
			.filter(result => result.samples?.some(matches));
		const complete =
			!options.strict ||
			matching.every(result =>
				result.samples!.filter(matches).every(sample => completeMetrics(sample as RequestSample)),
			);
		const outcome = !matching.length
			? "pending"
			: matching.every(result => result.passed) && complete
				? "passed"
				: "failed";
		return { ...route, result: outcome };
	});
	return { ...coverage, routes };
}

export function completeCoverage(coverage: Coverage) {
	return [coverage.routes, coverage.screens, coverage.journeys].every(
		group => group.length > 0 && group.every(item => item.result === "passed"),
	);
}

/**
 * Merges real results into the recorded inventory. A diagnostic run (fewer samples than acceptance)
 * can never promote anything: it may only demote to "failed". Pending routes keep their reason.
 */
export function applyMeasuredCoverage<C extends Coverage>(
	recorded: C,
	results: Record<string, unknown>,
	options: { diagnostic: boolean },
) {
	const measured = evaluateCoverage(recorded, results, { strict: true });
	const routes = measured.routes.map((route, index) => {
		const before = recorded.routes[index]!;
		const result = options.diagnostic
			? route.result === "failed"
				? "failed"
				: before.result
			: route.result === "pending"
				? before.result
				: route.result;
		const { reason: _reason, ...rest } = route;
		return result === "passed" ? { ...rest, result } : { ...rest, reason: before.reason, result };
	});
	return { ...recorded, routes };
}

/** Honest counters: every non-passed item must say why (`unexplained` has to stay zero for routes). */
export function coverageAccounting(coverage: Coverage) {
	const count = (items: CoverageItem[]) => ({
		failed: items.filter(item => item.result === "failed").length,
		passed: items.filter(item => item.result === "passed").length,
		pending: items.filter(item => item.result === "pending").length,
		total: items.length,
		unexplained: items.filter(item => item.result !== "passed" && !item.reason).length,
	});
	return {
		journeys: count(coverage.journeys),
		routes: count(coverage.routes),
		screens: count(coverage.screens),
	};
}
