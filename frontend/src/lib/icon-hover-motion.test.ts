import { describe, expect, it } from "bun:test";
import { iconMotionDuration, isIconMotionKind, wholeIconDuration } from "./icon-hover-motion";

describe("icon hover motion", () => {
	it("accepts only known motion kinds", () => {
		expect(isIconMotionKind("spin")).toBe(true);
		expect(isIconMotionKind("ring")).toBe(true);
		expect(isIconMotionKind("fade")).toBe(false);
		expect(isIconMotionKind("toString")).toBe(false);
		expect(isIconMotionKind(undefined)).toBe(false);
	});

	it("keeps an icon busy until both the whole-icon and per-part motions end", () => {
		expect(wholeIconDuration("pop")).toBe(1000);
		expect(iconMotionDuration("pop", 1)).toBe(1000);
		expect(iconMotionDuration("spin", 0)).toBe(1200);
		expect(iconMotionDuration("pop", 8)).toBe(80 + 7 * 90 + 600);
	});
});
