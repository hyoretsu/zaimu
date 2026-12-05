import { t } from "elysia";
import { InstitutionCardRulesDTO } from "./institution-card-rules";
import { InstitutionRefundPolicyDTO } from "./institution-refund-policies";

export const InstitutionCatalogResult = t.Object(
	{
		accountCurrenciesByCountry: t.Record(t.String(), t.Array(t.String())),
		accountTypes: t.Nullable(t.Array(t.String())),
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
		creditInstallmentRemainderOnFirst: t.Nullable(t.Boolean()),
		creditRefundLaterStatementPolicy: t.Optional(t.Nullable(InstitutionRefundPolicyDTO)),
		creditRefundSameStatementPolicy: t.Optional(t.Nullable(InstitutionRefundPolicyDTO)),
		creditStatementClosingInclusive: t.Nullable(t.Boolean()),
		currency: t.Nullable(t.String()),
		id: t.String(),
		/** Explicit flag: the catalog entry still lacks configuration an admin has to fill. */
		incomplete: t.Optional(t.Boolean()),
		logoUrl: t.Optional(t.Nullable(t.String())),
		name: t.String(),
		operatingCountryCodes: t.Nullable(t.Array(t.String())),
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

/** Reserved institution: only name and logo are known; every configuration field may be null. */
export const ReservedInstitutionResult = t.Object({
	accountTypes: t.Nullable(t.Array(t.String())),
	aliases: t.Array(t.String()),
	creditInstallmentRemainderOnFirst: t.Nullable(t.Boolean()),
	creditStatementClosingInclusive: t.Nullable(t.Boolean()),
	currency: t.Nullable(t.String()),
	id: t.String(),
	incomplete: t.Boolean(),
	logoUrl: t.Nullable(t.String()),
	name: t.String(),
	operatingCountryCodes: t.Nullable(t.Array(t.String())),
	/** Names the bank sync providers list for it. */
	providerNames: t.Array(t.String()),
	status: t.Literal("RESERVED"),
	version: t.Number(),
});
export type ReservedInstitutionResult = typeof ReservedInstitutionResult.static;
