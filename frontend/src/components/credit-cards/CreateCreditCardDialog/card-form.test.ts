import { describe, expect, it } from "bun:test";
import { lastFourInput, nextCardDates, stepDay } from "./card-form";

describe("stepDay", () => {
	it("wraps between 1 and 31", () => {
		expect(stepDay(1, -1)).toBe(31);
		expect(stepDay(31, 1)).toBe(1);
		expect(stepDay(10, 1)).toBe(11);
	});
});

describe("nextCardDates", () => {
	const today = new Date(2026, 11, 9);

	it("closes this month when the day is still ahead", () => {
		expect(nextCardDates(10, 17, today)).toEqual({ close: "10 dez", due: "17 dez" });
	});

	it("closes next month when the day already passed, crossing the year", () => {
		expect(nextCardDates(5, 12, today)).toEqual({ close: "5 jan", due: "12 jan" });
		expect(nextCardDates(9, 16, today)).toEqual({ close: "9 jan", due: "16 jan" });
	});

	it("puts the due date in the following month when its day comes first", () => {
		expect(nextCardDates(20, 5, today)).toEqual({ close: "20 dez", due: "5 jan" });
	});

	it("uses the last day of shorter months", () => {
		expect(nextCardDates(31, 10, new Date(2027, 1, 3))).toEqual({ close: "28 fev", due: "10 mar" });
	});
});

describe("lastFourInput", () => {
	it("stops typing at four digits", () => {
		expect(lastFourInput("12345", "1234")).toBe("1234");
		expect(lastFourInput("12a", "1")).toBe("12");
	});

	it("keeps the last four digits of a pasted number", () => {
		expect(lastFourInput("5162 9300 1234 4821", "")).toBe("4821");
	});
});
