export type IconMotionKind = "bank" | "flip" | "pop" | "ring" | "slide" | "spin" | "tick";

const EASE = "cubic-bezier(.45,0,.2,1)";
/** Interactive elements whose hover animates the icons they own. */
const HOSTS =
	'a,button,label,summary,article,[role="button"],[role="checkbox"],[role="menuitem"],[role="option"],[role="radio"],[role="switch"],[role="tab"]';
const SHAPES = "path,line,rect,circle,ellipse,polyline,polygon";
/** Icons are small glyphs; charts and illustrations are larger and keep still. */
const MAX_ICON_SIZE = 48;
const PART_DELAY = 80;
const PART_STAGGER = 90;
const PART_DURATION = 600;

const WHOLE: Record<IconMotionKind, Keyframe[]> = {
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
const PART: Keyframe[] = [
	{ transform: "translateY(0) scale(1)" },
	{ offset: 0.4, transform: "translateY(-1.5px) scale(1.08)" },
	{ offset: 0.7, transform: "translateY(.5px) scale(.97)" },
	{ transform: "translateY(0) scale(1)" },
];

export const isIconMotionKind = (value: string | undefined): value is IconMotionKind =>
	value !== undefined && Object.hasOwn(WHOLE, value);

export const wholeIconDuration = (kind: IconMotionKind) =>
	kind === "flip" ? 1100 : kind === "spin" ? 1200 : 1000;

/** How long an icon with `parts` shapes stays busy, so re-entering mid-animation does not restart it. */
export const iconMotionDuration = (kind: IconMotionKind, parts: number) =>
	Math.max(PART_DELAY + Math.max(parts - 1, 0) * PART_STAGGER + PART_DURATION, wholeIconDuration(kind));

const busy = new WeakSet<SVGSVGElement>();

function isIcon(svg: SVGSVGElement) {
	if (svg.parentElement?.closest("svg") || busy.has(svg)) return false;
	if (svg.closest(".recharts-wrapper,[data-no-icon-motion]")) return false;
	// Spinners already run their own CSS animation.
	if (svg.getAttribute("class")?.includes("animate-")) return false;
	const { height, width } = svg.getBoundingClientRect();
	return width > 0 && height > 0 && width <= MAX_ICON_SIZE && height <= MAX_ICON_SIZE;
}

function animateIcon(svg: SVGSVGElement) {
	const requested = svg.closest<HTMLElement>("[data-icon-motion]")?.dataset.iconMotion;
	const kind = isIconMotionKind(requested) ? requested : "pop";
	busy.add(svg);
	svg.style.transformBox = "fill-box";
	svg.style.transformOrigin = kind === "ring" ? "50% 10%" : "center";
	svg.style.overflow = "visible";
	const parts = svg.querySelectorAll<SVGGraphicsElement>(SHAPES);
	for (const [index, part] of parts.entries()) {
		part.style.transformBox = "fill-box";
		part.style.transformOrigin = "center";
		part.animate(PART, {
			delay: PART_DELAY + index * PART_STAGGER,
			duration: PART_DURATION,
			easing: EASE,
		});
	}
	svg.animate(WHOLE[kind], { duration: wholeIconDuration(kind), easing: EASE });
	setTimeout(() => busy.delete(svg), iconMotionDuration(kind, parts.length));
}

/** Icons the host owns directly: those inside a nested interactive element animate with that element instead. */
function ownedIcons(host: Element) {
	return [...host.querySelectorAll<SVGSVGElement>("svg")].filter(
		svg => svg.parentElement?.closest(HOSTS) === host && isIcon(svg),
	);
}

/**
 * Every icon in the app moves when hovered, through one delegated listener instead of one per icon.
 * Icons inside an interactive element play when the pointer enters that element; loose icons play
 * when the pointer enters the icon itself. Wrap an icon in `HoverIcon` to choose its motion.
 */
export function initializeIconHoverMotion() {
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	const onPointerOver = (event: PointerEvent) => {
		if (reducedMotion.matches || !(event.target instanceof Element)) return;
		const from = event.relatedTarget instanceof Node ? event.relatedTarget : null;
		const host = event.target.closest(HOSTS);
		if (host) {
			if (from && host.contains(from)) return;
			for (const svg of ownedIcons(host)) animateIcon(svg);
			return;
		}
		let svg = event.target.closest("svg");
		while (svg?.parentElement?.closest("svg")) svg = svg.parentElement.closest("svg");
		if (!svg || (from && svg.contains(from)) || !isIcon(svg)) return;
		animateIcon(svg);
	};
	document.addEventListener("pointerover", onPointerOver, { passive: true });
	return () => document.removeEventListener("pointerover", onPointerOver);
}
