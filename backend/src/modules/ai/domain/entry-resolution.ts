/** Fuzzy resolution of candidate names (as written by the user) against the user's own records. */

export interface NamedRecord {
	id: string;
	name: string;
}

export interface ResolvedTarget<T extends NamedRecord = NamedRecord> {
	/** Up to 5 plausible records, best first; empty when nothing matches. */
	candidates: T[];
	/** Set only when exactly one record is a convincing match; never guessed when ambiguous. */
	match: T | null;
}

/** Case/accent-insensitive comparison key: letters and digits only, single spaces. */
export const foldName = (value: string) =>
	value
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();

const editDistance = (a: string, b: string) => {
	let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++)
			row[j] = Math.min(
				(row[j - 1] ?? 0) + 1,
				(previous[j] ?? 0) + 1,
				(previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
			);
		previous = row;
	}
	return previous[b.length] ?? 0;
};

const similarity = (query: string, name: string) => {
	if (!query || !name) return 0;
	if (query === name) return 1;
	const queryTokens = query.split(" ");
	const nameTokens = name.split(" ");
	// Every word the user wrote appears in the record name ("nubank" -> "nubank conta").
	if (queryTokens.every(token => nameTokens.includes(token))) return 0.9;
	if (nameTokens.every(token => queryTokens.includes(token))) return 0.8;
	// Prefix of a word ("itau" -> "itaú personnalité" is handled by folding; "nu" is too short to match).
	if (
		query.length >= 4 &&
		queryTokens.every(token => token.length >= 4 && nameTokens.some(n => n.startsWith(token)))
	)
		return 0.75;
	const distance = editDistance(query, name);
	return Math.max(0, 1 - distance / Math.max(query.length, name.length));
};

const CONVINCING = 0.75;
const PLAUSIBLE = 0.6;

/**
 * Resolves `text` to one record only when it is unambiguous: an exact folded match, or a single
 * convincing candidate. Several plausible records yield candidates and no match.
 */
export function resolveName<T extends NamedRecord>(
	text: string | null | undefined,
	records: readonly T[],
): ResolvedTarget<T> {
	const query = foldName(text ?? "");
	if (!query) return { candidates: [], match: null };
	const scored = records
		.map(record => ({ record, score: similarity(query, foldName(record.name)) }))
		.filter(entry => entry.score >= PLAUSIBLE)
		.toSorted(
			(left, right) => right.score - left.score || left.record.name.localeCompare(right.record.name),
		);
	const candidates = scored.slice(0, 5).map(entry => entry.record);
	const exact = scored.filter(entry => entry.score === 1);
	if (exact.length === 1) return { candidates: [exact[0]!.record], match: exact[0]!.record };
	const convincing = scored.filter(entry => entry.score >= CONVINCING);
	if (scored.length === 1 && convincing.length === 1) return { candidates, match: convincing[0]!.record };
	if (convincing.length === 1 && (scored[1]?.score ?? 0) < convincing[0]!.score - 0.15)
		return { candidates, match: convincing[0]!.record };
	return { candidates, match: null };
}
