import type { CSSProperties } from "react";
import { amountToDigits, digitsToAmount, formatAmount } from "./amount-format";

/**
 * Cash-register style amount: digits fill the value from the smallest unit, Backspace removes the last digit.
 * The value is a decimal string (whole points for points amounts), updated on every keystroke.
 */
export function AmountInput({
	assetCode,
	className,
	id,
	label,
	onValueChange,
	points = false,
	style,
	value,
}: {
	assetCode: string;
	className?: string;
	id: string;
	label: string;
	onValueChange: (value: string) => void;
	points?: boolean;
	style?: CSSProperties;
	value: string;
}) {
	return (
		<input
			aria-label={label}
			autoComplete="off"
			className={className}
			id={id}
			inputMode="numeric"
			name={id}
			onChange={event => {
				const text = event.currentTarget.value.replace(assetCode.toUpperCase(), "");
				onValueChange(digitsToAmount(text, assetCode, points));
			}}
			onKeyDown={event => {
				if (event.key !== "Backspace" && event.key !== "Delete") return;
				const input = event.currentTarget;
				if (input.selectionStart !== input.selectionEnd) return;
				event.preventDefault();
				const digits = amountToDigits(value, assetCode, points);
				onValueChange(digitsToAmount(digits.slice(0, -1), assetCode, points));
			}}
			placeholder={formatAmount("0", assetCode, points).replace(/^0 pts$/, "10.000 pts")}
			style={style}
			type="text"
			value={value ? formatAmount(value, assetCode, points) : ""}
		/>
	);
}
