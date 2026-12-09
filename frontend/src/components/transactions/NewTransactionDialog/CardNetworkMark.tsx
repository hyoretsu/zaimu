import type { CardNetwork } from "@zaimu/finance/card-identity";
import { CARD_NETWORK_LABELS } from "@/lib/card-network";

const wordmark: Partial<Record<CardNetwork, string>> = {
	AMEX: "AMEX",
	DINERS: "Diners",
	ELO: "elo",
	HIPERCARD: "Hipercard",
	VISA: "VISA",
};

/**
 * Network mark printed on the card face: the Mastercard circles or the network's wordmark. `size` is the circle
 * diameter; the wordmark scales with it.
 */
export function CardNetworkMark({ network, size = 20 }: { network: CardNetwork | null; size?: number }) {
	if (!network || network === "OTHER") return null;
	if (network === "MASTERCARD")
		return (
			<span
				aria-label={CARD_NETWORK_LABELS.MASTERCARD}
				className="flex shrink-0 items-center"
				role="img"
			>
				<span className="rounded-full bg-[#eb001b]" style={{ height: size, width: size }} />
				<span
					className="rounded-full bg-[#f79e1b] opacity-90 mix-blend-screen"
					style={{ height: size, marginLeft: -Math.round(size * 0.4), width: size }}
				/>
			</span>
		);
	return (
		<span
			aria-label={CARD_NETWORK_LABELS[network]}
			className="shrink-0 leading-none font-black tracking-[-0.02em] text-white italic"
			role="img"
			style={{ fontSize: Math.round(size * 0.85) }}
		>
			{wordmark[network]}
		</span>
	);
}
