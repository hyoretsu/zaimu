export const MAX_TAG_LENGTH = 50;
export const MAX_TAGS_PER_RECORD = 20;

/** Trims and collapses internal whitespace; a tag is identified by this exact text. */
export function normalizeTag(value: string): string {
	return value.trim().replace(/\s+/g, " ");
}

/** Normalises, drops empty values and deduplicates (exact match), keeping the first occurrence order. */
export function normalizeTags(values: readonly string[] | null | undefined): string[] {
	const result: string[] = [];
	const seen = new Set<string>();
	for (const value of values ?? []) {
		const tag = normalizeTag(value);
		if (!tag || seen.has(tag)) continue;
		seen.add(tag);
		result.push(tag);
	}
	return result;
}

export function validateTags(values: readonly string[] | null | undefined): string[] {
	const tags = normalizeTags(values);
	if (tags.some(tag => tag.length > MAX_TAG_LENGTH))
		throw new Error(`Cada tag deve ter até ${MAX_TAG_LENGTH} caracteres.`);
	if (tags.length > MAX_TAGS_PER_RECORD)
		throw new Error(`Use até ${MAX_TAGS_PER_RECORD} tags por registro.`);
	return tags;
}
