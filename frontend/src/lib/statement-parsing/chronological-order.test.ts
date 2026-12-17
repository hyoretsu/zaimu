import { expect, test } from "bun:test";
import { inChronologicalOrder } from "./chronological-order";

const order = (dates: (string | undefined)[]) =>
	inChronologicalOrder(
		dates.map((date, index) => ({ date, index })),
		item => item.date,
	).map(item => item.index);

test("puts the oldest statement first", () => {
	expect(order(["2026-03-10", "2026-01-10", "2026-02-10"])).toEqual([1, 2, 0]);
});

test("keeps undated statements last, in their original order", () => {
	expect(order([undefined, "2026-02-10", undefined, "2026-01-10"])).toEqual([3, 1, 0, 2]);
});

test("keeps equal dates in their original order", () => {
	expect(order(["2026-01-10", "2026-01-10"])).toEqual([0, 1]);
});
