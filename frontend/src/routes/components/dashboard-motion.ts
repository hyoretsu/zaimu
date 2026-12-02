import { type CSSProperties, useEffect, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

/** Staggers the entrance animation (`dash-rise`, `dash-grow`) of a dashboard block by its position. */
export const dashboardStagger = (index: number) => ({ "--i": index }) as CSSProperties;

/** Shared look of a row inside a dashboard list card. */
export const dashboardRowClass =
	"flex items-center gap-3 rounded-2xl border bg-muted/30 p-3 transition-colors duration-200 hover:border-foreground/20 hover:bg-muted/60";

/** Design accent (violet) and text colors of the dashboard. */
export const dashboardColors = {
	accent: "oklch(0.76 0.17 285)",
	dim: "#8b8b9e",
	muted: "#a3a3b4",
	text: "#f4f4f8",
	violet: "oklch(0.55 0.21 285)",
} as const;

/** Entrance animation shared by the dashboard blocks (`zIn` lives in index.css). */
export const dashboardEntrance = (delay = 0, duration = 0.6) =>
	`zIn ${duration}s ${delay}s cubic-bezier(.22,.8,.3,1) both`;

/** Amounts that blur when the user hides values (vars set on `<html>`). */
export const dashboardMoney: CSSProperties = {
	filter: "var(--zb)",
	opacity: "var(--zo)",
	transition: "filter .55s cubic-bezier(.22,.8,.3,1),opacity .55s ease",
};

/** Glass card used by the dashboard sections. */
export function dashboardGlassCard(mobile: boolean, extra: CSSProperties = {}): CSSProperties {
	return {
		animation: "zIn .7s cubic-bezier(.22,.8,.3,1) both",
		backdropFilter: "blur(32px) saturate(1.6)",
		background: "linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))",
		border: "1px solid rgba(255,255,255,.07)",
		borderRadius: 28,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,.08),inset 0 -1px 0 rgba(255,255,255,.04),0 24px 50px -32px rgba(0,0,0,.95)",
		display: "flex",
		flexDirection: "column",
		gap: mobile ? 14 : 18,
		lineHeight: "normal",
		overflow: "hidden",
		padding: mobile ? 18 : 24,
		position: "relative",
		WebkitBackdropFilter: "blur(32px) saturate(1.6)",
		...extra,
	};
}

/** The dashboard switches to its phone layout together with the app shell. */
export const useDashboardMobile = () => useMediaQuery("(max-width: 1023px)");

/** False on the first paint, true right after: lets bars animate from empty to their size. */
export function useEntered() {
	const [entered, setEntered] = useState(false);
	useEffect(() => {
		const frame = requestAnimationFrame(() => setEntered(true));
		return () => cancelAnimationFrame(frame);
	}, []);
	return entered;
}
