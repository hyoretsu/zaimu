import type { InstitutionRefundPolicy } from "@zaimu/finance/credit-refund";

/** What happens to open installments when a purchase is fully refunded. */
export const REFUND_POLICY_LABELS: Record<InstitutionRefundPolicy, string> = {
	ANTICIPATE_INSTALLMENTS: "Antecipar parcelas futuras e lançar o reembolso",
	CANCEL_FUTURE_INSTALLMENTS: "Cancelar parcelas futuras e creditar a diferença",
	KEEP_INSTALLMENTS: "Manter parcelas e creditar tudo",
};

export const REFUND_POLICY_OPTIONS = (
	Object.entries(REFUND_POLICY_LABELS) as [InstitutionRefundPolicy, string][]
).map(([value, label]) => ({ label, value }));

/** Sentinel for an institution without a known rule: the choice is made on each refund. */
export const NO_REFUND_POLICY = "NONE";

export const refundPolicyLabel = (value: unknown) =>
	REFUND_POLICY_LABELS[value as InstitutionRefundPolicy] ?? "Sem padrão";
