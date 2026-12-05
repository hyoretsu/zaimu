import type { DataShareColor } from "@/lib/api/data-shares";
import { ensureContrast, isHexColor, mixHex } from "@/lib/color";

/**
 * Tailwind needs literal class names, so every preset spells out its badge and stripe.
 * Each shade is picked per theme so the stripe/swatch keeps at least 3:1 against the card
 * (600 on light cards, 400 on dark ones) and the badge text keeps at least 4.5:1.
 * Blues and purples are left out on purpose: they are indistinguishable from the app's
 * own primary colour and from the card headers.
 */
export const ownerPalette = {
	amber: {
		badge: "border-amber-600/40 bg-amber-500/10 text-amber-700 dark:border-amber-400/40 dark:text-amber-300",
		stripe: "border-l-amber-600 dark:border-l-amber-400",
		swatch: "bg-amber-600 dark:bg-amber-400",
	},
	emerald: {
		badge: "border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/40 dark:text-emerald-300",
		stripe: "border-l-emerald-600 dark:border-l-emerald-400",
		swatch: "bg-emerald-600 dark:bg-emerald-400",
	},
	orange: {
		badge: "border-orange-600/40 bg-orange-500/10 text-orange-700 dark:border-orange-400/40 dark:text-orange-300",
		stripe: "border-l-orange-600 dark:border-l-orange-400",
		swatch: "bg-orange-600 dark:bg-orange-400",
	},
	pink: {
		badge: "border-pink-600/40 bg-pink-500/10 text-pink-700 dark:border-pink-400/40 dark:text-pink-300",
		stripe: "border-l-pink-600 dark:border-l-pink-400",
		swatch: "bg-pink-600 dark:bg-pink-400",
	},
	rose: {
		badge: "border-rose-600/40 bg-rose-500/10 text-rose-700 dark:border-rose-400/40 dark:text-rose-300",
		stripe: "border-l-rose-600 dark:border-l-rose-400",
		swatch: "bg-rose-600 dark:bg-rose-400",
	},
	teal: {
		badge: "border-teal-600/40 bg-teal-500/10 text-teal-700 dark:border-teal-400/40 dark:text-teal-300",
		stripe: "border-l-teal-600 dark:border-l-teal-400",
		swatch: "bg-teal-600 dark:bg-teal-400",
	},
} as const;

export type OwnerPresetColor = keyof typeof ownerPalette;
export interface OwnerAccent {
	badge: string;
	stripe: string;
	swatch: string;
}

export const ownerColorLabels: Record<OwnerPresetColor, string> = {
	amber: "Âmbar",
	emerald: "Esmeralda",
	orange: "Laranja",
	pink: "Rosa",
	rose: "Vermelho",
	teal: "Verde-água",
};

export const ownerColorKeys = Object.keys(ownerPalette) as OwnerPresetColor[];

const isPreset = (color: string): color is OwnerPresetColor => color in ownerPalette;

/** Automatic colours, used until the recipient picks one. */
const automatic = ["amber", "emerald", "rose", "teal", "orange", "pink"] as const;

/** Card surfaces the stripe sits on (see `--card` in index.css). */
const lightCard = "#ffffff";
const darkCard = "#242429";

const registered = new Set<string>();
let sheet: CSSStyleSheet | null = null;

function register(rule: string) {
	if (typeof document === "undefined" || registered.has(rule)) return;
	if (!sheet) {
		const style = document.createElement("style");
		style.dataset.ownerColors = "";
		document.head.append(style);
		sheet = style.sheet;
	}
	registered.add(rule);
	sheet?.insertRule(rule, sheet.cssRules.length);
}

/**
 * Accent for a free-form colour. Class rules are generated at runtime because Tailwind cannot
 * see them, and the shade is nudged per theme so any picked colour keeps the same contrast
 * guarantees as the presets. The input is validated as `#rrggbb`, so the rules are safe.
 */
function customAccent(hex: string): OwnerAccent {
	const key = hex.slice(1);
	const stripeLight = ensureContrast(hex, lightCard, 3);
	const stripeDark = ensureContrast(hex, darkCard, 3);
	const textLight = ensureContrast(hex, mixHex(hex, lightCard, 0.1), 4.5);
	const textDark = ensureContrast(hex, mixHex(hex, darkCard, 0.1), 4.5);
	register(
		`.owner-stripe-${key}{border-left-color:${stripeLight}}.dark .owner-stripe-${key}{border-left-color:${stripeDark}}`,
	);
	register(
		`.owner-swatch-${key}{background-color:${stripeLight}}.dark .owner-swatch-${key}{background-color:${stripeDark}}`,
	);
	register(
		`.owner-badge-${key}{background-color:${hex}1a;border-color:${hex}66;color:${textLight}}.dark .owner-badge-${key}{color:${textDark}}`,
	);
	return { badge: `owner-badge-${key}`, stripe: `owner-stripe-${key}`, swatch: `owner-swatch-${key}` };
}

/** Stable accent per owner: the colour the viewer picked, else one derived from the owner id. */
export function ownerAccent(ownerId: string, color?: DataShareColor | null): OwnerAccent {
	if (color && isPreset(color)) return ownerPalette[color];
	if (color && isHexColor(color)) return customAccent(color.toLowerCase());
	let hash = 0;
	for (const character of ownerId) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
	return ownerPalette[automatic[hash % automatic.length]!];
}
