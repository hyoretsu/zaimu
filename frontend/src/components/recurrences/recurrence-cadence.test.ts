import { describe, expect, it } from "bun:test";
import { recurrenceCadence } from "./recurrence-cadence";

describe("recurrenceCadence", () => {
	it("names single-step cadences", () => {
		expect(recurrenceCadence({ interval: 1, unit: "MONTH" })).toBe("Mensal");
		expect(recurrenceCadence({ interval: null, unit: "WEEK" })).toBe("Semanal");
	});

	it("counts multi-step cadences", () => {
		expect(recurrenceCadence({ interval: 2, unit: "WEEK" })).toBe("A cada 2 semanas");
		expect(recurrenceCadence({ interval: 3, unit: "YEAR" })).toBe("A cada 3 anos");
	});
});
