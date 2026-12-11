import { type ReactNode, useEffect, useRef } from "react";

export type HoverIconKind = "bank" | "flip" | "pop" | "ring" | "slide" | "spin" | "tick";

const EASE = "cubic-bezier(.45,0,.2,1)";
const KEYFRAMES: Record<string, Keyframe[]> = {
	bank: [
		{ transform: "translateY(0)" },
		{ offset: 0.4, transform: "translateY(-3px)" },
		{ transform: "translateY(0)" },
	],
	flip: [{ transform: "perspective(80px) rotateY(0)" }, { transform: "perspective(80px) rotateY(360deg)" }],
	pop: [
		{ transform: "translateY(0)" },
		{ offset: 0.4, transform: "translateY(-3px)" },
		{ transform: "translateY(0)" },
	],
	ring: [
		{ transform: "rotate(0)" },
		{ offset: 0.15, transform: "rotate(18deg)" },
		{ offset: 0.35, transform: "rotate(-15deg)" },
		{ offset: 0.55, transform: "rotate(10deg)" },
		{ offset: 0.75, transform: "rotate(-6deg)" },
		{ transform: "rotate(0)" },
	],
	slide: [
		{ transform: "translateX(0)" },
		{ offset: 0.35, transform: "translateX(4px)" },
		{ offset: 0.7, transform: "translateX(-2px)" },
		{ transform: "translateX(0)" },
	],
	spin: [{ transform: "rotate(0)" }, { transform: "rotate(180deg)" }],
	tick: [
		{ transform: "rotate(0)" },
		{ offset: 0.3, transform: "rotate(-10deg)" },
		{ offset: 0.65, transform: "rotate(6deg)" },
		{ transform: "rotate(0)" },
	],
};

/** Subtle per-part bounce, like Lordicon's hover: shapes move but never disappear. */
const PART_KEYFRAMES: Keyframe[] = [
	{ transform: "translateY(0) scale(1)" },
	{ offset: 0.4, transform: "translateY(-1.5px) scale(1.08)" },
	{ offset: 0.7, transform: "translateY(.5px) scale(.97)" },
	{ transform: "translateY(0) scale(1)" },
];

/** Plays the icon's motion when the pointer enters the closest button/link/article, like the design. */
export function HoverIcon({ children, kind = "pop" }: { children: ReactNode; kind?: HoverIconKind }) {
	const ref = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		const holder = ref.current;
		const host = holder?.closest("button,a,article");
		const svg = holder?.querySelector("svg");
		if (!(host && svg)) return;
		svg.style.transformOrigin = kind === "ring" ? "50% 10%" : "center";
		svg.style.transformBox = "fill-box";
		svg.style.overflow = "visible";
		let busy = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const onEnter = () => {
			if (busy) return;
			busy = true;
			const parts = [...svg.querySelectorAll("path,line,rect,circle,polyline,polygon")];
			for (const [index, part] of parts.entries()) {
				const shape = part as SVGGraphicsElement;
				shape.style.transformBox = "fill-box";
				shape.style.transformOrigin = "center";
				shape.animate(PART_KEYFRAMES, { delay: 80 + index * 90, duration: 600, easing: EASE });
			}
			svg.animate(KEYFRAMES[kind] ?? KEYFRAMES.pop, {
				duration: kind === "flip" ? 1100 : kind === "spin" ? 1200 : 1000,
				easing: EASE,
			});
			timer = setTimeout(
				() => {
					busy = false;
				},
				Math.max(80 + (parts.length - 1) * 90 + 600, 1200),
			);
		};
		host.addEventListener("pointerenter", onEnter);
		return () => {
			host.removeEventListener("pointerenter", onEnter);
			if (timer) clearTimeout(timer);
		};
	}, [kind]);
	return (
		<span ref={ref} style={{ alignItems: "center", display: "inline-flex", flexShrink: 0 }}>
			{children}
		</span>
	);
}
