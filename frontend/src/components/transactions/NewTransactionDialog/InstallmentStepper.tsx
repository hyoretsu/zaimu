import { useState } from "react";
import { LuLayers, LuMinus, LuPlus } from "react-icons/lu";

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
				<button
					aria-label="Menos parcelas"
					className="flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-[11px] border border-white/10 bg-white/5 transition-[color,transform] duration-150 active:scale-[.88] disabled:cursor-not-allowed @[170px]:size-[34px]"
					disabled={atMin}
					onClick={() => change(-1)}
					style={{ color: atMin ? "#4a4a58" : "#f4f4f8" }}
					type="button"
				>
					<LuMinus aria-hidden="true" className="size-4" />
				</button>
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
				<button
					aria-label="Mais parcelas"
					className="flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-[11px] border border-[oklch(0.7_0.18_285/.45)] bg-[oklch(0.55_0.21_285/.2)] transition-[color,transform] duration-150 active:scale-[.88] disabled:cursor-not-allowed @[170px]:size-[34px]"
					disabled={atMax}
					onClick={() => change(1)}
					style={{ color: atMax ? "#4a4a58" : "#fff" }}
					type="button"
				>
					<LuPlus aria-hidden="true" className="size-4" />
				</button>
			</fieldset>
			<span className="truncate text-center text-[11px] font-semibold text-[oklch(0.8_0.14_285)]">
				{note}
			</span>
		</div>
	);
}
