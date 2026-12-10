import { assetSymbol } from "@zaimu/finance/asset-amount";
import { useState } from "react";
import { LuCheck, LuChevronDown } from "react-icons/lu";
import { useCurrencyOptions } from "@/components/currency";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { assetColor } from "./amount-format";

function AssetBadge({ code, size }: { code: string; size: number }) {
	const color = assetColor(code);
	return (
		<span
			aria-hidden="true"
			className="flex shrink-0 items-center justify-center rounded-full font-extrabold tracking-[-0.03em]"
			style={{
				background: `color-mix(in oklab, ${color} 14%, transparent)`,
				border: `1px solid color-mix(in oklab, ${color} 33%, transparent)`,
				color,
				fontSize: size > 24 ? 11 : 9,
				height: size,
				width: size,
			}}
		>
			{assetSymbol(code).slice(0, 3)}
		</span>
	);
}

/** Compact asset picker placed in the amount header. */
export function CurrencyMenu({
	allowCrypto,
	assetKind,
	disabled = false,
	label,
	onValueChange,
	value,
}: {
	allowCrypto: boolean;
	assetKind?: "crypto" | "fiat";
	disabled?: boolean;
	label: string;
	onValueChange: (value: string) => void;
	value: string;
}) {
	const [open, setOpen] = useState(false);
	const options = useCurrencyOptions({ allowCrypto, assetKind });
	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
				<button
					aria-label={`${label}: ${value}`}
					className="flex h-[34px] cursor-pointer items-center gap-[7px] rounded-[11px] pr-2.5 pl-1.5 text-[13px] font-bold text-[#f4f4f8] transition-[border-color,background] duration-200 hover:border-white/22 disabled:cursor-not-allowed disabled:opacity-60"
					disabled={disabled}
					style={{
						background: open ? "oklch(0.55 0.21 285 / .14)" : "rgba(255,255,255,.05)",
						border: `1px solid ${open ? "oklch(0.7 0.18 285 / .6)" : "rgba(255,255,255,.1)"}`,
					}}
					type="button"
				>
					<AssetBadge code={value} size={24} />
					<span>{value}</span>
					<LuChevronDown
						aria-hidden="true"
						className="size-3.5 text-[#8b8b9e]"
						style={{
							transform: open ? "rotate(180deg)" : "none",
							transition: "transform .3s cubic-bezier(.34,1.56,.64,1)",
						}}
					/>
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				className="zc-panel w-[240px] gap-0 overflow-hidden rounded-2xl border border-white/10 p-1.5 ring-0"
				style={{ background: "rgba(24,24,32,.97)" }}
			>
				<ScrollArea className="min-h-0 shrink [&>[data-slot=scroll-area-viewport]]:max-h-[min(260px,calc(var(--popup-viewport-height,100dvh)-1rem),calc(var(--radix-popover-content-available-height,100dvh)-1rem))]">
					<div className="flex flex-col gap-0.5 pr-2" role="listbox">
						{options.map(option => {
							const selected = option.value === value;
							const [, name = option.label] = option.label.split(" - ");
							return (
								<button
									aria-selected={selected}
									className="flex w-full cursor-pointer items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-left transition-colors hover:bg-white/6"
									key={option.value}
									onClick={() => {
										onValueChange(option.value);
										setOpen(false);
									}}
									role="option"
									style={{
										background: selected ? "oklch(0.55 0.21 285 / .16)" : undefined,
									}}
									type="button"
								>
									<AssetBadge code={option.value} size={34} />
									<span className="flex min-w-0 flex-1 flex-col gap-px">
										<span className="text-[13px] font-bold text-[#f4f4f8]">
											{option.value}
										</span>
										<span className="truncate text-[11px] text-[#8b8b9e]">{name}</span>
									</span>
									<LuCheck
										aria-hidden="true"
										className="size-4 shrink-0"
										style={{ color: "oklch(0.78 0.15 285)", opacity: selected ? 1 : 0 }}
									/>
								</button>
							);
						})}
					</div>
				</ScrollArea>
			</PopoverContent>
		</Popover>
	);
}
