import type { ReactNode } from "react";
import type { IconMotionKind } from "@/lib/icon-hover-motion";

export type HoverIconKind = IconMotionKind;

/** Picks the hover motion of the icon inside; the global icon hover listener plays it. */
export function HoverIcon({ children, kind = "pop" }: { children: ReactNode; kind?: HoverIconKind }) {
	return (
		<span data-icon-motion={kind} style={{ alignItems: "center", display: "inline-flex", flexShrink: 0 }}>
			{children}
		</span>
	);
}
