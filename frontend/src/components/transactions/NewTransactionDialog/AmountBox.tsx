import type { ReactNode } from "react";
import { AmountInput } from "./AmountInput";
import { FieldLabel } from "./FieldLabel";

/** Highlighted amount field of the first step, with an optional asset picker and a footer row. */
export function AmountBox({
	assetCode,
	currency,
	error,
	footer,
	id,
	label,
	onValueChange,
	points = false,
	required = true,
	size = "lg",
	value,
}: {
	assetCode: string;
	currency?: ReactNode;
	error?: string | null;
	footer?: ReactNode;
	id: string;
	label: string;
	onValueChange: (value: string) => void;
	points?: boolean;
	required?: boolean;
	size?: "lg" | "md";
	value: string;
}) {
	const filled = Number(value) > 0;
	return (
		<div
			className="flex flex-col gap-1.5 rounded-[20px] px-[18px] py-4"
			style={{
				background: "linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.015))",
				border: `1px solid ${error ? "rgba(255,77,109,.55)" : filled ? "oklch(0.7 0.18 285 / .4)" : "rgba(255,255,255,.08)"}`,
				transition: "border-color .25s",
			}}
		>
			<FieldLabel error={error} htmlFor={id} required={required} trailing={currency}>
				{label}
			</FieldLabel>
			<AmountInput
				assetCode={assetCode}
				className="w-full border-0 bg-transparent p-0 font-extrabold text-white tabular-nums outline-none placeholder:text-[#6b6b7e]"
				id={id}
				label={label}
				onValueChange={onValueChange}
				points={points}
				style={{
					fontSize: size === "lg" ? 34 : 24,
					letterSpacing: size === "lg" ? "-0.03em" : "-0.02em",
				}}
				value={value}
			/>
			{footer}
		</div>
	);
}
