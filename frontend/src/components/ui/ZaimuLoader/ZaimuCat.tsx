import type { CSSProperties } from "react";
import { CAT_RATIO, CAT_VIEW_BOX, catPaths } from "./cat-paths";

const part = (animation: string, origin = "center"): CSSProperties => ({
	animation,
	transformBox: "fill-box",
	transformOrigin: origin,
});

/**
 * The Zaimu cat. `asleep` turns the eyes into closed, downward arcs, `blink` sets the eye blink cycle, `ears` wiggles the ears in step with a hop, and `ghost` draws the
 * dim outline the fill loader pours the colored cat into.
 */
export function ZaimuCat({
	asleep = false,
	blink,
	ears,
	ghost = false,
	width,
}: {
	asleep?: boolean;
	blink?: string;
	ears?: string;
	ghost?: boolean;
	width: number;
}) {
	const features = ghost ? "rgba(142,146,229,.35)" : "#4e53b7";
	const closedEye: CSSProperties = {
		transform: "translateY(25%) scaleY(-.85)",
		transformBox: "fill-box",
		transformOrigin: "center",
	};
	const eye = asleep ? closedEye : blink ? part(`zlBlink ${blink} 0s infinite`) : undefined;
	const height = +(width * CAT_RATIO).toFixed(1);
	return (
		<svg
			aria-hidden="true"
			height={height}
			// Inline size wins over containers that resize every child svg (buttons force `size-4`).
			style={{ display: "block", flexShrink: 0, height, overflow: "visible", width }}
			viewBox={CAT_VIEW_BOX}
			width={width}
		>
			<path d={catPaths.head} fill={ghost ? "rgba(255,216,102,.1)" : "#ffd866"} />
			<path
				d={catPaths.earLeft}
				fill={features}
				style={ears ? part(`zlEarL ${ears} ease-in-out infinite`, "100% 100%") : undefined}
			/>
			<path
				d={catPaths.earRight}
				fill={features}
				style={ears ? part(`zlEarR ${ears} ease-in-out infinite`, "0% 100%") : undefined}
			/>
			<path d={catPaths.eyeLeft} fill={features} style={eye} />
			<path d={catPaths.eyeRight} fill={features} style={eye} />
			<path d={catPaths.mouth} fill={features} />
			<path d={catPaths.shade} fill="#000202" opacity={ghost ? 0 : 0.31} />
		</svg>
	);
}
