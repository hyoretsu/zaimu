import type { CardNetwork } from "@zaimu/finance/card-identity";
import type { CSSProperties, ReactNode } from "react";
import { CardNetworkMark } from "@/components/transactions/NewTransactionDialog/CardNetworkMark";

const SIZES = {
	/** Live preview of the card being registered. */
	lg: {
		bank: 15,
		chip: [38, 28, 6],
		digits: 15,
		gap: 3,
		mark: 24,
		overlay: "18%,rgba(18,18,24,0) 50%",
		padding: "18px 20px",
		product: 11,
		radius: 20,
		value: 14,
	},
	/** Card of the wallet list. */
	md: {
		bank: 14,
		chip: [32, 24, 5],
		digits: 13,
		gap: 2,
		mark: 20,
		overlay: "18%,rgba(18,18,24,0) 50%",
		padding: "16px 18px",
		product: 10,
		radius: 16,
		value: 12,
	},
	/** Card of the "your cards" stack: the last digits sit next to the bank and the footer is the caller's. */
	stack: {
		bank: 13,
		chip: [30, 22, 5],
		digits: 13,
		gap: 2,
		mark: 16,
		overlay: "18%,rgba(18,18,24,0) 50%",
		padding: "14px 16px",
		product: 10,
		radius: 16,
		value: 13,
	},
} as const;

/**
 * Face of a credit card: bank and network on top, chip, then product, last four digits and one amount (limit or
 * available) at the bottom, over the institution's card art.
 */
export function CardFace({
	amount,
	amountLabel,
	art,
	bank,
	className,
	digits,
	footer,
	network,
	product,
	size,
	style,
}: {
	amount?: ReactNode;
	amountLabel?: string;
	art: string;
	bank: string;
	className?: string;
	digits: null | string | undefined;
	/** Bottom row of the stack size, in place of the product, digits and amount. */
	footer?: ReactNode;
	network: CardNetwork | null;
	product?: string;
	size: keyof typeof SIZES;
	style?: CSSProperties;
}) {
	const spec = SIZES[size];
	const [chipWidth, chipHeight, chipRadius] = spec.chip;
	const digitsLine = (
		<span
			className="font-bold tracking-[.12em] text-white tabular-nums"
			style={{ fontSize: spec.digits }}
		>
			•••• {digits || "••••"}
		</span>
	);
	return (
		<span
			className={`relative flex flex-col justify-between overflow-hidden text-left ${className ?? ""}`}
			style={{
				background: art,
				borderRadius: spec.radius,
				boxShadow: "inset 0 1px 0 rgba(255,255,255,.2),0 10px 24px -14px rgba(0,0,0,.9)",
				padding: spec.padding,
				transition: "background .4s",
				...style,
			}}
		>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute inset-0"
				style={{
					background: "radial-gradient(120% 80% at 100% 0%,rgba(255,255,255,.22),transparent 55%)",
				}}
			/>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute inset-0"
				style={{ background: `linear-gradient(0deg,rgba(18,18,24,.92) ${spec.overlay})` }}
			/>
			<span
				className={`relative flex justify-between gap-2 ${size === "stack" ? "items-center" : "items-start"}`}
			>
				<span
					className="truncate font-extrabold tracking-[-0.01em] text-white"
					style={{ fontSize: spec.bank }}
				>
					{bank}
					{size === "stack" && digits ? (
						<span className="font-semibold text-white/70"> · {digits}</span>
					) : null}
				</span>
				<CardNetworkMark network={network} size={spec.mark} />
			</span>
			<span
				aria-hidden="true"
				className="relative block shrink-0"
				style={{
					background: "linear-gradient(135deg,#f7dd8a,#b8913a)",
					borderRadius: chipRadius,
					boxShadow: "inset 0 0 0 1px rgba(0,0,0,.15)",
					height: chipHeight,
					width: chipWidth,
				}}
			/>
			{size === "stack" ? (
				<span className="relative">{footer}</span>
			) : (
				<span className="relative flex items-end justify-between gap-2">
					<span className="flex min-w-0 flex-col" style={{ gap: spec.gap }}>
						<span
							className="truncate font-semibold text-white/70"
							style={{ fontSize: spec.product }}
						>
							{product}
						</span>
						{digitsLine}
					</span>
					<span className="flex flex-col text-right" style={{ gap: spec.gap }}>
						<span className="font-semibold text-white/70" style={{ fontSize: spec.product }}>
							{amountLabel}
						</span>
						<span
							className="font-extrabold whitespace-nowrap text-white tabular-nums"
							style={{ fontSize: spec.value }}
						>
							{amount}
						</span>
					</span>
				</span>
			)}
		</span>
	);
}
