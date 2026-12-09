import { CARD_NETWORKS, type CardNetwork } from "@zaimu/finance/card-identity";

export const CARD_NETWORK_LABELS: Record<CardNetwork, string> = {
	AMEX: "American Express",
	DINERS: "Diners Club",
	ELO: "Elo",
	HIPERCARD: "Hipercard",
	MASTERCARD: "Mastercard",
	OTHER: "Outra",
	VISA: "Visa",
};

/** The stored network when it is one the app knows how to draw, otherwise null. */
export function asCardNetwork(value: null | string | undefined): CardNetwork | null {
	return CARD_NETWORKS.find(network => network === value) ?? null;
}
