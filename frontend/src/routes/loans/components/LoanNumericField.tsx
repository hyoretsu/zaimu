import { currencyDigits } from "@zaimu/finance/money";
import { useState } from "react";
import { NumericFormat } from "react-number-format";
import { Input } from "@/components/ui/Input";
import { RequiredMark } from "@/components/ui/RequiredMark";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { createCurrencyFormatter } from "@/lib/format-currency";
export function LoanNumericField({
	name,
	label,
	currencyCode = "BRL",
	money = false,
	initialValue = "",
}: {
	name: string;
	label: string;
	currencyCode?: string;
	money?: boolean;
	initialValue?: string;
}) {
	const [value, setValue] = useState(initialValue);
	const [local, setLocal] = useDebouncedInput(value, setValue);
	return (
		<div className="grid gap-2">
			<label htmlFor={name}>
				{label} <RequiredMark />
			</label>
			<NumericFormat
				allowNegative={false}
				customInput={Input}
				decimalScale={money ? currencyDigits(currencyCode) : 0}
				decimalSeparator=","
				id={name}
				inputMode={money ? "decimal" : "numeric"}
				name={name}
				onValueChange={values => setLocal(values.value)}
				placeholder={money ? createCurrencyFormatter(currencyCode).format(10000) : "24"}
				prefix={money ? `${currencyCode} ` : undefined}
				required
				thousandSeparator="."
				type="text"
				value={local}
				valueIsNumericString
			/>
		</div>
	);
}
