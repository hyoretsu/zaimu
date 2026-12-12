import { expect, test } from "bun:test";
import { budgetMonthLabel, budgetPeriodLabel } from "./budget-period";

test("budgetPeriodLabel only describes plans that end or have not started", () => {
	const now = "2026-12";
	expect(budgetPeriodLabel({ endMonth: null, startMonth: "2025-01" }, now)).toBeUndefined();
	expect(budgetPeriodLabel({ endMonth: "2026-10", startMonth: "2026-02" }, now)).toBe(
		"Encerrado em out/2026",
	);
	expect(budgetPeriodLabel({ endMonth: "2026-12", startMonth: "2026-02" }, now)).toBe("Até dez/2026");
	expect(budgetPeriodLabel({ endMonth: null, startMonth: "2027-01" }, now)).toBe("A partir de jan/2027");
});

test("budgetMonthLabel writes the month in full", () => {
	expect(budgetMonthLabel("2026-03")).toBe("março de 2026");
});
