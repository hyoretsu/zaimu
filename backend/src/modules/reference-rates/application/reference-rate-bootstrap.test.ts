import { beforeEach, expect, test } from "bun:test";
import { ensureReferenceRateBootstrapJobs, resetReferenceRateBootstrapMemo } from "./reference-rate-jobs";

type Request = NonNullable<Parameters<typeof ensureReferenceRateBootstrapJobs>[1]>;
const noon = new Date("2026-10-04T15:00:00Z");
const nextDay = new Date("2026-10-05T15:00:00Z");
const result = (state: string) => ({ progress: { state } }) as unknown as Awaited<ReturnType<Request>>;

beforeEach(resetReferenceRateBootstrapMemo);

test("skips the collection transaction while the window is settled", async () => {
	let calls = 0;
	const request: Request = async () => (calls++, result("COMPLETED"));
	await ensureReferenceRateBootstrapJobs(noon, request, () => 0);
	await ensureReferenceRateBootstrapJobs(noon, request, () => 60_000);
	expect(calls).toBe(1);
});

test("revalidates after the interval and when the reference date changes", async () => {
	let calls = 0;
	const request: Request = async () => (calls++, result("COMPLETED_WITH_GAPS"));
	await ensureReferenceRateBootstrapJobs(noon, request, () => 0);
	await ensureReferenceRateBootstrapJobs(noon, request, () => 31 * 60_000);
	await ensureReferenceRateBootstrapJobs(nextDay, request, () => 31 * 60_000 + 1);
	expect(calls).toBe(3);
});

test("keeps running every tick while units are unfinished", async () => {
	let calls = 0;
	const request: Request = async () => (calls++, result("RUNNING"));
	await ensureReferenceRateBootstrapJobs(noon, request, () => 0);
	await ensureReferenceRateBootstrapJobs(noon, request, () => 1);
	expect(calls).toBe(2);
});
