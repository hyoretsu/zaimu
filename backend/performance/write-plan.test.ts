import { expect, test } from "bun:test";
import coverage from "./coverage.json";
import { acceptanceRoutes, annotateReasons, dispose, routeKey } from "./write-plan";
import { writeProbes } from "./write-probes";

const inventory = new Set(coverage.routes.map(route => routeKey(route)));

test("every claimed route exists in the inventory so renamed or removed routes cannot stay claimed", () => {
	const claimed = [
		...Object.values(acceptanceRoutes).flat(),
		...writeProbes.flatMap(probe => probe.routes),
	];
	expect(claimed.filter(key => !inventory.has(key))).toEqual([]);
});

test("every route is measured by a scenario or pending with an explicit reason", () => {
	for (const route of coverage.routes) {
		const disposition = dispose(route);
		if (disposition.kind === "pending") expect(disposition.reason.length).toBeGreaterThan(10);
	}
});

test("annotating never marks anything passed and always gives non-passed items a reason", () => {
	const annotated = annotateReasons(coverage as Parameters<typeof annotateReasons>[0]);
	for (const item of [...annotated.routes, ...annotated.screens, ...annotated.journeys]) {
		expect(item.result).toBe("pending");
		expect(item.reason).toBeTruthy();
	}
});

test("probe names are unique and routes carry a method", () => {
	expect(new Set(writeProbes.map(probe => probe.name)).size).toBe(writeProbes.length);
	for (const probe of writeProbes)
		for (const route of probe.routes) expect(route).toMatch(/^(GET|POST|PUT|PATCH|DELETE) \//);
});
