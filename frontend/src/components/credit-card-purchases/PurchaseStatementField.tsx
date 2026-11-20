import type { CardCalendar } from "@zaimu/finance/credit-card";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { formatLocalMonthYear } from "@/lib/date";
import { purchaseStatementChoices, resolvePurchaseStatement } from "@/lib/purchase-statement-choices";

/** Lets a purchase land on another statement than its date implies (e.g. bought on closing day). */
export function PurchaseStatementField({
	card,
	date,
	disabled = false,
	onValueChange,
	value,
}: {
	card: CardCalendar;
	date: string;
	disabled?: boolean;
	onValueChange: (statementDate: string | null) => void;
	value: string | null;
}) {
	const options = purchaseStatementChoices(card, date);
	if (!options || options.choices.length === 0) return null;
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
