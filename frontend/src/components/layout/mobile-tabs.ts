export const mobileTabIds = ["overview", "transactions", "accounts", "creditCards", "more"] as const;

export type MobileTabId = (typeof mobileTabIds)[number];

export const mobileScreenPaths = [
	"/admin",
	"/admin/history",
	"/admin/institutions",
	"/admin/networks",
	"/admin/taxes",
	"/admin/users",
	"/",
	"/transactions",
	"/accounts",
	"/credit-cards",
	"/more",
	"/debts",
	"/loans",
	"/recurring",
	"/budget",
	"/settings",
	"/settings/bank-sync",
	"/settings/sharing",
	"/tools",
	"/tools/loan-comparison",
] as const;

export type MobileScreenPath = (typeof mobileScreenPaths)[number];
export type MobileTabRoutes = Record<MobileTabId, MobileScreenPath>;

export const mobileTabRoots = {
	accounts: "/accounts",
	creditCards: "/credit-cards",
	more: "/more",
	overview: "/",
	transactions: "/transactions",
} as const satisfies MobileTabRoutes;

/** Query-cache domains (second segment after the identity) owned by each tab's set of screens. */
export const mobileTabCacheDomains = {
	accounts: ["accounts", "account-yield-holidays", "account-yields", "balance-adjustments"],
	creditCards: ["credit-card-imports", "credit-card-statements", "credit-cards"],
	more: ["budgets", "debts", "loans", "recurring"],
	overview: ["dashboard"],
	transactions: ["stores", "tags", "transaction-imports", "transactions"],
} as const satisfies Record<MobileTabId, readonly string[]>;

const tabByScreen = {
	"/": "overview",
	"/accounts": "accounts",
	"/admin": "more",
	"/admin/history": "more",
	"/admin/institutions": "more",
	"/admin/networks": "more",
	"/admin/taxes": "more",
	"/admin/users": "more",
	"/budget": "more",
	"/credit-cards": "creditCards",
	"/debts": "more",
	"/loans": "more",
	"/more": "more",
	"/recurring": "more",
	"/settings": "more",
	"/settings/bank-sync": "more",
	"/settings/sharing": "more",
	"/tools": "more",
	"/tools/loan-comparison": "more",
	"/transactions": "transactions",
} as const satisfies Record<MobileScreenPath, MobileTabId>;

export interface MobileRoute {
	screenPath: MobileScreenPath;
	tabId: MobileTabId;
}

export function resolveMobileRoute(pathname: string): MobileRoute | null {
	const screenPath =
		pathname === "/salaries" || pathname === "/subscriptions"
			? "/recurring"
			: mobileScreenPaths.find(path => path === pathname.replace(/\/$/, "") || path === pathname);

	if (!screenPath) return null;
	return { screenPath, tabId: tabByScreen[screenPath] };
}

export function createMobileTabRoutes(pathname: string): MobileTabRoutes {
	return updateMobileTabRoute(mobileTabRoots, pathname);
}

export function resolveMobileTabDestination(
	routes: MobileTabRoutes,
	activeTabId: MobileTabId,
	targetTabId: MobileTabId,
): MobileScreenPath {
	return targetTabId === activeTabId ? mobileTabRoots[targetTabId] : routes[targetTabId];
}

export function updateMobileTabRoute(routes: MobileTabRoutes, pathname: string): MobileTabRoutes {
	const route = resolveMobileRoute(pathname);
	if (!route || routes[route.tabId] === route.screenPath) return routes;
	return { ...routes, [route.tabId]: route.screenPath };
}
