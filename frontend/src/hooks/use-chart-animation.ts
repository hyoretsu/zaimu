import { useEffect, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

/** Recharts' default entry animation duration (ms), with a little margin. */
const ENTRY_ANIMATION_MS = 1600;

/**
 * Whether a Recharts chart should animate. The entry animation plays once on the first
 * mount; later data changes (period switches, input edits) update the chart immediately,
 * which avoids hundreds of requestAnimationFrame-driven commits. Never animates when the
 * user prefers reduced motion.
 */
export function useChartAnimation() {
	const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
	const [entering, setEntering] = useState(true);
	useEffect(() => {
		const timer = setTimeout(() => setEntering(false), ENTRY_ANIMATION_MS);
		return () => clearTimeout(timer);
	}, []);
	return entering && !reducedMotion;
}
