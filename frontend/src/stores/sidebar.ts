import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface SidebarState {
	/** Desktop sidebar shrunk to icons only (84px). */
	collapsed: boolean;
	toggleCollapsed: () => void;
}

export const useSidebarStore = create<SidebarState>()(
	persist(
		set => ({
			collapsed: false,
			toggleCollapsed: () => set(state => ({ collapsed: !state.collapsed })),
		}),
		{
			name: "zaimu-sidebar",
			partialize: state => ({ collapsed: state.collapsed }),
			storage: createJSONStorage(() => localStorage),
		},
	),
);
