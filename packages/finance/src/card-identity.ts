/** Card networks a credit card can carry; the frontend draws each one as its own mark. */
export const CARD_NETWORKS = ["VISA", "MASTERCARD", "ELO", "AMEX", "HIPERCARD", "DINERS", "OTHER"] as const;
export type CardNetwork = (typeof CARD_NETWORKS)[number];

// Open Finance Brasil `creditCardNetwork` values (also sent snake-cased by aggregators such as Polp).
const OPEN_FINANCE_NETWORKS: Record<string, CardNetwork> = {
	AMERICAN_EXPRESS: "AMEX",
	AMEX: "AMEX",
	BANDEIRA_PROPRIA: "OTHER",
	CHEQUE_ELETRONICO: "OTHER",
	DINERS: "DINERS",
	DINERS_CLUB: "DINERS",
	ELO: "ELO",
	HIPERCARD: "HIPERCARD",
	MASTER: "MASTERCARD",
	MASTERCARD: "MASTERCARD",
	OUTRAS: "OTHER",
	VISA: "VISA",
};

/** Maps a provider's network name to a known network, or null when it is missing or unrecognized. */
export function normalizeCardNetwork(value: unknown): CardNetwork | null {
	if (typeof value !== "string") return null;
	const key = value
		.trim()
		.toUpperCase()
		.replace(/[\s-]+/g, "_");
	return OPEN_FINANCE_NETWORKS[key] ?? null;
}

/** Last four digits of a card number or masked identification ("**** 1234", "1234"), or null. */
export function cardLastFourDigits(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const digits = value.replace(/\D/g, "");
	return digits.length >= 4 ? digits.slice(-4) : null;
}
