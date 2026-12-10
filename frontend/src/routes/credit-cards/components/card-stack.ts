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
