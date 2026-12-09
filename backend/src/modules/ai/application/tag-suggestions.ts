import { t } from "elysia";
import { normalizeStoreName } from "~/modules/stores/domain/normalize-store-name";
import { normalizeTagText, TAG_MAX_LENGTH, TAGS_PER_RECORD } from "~/modules/tags/application/tag-text";
import { queryRaw } from "~/shared/infra/sql";
import { getCachedSuggestion, setCachedSuggestion } from "./ai-cache";
import { type AiGateway, aiGateway } from "./ai-gateway";

export const MAX_SUGGESTION_ITEMS = 100;
const VOCABULARY_LIMIT = 200;
const VOCABULARY_CHAR_BUDGET = 4000;

export interface TagSuggestionItem {
	amountMinor?: number;
	currency?: string;
	description: string;
	key: string;
	merchant?: string;
}

export interface TagSuggestion {
	key: string;
	merchantName?: string;
	tags: { isNew: boolean; text: string }[];
}

interface CachedTags {
	merchantName?: string;
	tags: string[];
}

const ModelOutput = t.Object({
	items: t.Array(
		t.Object({
			index: t.Integer(),
			merchantName: t.Optional(t.String({ maxLength: 120 })),
			tags: t.Array(t.String({ maxLength: 200 })),
		}),
	),
});

const system = `Você sugere tags para lançamentos financeiros pessoais.
Regras:
- Escolha, sempre que possível, tags do vocabulário do usuário (campo "vocabulary"), copiando o texto exatamente.
- Só proponha uma tag nova quando nenhuma do vocabulário servir; tags novas são curtas (até ${TAG_MAX_LENGTH} caracteres), em português.
- No máximo ${TAGS_PER_RECORD} tags por item; prefira 1 a 3.
- Se o item não permitir inferir nada com segurança, devolva a lista de tags vazia.
- "merchantName" é opcional: o nome limpo do estabelecimento, sem códigos, filiais ou cidades.
- Responda um objeto por item, referenciando o "index" recebido. Nunca calcule ou altere valores.`;

/** The user's own tags, most used first, bounded by count and characters. */
export async function loadTagVocabulary(userId: string): Promise<string[]> {
	const rows = await queryRaw<{ tag: string }>(
		`SELECT "tag" FROM "TagAssignment" WHERE "userId"=$1 GROUP BY "tag" ORDER BY count(*) DESC, "tag" COLLATE "C" LIMIT $2`,
		[userId, VOCABULARY_LIMIT],
	);
	const result: string[] = [];
	let used = 0;
	for (const { tag } of rows) {
		used += tag.length + 3;
		if (used > VOCABULARY_CHAR_BUDGET) break;
		result.push(tag);
	}
	return result;
}

const lowerKey = (text: string) => text.toLocaleLowerCase("pt-BR");

/**
 * Model tags -> what the API returns: normalised text, valid length, no repeats, at most 20; a tag matching
 * the user's vocabulary (case-insensitive) reuses its spelling and is not new, anything else is new.
 */
export function sanitizeSuggestedTags(raw: readonly string[], vocabulary: readonly string[]) {
	const known = new Map(vocabulary.map(tag => [lowerKey(tag), tag]));
	const seen = new Set<string>();
	const tags: { isNew: boolean; text: string }[] = [];
	for (const value of raw) {
		const text = normalizeTagText(value);
		if (!text || text.length > TAG_MAX_LENGTH) continue;
		const key = lowerKey(text);
		if (seen.has(key)) continue;
		seen.add(key);
		const existing = known.get(key);
		tags.push({ isNew: existing === undefined, text: existing ?? text });
		if (tags.length === TAGS_PER_RECORD) break;
	}
	return tags;
}

export interface TagSuggestionDeps {
	cacheGet: typeof getCachedSuggestion;
	cacheSet: typeof setCachedSuggestion;
	gateway: Pick<AiGateway, "generateObject">;
	vocabulary: (userId: string) => Promise<string[]>;
}

const defaultDeps: TagSuggestionDeps = {
	cacheGet: getCachedSuggestion,
	cacheSet: setCachedSuggestion,
	gateway: aiGateway,
	vocabulary: loadTagVocabulary,
};

const cacheKeyOf = (item: TagSuggestionItem) =>
	normalizeStoreName(item.merchant?.trim() || item.description).normalizedName;

/** Suggests tags only; never writes tags, stores or transactions. The same merchant is not sent twice. */
export async function suggestTags(
	userId: string,
	items: readonly TagSuggestionItem[],
	overrides: Partial<TagSuggestionDeps> = {},
): Promise<TagSuggestion[]> {
	const deps = { ...defaultDeps, ...overrides };
	const vocabulary = await deps.vocabulary(userId);
	const groups = new Map<string, TagSuggestionItem[]>();
	for (const item of items) {
		const key = cacheKeyOf(item);
		groups.set(key, [...(groups.get(key) ?? []), item]);
	}

	const resolved = new Map<string, CachedTags>();
	const missing: string[] = [];
	await Promise.all(
		[...groups.keys()].map(async key => {
			const cached = key ? await deps.cacheGet<CachedTags>(userId, "TAG_SUGGESTION", key) : undefined;
			if (cached) resolved.set(key, cached);
			else if (key) missing.push(key);
		}),
	);

	if (missing.length > 0) {
		const payload = missing.map((key, index) => {
			const [first] = groups.get(key) ?? [];
			return {
				amountMinor: first?.amountMinor,
				currency: first?.currency,
				description: first?.description,
				index,
				merchant: first?.merchant,
			};
		});
		const { data } = await deps.gateway.generateObject(userId, {
			input: JSON.stringify({ items: payload, vocabulary }),
			maxOutputTokens: Math.min(4000, 200 + missing.length * 80),
			schema: ModelOutput,
			system,
			task: "TAG_SUGGESTION",
			tier: "fast",
		});
		await Promise.all(
			data.items.map(async output => {
				const key = missing[output.index];
				if (key === undefined || resolved.has(key)) return;
				const merchantName = output.merchantName
					? normalizeStoreName(output.merchantName).name
					: undefined;
				const entry: CachedTags = {
					merchantName: merchantName || undefined,
					tags: sanitizeSuggestedTags(output.tags, vocabulary).map(tag => tag.text),
				};
				resolved.set(key, entry);
				await deps.cacheSet(userId, "TAG_SUGGESTION", key, entry).catch(() => undefined);
			}),
		);
	}

	return items.map(item => {
		const entry = resolved.get(cacheKeyOf(item));
		const suggestion: TagSuggestion = {
			key: item.key,
			tags: sanitizeSuggestedTags(entry?.tags ?? [], vocabulary),
		};
		if (entry?.merchantName) suggestion.merchantName = entry.merchantName;
		return suggestion;
	});
}
