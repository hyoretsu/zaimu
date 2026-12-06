import type { CSSProperties } from "react";

/** Shimmer fill shared by every calendar placeholder (matches the design's `zcShim`). */
export const calendarShimmer: CSSProperties = {
	animation: "zcShim 1.5s ease-in-out infinite",
	background:
		"linear-gradient(90deg,rgba(255,255,255,.05) 25%,rgba(255,255,255,.13) 50%,rgba(255,255,255,.05) 75%)",
	backgroundSize: "200% 100%",
};
