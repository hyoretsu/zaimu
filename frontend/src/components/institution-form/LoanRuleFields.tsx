import type { InstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";

const UNSET = { dayCount: "MONTHLY", workingDueDate: false } as const;

/** How the lender computes loan schedules. `loan` stays null (unknown: each contract asks) until a value is chosen. */
export function LoanRuleFields({
	onChange,
	value,
}: {
	onChange: (value: InstitutionCardRules) => void;
	value: InstitutionCardRules;
}) {
	const loan = value.loan ?? UNSET;
	return (
		<div className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-2">
			<div className="min-w-48 flex-1">
				<CustomSelect
					label="Contagem dos juros"
					onValueChange={dayCount =>
						onChange({ ...value, loan: { ...loan, dayCount: dayCount as typeof loan.dayCount } })
					}
					options={[
						{ label: "Mensal (meses cheios)", value: "MONTHLY" },
						{ label: "Dias corridos (dias ÷ 30)", value: "ACTUAL_30" },
					]}
					placeholder="Ex: Dias corridos"
					value={loan.dayCount}
				/>
			</div>
			<CheckboxField
				checkboxProps={{
					checked: loan.workingDueDate,
					onCheckedChange: checked =>
						onChange({ ...value, loan: { ...loan, workingDueDate: checked === true } }),
				}}
				className="whitespace-nowrap"
			>
				Vencimento em dia útil
			</CheckboxField>
		</div>
	);
}
