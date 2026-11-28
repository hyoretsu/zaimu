import type { CreditCardStatementPurchase } from "./credit-card-statement";

const MAX_LINES = 60;

/**
 * Banks may abbreviate or omit credit labels and signs. When the statement total disagrees with the
 * signed sum, flip the positive lines that make the sum match exactly. Only a unique solution is
 * accepted; ambiguous or impossible totals leave the lines untouched for manual review.
 */
export function inferCreditsFromTotal(purchases: CreditCardStatementPurchase[], totalCents: number) {
	const cents = purchases.map(purchase => Math.round(purchase.installmentAmount * 100));
	const sum = cents.reduce((total, value) => total + value, 0);
	const diff = sum - totalCents;
	if (diff === 0 || diff < 0 || diff % 2 !== 0) return purchases;
	const target = diff / 2;
	const candidates = cents.flatMap((value, index) => (value > 0 ? [{ index, value }] : []));
	if (candidates.length > MAX_LINES) return purchases;
	// ways.get(s) = number of subsets (capped at 2) reaching sum s using the lines processed so far.
	let ways = new Map<number, number[][]>([[0, [[]]]]);
	for (const { index, value } of candidates) {
		const next = new Map(ways);
		for (const [partial, subsets] of ways) {
			const reached = partial + value;
			if (reached > target) continue;
			const merged = [...(next.get(reached) ?? []), ...subsets.map(subset => [...subset, index])].slice(
				0,
				2,
			);
			next.set(reached, merged);
		}
		ways = next;
	}
	const solutions = ways.get(target);
	if (solutions?.length !== 1 || !solutions[0]?.length) return purchases;
	const flipped = new Set(solutions[0]);
	return purchases.map((purchase, index) =>
		flipped.has(index)
			? {
					...purchase,
					installmentAmount: -Math.abs(purchase.installmentAmount),
					totalAmount: -Math.abs(purchase.totalAmount),
				}
			: purchase,
	);
}
