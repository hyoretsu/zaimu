export const maxTagLength = 50;
export const maxTagsPerRecord = 20;

/** Trims, collapses inner whitespace and caps the length, matching the backend normalisation. */
export function normalizeTagText(text: string) {
	return text.trim().replaceAll(/\s+/g, " ").slice(0, maxTagLength).trim();
}

/** Adds a tag unless it is empty, a case-insensitive repeat or over the per-record limit. */
export function addTagText(tags: string[], text: string) {
	const tag = normalizeTagText(text);
	if (!tag || tags.length >= maxTagsPerRecord) return tags;
	const key = tag.toLocaleLowerCase("pt-BR");
	if (tags.some(current => current.toLocaleLowerCase("pt-BR") === key)) return tags;
	return [...tags, tag];
}
