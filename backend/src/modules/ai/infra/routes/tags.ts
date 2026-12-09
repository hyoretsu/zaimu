import Elysia, { t } from "elysia";
import { requireUserId } from "~/modules/auth";
import { MAX_MERCHANT_NAMES, normalizeMerchants } from "../../application/merchant-normalization";
import { MAX_SUGGESTION_ITEMS, suggestTags } from "../../application/tag-suggestions";

export const SuggestAiTagsDTO = t.Object({
	items: t.Array(
		t.Object({
			amountMinor: t.Optional(t.Integer()),
			currency: t.Optional(t.String({ maxLength: 8 })),
			description: t.String({ maxLength: 300 }),
			key: t.String({ maxLength: 100 }),
			merchant: t.Optional(t.String({ maxLength: 300 })),
		}),
		{ maxItems: MAX_SUGGESTION_ITEMS },
	),
});
export type SuggestAiTagsDTO = typeof SuggestAiTagsDTO.static;

export const SuggestAiTagsReturn = t.Object({
	suggestions: t.Array(
		t.Object({
			key: t.String(),
			merchantName: t.Optional(t.String()),
			tags: t.Array(t.Object({ isNew: t.Boolean(), text: t.String() })),
		}),
	),
});
export type SuggestAiTagsReturn = typeof SuggestAiTagsReturn.static;

export const NormalizeAiMerchantsDTO = t.Object({
	names: t.Array(t.String({ maxLength: 300 }), { maxItems: MAX_MERCHANT_NAMES }),
});
export type NormalizeAiMerchantsDTO = typeof NormalizeAiMerchantsDTO.static;

export const NormalizeAiMerchantsReturn = t.Object({
	results: t.Array(t.Object({ confidence: t.Number(), name: t.String(), original: t.String() })),
});
export type NormalizeAiMerchantsReturn = typeof NormalizeAiMerchantsReturn.static;

export const tagsRoutes = new Elysia()
	.post(
		"/suggest-tags",
		async ({ body, request }) => ({
			suggestions: await suggestTags(await requireUserId(request), body.items),
		}),
		{
			body: SuggestAiTagsDTO,
			detail: { operationId: "suggestAiTags" },
			response: SuggestAiTagsReturn,
		},
	)
	.post(
		"/normalize-merchants",
		async ({ body, request }) => ({
			results: await normalizeMerchants(await requireUserId(request), body.names),
		}),
		{
			body: NormalizeAiMerchantsDTO,
			detail: { operationId: "normalizeAiMerchants" },
			response: NormalizeAiMerchantsReturn,
		},
	);
