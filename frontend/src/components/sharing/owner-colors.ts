/** Stable accent per owner so the same person always looks the same across lists. */
const palette = [
	{ badge: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300", stripe: "border-l-sky-500" },
	{
		badge: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
		stripe: "border-l-violet-500",
	},
	{
		badge: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
		stripe: "border-l-amber-500",
	},
	{
		badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
		stripe: "border-l-emerald-500",
	},
	{
		badge: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
		stripe: "border-l-rose-500",
	},
];

export function ownerAccent(ownerId: string) {
	let hash = 0;
	for (const character of ownerId) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
	return palette[hash % palette.length]!;
}

export function ownerInitials(name: string) {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toLocaleUpperCase(
		"pt-BR",
	);
}
