import { expect, test } from "bun:test";
import {
	classifyRoute,
	failureOf,
	failures,
	firstId,
	hotOffenders,
	mergeRuns,
	quantile,
	rankLargestPayload,
	rankMostQueries,
	rankSlowestCold,
	resolvePath,
	routeParams,
	type RouteResult,
	summarizeMode,
} from "./sweep-core";

const sample = (durationMs: number, extra = {}) => ({
	authQueries: 1,
	businessQueries: 2,
	bytes: 10,
	cache: "MISS",
	durationMs,
	queries: 3,
	status: 200,
	...extra,
});
const result = (template: string, cold: number, extra: Partial<RouteResult> = {}): RouteResult => {
	const coldSummary = summarizeMode([sample(cold), sample(cold)]);
	const hot = summarizeMode([sample(5, { cache: "HIT", queries: 0 })]);
	return {
		cold: coldSummary,
		failure: failureOf(coldSummary, hot),
		hot,
		method: "GET",
		notModified: null,
		path: template,
		template,
		...extra,
	};
};

test("classification skips mutations, admin and external routes but keeps read-only ones", () => {
	expect(classifyRoute({ method: "GET", path: "/dashboard/" })).toEqual({
		action: "measure",
		method: "GET",
	});
	expect(classifyRoute({ method: "GET", path: "/admin/users" }).action).toBe("skip");
	expect(classifyRoute({ method: "GET", path: "/open-finance/sync" }).action).toBe("skip");
	expect(classifyRoute({ method: "POST", path: "/transactions/" }).action).toBe("skip");
	expect(classifyRoute({ method: "DELETE", path: "/loans/:id" }).action).toBe("skip");
	expect(classifyRoute({ method: "POST", path: "/loans/:id/simulate" }).action).toBe("measure");
});

test("path resolution fills params, adds required queries and reports missing fixtures", () => {
	const params = routeParams("/credit-cards/:id/statements/:statementId", {
		card: "perf-card-01",
		statement: "perf-statement-01-01",
	});
	expect(resolvePath("/credit-cards/:id/statements/:statementId", params)).toEqual({
		missing: [],
		path: "/credit-cards/perf-card-01/statements/perf-statement-01-01",
	});
	expect(resolvePath("/loans/:id", routeParams("/loans/:id", {}))).toEqual({ missing: ["id"], path: null });
	expect(resolvePath("/monthly-budgets/summary", {}).path).toBe("/monthly-budgets/summary?month=2026-10");
	expect(
		resolvePath("/transactions/:id", routeParams("/transactions/:id", { transaction: "a/b" })).path,
	).toBe("/transactions/a%2Fb");
	expect(routeParams("/credit-cards/statement-owner/:statementId", { statement: "s" })).toEqual({
		statementId: "s",
	});
});

test("list responses yield first ids; empty lists yield none", () => {
	expect(firstId([{ id: "a" }])).toBe("a");
	expect(firstId({ items: [{ id: "b" }], total: 1 })).toBe("b");
	expect(firstId({ items: [] })).toBeUndefined();
	expect(firstId(null)).toBeUndefined();
});

test("summaries never turn missing metrics into zero", () => {
	expect(summarizeMode([sample(1), sample(2, { queries: null })]).queries).toBeNull();
	expect(quantile([5, 1, 3, 2, 4], 0.95)).toBe(5);
	expect(quantile([], 0.5)).toBeNull();
});

test("rankings sort descending, exclude failures and flag hot-path SQL", () => {
	const fast = result("/fast", 10);
	const slow = result("/slow", 900, { cold: summarizeMode([sample(900, { bytes: 5000, queries: 9 })]) });
	const broken = result("/broken", 5000, {
		cold: summarizeMode([sample(5000, { status: 500 })]),
		failure: "cold: HTTP 500",
	});
	const hotSql = result("/hot-sql", 20, {
		hot: summarizeMode([sample(150, { cache: "HIT", queries: 2 })]),
	});
	const all = [fast, slow, broken, hotSql];
	expect(rankSlowestCold(all).map(item => item.template)).toEqual(["/slow", "/hot-sql", "/fast"]);
	expect(rankMostQueries(all)[0]?.template).toBe("/slow");
	expect(rankLargestPayload(all)[0]?.template).toBe("/slow");
	expect(hotOffenders(all).map(item => item.template)).toEqual(["/hot-sql"]);
	expect(failures(all).map(item => item.template)).toEqual(["/broken"]);
});

test("merging runs takes medians per route and keeps worst-case query counts", () => {
	const run = (cold: number, queries: number) => [
		result("/a", cold, { cold: summarizeMode([sample(cold, { queries })]) }),
	];
	const [merged] = mergeRuns([run(100, 3), run(900, 5), run(200, 4)]);
	expect(merged?.runs).toBe(3);
	expect(merged?.cold.p95Ms).toBe(200);
	expect(merged?.cold.queries).toBe(5);
});
