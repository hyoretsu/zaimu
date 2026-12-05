import { t } from "elysia";

/** What the institution does with open installments when a purchase is fully refunded. */
export const InstitutionRefundPolicyDTO = t.Union([
	t.Literal("ANTICIPATE_INSTALLMENTS"),
	t.Literal("CANCEL_FUTURE_INSTALLMENTS"),
	t.Literal("KEEP_INSTALLMENTS"),
]);

/** Optional defaults, set only when the institution follows a known and unambiguous rule. */
export const InstitutionRefundPoliciesBody = t.Object({
	creditRefundLaterStatementPolicy: t.Optional(t.Nullable(InstitutionRefundPolicyDTO)),
	creditRefundSameStatementPolicy: t.Optional(t.Nullable(InstitutionRefundPolicyDTO)),
});
