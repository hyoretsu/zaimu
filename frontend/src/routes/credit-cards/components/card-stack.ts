/** Cards visible in the wallet stack; the dots reach the rest. */
export const STACK_SIZE = 5;

/**
 * Wallet indices from back to front: with few cards every card shows and the focused one comes last;
 * with more, the focused card and the ones after it, wrapping around.
 */
export function stackOrder(count: number, front: number, size = STACK_SIZE) {
	if (!count) return [];
	const focused = Math.min(Math.max(0, front), count - 1);
	if (count <= size)
		return [
			...Array.from({ length: count }, (_, index) => index).filter(index => index !== focused),
			focused,
		];
	return Array.from({ length: size }, (_, depth) => (focused + size - 1 - depth) % count);
}

const normalize = (value: string) =>
	value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLocaleLowerCase("pt-BR")
		.replace(/\s+/gu, " ")
		.trim();

/** Whether every word of the search appears in one of the card's fields, ignoring case and accents. */
export function cardMatchesSearch(fields: readonly (null | string | undefined)[], search: string) {
	const words = normalize(search).split(" ").filter(Boolean);
	if (!words.length) return true;
	const text = normalize(fields.filter(Boolean).join(" "));
	return words.every(word => text.includes(word));
}
