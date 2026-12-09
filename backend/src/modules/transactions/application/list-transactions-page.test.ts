import { describe, expect, test } from "bun:test";
import { HttpException } from "~/shared/errors";
import {
	decodeTransactionCursor,
	encodeTransactionCursor,
	groupItemsByDate,
	transactionPageFilterHash,
} from "./list-transactions-page";

describe("groupItemsByDate", () => {
	const items = [
		{ date: new Date("2026-09-22T00:00:00Z"), id: "a" },
		{ date: new Date("2026-09-21T00:00:00Z"), id: "b" },
		{ date: new Date("2026-09-22T00:00:00Z"), id: "c" },
	];

	test("matches filtering the page once per day, keeping page order", () => {
		const grouped = groupItemsByDate(items);
		for (const day of ["2026-09-22", "2026-09-21", "2026-09-20"])
			expect(grouped.get(day) ?? []).toEqual(
				items.filter(item => item.date.toISOString().slice(0, 10) === day),
			);
		expect(grouped.get("2026-09-22")?.map(item => item.id)).toEqual(["a", "c"]);
	});
});

describe("transaction page cursor", () => {
	test("round-trips stable ordering fields", () => {
		const filterHash = transactionPageFilterHash({ search: "mercado", type: "EXPENSE" });
		const payload = {
			createdAt: "2026-09-22 10:00:00.000",
			date: "2026-09-22",
			filterHash,
			id: "transaction-id",
			sourceRank: 0,
		};
		expect(decodeTransactionCursor(encodeTransactionCursor(payload), filterHash)).toEqual(payload);
	});

	test("rejects malformed cursors", () => {
		expect(() => decodeTransactionCursor("invalid", "hash")).toThrow(HttpException);
	});

	test("rejects a cursor reused with different filters", () => {
		const firstHash = transactionPageFilterHash({ type: "EXPENSE" });
		const cursor = encodeTransactionCursor({
			createdAt: "2026-09-22 10:00:00.000",
			date: "2026-09-22",
			filterHash: firstHash,
			id: "transaction-id",
			sourceRank: 1,
		});
		expect(() => decodeTransactionCursor(cursor, transactionPageFilterHash({ type: "INCOME" }))).toThrow(
			HttpException,
		);
	});
});
