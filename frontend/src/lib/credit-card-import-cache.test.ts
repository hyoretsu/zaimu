import { expect, test } from "bun:test";
import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import type { CreditCardImport, CreditCardImportItem, CreditCardImportSummary } from "./api";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const {
	applyCreditCardImportReviewChange,
	creditCardImportReviewCorrelationId,
	upsertPendingCreditCardImport,
} = await import("./credit-card-import-cache");
const { queryKeys } = await import("./query-cache");

const identity = "user:1" as const;
const key = queryKeys.creditCardImports.pending(identity);
const summary = (id: string, pendingItemCount: number): CreditCardImportSummary => ({
	creditCardId: "card",
	dueDate: "2026-12-20",
	fileName: `${id}.pdf`,
	id,
	pendingItemCount,
	statementDate: "2026-12-10",
});

test("a new pending import is placed in the server's order", () => {
	const client = new QueryClient();
	client.setQueryData(key, [summary("a", 1), summary("b", 3)]);
	upsertPendingCreditCardImport(client, identity, summary("c", 3));
	upsertPendingCreditCardImport(client, identity, summary("d", 9));
	expect(client.getQueryData<CreditCardImportSummary[]>(key)?.map(item => item.id)).toEqual([
		"a",
		"c",
		"b",
		"d",
	]);
});

test("an existing import is replaced in place or moved when its count changed", () => {
	const client = new QueryClient();
	client.setQueryData(key, [summary("a", 1), summary("b", 3)]);
	upsertPendingCreditCardImport(client, identity, { ...summary("a", 1), fileName: "renamed.pdf" });
	expect(client.getQueryData<CreditCardImportSummary[]>(key)?.[0]?.fileName).toBe("renamed.pdf");
	upsertPendingCreditCardImport(client, identity, summary("a", 5));
	expect(client.getQueryData<CreditCardImportSummary[]>(key)?.map(item => item.id)).toEqual(["b", "a"]);
});

test("a list that was never loaded stays unloaded", () => {
	const client = new QueryClient();
	upsertPendingCreditCardImport(client, identity, summary("a", 1));
	expect(client.getQueryData(key)).toBeUndefined();
});

const reviewItem = (id: string, description = id) =>
	({ description, duplicates: [], id }) as unknown as CreditCardImportItem;
const reviewPage = (ids: string[], pendingItemCount: number): CreditCardImport =>
	({
		dueDate: "2026-12-20",
		hasMore: false,
		id: "a",
		items: ids.map(id => reviewItem(id)),
		nextCursor: null,
		pendingItemCount,
		statementDate: "2026-12-10",
	}) as unknown as CreditCardImport;
const detailKey = queryKeys.creditCardImports.detail(identity, "a");
const loadedReview = (client: QueryClient) =>
	client.setQueryData<InfiniteData<CreditCardImport>>(detailKey, {
		pageParams: [undefined, "cursor"],
		pages: [reviewPage(["1", "2"], 5), reviewPage(["3", "4", "5"], 5)],
	});
const review = (client: QueryClient) => client.getQueryData<InfiniteData<CreditCardImport>>(detailKey)!;

test("a review change replaces and removes rows on every loaded page and patches both counts", () => {
	const client = new QueryClient();
	loadedReview(client);
	client.setQueryData(key, [summary("b", 1), summary("a", 5)]);
	applyCreditCardImportReviewChange(client, identity, "a", {
		dueDate: "2026-12-21",
		finished: false,
		items: [reviewItem("4", "edited"), reviewItem("missing")],
		pendingItemCount: 3,
		removedItemIds: ["1", "5"],
	});
	expect(review(client).pages.map(page => page.items.map(item => item.description))).toEqual([
		["2"],
		["3", "edited"],
	]);
	expect(review(client).pages.map(page => [page.pendingItemCount, page.dueDate])).toEqual([
		[3, "2026-12-21"],
		[3, "2026-12-21"],
	]);
	expect(client.getQueryData<CreditCardImportSummary[]>(key)).toEqual([
		summary("b", 1),
		{ ...summary("a", 3), dueDate: "2026-12-21" },
	]);
});

test("grouped results arriving out of order never raise the count back", () => {
	const client = new QueryClient();
	loadedReview(client);
	client.setQueryData(key, [summary("a", 5)]);
	applyCreditCardImportReviewChange(client, identity, "a", {
		finished: false,
		pendingItemCount: 3,
		removedItemIds: ["2"],
	});
	applyCreditCardImportReviewChange(client, identity, "a", {
		finished: false,
		pendingItemCount: 4,
		removedItemIds: ["1"],
	});
	expect(review(client).pages[0]?.items).toEqual([]);
	expect(review(client).pages[0]?.pendingItemCount).toBe(3);
	expect(client.getQueryData<CreditCardImportSummary[]>(key)?.[0]?.pendingItemCount).toBe(3);
});

test("a finished review leaves the pending list and drops its rows without reading them again", () => {
	const client = new QueryClient();
	loadedReview(client);
	client.setQueryData(key, [summary("a", 1), summary("b", 2)]);
	applyCreditCardImportReviewChange(client, identity, "a", {
		finished: true,
		pendingItemCount: 0,
		removedItemIds: ["1"],
	});
	expect(client.getQueryData(detailKey)).toBeUndefined();
	expect(client.getQueryData<CreditCardImportSummary[]>(key)?.map(item => item.id)).toEqual(["b"]);
});

test("each reviewed import keeps one correlation id so its actions share a batch", () => {
	expect(creditCardImportReviewCorrelationId("a")).toBe(creditCardImportReviewCorrelationId("a"));
	expect(creditCardImportReviewCorrelationId("a")).not.toBe(creditCardImportReviewCorrelationId("b"));
});
