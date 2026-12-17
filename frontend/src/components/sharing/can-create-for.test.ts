import { describe, expect, test } from "bun:test";
import type { DataShareRule } from "@/lib/api/data-shares";
import { canCreateFor, canEditDebts, canViewDebts } from "./can-create-for";

const rule = (overrides: Partial<DataShareRule>): DataShareRule => ({
	entityId: null,
	entityType: null,
	id: crypto.randomUUID(),
	institutionId: null,
	label: null,
	permission: "EDIT",
	resourceType: null,
	scope: "ALL",
	tag: null,
	...overrides,
});
const share = (...rules: DataShareRule[]) => ({ rules });

describe("canCreateFor", () => {
	test("EDIT on ALL covers every kind and account type", () => {
		const all = share(rule({ scope: "ALL" }));
		for (const kind of ["BUDGET", "FINANCIAL_ACCOUNT", "LOAN", "RECURRENCE"] as const)
			expect(canCreateFor(all, kind)).toBe(true);
		expect(canCreateFor(all, "FINANCIAL_ACCOUNT", { accountType: "REWARDS", institutionId: null })).toBe(
			true,
		);
	});

	test("VIEW rules never allow creating", () => {
		const view = share(
			rule({ permission: "VIEW", scope: "ALL" }),
			rule({ permission: "VIEW", resourceType: "LOANS", scope: "RESOURCE_TYPE" }),
		);
		expect(canCreateFor(view, "LOAN")).toBe(false);
		expect(canCreateFor(view, "FINANCIAL_ACCOUNT")).toBe(false);
	});

	test("CHECKING_ACCOUNTS covers checking and cash accounts only", () => {
		const checking = share(rule({ resourceType: "CHECKING_ACCOUNTS", scope: "RESOURCE_TYPE" }));
		expect(canCreateFor(checking, "FINANCIAL_ACCOUNT", { accountType: "CHECKING" })).toBe(true);
		expect(canCreateFor(checking, "FINANCIAL_ACCOUNT", { accountType: "CASH" })).toBe(true);
		expect(canCreateFor(checking, "FINANCIAL_ACCOUNT", { accountType: "SAVINGS" })).toBe(false);
		expect(canCreateFor(checking, "LOAN")).toBe(false);
	});

	test.each([
		["SAVINGS", "SAVINGS"],
		["INVESTMENTS", "INVESTMENT"],
		["CREDIT_CARDS", "CREDIT_CARD"],
		["REWARDS", "REWARDS"],
	] as const)("%s covers %s accounts", (resourceType, accountType) => {
		const typed = share(rule({ resourceType, scope: "RESOURCE_TYPE" }));
		expect(canCreateFor(typed, "FINANCIAL_ACCOUNT", { accountType })).toBe(true);
		expect(canCreateFor(typed, "FINANCIAL_ACCOUNT", { accountType: "CHECKING" })).toBe(false);
	});

	test.each([
		["LOANS", "LOAN"],
		["BUDGETS", "BUDGET"],
		["RECURRING", "RECURRENCE"],
	] as const)("%s covers %s only", (resourceType, kind) => {
		const typed = share(rule({ resourceType, scope: "RESOURCE_TYPE" }));
		expect(canCreateFor(typed, kind)).toBe(true);
		expect(canCreateFor(typed, "FINANCIAL_ACCOUNT")).toBe(false);
		for (const other of ["BUDGET", "LOAN", "RECURRENCE"] as const)
			if (other !== kind) expect(canCreateFor(typed, other)).toBe(false);
	});

	test("crypto accounts have no resource-type share, only ALL and institution rules", () => {
		for (const resourceType of ["CHECKING_ACCOUNTS", "INVESTMENTS", "SAVINGS"] as const)
			expect(
				canCreateFor(share(rule({ resourceType, scope: "RESOURCE_TYPE" })), "FINANCIAL_ACCOUNT", {
					accountType: "CRYPTO",
				}),
			).toBe(false);
		expect(
			canCreateFor(share(rule({ scope: "ALL" })), "FINANCIAL_ACCOUNT", { accountType: "CRYPTO" }),
		).toBe(true);
	});

	test("INSTITUTION covers non-rewards accounts of that institution", () => {
		const bank = share(rule({ institutionId: "bank", scope: "INSTITUTION" }));
		expect(
			canCreateFor(bank, "FINANCIAL_ACCOUNT", { accountType: "SAVINGS", institutionId: "bank" }),
		).toBe(true);
		expect(
			canCreateFor(bank, "FINANCIAL_ACCOUNT", { accountType: "CREDIT_CARD", institutionId: "bank" }),
		).toBe(true);
		expect(
			canCreateFor(bank, "FINANCIAL_ACCOUNT", { accountType: "REWARDS", institutionId: "bank" }),
		).toBe(false);
		expect(
			canCreateFor(bank, "FINANCIAL_ACCOUNT", { accountType: "CHECKING", institutionId: "other" }),
		).toBe(false);
		expect(
			canCreateFor(bank, "FINANCIAL_ACCOUNT", { accountType: "CHECKING", institutionId: null }),
		).toBe(false);
		expect(canCreateFor(bank, "LOAN")).toBe(false);
		expect(canCreateFor(bank, "BUDGET")).toBe(false);
	});

	test("ENTITY and TAG rules never cover new root entities", () => {
		const scoped = share(
			rule({ entityId: "loan", entityType: "LOAN", scope: "ENTITY" }),
			rule({ entityId: "acc", entityType: "FINANCIAL_ACCOUNT", scope: "ENTITY" }),
			rule({ scope: "TAG", tag: "tag" }),
		);
		for (const kind of ["BUDGET", "FINANCIAL_ACCOUNT", "LOAN", "RECURRENCE"] as const)
			expect(canCreateFor(scoped, kind)).toBe(false);
	});

	test("unknown detail is optimistic while full detail is checked strictly", () => {
		const savings = share(rule({ resourceType: "SAVINGS", scope: "RESOURCE_TYPE" }));
		expect(canCreateFor(savings, "FINANCIAL_ACCOUNT")).toBe(true);
		expect(canCreateFor(savings, "FINANCIAL_ACCOUNT", { institutionId: "bank" })).toBe(true);
		expect(
			canCreateFor(savings, "FINANCIAL_ACCOUNT", { accountType: "CHECKING", institutionId: "bank" }),
		).toBe(false);

		const bank = share(rule({ institutionId: "bank", scope: "INSTITUTION" }));
		expect(canCreateFor(bank, "FINANCIAL_ACCOUNT")).toBe(true);
		expect(canCreateFor(bank, "FINANCIAL_ACCOUNT", { accountType: "CHECKING" })).toBe(true);
		expect(canCreateFor(bank, "FINANCIAL_ACCOUNT", { accountType: "REWARDS" })).toBe(false);
	});

	test("a share without rules covers nothing", () => {
		expect(canCreateFor(share(), "FINANCIAL_ACCOUNT")).toBe(false);
	});
});

describe("debt ledger access", () => {
	test("only an everything rule exposes the ledger, and only EDIT lets the recipient change it", () => {
		expect(canViewDebts(share(rule({ permission: "VIEW", scope: "ALL" })))).toBe(true);
		expect(canEditDebts(share(rule({ permission: "VIEW", scope: "ALL" })))).toBe(false);
		expect(canEditDebts(share(rule({ permission: "EDIT", scope: "ALL" })))).toBe(true);
		const narrow = share(
			rule({ resourceType: "LOANS", scope: "RESOURCE_TYPE" }),
			rule({ institutionId: "inst", scope: "INSTITUTION" }),
			rule({ entityId: "a", entityType: "LOAN", scope: "ENTITY" }),
			rule({ scope: "TAG", tag: "casa" }),
		);
		expect(canViewDebts(narrow)).toBe(false);
		expect(canEditDebts(narrow)).toBe(false);
	});
});
