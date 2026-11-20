import type { CardCalendar } from "@zaimu/finance/credit-card";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { formatLocalDate } from "@/lib/date";
import { purchaseStatementChoices, resolvePurchaseStatement } from "@/lib/purchase-statement-choices";

const short = (value: string) => formatLocalDate(value, { day: "2-digit", month: "2-digit" });

/** Lets a purchase land on a later statement than its date implies (e.g. bought on closing day). */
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
	const choices = purchaseStatementChoices(card, date);
	if (choices.length === 0) return null;
	const selected = resolvePurchaseStatement(choices, value) ?? choices[0]!.statementDate;
	return (
		<div className="space-y-2">
			<CustomSelect
				autoSelectSingle={false}
				disabled={disabled}
				label="Fatura"
				onValueChange={next => onValueChange(next === choices[0]!.statementDate ? null : next)}
				options={choices.map((choice, index) => ({
					label: `Fecha em ${short(choice.statementDate)} · vence em ${short(choice.dueDate)}${index === 0 ? " (padrão)" : ""}`,
					value: choice.statementDate,
				}))}
				placeholder="Selecione a fatura"
				sortOptions={false}
				value={selected}
			/>
			{disabled ? (
				<p className="text-muted-foreground text-xs">
					Compras sincronizadas não permitem alterar a fatura.
				</p>
			) : null}
		</div>
	);
}
