import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/** `own` (default), every accepted share (`all`) or a single owner (`user:<id>`). */
export type ViewScope = "all" | "own" | `user:${string}`;

interface ViewScopeState {
	/** User the persisted scope belongs to; any other signed-in user starts on `own`. */
	owner: null | string;
	scope: ViewScope;
	setScope: (owner: string, scope: ViewScope) => void;
}

export const useViewScopeStore = create<ViewScopeState>()(
	persist(
		set => ({
			owner: null,
			scope: "own",
			setScope: (owner, scope) => set({ owner, scope }),
		}),
		{ name: "zaimu-view-scope", storage: createJSONStorage(() => localStorage) },
	),
);

/** Scope for the given signed-in user; guests and other users always see their own data. */
export const resolveViewScope = (
	state: Pick<ViewScopeState, "owner" | "scope">,
	userId: null | string | undefined,
): ViewScope => (userId && state.owner === userId ? state.scope : "own");
