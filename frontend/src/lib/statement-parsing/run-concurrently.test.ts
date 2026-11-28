import { expect, test } from "bun:test";
import { runConcurrently, statementParseConcurrency } from "./run-concurrently";

test("never exceeds the limit and preserves input order", async () => {
	let running = 0;
	let peak = 0;
	const promises = runConcurrently([30, 5, 20, 1, 10], 2, async (delay, index) => {
		peak = Math.max(peak, ++running);
		await new Promise(resolve => setTimeout(resolve, delay));
		running--;
		return index;
	});
	expect(await Promise.all(promises)).toEqual([0, 1, 2, 3, 4]);
	expect(peak).toBe(2);
});

test("one failure rejects only its own promise", async () => {
	const [first, second] = runConcurrently([1, 2], 2, async value => {
		if (value === 1) throw new Error("falhou");
		return value;
	});
	expect(first!.catch(error => (error as Error).message)).resolves.toBe("falhou");
	expect(await second).toBe(2);
});

test("reserves a core and caps the pool", () => {
	expect(statementParseConcurrency(1)).toBe(1);
	expect(statementParseConcurrency(4)).toBe(3);
	expect(statementParseConcurrency(32)).toBe(4);
});
