import { expect, test } from "bun:test";
import { previousDay } from "./previous-day";

test("steps back over month and year boundaries", () => {
	expect(previousDay("2026-12-18")).toBe("2026-12-17");
	expect(previousDay("2026-03-01")).toBe("2026-02-28");
	expect(previousDay("2027-01-01")).toBe("2026-12-31");
});
