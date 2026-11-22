import { CustomSelect } from "@/components/ui/CustomSelect";
import { formatLocalMonthYear } from "@/lib/date";
import { type PurchaseStatementChoices, resolvePurchaseStatement } from "@/lib/purchase-statement-choices";

/** Lets a purchase land on another statement than its date implies (e.g. bought on closing day). */
export function PurchaseStatementField({
	disabled = false,
	options,
	onValueChange,
	value,
}: {
	disabled?: boolean;
	onValueChange: (statementDate: string | null) => void;
	options: PurchaseStatementChoices | null;
	value: string | null;
}) {
	if (!options)
		return (
			<CustomSelect
				autoSelectSingle={false}
				disabled
				isLoading
				label="Fatura"
				onValueChange={() => undefined}
				options={[]}
				placeholder="Carregando faturas…"
				value=""
			/>
		);
	if (options.choices.length === 0) return null;
	const selected = resolvePurchaseStatement(options, value) ?? options.automatic;
	return (
		<CustomSelect
			autoSelectSingle={false}
			disabled={disabled}
			label="Fatura"
			onValueChange={next => onValueChange(next === options.automatic ? null : next)}
			options={options.choices.map(choice => ({
				label: `${formatLocalMonthYear(choice.statementDate)}${choice.statementDate === options.automatic ? " (padrão)" : ""}`,
				value: choice.statementDate,
			}))}
			placeholder="Selecione a fatura"
			sortOptions={false}
			value={selected}
		/>
	);
}
