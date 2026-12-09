import { useEffect, useState } from "react";
import { TRANSACTION_KINDS, type TransactionKind } from "./transaction-kinds";
import { TypeTileArt, TypeTileCat } from "./TypeTileArt";

/** Grid of transaction kinds; keys 1-5 pick a kind while no field has focus. */
export function TransactionTypePicker({
	kinds = TRANSACTION_KINDS.map(kind => kind.id),
	onPick,
}: {
	kinds?: TransactionKind[];
	onPick: (kind: TransactionKind) => void;
}) {
	const [hovered, setHovered] = useState<TransactionKind | null>(null);
	const items = TRANSACTION_KINDS.filter(kind => kinds.includes(kind.id));

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.ctrlKey || event.metaKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (target?.closest("input, textarea, [contenteditable=true]")) return;
			const item = items[Number(event.key) - 1];
			if (!item) return;
			event.preventDefault();
			onPick(item.id);
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [items, onPick]);

	return (
		<div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
			{items.map((kind, index) => {
				const hover = hovered === kind.id;
				const big = index < 2;
				return (
					<button
						className={`relative flex cursor-pointer flex-col justify-start gap-3 overflow-hidden rounded-[20px] p-3.5 text-left ${big ? "min-h-[168px] sm:col-span-3 sm:min-h-[196px]" : "min-h-[168px] sm:col-span-2 sm:min-h-[206px]"} ${index === items.length - 1 && items.length % 2 === 1 ? "max-sm:col-span-2" : ""}`}
						key={kind.id}
						onBlur={() => setHovered(current => (current === kind.id ? null : current))}
						onClick={() => onPick(kind.id)}
						onFocus={() => setHovered(kind.id)}
						onMouseEnter={() => setHovered(kind.id)}
						onMouseLeave={() => setHovered(current => (current === kind.id ? null : current))}
						style={{
							animation: `zcFade .45s ${index * 0.06}s both`,
							background: `linear-gradient(160deg,${kind.color}${hover ? "24" : "14"} 0%,rgba(255,255,255,.02) 60%)`,
							border: `1px solid ${hover ? `${kind.color}80` : "rgba(255,255,255,.08)"}`,
							boxShadow: hover ? `0 18px 34px -18px ${kind.color}99` : "none",
							transform: hover ? "translateY(-3px)" : "none",
							transition:
								"transform .35s cubic-bezier(.34,1.4,.64,1), border-color .25s, background .3s, box-shadow .3s",
						}}
						type="button"
					>
						<span
							className="pointer-events-none absolute -top-10 -right-10 size-[130px] rounded-full blur-[36px]"
							style={{
								background: kind.color,
								opacity: hover ? 0.22 : 0.1,
								transition: "opacity .3s",
							}}
						/>
						<TypeTileCat
							style={{
								pointerEvents: "none",
								position: "absolute",
								right: big ? "-34%" : "-52%",
								stroke: hover ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.18)",
								strokeWidth: 1.5,
								top: big ? "6%" : "10%",
								transform: `rotate(-14deg)${hover ? " translateX(-8px)" : ""}`,
								transition: "stroke .3s, transform .6s cubic-bezier(.34,1.4,.64,1)",
								width: big ? "82%" : "118%",
							}}
						/>
						<TypeTileArt
							kind={kind.id}
							style={{
								color: kind.color,
								left: 10,
								opacity: hover ? 1 : 0.75,
								pointerEvents: "none",
								position: "absolute",
								top: 2,
								transform: hover ? "translateX(-10px)" : "none",
								transition: "opacity .3s, transform .6s cubic-bezier(.34,1.4,.64,1)",
								width: big ? "128%" : "168%",
							}}
						/>
						<span
							className="pointer-events-none absolute inset-0"
							style={{
								background:
									"linear-gradient(0deg,rgba(18,18,24,.92) 22%,rgba(18,18,24,0) 48%)",
							}}
						/>
						<span className="relative mt-auto flex flex-col gap-[3px]">
							<span className="text-[15px] font-extrabold tracking-[-0.01em] text-[#f4f4f8]">
								{kind.label}
							</span>
							<span className="min-h-[2.8em] text-xs leading-[1.4] text-pretty text-[#a3a3b4]">
								{kind.description}
							</span>
						</span>
						<span
							className="relative max-w-full self-start truncate rounded-lg px-[9px] py-[5px] text-xs font-bold whitespace-nowrap tabular-nums"
							style={{
								background: "rgba(0,0,0,.28)",
								border: `1px solid ${kind.color}33`,
								color: kind.color,
								opacity: hover ? 1 : 0.85,
								transform: hover ? "translateX(2px)" : "none",
								transition: "opacity .25s, transform .35s cubic-bezier(.34,1.4,.64,1)",
							}}
						>
							{kind.sample}
						</span>
					</button>
				);
			})}
		</div>
	);
}
