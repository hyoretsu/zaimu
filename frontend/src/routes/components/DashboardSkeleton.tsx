import type { CSSProperties } from "react";

export const dashboardShimmer: CSSProperties = {
	animation: "zShim 1.5s ease-in-out infinite",
	background:
		"linear-gradient(90deg,rgba(255,255,255,.05) 25%,rgba(255,255,255,.13) 50%,rgba(255,255,255,.05) 75%)",
	backgroundSize: "200% 100%",
	display: "inline-block",
	verticalAlign: "middle",
};

/** Shimmering placeholder sized in em so it follows the text it replaces. */
export function DashboardSkeleton({
	height = "0.8em",
	radius = 8,
	style,
	width,
}: {
	height?: number | string;
	radius?: number;
	style?: CSSProperties;
	width: number | string;
}) {
	return (
		<span
			aria-hidden="true"
			style={{ ...dashboardShimmer, borderRadius: radius, height, width, ...style }}
		/>
	);
}
