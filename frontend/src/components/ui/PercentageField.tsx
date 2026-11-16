import type { ChangeEvent } from "react";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { Input } from "./Input";
import { Label } from "./Label";
import { RequiredMark } from "./RequiredMark";

const percentageFormat = new Intl.NumberFormat("pt-BR", {
	maximumFractionDigits: 2,
	minimumFractionDigits: 2,
});

function digitsToDecimal(digits: string) {
	return digits ? (Number(digits) / 100).toFixed(2) : "";
}

export function PercentageField({
	disabled,
	description,
	hideLabel = false,
	id,
	label,
	onValueChange,
	placeholder,
	required,
	value,
}: {
	disabled?: boolean;
	description?: string;
	hideLabel?: boolean;
	id: string;
	label: string;
	onValueChange: (value: string) => void;
	placeholder: string;
	required?: boolean;
	value: string;
}) {
	const [local, setLocal] = useDebouncedInput(value, onValueChange);
	const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
		const raw = event.currentTarget.value;
		const digits = raw.replace(/\D/g, "");
		// Deleting the trailing "%" means the user pressed backspace: drop the last digit instead.
		setLocal(digitsToDecimal(raw.endsWith("%") ? digits : digits.slice(0, -1)));
	};

	return (
		<div className="grid gap-2">
			<Label className={hideLabel ? "sr-only" : undefined} htmlFor={id}>
				<span>
					{label} {required && <RequiredMark />}
				</span>
			</Label>
			<Input
				autoComplete="off"
				disabled={disabled}
				id={id}
				inputMode="numeric"
				name={id}
				onBlur={() => onValueChange(local)}
				onChange={handleChange}
				onKeyDown={event => {
					if (event.key === "Enter") onValueChange(local);
				}}
				placeholder={placeholder}
				required={required}
				type="text"
				value={
					local === "" || Number.isNaN(Number(local))
						? ""
						: `${percentageFormat.format(Number(local))}%`
				}
			/>
			{description && <p className="text-muted-foreground text-xs">{description}</p>}
		</div>
	);
}
