import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { CreditCardImportSummary } from "./api";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const { upsertPendingCreditCardImport } = await import("./credit-card-import-cache");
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
