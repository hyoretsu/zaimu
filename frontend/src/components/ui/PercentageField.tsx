import { type ChangeEvent, useLayoutEffect, useRef } from "react";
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
	const display =
		local === "" || Number.isNaN(Number(local)) ? "" : `${percentageFormat.format(Number(local))}%`;
	const inputRef = useRef<HTMLInputElement>(null);
	// Like the money field, digits always enter from the right: keep the caret after the "%".
	useLayoutEffect(() => {
		const input = inputRef.current;
		if (input && document.activeElement === input) {
			input.setSelectionRange(display.length, display.length);
		}
	}, [display]);
	const moveCaretToEnd = (input: HTMLInputElement) => {
		window.requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
	};
	const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
		const raw = event.currentTarget.value;
		const digits = raw.replace(/\D/g, "");
		// Any deletion (e.g. backspace over the trailing "%") drops the last digit, like the money field.
		if (raw.length < display.length) {
			setLocal(digitsToDecimal(display.replace(/\D/g, "").slice(0, -1)));
			return;
		}
		setLocal(digitsToDecimal(digits));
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
				onClick={event => moveCaretToEnd(event.currentTarget)}
				onFocus={event => moveCaretToEnd(event.currentTarget)}
				onKeyDown={event => {
					if (event.key === "Enter") onValueChange(local);
				}}
				placeholder={placeholder}
				ref={inputRef}
				required={required}
				type="text"
				value={display}
			/>
			{description && <p className="text-muted-foreground text-xs">{description}</p>}
		</div>
	);
}
