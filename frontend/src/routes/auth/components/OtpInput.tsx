import { useEffect, useRef } from "react";
import { Input } from "@/components/ui/Input";
import { writeDigits } from "./otp-digits";

export function OtpInput({
	digits,
	disabled,
	invalid,
	onChange,
}: {
	digits: string[];
	disabled: boolean;
	invalid: boolean;
	onChange: (digits: string[]) => void;
}) {
	const boxes = useRef<(HTMLInputElement | null)[]>([]);
	const focus = (index: number) => boxes.current[index]?.focus({ preventScroll: true });
	const isEmpty = digits.every(digit => !digit);

	// Start on the first box, and return to it after a rejected code clears the row.
	useEffect(() => {
		if (isEmpty && !disabled) boxes.current[0]?.focus({ preventScroll: true });
	}, [disabled, isEmpty]);

	const write = (index: number, raw: string) => {
		const result = writeDigits(digits, index, raw);
		onChange(result.next);
		focus(result.focus);
	};

	return (
		<fieldset
			aria-label="Código de 6 dígitos"
			className={`zauth-otp grid grid-cols-6 gap-1.5 lg:gap-2 ${invalid ? "zauth-shake" : ""}`}
		>
			{digits.map((digit, index) => (
				<Input
					aria-invalid={invalid}
					aria-label={`Dígito ${index + 1}`}
					autoComplete={index === 0 ? "one-time-code" : "off"}
					disabled={disabled}
					inputMode="numeric"
					// biome-ignore lint/suspicious/noArrayIndexKey: the six positions never reorder.
					key={index}
					name={`code-${index + 1}`}
					onChange={event => write(index, event.currentTarget.value)}
					onFocus={event => event.currentTarget.select()}
					onKeyDown={event => {
						if (event.key === "Backspace" && !digit && index > 0) {
							event.preventDefault();
							onChange(digits.map((value, position) => (position === index - 1 ? "" : value)));
							focus(index - 1);
						} else if (event.key === "ArrowLeft" && index > 0) focus(index - 1);
						else if (event.key === "ArrowRight" && index < digits.length - 1) focus(index + 1);
					}}
					onPaste={event => {
						event.preventDefault();
						write(index, event.clipboardData.getData("text"));
					}}
					placeholder=" "
					ref={element => {
						boxes.current[index] = element;
					}}
					type="text"
					value={digit}
				/>
			))}
		</fieldset>
	);
}
