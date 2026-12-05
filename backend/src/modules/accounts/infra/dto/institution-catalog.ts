import { t } from "elysia";
import { InstitutionCardRulesDTO } from "./institution-card-rules";
import { InstitutionRefundPolicyDTO } from "./institution-refund-policies";

export const InstitutionCatalogResult = t.Object(
	{
		accountCurrenciesByCountry: t.Record(t.String(), t.Array(t.String())),
		accountTypes: t.Array(t.String()),
		aliases: t.Optional(t.Array(t.String())),
		cardRulesProfiles: t.Optional(
			t.Array(
				t.Object({
					creditCardRules: t.Nullable(InstitutionCardRulesDTO),
					id: t.String(),
					isDefault: t.Boolean(),
				}),
			),
		),
		creditCardRules: t.Nullable(InstitutionCardRulesDTO),
		creditInstallmentRemainderOnFirst: t.Boolean(),
		creditRefundLaterStatementPolicy: t.Optional(t.Nullable(InstitutionRefundPolicyDTO)),
		creditRefundSameStatementPolicy: t.Optional(t.Nullable(InstitutionRefundPolicyDTO)),
		creditStatementClosingInclusive: t.Boolean(),
		currency: t.Nullable(t.String()),
		id: t.String(),
		name: t.String(),
		operatingCountryCodes: t.Array(t.String()),
		status: t.Union([
			t.Literal("LEGACY_PRIVATE"),
			t.Literal("PENDING"),
			t.Literal("APPROVED"),
			t.Literal("REJECTED"),
			t.Literal("REJECTED_PRIVATE"),
		]),
		userId: t.Optional(t.Nullable(t.String())),
		version: t.Number(),
	},
	{ additionalProperties: true },
);
export type InstitutionCatalogResult = typeof InstitutionCatalogResult.static;
