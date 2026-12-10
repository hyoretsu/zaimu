import { LuCalendarCheck, LuReceiptText } from "react-icons/lu";
import { OptionPicker } from "@/components/transactions/NewTransactionDialog/OptionPicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { formatLocalDate, formatLocalMonthYear } from "@/lib/date";
import { type PurchaseStatementChoices, resolvePurchaseStatement } from "@/lib/purchase-statement-choices";

/** Lets a purchase land on another statement than its date implies (e.g. bought on closing day). */
export function PurchaseStatementField({
	appearance = "default",
	disabled = false,
	options,
	onValueChange,
	value,
}: {
	/** `flow` matches the dark step dialogs (new purchase and new transaction). */
	appearance?: "default" | "flow";
	disabled?: boolean;
	onValueChange: (statementDate: string | null) => void;
	options: PurchaseStatementChoices | null;
	value: string | null;
}) {
	if (appearance === "flow") {
		if (options?.choices.length === 0) return null;
		const selected = options ? (resolvePurchaseStatement(options, value) ?? options.automatic) : "";
		return (
			<OptionPicker
				id="purchase-statement"
				label="Fatura"
				loading={!options}
				locked={disabled ? "Indisponível" : undefined}
				onValueChange={next => onValueChange(next === options?.automatic ? null : next)}
				options={(options?.choices ?? []).map(choice => {
					const automatic = choice.statementDate === options?.automatic;
					return {
						avatar: automatic
							? { color: "#38bdf8", icon: LuCalendarCheck }
							: { color: "#a78bfa", icon: LuReceiptText },
						description: `Vence ${formatLocalDate(choice.dueDate)}${automatic ? " · pela data da compra" : ""}`,
						label: `${formatLocalMonthYear(choice.statementDate)}${automatic ? " (padrão)" : ""}`,
						value: choice.statementDate,
					};
				})}
				placeholder="Selecione a fatura"
				value={selected}
			/>
		);
	}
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
