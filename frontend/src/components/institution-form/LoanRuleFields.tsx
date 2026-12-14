import type { InstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormFieldRow } from "@/components/ui/FormFieldRow";

/** How the lender computes loan schedules; unchecked means unknown, so each contract asks for it. */
export function LoanRuleFields({
	onChange,
	value,
}: {
	onChange: (value: InstitutionCardRules) => void;
	value: InstitutionCardRules;
}) {
	const loan = value.loan;
	return (
		<div className="space-y-4">
			<CheckboxField
				checkboxProps={{
					checked: !!loan,
					onCheckedChange: checked =>
						onChange({
							...value,
							loan: checked === true ? { dayCount: "MONTHLY", workingDueDate: false } : null,
						}),
				}}
			>
				Regras de empréstimo conhecidas
			</CheckboxField>
			{loan && (
				<FormFieldRow>
					<CustomSelect
						label="Contagem dos juros"
						onValueChange={dayCount =>
							onChange({
								...value,
								loan: { ...loan, dayCount: dayCount as typeof loan.dayCount },
							})
						}
						options={[
							{ label: "Mensal (meses cheios)", value: "MONTHLY" },
							{ label: "Dias corridos (dias ÷ 30)", value: "ACTUAL_30" },
						]}
						placeholder="Ex: Dias corridos"
						value={loan.dayCount}
					/>
					<CheckboxField
						checkboxProps={{
							checked: loan.workingDueDate,
							onCheckedChange: checked =>
								onChange({ ...value, loan: { ...loan, workingDueDate: checked === true } }),
						}}
					>
						Vencimento em fim de semana vai para a segunda
					</CheckboxField>
				</FormFieldRow>
			)}
		</div>
	);
}
