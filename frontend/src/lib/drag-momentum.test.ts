import { describe, expect, it } from "bun:test";
import { decayVelocity, releaseVelocity } from "./drag-momentum";

describe("drag momentum", () => {
	it("measures the release speed over the last 100 ms only", () => {
		const samples = [
			{ time: 0, x: 0 },
			{ time: 400, x: 10 },
			{ time: 450, x: 60 },
			{ time: 500, x: 110 },
		];
		expect(releaseVelocity(samples, 510)).toBeCloseTo(1, 5);
	});

	it("falls back to the last two moves when the browser spaces them out", () => {
		const samples = [
			{ time: 0, x: 0 },
			{ time: 120, x: -24 },
			{ time: 240, x: -48 },
		];
		expect(releaseVelocity(samples, 250)).toBeCloseTo(-0.2, 5);
	});

	it("does not glide when the pointer was held still before release", () => {
		const samples = [
			{ time: 0, x: 0 },
			{ time: 50, x: 100 },
		];
		expect(releaseVelocity(samples, 400)).toBe(0);
	});

	it("is still when the pointer did not move or has no history", () => {
		expect(releaseVelocity([], 0)).toBe(0);
		expect(releaseVelocity([{ time: 10, x: 5 }], 20)).toBe(0);
	});

	it("caps flings and keeps the direction", () => {
		expect(
			releaseVelocity(
				[
					{ time: 0, x: 0 },
					{ time: 10, x: -500 },
				],
				12,
			),
		).toBe(-4);
	});

	it("slows down the same way at any frame rate", () => {
		const sixty = decayVelocity(decayVelocity(1, 1000 / 60), 1000 / 60);
		const thirty = decayVelocity(1, 2000 / 60);
		expect(thirty).toBeCloseTo(sixty, 10);
		expect(decayVelocity(1, 1000 / 60)).toBeCloseTo(0.95, 10);
	});
});
