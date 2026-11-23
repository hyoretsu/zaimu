import { expect, test } from "bun:test";
import { applyMeasuredCoverage, completeCoverage, coverageAccounting, evaluateCoverage } from "./coverage";
import { recordCoverage } from "./coverage-write";

const complete = {
	authQueries: 0,
	businessQueries: 1,
	bytes: 1,
	cache: null,
	connectionWaitMs: 0,
	durationMs: 1,
	queries: 1,
	requestId: "r",
	sqlDurationMs: 1,
	sqlElapsedMs: 1,
	status: 200,
};
const route = { method: "PATCH", path: "/credit-cards/:id/purchases/:purchaseId" };
const sample = { ...complete, method: "PATCH", path: "/credit-cards/fixture/purchases/new" };
const inventory = () => ({
	journeys: [{ result: "pending" }],
	routes: [{ ...route, reason: "why", result: "pending" }],
	screens: [{ result: "pending" }],
});

test("matching route scenarios do not hide failed or missing screens and journeys", () => {
	const measured = evaluateCoverage(inventory(), { purchase: { passed: true, samples: [sample] } });
	expect(measured.routes[0]?.result).toBe("passed");
	expect(completeCoverage(measured)).toBeFalse();
	const failed = evaluateCoverage(inventory(), { purchase: { passed: false, samples: [sample] } });
	expect(failed.routes[0]?.result).toBe("failed");
	expect(evaluateCoverage(inventory(), {}).routes[0]?.result).toBe("pending");
});

test("strict evaluation refuses samples missing any required metric", () => {
	const incomplete = { passed: true, samples: [{ ...sample, sqlDurationMs: null }] };
	expect(evaluateCoverage(inventory(), { purchase: incomplete }, { strict: true }).routes[0]?.result).toBe(
		"failed",
	);
	expect(
		evaluateCoverage(inventory(), { purchase: { passed: true, samples: [sample] } }, { strict: true })
			.routes[0]?.result,
	).toBe("passed");
});

test("a diagnostic run can demote but never promote and pending keeps its reason", () => {
	const ok = { purchase: { passed: true, samples: [sample] } };
	const diagnostic = applyMeasuredCoverage(inventory(), ok, { diagnostic: true });
	expect(diagnostic.routes[0]).toMatchObject({ reason: "why", result: "pending" });
	const bad = applyMeasuredCoverage(
		inventory(),
		{ purchase: { passed: false, samples: [sample] } },
		{ diagnostic: true },
	);
	expect(bad.routes[0]?.result).toBe("failed");
	const official = applyMeasuredCoverage(inventory(), ok, { diagnostic: false });
	expect(official.routes[0]?.result).toBe("passed");
	expect("reason" in official.routes[0]!).toBeFalse();
});

test("recordCoverage refuses diagnostic reports, stale fingerprints and empty reports", () => {
	const recorded = { ...inventory(), sourceHash: "abc" };
	const report = { diagnostic: false, results: { purchase: { passed: true, samples: [sample] } } };
	expect(() => recordCoverage(recorded, { ...report, diagnostic: true }, "abc")).toThrow("non-diagnostic");
	expect(() => recordCoverage(recorded, report, "other")).toThrow("stale");
	expect(() => recordCoverage(recorded, { diagnostic: false, results: {} }, "abc")).toThrow("no results");
	expect(recordCoverage(recorded, report, "abc").routes[0]?.result).toBe("passed");
});

test("accounting counts unexplained non-passed items", () => {
	const accounting = coverageAccounting(inventory());
	expect(accounting.routes).toMatchObject({ pending: 1, unexplained: 0 });
	expect(accounting.screens.unexplained).toBe(1);
});
