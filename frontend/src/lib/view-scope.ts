import type { QueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useAuthStore } from "@/stores/auth";
import { resolveViewScope, useViewScopeStore, type ViewScope } from "@/stores/view-scope";

export const VIEW_HEADER = "X-Zaimu-View";

/** Only the overview lets the user choose a view; every other screen shows own and shared data together. */
const isOverviewPath = (pathname: string) => pathname === "/";

/** Scope applied to API requests right now; guests never use shared views. */
export function getActiveViewScope(): ViewScope {
	const { isAuthenticated, user } = useAuthStore.getState();
	const chosen = resolveViewScope(useViewScopeStore.getState(), isAuthenticated ? user?.id : null);
	if (!isAuthenticated) return chosen;
	return isOverviewPath(window.location.pathname) ? chosen : "all";
}

export function useActiveViewScope(): ViewScope {
	const userId = useAuthStore(state => (state.isAuthenticated ? state.user?.id : null));
	const chosen = useViewScopeStore(state => resolveViewScope(state, userId));
	const overview = useRouterState({ select: state => isOverviewPath(state.location.pathname) });
	return userId && !overview ? "all" : chosen;
}

/** The view the user picked for the overview, regardless of the current screen. */
export function useOverviewViewScope(): ViewScope {
	const userId = useAuthStore(state => (state.isAuthenticated ? state.user?.id : null));
	return useViewScopeStore(state => resolveViewScope(state, userId));
}

export function setActiveViewScope(scope: ViewScope) {
	const userId = useAuthStore.getState().user?.id;
	if (userId) useViewScopeStore.getState().setScope(userId, scope);
}

/**
 * Query keys are scoped by identity only, so cached data always belongs to the active view:
 * switching view cancels in-flight reads and drops identity-scoped data before refetching.
 */
export function configureViewScopeReset(
	client: QueryClient,
	router: { subscribe: (event: "onResolved", fn: () => void) => unknown },
) {
	let previous = getActiveViewScope();
	const reset = () => {
		const next = getActiveViewScope();
		if (next === previous) return;
		previous = next;
		// Shares and transfers do not depend on the view; keep them to avoid a loading flash.
		const viewIndependent = new Set(["account-transfers", "data-shares"]);
		const identityQueries = {
			predicate: (query: { queryKey: readonly unknown[] }) =>
				query.queryKey[0] === "identity" && !viewIndependent.has(String(query.queryKey[2])),
		};
		void client.cancelQueries(identityQueries).then(() => {
			client.removeQueries(identityQueries);
			void client.invalidateQueries();
		});
	};
	useViewScopeStore.subscribe(reset);
	useAuthStore.subscribe(reset);
	// Moving between the overview and other screens changes the effective view.
	router.subscribe("onResolved", reset);
}
