import { describe, expect, test } from "bun:test";
import {
	createMobileTabRoutes,
	type MobileRoute,
	type MobileTabId,
	mobileTabIds,
	mobileTabRoots,
	resolveMobileRoute,
	resolveMobileTabDestination,
	updateMobileTabRoute,
} from "./mobile-tabs";

describe("mobile tab routes", () => {
	test.each<readonly [string, MobileRoute["tabId"], MobileRoute["screenPath"]]>([
		["/", "overview", "/"],
		["/transactions", "transactions", "/transactions"],
		["/accounts", "accounts", "/accounts"],
		["/credit-cards", "creditCards", "/credit-cards"],
		["/more", "more", "/more"],
		["/admin", "more", "/admin"],
		["/admin/", "more", "/admin"],
		["/admin/history/", "more", "/admin/history"],
		["/admin/institutions/", "more", "/admin/institutions"],
		["/admin/networks/", "more", "/admin/networks"],
		["/admin/taxes", "more", "/admin/taxes"],
		["/admin/users", "more", "/admin/users"],
		["/debts", "more", "/debts"],
		["/loans", "more", "/loans"],
		["/recurring", "more", "/recurring"],
		["/budget/", "more", "/budget"],
		["/settings", "more", "/settings"],
		["/settings/sharing", "more", "/settings/sharing"],
		["/tools", "more", "/tools"],
		["/tools/", "more", "/tools"],
		["/tools/loan-comparison", "more", "/tools/loan-comparison"],
		["/salaries", "more", "/recurring"],
		["/subscriptions", "more", "/recurring"],
	])("classifies %s", (pathname, tabId, screenPath) => {
		expect(resolveMobileRoute(pathname)).toEqual({ screenPath, tabId });
	});

	test("rejects public and unknown routes", () => {
		expect(resolveMobileRoute("/auth")).toBeNull();
		expect(resolveMobileRoute("/unknown")).toBeNull();
	});

	test("starts every unvisited tab at its root", () => {
		expect(createMobileTabRoutes("/transactions")).toEqual(mobileTabRoots);
	});

	test.each<readonly [MobileTabId]>(mobileTabIds.map(tabId => [tabId] as const))(
		"returns the root when reselecting %s",
		tabId => {
			expect(resolveMobileTabDestination({ ...mobileTabRoots, more: "/recurring" }, tabId, tabId)).toBe(
				mobileTabRoots[tabId],
			);
		},
	);

	test("preserves the remembered screen when selecting an inactive tab", () => {
		const routes = { ...mobileTabRoots, more: "/recurring" } as const;
		expect(resolveMobileTabDestination(routes, "transactions", "more")).toBe("/recurring");
	});

	test("remembers admin subpages when switching tabs", () => {
		const routes = updateMobileTabRoute(mobileTabRoots, "/admin/taxes");
		const switched = updateMobileTabRoute(routes, "/transactions");
		expect(resolveMobileTabDestination(switched, "transactions", "more")).toBe("/admin/taxes");
		expect(updateMobileTabRoute(switched, "/admin").more).toBe("/admin");
	});

	test("remembers only the current screen for each tab", () => {
		const withDebts = updateMobileTabRoute(mobileTabRoots, "/debts");
		const withLoans = updateMobileTabRoute(withDebts, "/loans");
		const withTransactions = updateMobileTabRoute(withLoans, "/transactions");

		expect(withTransactions).toEqual({ ...mobileTabRoots, more: "/loans" });
		expect(withLoans).not.toBe(withDebts);
		expect(updateMobileTabRoute(withTransactions, "/transactions")).toBe(withTransactions);
	});
});
