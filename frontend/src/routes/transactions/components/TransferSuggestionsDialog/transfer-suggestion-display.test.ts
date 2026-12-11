import { describe, expect, it } from "bun:test";
import type { Transaction } from "@/lib/api";
import { formatPairCount, sortPairsNewestFirst, timeGap } from "./transfer-suggestion-display";

const pair = (id: string, date: string) => ({
	counterpart: { date, id: `${id}-b` } as Transaction,
	transaction: { date, id } as Transaction,
});

describe("transfer suggestion display", () => {
	it("labels the time gap between both sides", () => {
		expect(timeGap("22:08", "22:08:40")).toEqual({ label: "Mesmo horário", tone: "same" });
		expect(timeGap("21:01", "21:00")).toEqual({ label: "1 min de diferença", tone: "apart" });
		expect(timeGap("21:01", null)).toEqual({ label: "Sem horário", tone: "unknown" });
	});

	it("pluralizes the pair count", () => {
		expect(formatPairCount(1)).toBe("1 par");
		expect(formatPairCount(0)).toBe("0 pares");
		expect(formatPairCount(4)).toBe("4 pares");
	});

	it("lists the newest day first and keeps same-day order", () => {
		const sorted = sortPairsNewestFirst([
			pair("a", "2026-05-19"),
			pair("b", "2026-11-07T00:00:00.000Z"),
			pair("c", "2026-05-19"),
		]);
		expect(sorted.map(item => item.transaction.id)).toEqual(["b", "a", "c"]);
	});
});
