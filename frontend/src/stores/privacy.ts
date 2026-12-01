import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface PrivacyState {
	/** Blurs every amount marked with `z-money` until the user reveals them again. */
	hideValues: boolean;
	toggleHideValues: () => void;
}

function applyHideValues(hidden: boolean) {
	if (typeof document !== "undefined") document.documentElement.dataset.hideValues = String(hidden);
}

export const usePrivacyStore = create<PrivacyState>()(
	persist(
		(set, get) => ({
			hideValues: false,
			toggleHideValues: () => {
				const hideValues = !get().hideValues;
				applyHideValues(hideValues);
				set({ hideValues });
			},
		}),
		{
			name: "zaimu-privacy",
			onRehydrateStorage: () => state => applyHideValues(state?.hideValues ?? false),
			partialize: state => ({ hideValues: state.hideValues }),
			storage: createJSONStorage(() => localStorage),
		},
	),
);
