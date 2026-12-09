import { t } from "elysia";
import { normalizeStoreName } from "~/modules/stores/domain/normalize-store-name";
import { getCachedSuggestion, setCachedSuggestion } from "./ai-cache";
import { type AiGateway, aiGateway } from "./ai-gateway";

export const MAX_MERCHANT_NAMES = 100;
const NAME_MAX_LENGTH = 120;

export interface MerchantNormalization {
	confidence: number;
	name: string;
	original: string;
}

interface CachedMerchant {
	confidence: number;
	name: string;
}

const ModelOutput = t.Object({
	results: t.Array(
		t.Object({
			confidence: t.Number({ maximum: 1, minimum: 0 }),
			index: t.Integer(),
			name: t.String({ maxLength: 300 }),
		}),
	),
});

const system = `Você normaliza nomes de estabelecimentos vindos de extratos e faturas brasileiras.
Regras:
- Devolva o nome comercial limpo e legível (ex.: "PAG*MERCADOLIVRE 12/03 SP" -> "Mercado Livre").
- Remova códigos, prefixos de adquirente (PAG*, MP*, IFD*), parcelas, datas, filiais e cidades.
- Não invente: se não for possível identificar, devolva o texto original com confiança baixa.
- "confidence" vai de 0 a 1. Responda um objeto por nome, referenciando o "index" recebido.`;

const clamp = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

/** Model output -> a bounded, normalised name; unusable names fall back to the original with zero confidence. */
export function sanitizeMerchant(original: string, name: string, confidence: number): CachedMerchant {
	const cleaned = normalizeStoreName(name).name;
	if (!cleaned || cleaned.length > NAME_MAX_LENGTH)
		return { confidence: 0, name: normalizeStoreName(original).name };
	return { confidence: clamp(confidence), name: cleaned };
}

export interface MerchantNormalizationDeps {
	cacheGet: typeof getCachedSuggestion;
	cacheSet: typeof setCachedSuggestion;
	gateway: Pick<AiGateway, "generateObject">;
}

const defaultDeps: MerchantNormalizationDeps = {
	cacheGet: getCachedSuggestion,
	cacheSet: setCachedSuggestion,
	gateway: aiGateway,
};

/** Suggests clean merchant names only; resolving/creating a store happens elsewhere, after user acceptance. */
export async function normalizeMerchants(
	userId: string,
	names: readonly string[],
	overrides: Partial<MerchantNormalizationDeps> = {},
): Promise<MerchantNormalization[]> {
	const deps = { ...defaultDeps, ...overrides };
	const originals = new Map<string, string>();
	for (const original of names) {
		const key = normalizeStoreName(original).normalizedName;
		if (key && !originals.has(key)) originals.set(key, original);
	}

	const resolved = new Map<string, CachedMerchant>();
	const missing: string[] = [];
	await Promise.all(
		[...originals.keys()].map(async key => {
			const cached = await deps.cacheGet<CachedMerchant>(userId, "MERCHANT_NORMALIZATION", key);
			if (cached) resolved.set(key, cached);
			else missing.push(key);
		}),
	);

	if (missing.length > 0) {
		const { data } = await deps.gateway.generateObject(userId, {
			input: JSON.stringify({
				names: missing.map((key, index) => ({ index, name: originals.get(key) })),
			}),
			maxOutputTokens: Math.min(4000, 200 + missing.length * 60),
			schema: ModelOutput,
			system,
			task: "MERCHANT_NORMALIZATION",
			tier: "fast",
		});
		await Promise.all(
			data.results.map(async output => {
				const key = missing[output.index];
				if (key === undefined || resolved.has(key)) return;
				const entry = sanitizeMerchant(originals.get(key) ?? key, output.name, output.confidence);
				resolved.set(key, entry);
				await deps.cacheSet(userId, "MERCHANT_NORMALIZATION", key, entry).catch(() => undefined);
			}),
		);
	}

	return names.map(original => {
		const entry = resolved.get(normalizeStoreName(original).normalizedName);
		return { original, ...(entry ?? { confidence: 0, name: normalizeStoreName(original).name }) };
	});
}
