import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormSection } from "@/components/ui/FormSection";
import { NO_REFUND_POLICY, REFUND_POLICY_OPTIONS, refundPolicyLabel } from "@/lib/refund-policies";
import type { InstitutionFormState } from "./types";

const refundOptions = [
	{ label: "Sem padrão - escolher a cada reembolso", special: true, value: NO_REFUND_POLICY },
	...REFUND_POLICY_OPTIONS,
];

export function InvoiceSection({
	disabled,
	onChange,
	state,
}: {
	disabled: boolean;
	onChange: (patch: Partial<InstitutionFormState>) => void;
	state: InstitutionFormState;
}) {
	return (
		<FormSection
			summary={`Fechamento ${
				state.closingInclusive === null
					? "não definido"
					: state.closingInclusive
						? "inclusivo"
						: "exclusivo"
			} - resto das parcelas ${
				state.remainderOnFirst === null
					? "não definido"
					: state.remainderOnFirst
						? "na primeira parcela"
						: "distribuído"
			} - reembolso na mesma fatura: ${refundPolicyLabel(state.sameRefundPolicy).toLowerCase()} - em outra fatura: ${refundPolicyLabel(state.laterRefundPolicy).toLowerCase()}`}
			title="Fatura e parcelas"
		>
			<CustomSelect
				disabled={disabled}
				label="Data de fechamento da fatura"
				onValueChange={value => onChange({ closingInclusive: value === "inclusive" })}
				options={[
					{
						label: "Exclusiva - compras do dia entram na próxima fatura (padrão)",
						value: "exclusive",
					},
					{ label: "Inclusiva - compras do dia entram na fatura atual", value: "inclusive" },
				]}
				placeholder="Ex: Exclusiva"
				required
				value={
					state.closingInclusive === null
						? undefined
						: state.closingInclusive
							? "inclusive"
							: "exclusive"
				}
			/>
			<CustomSelect
				disabled={disabled}
				label="Resto da divisão das parcelas"
				onValueChange={value => onChange({ remainderOnFirst: value === "first" })}
				options={[
					{ label: "Distribuído entre as parcelas (padrão)", value: "spread" },
					{ label: "Concentrado na primeira parcela", value: "first" },
				]}
				placeholder="Ex: Distribuído entre as parcelas"
				required
				sortOptions={false}
				value={
					state.remainderOnFirst === null ? undefined : state.remainderOnFirst ? "first" : "spread"
				}
			/>
			<p className="text-muted-foreground text-sm">
				Configure o reembolso integral de compras parceladas somente quando a instituição segue uma
				regra conhecida e sem ambiguidade. Cada reembolso ainda pode escolher outra opção.
			</p>
			<CustomSelect
				disabled={disabled}
				label="Reembolso na mesma fatura da compra"
				onValueChange={value =>
					onChange({
						sameRefundPolicy:
							value === NO_REFUND_POLICY
								? null
								: (value as InstitutionFormState["sameRefundPolicy"]),
					})
				}
				options={refundOptions}
				placeholder="Ex: Sem padrão"
				sortOptions={false}
				value={state.sameRefundPolicy ?? NO_REFUND_POLICY}
			/>
			<CustomSelect
				disabled={disabled}
				label="Reembolso em outra fatura"
				onValueChange={value =>
					onChange({
						laterRefundPolicy:
							value === NO_REFUND_POLICY
								? null
								: (value as InstitutionFormState["laterRefundPolicy"]),
					})
				}
				options={refundOptions}
				placeholder="Ex: Sem padrão"
				sortOptions={false}
				value={state.laterRefundPolicy ?? NO_REFUND_POLICY}
			/>
		</FormSection>
	);
}
