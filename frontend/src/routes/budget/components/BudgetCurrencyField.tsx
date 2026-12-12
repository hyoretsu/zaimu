import { useState } from "react";
import { CurrencySelect } from "@/components/currency/CurrencySelect";
import { ChoiceGroup } from "@/components/ui/ChoiceGroup";
import { useCurrencyStore } from "@/stores/currency";

const OTHER = "other";

/** The preferred and most common currencies at hand; "Outra" opens the full list. */
export function BudgetCurrencyField({
	disabled,
	onValueChange,
	value,
}: {
	disabled: boolean;
	onValueChange: (currency: string) => void;
	value: string;
}) {
	const preferred = useCurrencyStore(state => state.currency);
	const quick = [...new Set([preferred, "BRL", "USD", "EUR"])].slice(0, 3);
	const [listOpen, setListOpen] = useState(false);
	const other = listOpen || !quick.includes(value);
	return (
		<div className="grid min-w-0 gap-3">
			<ChoiceGroup
				disabled={disabled}
				label="Moeda"
				onValueChange={option => {
					setListOpen(option === OTHER);
					if (option !== OTHER) onValueChange(option);
				}}
				options={[
					...quick.map(currency => ({ label: currency, value: currency })),
					{ label: "Outra", value: OTHER },
				]}
				required
				value={other ? OTHER : value}
			/>
			{other ? (
				<CurrencySelect
					disabled={disabled}
					label="Outra moeda"
					onValueChange={onValueChange}
					value={value}
				/>
			) : null}
		</div>
	);
}
