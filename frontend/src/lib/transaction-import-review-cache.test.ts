import { describe, expect, it } from "bun:test";
import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import type { TransactionImport, TransactionImportItem, TransactionImportSummary } from "./api";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const {
	applyChangedImportItems,
	removeApprovedImportItems,
	withPendingImportCount,
	withReplacedImportItems,
	withoutImportItems,
} = await import("./transaction-import-review-cache");
const { queryKeys } = await import("./query-cache");

const item = (id: string, date: string, extra: Partial<TransactionImportItem> = {}) =>
	({
		createdAt: "2026-01-31T10:00:00.000Z",
		date: `${date}T00:00:00.000Z`,
		description: id,
		id,
		...extra,
	}) as TransactionImportItem;
const page = (items: TransactionImportItem[], hasMore: boolean, pendingItemCount = 6) =>
	({
		hasMore,
		id: "account:a",
		items,
		nextCursor: hasMore ? "cursor" : null,
		pendingItemCount,
	}) as TransactionImport;
const ids = (data: InfiniteData<TransactionImport>) => data.pages.map(p => p.items.map(row => row.id));
const pages = (...list: TransactionImport[]): InfiniteData<TransactionImport> => ({
	pageParams: list.map((_, index) => (index ? `c${index}` : undefined)),
	pages: list,
});
const summary = (id: string, pendingItemCount: number, createdAt: string) =>
	({ createdAt, id, pendingItemCount }) as TransactionImportSummary;

describe("transaction import review cache", () => {
	const loaded = () =>
		pages(
			page([item("e", "2026-01-30"), item("d", "2026-01-20")], true),
			page([item("c", "2026-01-15"), item("b", "2026-01-10")], true),
		);

	it("replaces loaded rows in place and ignores rows outside the loaded window", () => {
		const next = withReplacedImportItems(loaded(), [
			item("d", "2026-01-20", { description: "edited" }),
			item("z", "2026-01-20"),
		]);
		expect(ids(next)).toEqual([
			["e", "d"],
			["c", "b"],
		]);
		expect(next.pages[0]!.items[1]!.description).toBe("edited");
	});

	it("moves a row whose date changed to its place, or out of the window past the last loaded day", () => {
		const moved = withReplacedImportItems(loaded(), [item("b", "2026-01-25")]);
		expect(ids(moved)).toEqual([["e", "b", "d"], ["c"]]);
		const later = withReplacedImportItems(loaded(), [item("d", "2026-01-01")]);
		expect(ids(later)).toEqual([["e"], ["c", "b"]]);
		const complete = pages(page([item("e", "2026-01-30"), item("d", "2026-01-20")], false));
		expect(ids(withReplacedImportItems(complete, [item("e", "2026-01-01")]))).toEqual([["d", "e"]]);
	});

	it("removes approved rows and lowers the review's count once", () => {
		const next = withoutImportItems(loaded(), ["d", "b", "unloaded"]);
		expect(ids(next)).toEqual([["e"], ["c"]]);
		expect(next.pages.map(p => p.pendingItemCount)).toEqual([3, 6]);
		expect(withoutImportItems(loaded(), [])).toEqual(loaded());
	});

	it("keeps the pending list in server order after lowering a count", () => {
		const list = [
			summary("x", 2, "2026-01-02"),
			summary("y", 5, "2026-01-03"),
			summary("account:a", 6, "2026-01-05"),
		];
		expect(withPendingImportCount(list, "account:a", 4).map(row => row.id)).toEqual([
			"account:a",
			"x",
			"y",
		]);
		expect(withPendingImportCount(list, "account:a", 1)[1]).toMatchObject({
			id: "account:a",
			pendingItemCount: 5,
		});
		expect(withPendingImportCount(list, "missing", 1)).toBe(list);
	});

	it("applies results to the cache and only marks the pending list stale", async () => {
		const client = new QueryClient();
		const identity = "user:test" as const;
		const detail = queryKeys.transactionImports.detail(identity, "account:a");
		const pending = queryKeys.transactionImports.pending(identity);
		client.setQueryData(detail, loaded());
		client.setQueryData(pending, [summary("account:a", 6, "2026-01-05")]);
		removeApprovedImportItems(client, identity, "account:a", ["e"]);
		applyChangedImportItems(client, identity, "account:a", [
			item("d", "2026-01-20", { storeName: "Loja" }),
		]);
		const data = client.getQueryData<InfiniteData<TransactionImport>>(detail)!;
		expect(ids(data)).toEqual([["d"], ["c", "b"]]);
		expect(data.pages[0]!.items[0]!.storeName).toBe("Loja");
		expect(data.pages[0]!.pendingItemCount).toBe(5);
		expect(client.getQueryData<TransactionImportSummary[]>(pending)![0]!.pendingItemCount).toBe(5);
		expect(client.getQueryState(pending)?.isInvalidated).toBe(true);
		expect(client.getQueryState(detail)?.isInvalidated).toBe(false);
		client.clear();
	});
});
