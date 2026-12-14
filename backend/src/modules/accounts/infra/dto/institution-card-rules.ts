import { t } from "elysia";

const Positive = t.Number({ exclusiveMinimum: 0 });
export const InstitutionCardRulesDTO = t.Object({
	cashback: t.Nullable(
		t.Object({
			assetCode: t.Optional(t.String({ pattern: "^[A-Z0-9]{2,12}$" })),
			conversionAmount: t.Nullable(Positive),
			conversionPoints: t.Nullable(Positive),
			kind: t.Union([t.Literal("CASHBACK"), t.Literal("POINTS")]),
			rate: Positive,
			yieldPeriod: t.Nullable(t.Union([t.Literal("MONTHLY"), t.Literal("YEARLY")])),
			yieldReferencePercentage: t.Nullable(Positive),
			yieldReferenceRate: t.Nullable(Positive),
		}),
	),
	installmentMode: t.Optional(t.Union([t.Literal("PER_CYCLE"), t.Literal("PER_MONTH")])),
	loan: t.Optional(
		t.Nullable(
			t.Object({
				dayCount: t.Union([t.Literal("MONTHLY"), t.Literal("ACTUAL_30")]),
				workingDueDate: t.Boolean(),
			}),
		),
	),
	transitionMode: t.Optional(t.Union([t.Literal("EXTRA_CYCLE"), t.Literal("NEXT_CYCLE")])),
	workingDueDate: t.Boolean(),
});
export type InstitutionCardRulesDTO = typeof InstitutionCardRulesDTO.static;
