/** Two-letter monogram of an institution, skipping a leading "Banco" ("Banco Inter" → "IN", "Itaú" → "IT"). */
export function institutionMonogram(name: string) {
	const words = name
		.replace(/^banco\s+/i, "")
		.trim()
		.split(/\s+/)
		.filter(Boolean);
	const [first = "", second] = words;
	return (first.charAt(0) + (second ? second.charAt(0) : first.charAt(1))).toUpperCase();
}

/** Stable brand-like color for an institution without a logo, derived from its name. */
export function institutionColor(name: string) {
	let hash = 0;
	for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) | 0;
	return `oklch(0.66 0.17 ${Math.abs(hash) % 360})`;
}
