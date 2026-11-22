import { useAuthStore } from "@/stores/auth";
import { resolveViewScope, useViewScopeStore, type ViewScope } from "@/stores/view-scope";

export const VIEW_HEADER = "X-Zaimu-View";

const chosenScope = (): ViewScope => {
	const { isAuthenticated, user } = useAuthStore.getState();
	return resolveViewScope(useViewScopeStore.getState(), isAuthenticated ? user?.id : null);
};

/**
 * The chosen view only shapes the overview's aggregates. Everywhere else the signed-in user sees
 * their own data together with everything shared with them, each item marked with its owner.
 */
export function getRequestViewScope(url?: string): ViewScope {
	if (!useAuthStore.getState().isAuthenticated) return "own";
	return url?.startsWith("/dashboard") && window.location.pathname === "/" ? chosenScope() : "all";
}

/** Scope of the overview aggregates currently on screen; part of their query keys. */
export const getDashboardViewScope = () => getRequestViewScope("/dashboard");

/** The view picked for the overview; subscribes the caller to changes. */
export function useOverviewViewScope(): ViewScope {
	const userId = useAuthStore(state => (state.isAuthenticated ? state.user?.id : null));
	return useViewScopeStore(state => resolveViewScope(state, userId));
}

export function setActiveViewScope(scope: ViewScope) {
	const userId = useAuthStore.getState().user?.id;
	if (userId) useViewScopeStore.getState().setScope(userId, scope);
}
