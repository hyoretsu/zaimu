import type { CardNetwork } from "@zaimu/finance/card-identity";
import { CARD_NETWORK_LABELS } from "@/lib/card-network";

const wordmark: Partial<Record<CardNetwork, string>> = {
	AMEX: "AMEX",
	DINERS: "Diners",
	ELO: "elo",
	HIPERCARD: "Hipercard",
	VISA: "VISA",
};

/** Network mark printed on the card face: the Mastercard circles or the network's wordmark. */
export function CardNetworkMark({ network }: { network: CardNetwork | null }) {
	if (!network || network === "OTHER") return null;
	if (network === "MASTERCARD")
		return (
			<span
				aria-label={CARD_NETWORK_LABELS.MASTERCARD}
				className="flex shrink-0 items-center"
				role="img"
			>
				<span className="size-5 rounded-full bg-[#eb001b]" />
				<span className="-ml-2 size-5 rounded-full bg-[#f79e1b] opacity-90 mix-blend-screen" />
			</span>
		);
	return (
		<span
			aria-label={CARD_NETWORK_LABELS[network]}
			className="shrink-0 text-[17px] leading-none font-black tracking-[-0.02em] text-white italic"
			role="img"
		>
			{wordmark[network]}
		</span>
	);
}
