import { describe, expect, test } from "bun:test";
import { debtResourceId, writeNamespaces } from "./data-consistency";

describe("writeNamespaces", () => {
	test("scopes credit card writes to overview and card statements", () => {
		expect(writeNamespaces("/credit-cards/card-1/purchases")).toEqual([
			"accounts:detail",
			"accounts:list",
			"credit-cards:overview",
			"credit-cards:card-1:statements",
			"debts:events",
			"debts:overview",
			"dashboard",
			"transactions:list",
			"transactions:detail",
		]);
	});

	test("covers every scheduled and shared financial domain", () => {
		for (const path of [
			"/categories",
			"/debts/events",
			"/financial-account-yield-holidays",
			"/financial-account-yields",
			"/financial-institutions",
			"/loans",
			"/recurring",
			"/salaries",
			"/stores",
			"/subscriptions",
			"/sync",
		])
			expect(writeNamespaces(path).length).toBeGreaterThan(0);
	});

	test("loan simulation is a read-only preview that leaves every cache intact", () => {
		expect(writeNamespaces("/loans/loan-1/simulate")).toEqual([]);
		expect(writeNamespaces("/loans/loan-1/execute")).toContain("loans:detail");
	});

	test("includes import summary and detail generations", () => {
		expect(writeNamespaces("/transaction-imports/import-1/items/item-1/approve")).toContain(
			"imports:detail:import-1",
		);
	});

	test("fences every debt cache before a shared mutation", () => {
		expect(writeNamespaces("/debts/events/event-1")).toEqual([
			"debts:events",
			"debts:invitations",
			"debts:overview",
			"dashboard",
			"transactions:list",
			"transactions:detail",
		]);
	});

	test("refund import writes invalidate rewards, debts and consumption", () => {
		const namespaces = writeNamespaces("/credit-card-imports/import-1/items/item-1/approve-refund");
		for (const namespace of [
			"accounts:detail",
			"accounts:list",
			"debts:events",
			"debts:overview",
			"dashboard",
			"transactions:list",
		] as const)
			expect(namespaces).toContain(namespace);
	});

	test("currency preference changes fence cached defaults and both dashboard views", () => {
		expect(writeNamespaces("/currency-preferences/")).toEqual(["currencies:preferences", "dashboard"]);
	});

	test("ignores domains without declared cache dependencies", () => {
		expect(writeNamespaces("/auth/sign-in")).toEqual([]);
	});
});

describe("debtResourceId", () => {
	test("extracts shared debt resources for pre-mutation invalidation", () => {
		expect(debtResourceId("/debts/events/event-1")).toBe("event-1");
		expect(debtResourceId("/debts/people/person-1/invite")).toBe("person-1");
		expect(debtResourceId("/debts/events")).toBeUndefined();
	});
});

for (const domain of ["credit-card-imports", "transaction-imports"]) {
	test(`${domain} approvals invalidate recurrence reservations and forecasts`, () => {
		const namespaces = writeNamespaces(`/${domain}/import/items/item/approve`);
		for (const key of ["schedules:detail", "schedules:history", "schedules:overview"] as const)
			expect(namespaces).toContain(key);
	});
}
