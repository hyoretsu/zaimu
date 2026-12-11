import { describe, expect, test } from "bun:test";
import { INCREMENTAL_OVERLAP_MS, incrementalWindow } from "./incremental-window";

const checkpoint = new Date("2026-12-10T12:00:00.000Z");

describe("incrementalWindow", () => {
	test("reads the whole history until a binding has a checkpoint", () => {
		expect(incrementalWindow(null, false, null)).toBeNull();
	});
	test("starts one overlap before the checkpoint", () => {
		expect(incrementalWindow(checkpoint, false, null)).toEqual({
			fromUpdatedAt: new Date(checkpoint.getTime() - INCREMENTAL_OVERLAP_MS).toISOString(),
		});
	});
	test("a full run ignores the checkpoint", () => {
		expect(incrementalWindow(checkpoint, true, null)).toBeNull();
	});
	test("a webhook window wins over the checkpoint", () => {
		const window = { fromUpdatedAt: "2026-12-11T00:00:00Z" };
		expect(incrementalWindow(checkpoint, false, window)).toBe(window);
		expect(incrementalWindow(null, true, window)).toBe(window);
	});
});
