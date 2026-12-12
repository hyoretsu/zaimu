import { MoneyField } from "@/components/ui/MoneyField";

export function BudgetAmountField({
	className,
	value,
	currency,
	disabled,
	required = true,
	onChange,
}: {
	className?: string;
	value?: number | null;
	currency: string;
	disabled: boolean;
	required?: boolean;
	onChange: (value: number) => void;
}) {
	return (
		<MoneyField
			className={className}
			currencyCode={currency}
			disabled={disabled}
			id="budget-amount"
			label="Previsão mensal"
			onValueChange={value => onChange(Number(value))}
			rawValueName="budget-amount-raw"
			required={required}
			value={value ? String(value) : ""}
		/>
	);
}
