import { expect, test } from "bun:test";
import { amplification, idOf, type ProbeSample, runWriteProbe, type WriteProbe } from "./write-sweep-core";

const headers = (queries = 1) => ({
	"x-performance-auth-query-count": "0",
	"x-performance-business-query-count": String(queries),
	"x-performance-connection-wait-ms": "0",
	"x-performance-query-count": String(queries),
	"x-performance-request-id": "r",
	"x-performance-sql-duration-ms": "1",
	"x-performance-sql-elapsed-ms": "1",
});
const options = (requester: typeof fetch, iterations = 3) => ({
	base: new URL("http://127.0.0.1:3335"),
	cookies: ["fixture"],
	iterations,
	load: 1,
	requester,
});
const crud: WriteProbe = {
	actions: ["create", "delete"],
	name: "crud",
	routes: [],
	run: async context => {
		const id = idOf(await context.call("create", "/things/", "POST", { name: context.label }));
		context.defer("cleanup", () => context.call("cleanup", `/things/${id}`, "DELETE", undefined, false));
		await context.call("delete", `/things/${id}`, "DELETE");
	},
};

test("a complete run passes and measures only the named actions", async () => {
	const seen: string[] = [];
	const requester = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		seen.push(`${init?.method} ${new URL(String(input)).pathname}`);
		return Response.json({ id: "thing" }, { headers: headers() });
	}) as unknown as typeof fetch;
	const result = await runWriteProbe(crud, options(requester));
	expect(result.passed).toBeTrue();
	expect(result.actions.create?.count).toBe(3);
	expect(result.samples.every(sample => sample.method && sample.path)).toBeTrue();
	// Deferred cleanup also runs (unmeasured) after a successful body.
	expect(seen.filter(item => item === "DELETE /things/thing")).toHaveLength(6);
});

test("missing telemetry on a successful response never passes", async () => {
	const requester = (async () => Response.json({ id: "thing" })) as unknown as typeof fetch;
	const result = await runWriteProbe(crud, options(requester));
	expect(result.errors).toHaveLength(0);
	expect(result.passed).toBeFalse();
	expect(result.actions.create?.maxQueries).toBeNull();
});

test("cleanup runs after a failed assertion in reverse order and a failed cleanup fails the probe", async () => {
	const order: string[] = [];
	const probe: WriteProbe = {
		actions: ["create"],
		name: "failing",
		routes: [],
		run: async context => {
			context.defer("first", async () => void order.push("first"));
			context.defer("second", async () => {
				order.push("second");
				throw new Error("boom");
			});
			await context.call("create", "/things/", "POST", {});
			throw new Error("assertion failed");
		},
	};
	const requester = (async () =>
		Response.json({ id: "x" }, { headers: headers() })) as unknown as typeof fetch;
	const result = await runWriteProbe(probe, options(requester, 1));
	expect(order).toEqual(["second", "first"]);
	expect(result.errors.map(error => error.phase)).toEqual(["scenario", "cleanup"]);
	expect(result.passed).toBeFalse();
});

test("HTTP failure in a measured request is recorded and fails the probe while cleanup still runs", async () => {
	let cleaned = 0;
	const requester = (async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		if (init?.method === "DELETE") {
			cleaned++;
			return Response.json({}, { headers: headers() });
		}
		return Response.json({ message: "no" }, { headers: headers(), status: 500 });
	}) as unknown as typeof fetch;
	const probe: WriteProbe = {
		...crud,
		run: async context => {
			context.defer("cleanup", () => context.call("cleanup", "/things/x", "DELETE", undefined, false));
			await context.call("create", "/things/", "POST", {});
		},
	};
	const result = await runWriteProbe(probe, options(requester, 2));
	expect(cleaned).toBe(2);
	expect(result.passed).toBeFalse();
	expect(result.errors).toHaveLength(2);
});

test("a missing expected action fails even when every present sample is fine", async () => {
	const probe: WriteProbe = {
		...crud,
		actions: ["create", "edit"],
		run: async context => void (await context.call("create", "/t/", "POST", {})),
	};
	const requester = (async () =>
		Response.json({ id: "x" }, { headers: headers() })) as unknown as typeof fetch;
	expect((await runWriteProbe(probe, options(requester))).passed).toBeFalse();
});

test("setup and cleanup calls are never measured and identities are prefix-scoped", async () => {
	const requested: string[] = [];
	const requester = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		requested.push(`${init?.method} ${new URL(String(input)).pathname}`);
		return Response.json({ id: "created" }, { headers: headers() });
	}) as unknown as typeof fetch;
	const probe: WriteProbe = {
		actions: ["edit"],
		name: "base",
		routes: [],
		run: async ({ call }) => {
			await call("setup", "/things/", "POST", {}, false);
			await call("edit", "/things/perf-created", "PATCH", {});
			await call("cleanup", "/things/created", "DELETE", undefined, false);
		},
	};
	const result = await runWriteProbe(probe, { ...options(requester), cookies: ["a", "b"], load: 2 });
	expect(result.samples.every(sample => sample.action === "edit")).toBeTrue();
	expect(result.samples).toHaveLength(3);
	expect(requested).toContain("PATCH /things/p1-created");
	expect(result.passed).toBeTrue();
});

const sample = (size: number, queries: number | null, rows?: number): ProbeSample =>
	({
		action: "create",
		durationMs: 10,
		index: 0,
		queries,
		rowsWritten: rows ?? null,
		size,
		user: 0,
	}) as ProbeSample;

test("amplification reports marginal queries and rows per item and flags superlinear growth", () => {
	const flat = amplification([sample(1, 5, 6), sample(12, 7, 17)], "create", [1, 12], 2);
	expect(flat.marginalQueriesPerItem).toBeCloseTo(2 / 11);
	expect(flat.marginalRowsPerItem).toBe(1);
	expect(flat.flagged).toBeFalse();
	const growing = amplification([sample(1, 5), sample(12, 60)], "create", [1, 12], 2);
	expect(growing.marginalQueriesPerItem).toBe(5);
	expect(growing.flagged).toBeTrue();
});

test("amplification with missing query metrics is incomplete and flagged, never zero growth", () => {
	const result = amplification([sample(1, 5), sample(12, null)], "create", [1, 12], 2);
	expect(result.marginalQueriesPerItem).toBeNull();
	expect(result.incomplete).not.toBeNull();
	expect(result.flagged).toBeTrue();
});
