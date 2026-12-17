/** Require one candidate and no competing imported item for the same purchase. */
export function uniquePurchaseMatches<T extends { id: string }>(
	duplicates: Map<string, T[]>,
	prefer?: (itemId: string, candidate: T) => boolean,
	preferDate?: (itemId: string, candidate: T) => boolean,
	/** Distance between the item's and the candidate's time of day, or null when either has none. */
	timeDistance?: (itemId: string, candidate: T) => number | null,
) {
	duplicates = new Map(
		[...duplicates].map(([itemId, candidates]) => {
			const preferred = candidates.filter(candidate => prefer?.(itemId, candidate));
			const compatible = preferred.length ? preferred : candidates;
			const sameDay = compatible.filter(candidate => preferDate?.(itemId, candidate));
			const narrowed = sameDay.length ? sameDay : compatible;
			// Open finance imports carry a time: among several duplicates the closest one is the real one.
			const timed = narrowed.flatMap((candidate): [T, number][] => {
				const distance = timeDistance?.(itemId, candidate) ?? null;
				return distance === null ? [] : [[candidate, distance]];
			});
			if (!timed.length) return [itemId, narrowed];
			const closest = Math.min(...timed.map(([, distance]) => distance));
			return [
				itemId,
				timed.filter(([, distance]) => distance === closest).map(([candidate]) => candidate),
			];
		}),
	);
	const claims = new Map<string, number>();
	for (const candidates of duplicates.values())
		for (const candidate of candidates) claims.set(candidate.id, (claims.get(candidate.id) ?? 0) + 1);
	return [...duplicates].flatMap(([itemId, candidates]): [string, T][] => {
		const candidate = candidates[0];
		return candidates.length === 1 &&
			candidate &&
			!candidate.id.startsWith("pending:") &&
			claims.get(candidate.id) === 1
			? [[itemId, candidate]]
			: [];
	});
}
