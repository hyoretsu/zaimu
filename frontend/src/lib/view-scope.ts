import { useAuthStore } from "@/stores/auth";
import { resolveViewScope, useViewScopeStore, type ViewScope } from "@/stores/view-scope";

export const VIEW_HEADER = "X-Zaimu-View";

const chosenScope = (): ViewScope => {
	const { isAuthenticated, user } = useAuthStore.getState();
	return resolveViewScope(useViewScopeStore.getState(), isAuthenticated ? user?.id : null);
};

/**
 * Routes whose reads aggregate several accounts follow the chosen view. Everything else (accounts,
 * cards and their pickers) always lists the user's own data together with everything shared, each
 * item marked with its owner; only the totals on those screens follow the view (`scopeIncludesOwner`).
 */
const SCOPED_PATHS = ["/dashboard", "/loans", "/monthly-budgets", "/recurring", "/tags", "/transactions"];

const followsChosenScope = (url: string) =>
	SCOPED_PATHS.some(path => url === path || url.startsWith(`${path}/`) || url.startsWith(`${path}?`));

export function getRequestViewScope(url?: string): ViewScope {
	if (!useAuthStore.getState().isAuthenticated) return "own";
	return url && followsChosenScope(url) ? chosenScope() : "all";
}

/** Scope of the aggregated reads currently on screen; part of their query keys. */
export const getChosenViewScope = () => chosenScope();

/** Whether rows of `ownerId` (`""` for the user's own) belong to the chosen view. */
export const scopeIncludesOwner = (scope: ViewScope, ownerId: string) =>
	ownerId === "" || scope === "all" || scope === `user:${ownerId}`;

/** The view picked for the overview; subscribes the caller to changes. */
export function useOverviewViewScope(): ViewScope {
	const userId = useAuthStore(state => (state.isAuthenticated ? state.user?.id : null));
	return useViewScopeStore(state => resolveViewScope(state, userId));
}

export function setActiveViewScope(scope: ViewScope) {
	const userId = useAuthStore.getState().user?.id;
	if (userId) useViewScopeStore.getState().setScope(userId, scope);
}
