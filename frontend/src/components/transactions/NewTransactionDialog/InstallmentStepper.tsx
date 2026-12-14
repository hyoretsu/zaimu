import { useState } from "react";
import { LuLayers, LuMinus, LuPlus } from "react-icons/lu";
import { Button } from "@/components/ui/Button";

export const MAX_INSTALLMENTS = 48;

/** Installment counter of a card purchase, from cash (1x) up to 48x. */
export function InstallmentStepper({
	disabled = false,
	note,
	onValueChange,
	value,
}: {
	disabled?: boolean;
	note: string;
	onValueChange: (value: number) => void;
	value: number;
}) {
	const [motion, setMotion] = useState({ count: 0, direction: "Next" as "Next" | "Prev" });
	const change = (delta: number) => {
		const next = value + delta;
		if (disabled || next < 1 || next > MAX_INSTALLMENTS) return;
		setMotion(current => ({ count: current.count + 1, direction: delta > 0 ? "Next" : "Prev" }));
		onValueChange(next);
	};
	const atMin = disabled || value <= 1;
	const atMax = disabled || value >= MAX_INSTALLMENTS;
	return (
		<div className="@container flex min-w-0 flex-col gap-2 rounded-[18px] border border-white/8 bg-white/3 px-2.5 pt-3 pb-2.5 @[170px]:px-3">
			<span
				className="flex items-center gap-[7px] text-xs font-semibold text-[#a3a3b4]"
				id="purchase-installments-label"
			>
				<LuLayers aria-hidden="true" className="size-3.5" />
				Parcelas <span className="-ml-1 text-[#ff8a96]">*</span>
			</span>
			<fieldset
				aria-labelledby="purchase-installments-label"
				className="m-0 flex min-w-0 items-center gap-1 border-0 p-0 @[170px]:gap-1.5"
			>
				<Button
					aria-label="Menos parcelas"
					disabled={atMin}
					onClick={() => change(-1)}
					size="icon-sm"
					type="button"
					variant="outline"
				>
					<LuMinus aria-hidden="true" className="size-4" />
				</Button>
				<span className="min-w-0 flex-1 overflow-hidden text-center">
					<span
						aria-live="polite"
						className="inline-block text-[15px] font-extrabold tracking-[-0.02em] whitespace-nowrap text-white @[170px]:text-xl"
						key={motion.count}
						style={{
							animation: motion.count
								? `zc${motion.direction}${motion.count % 2 ? "A" : "B"} .3s cubic-bezier(.22,.8,.3,1)`
								: undefined,
						}}
					>
						{value === 1 ? "À vista" : `${value}x`}
					</span>
				</span>
				<Button
					aria-label="Mais parcelas"
					disabled={atMax}
					onClick={() => change(1)}
					size="icon-sm"
					type="button"
					variant="accent"
				>
					<LuPlus aria-hidden="true" className="size-4" />
				</Button>
			</fieldset>
			<span className="truncate text-center text-[11px] font-semibold text-[oklch(0.8_0.14_285)]">
				{note}
			</span>
		</div>
	);
}
