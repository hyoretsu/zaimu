import { t } from "elysia";

export const institutionAccountTypes = [
	"CHECKING",
	"SAVINGS",
	"INVESTMENT",
	"CASH",
	"CRYPTO",
	"CREDIT_CARD",
	"REWARDS",
] as const;

export const InstitutionCountriesBody = t.Object({
	/** Account types the institution offers; an empty list means every type. */
	accountTypes: t.Optional(
		t.Array(t.Union(institutionAccountTypes.map(type => t.Literal(type))), { uniqueItems: true }),
	),
	aliases: t.Optional(
		t.Array(t.String({ maxLength: 100, minLength: 1, pattern: "\\S" }), { maxItems: 10 }),
	),
	creditStatementClosingInclusive: t.Optional(t.Boolean()),
	name: t.Optional(t.String({ maxLength: 100, minLength: 1, pattern: "\\S" })),
	operatingCountryCodes: t.Array(t.String({ pattern: "^[A-Z]{2}$" }), { uniqueItems: true }),
});
export type InstitutionCountriesBody = typeof InstitutionCountriesBody.static;
