const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

/** Returns a new array ordered alphabetically (pt-BR, accent/case-insensitive) by the given label. */
export function sortByLabel<T>(items: readonly T[], label: (item: T) => string): T[] {
	return [...items].sort((a, b) => collator.compare(label(a), label(b)));
}
