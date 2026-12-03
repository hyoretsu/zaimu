import { afterEach, expect, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ComputeBusyError, ComputeTimeoutError, offload } from "../offload";
import { StandbyWorkerPool } from "../standby-worker";
import type { FixtureJob } from "./standby-fixture.worker";

const fixture = new URL("./standby-fixture.worker.ts", import.meta.url);
const flushFile = join(tmpdir(), `zaimu-standby-flush-${process.pid}`);
const createWorker = (standby: boolean) => () =>
	new Worker(fixture, {
		env: {
			...(process.env as Record<string, string>),
			STANDBY_FIXTURE_FLUSH: flushFile,
			ZAIMU_COMPUTE_STANDBY: standby ? "1" : "0",
		},
	});
const pools: StandbyWorkerPool[] = [];
const newPool = (options: Partial<ConstructorParameters<typeof StandbyWorkerPool>[0]> = {}) => {
	const pool = new StandbyWorkerPool({
		backoffMs: [20, 40],
		create: createWorker(true),
		name: "fixture",
		size: 1,
		stopGraceMs: 2_000,
		...options,
	});
	pools.push(pool);
	return pool;
};
const run = <Output>(pool: StandbyWorkerPool, job: FixtureJob, timeoutMs = 10_000) =>
	pool.run<FixtureJob, Output>(job, { timeoutMs });
const settle = async (until: () => boolean, ms = 5_000) => {
	const deadline = Date.now() + ms;
	while (!until() && Date.now() < deadline) await Bun.sleep(10);
};

afterEach(async () => {
	await Promise.all(pools.splice(0).map(pool => pool.stop()));
	rmSync(flushFile, { force: true });
});

test("reuses the same pre-loaded worker across jobs", async () => {
	const pool = newPool();
	await pool.start();
	const first = await run<{ jobsHandled: number; pid: number }>(pool, { kind: "peek" });
	const second = await run<{ jobsHandled: number; pid: number }>(pool, { kind: "peek" });
	expect(first.used && second.used).toBe(true);
	if (!first.used || !second.used) return;
	expect(second.value.jobsHandled).toBe(first.value.jobsHandled + 1);
});

test("isolates business clock and results between jobs and users", async () => {
	const pool = newPool();
	await pool.start();
	const clocked = await run<{ businessNow: string }>(pool, {
		kind: "clock",
		timestamp: "2020-01-02T03:04:05.000Z",
	});
	const after = await run<{ businessNowIsReal: boolean }>(pool, { kind: "peek" });
	expect(clocked).toEqual({ used: true, value: { businessNow: "2020-01-02T03:04:05.000Z" } });
	expect(after.used && after.value.businessNowIsReal).toBe(true);
	// Interleaved users on one slot: each reply carries only its own user, in submission order.
	const users = ["a", "b", "c", "a", "b"];
	for (const user of users) {
		const reply = await run<{ user: string }>(pool, { kind: "echo", user });
		expect(reply.used && reply.value.user).toBe(user);
	}
});

test("never runs two jobs at once on a slot: the second falls back to the caller", async () => {
	const pool = newPool();
	await pool.start();
	const slow = run(pool, { kind: "sleep", ms: 150 });
	await Bun.sleep(20);
	expect(await run(pool, { kind: "peek" })).toEqual({ used: false });
	expect((await slow).used).toBe(true);
});

test("rethrows job errors with their name and keeps the worker usable", async () => {
	const pool = newPool();
	await pool.start();
	const error = await run(pool, { kind: "throw" }).then(
		() => undefined,
		(reason: Error) => reason,
	);
	expect(error?.name).toBe("FixtureError");
	expect(error?.message).toBe("fixture failure");
	expect((await run(pool, { kind: "peek" })).used).toBe(true);
});

test("recovers from a crash: the job falls back, then a new worker is started with backoff", async () => {
	const pool = newPool();
	await pool.start();
	const before = await run<{ pid: number; jobsHandled: number }>(pool, { kind: "peek" });
	expect(await run(pool, { kind: "crash" })).toEqual({ used: false });
	expect(pool.inspect()[0]!.failures).toBe(1);
	await settle(() => pool.inspect()[0]!.state === "idle");
	const after = await run<{ jobsHandled: number }>(pool, { kind: "peek" });
	expect(after.used).toBe(true);
	// A fresh worker restarts its job counter.
	if (before.used && after.used) expect(after.value.jobsHandled).toBe(1);
});

test("a job past its deadline kills and recreates the worker", async () => {
	const pool = newPool();
	await pool.start();
	const error = await run(pool, { kind: "hang" }, 100).then(
		() => undefined,
		(reason: Error) => reason,
	);
	expect(error).toBeInstanceOf(ComputeTimeoutError);
	await settle(() => pool.inspect()[0]!.state === "idle");
	expect((await run<{ jobsHandled: number }>(pool, { kind: "peek" })).used).toBe(true);
});

test("offload falls back to a disposable worker when the standby pool is unavailable", async () => {
	const stopped = newPool();
	await stopped.stop();
	const result = await offload<FixtureJob, { jobsHandled: number }>(
		createWorker(false),
		{ kind: "peek" },
		{ standby: stopped },
	);
	expect(result.jobsHandled).toBe(1);
	const empty = newPool(); // never started
	expect(
		(
			await offload<FixtureJob, { jobsHandled: number }>(
				createWorker(false),
				{ kind: "peek" },
				{ standby: empty },
			)
		).jobsHandled,
	).toBe(1);
});

test("offload keeps the concurrency limit with a standby pool", async () => {
	const pool = newPool();
	await pool.start();
	const busy = offload(createWorker(false), { kind: "sleep", ms: 200 } satisfies FixtureJob, {
		maxConcurrent: 1,
		standby: pool,
	});
	await Bun.sleep(30);
	const rejected = await offload(createWorker(false), { kind: "peek" } satisfies FixtureJob, {
		maxConcurrent: 1,
		queueMs: 0,
		standby: pool,
	}).then(
		() => undefined,
		(reason: Error) => reason,
	);
	expect(rejected).toBeInstanceOf(ComputeBusyError);
	await busy;
});

test("stop flushes telemetry in the worker and terminates it", async () => {
	const pool = newPool();
	await pool.start();
	await run(pool, { kind: "peek" });
	await pool.stop();
	expect(existsSync(flushFile)).toBe(true);
	expect(await run(pool, { kind: "peek" })).toEqual({ used: false });
});

test("a worker that never becomes ready is replaced and the pool stays usable", async () => {
	let attempts = 0;
	const pool = newPool({
		create: () => {
			attempts++;
			// First attempt never answers (no standby handshake); later ones are healthy.
			return attempts === 1
				? new Worker(new URL("data:text/javascript,setInterval(()=>{},1000)"))
				: createWorker(true)();
		},
		readyTimeoutMs: 150,
	});
	void pool.start();
	await settle(() => attempts >= 2 && pool.inspect()[0]?.state === "idle", 10_000);
	expect((await run(pool, { kind: "peek" })).used).toBe(true);
});
