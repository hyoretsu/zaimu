import type { CSSProperties } from "react";

/** Staggers the entrance animation (`dash-rise`, `dash-grow`) of a dashboard block by its position. */
export const dashboardStagger = (index: number) => ({ "--i": index }) as CSSProperties;

/** Shared look of a row inside a dashboard list card. */
export const dashboardRowClass =
	"flex items-center gap-3 rounded-2xl border bg-muted/30 p-3 transition-colors duration-200 hover:border-foreground/20 hover:bg-muted/60";
