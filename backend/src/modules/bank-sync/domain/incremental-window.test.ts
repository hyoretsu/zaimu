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
	test("a webhook hint without a checkpoint reads the whole history", () => {
		expect(incrementalWindow(null, false, { fromUpdatedAt: "2026-12-11T00:00:00Z" })).toBeNull();
	});
	test("a webhook hint after the checkpoint still starts at the checkpoint, recovering missed webhooks", () => {
		expect(incrementalWindow(checkpoint, false, { fromUpdatedAt: "2026-12-11T00:00:00Z" })).toEqual({
			fromUpdatedAt: new Date(checkpoint.getTime() - INCREMENTAL_OVERLAP_MS).toISOString(),
		});
	});
	test("a webhook hint before the checkpoint starts earlier", () => {
		expect(incrementalWindow(checkpoint, false, { fromUpdatedAt: "2026-01-01T00:00:00.000Z" })).toEqual({
			fromUpdatedAt: "2026-01-01T00:00:00.000Z",
		});
	});
	test("an unparsable hint is ignored", () => {
		expect(incrementalWindow(checkpoint, false, { fromUpdatedAt: "nope" })).toEqual({
			fromUpdatedAt: new Date(checkpoint.getTime() - INCREMENTAL_OVERLAP_MS).toISOString(),
		});
	});
});
