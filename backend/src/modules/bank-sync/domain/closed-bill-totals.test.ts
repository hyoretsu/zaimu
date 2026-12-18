import { expect, test } from "bun:test";
import { closedBillTotals } from "./closed-bill-totals";

const bill = (id: string, closingDate: string | undefined, totalAmount: number | undefined) => ({
	closingDate,
	dueDate: "2027-01-05",
	id,
	totalAmount,
});

test("only bills already closed with a total yield a statement total", () => {
	const result = closedBillTotals(
		[
			bill("closed", "2026-10-29", 59878.52),
			bill("closes-today", "2026-12-18", 10),
			bill("open", "2026-12-19", 99),
			bill("no-total", "2026-09-29", undefined),
			bill("no-closing", undefined, 5),
		],
		"2026-12-18",
	);
	expect(result).toEqual([
		{ amount: 59878.52, dueDate: "2027-01-05", statementDate: "2026-10-29" },
		{ amount: 10, dueDate: "2027-01-05", statementDate: "2026-12-18" },
	]);
});

test("invalid or inverted dates are ignored", () => {
	expect(
		closedBillTotals(
			[
				{ closingDate: "nope", dueDate: "2026-11-05", id: "a", totalAmount: 1 },
				{ closingDate: "2026-11-06", dueDate: "2026-11-05", id: "b", totalAmount: 2 },
			],
			"2026-12-18",
		),
	).toEqual([]);
});

test("a total with float noise or extra decimals is rounded to cents", () => {
	const [result] = closedBillTotals([bill("noisy", "2026-10-29", 1234.5600000001)], "2026-12-18");
	expect(result?.amount).toBe(1234.56);
});
