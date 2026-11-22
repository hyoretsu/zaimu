import type { DataShareColor } from "@/lib/api/data-shares";

/** Tailwind needs literal class names, so every colour spells out its badge and stripe. */
export const ownerPalette = {
	amber: {
		badge: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
		stripe: "border-l-amber-500",
		swatch: "bg-amber-500",
	},
	emerald: {
		badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
		stripe: "border-l-emerald-500",
		swatch: "bg-emerald-500",
	},
	indigo: {
		badge: "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
		stripe: "border-l-indigo-500",
		swatch: "bg-indigo-500",
	},
	orange: {
		badge: "border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300",
		stripe: "border-l-orange-500",
		swatch: "bg-orange-500",
	},
	pink: {
		badge: "border-pink-500/40 bg-pink-500/10 text-pink-700 dark:text-pink-300",
		stripe: "border-l-pink-500",
		swatch: "bg-pink-500",
	},
	rose: {
		badge: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
		stripe: "border-l-rose-500",
		swatch: "bg-rose-500",
	},
	sky: {
		badge: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
		stripe: "border-l-sky-500",
		swatch: "bg-sky-500",
	},
	teal: {
		badge: "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300",
		stripe: "border-l-teal-500",
		swatch: "bg-teal-500",
	},
	violet: {
		badge: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
		stripe: "border-l-violet-500",
		swatch: "bg-violet-500",
	},
} as const satisfies Record<DataShareColor, { badge: string; stripe: string; swatch: string }>;

export const ownerColorLabels: Record<DataShareColor, string> = {
	amber: "Âmbar",
	emerald: "Esmeralda",
	indigo: "Índigo",
	orange: "Laranja",
	pink: "Rosa",
	rose: "Vermelho",
	sky: "Azul",
	teal: "Verde-água",
	violet: "Violeta",
};

export const ownerColorKeys = Object.keys(ownerPalette) as DataShareColor[];

/** Automatic colours, used until the recipient picks one. */
const automatic: DataShareColor[] = ["sky", "violet", "amber", "emerald", "rose"];

/** Stable accent per owner: the colour the viewer picked, else one derived from the owner id. */
export function ownerAccent(ownerId: string, color?: DataShareColor | null) {
	if (color) return ownerPalette[color];
	let hash = 0;
	for (const character of ownerId) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
	return ownerPalette[automatic[hash % automatic.length]!];
}

export function ownerInitials(name: string) {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toLocaleUpperCase(
		"pt-BR",
	);
}
