import { normalizeInstitutionName } from "@/lib/institution-brand";

/**
 * Product line of a card face: the card name without its bank ("Nubank Ultravioleta" → "Ultravioleta"),
 * plus the owner's first name for a card someone shared and the currency when it is not the user's.
 */
export function cardProductLabel({
	bank,
	currency,
	name,
	owner,
	userCurrency,
}: {
	bank: string;
	currency: null | string | undefined;
	name: string;
	owner?: null | string;
	userCurrency: string;
}) {
	const words = name.trim().split(/\s+/);
	const bankWords = bank.trim().split(/\s+/);
	let product = name.trim();
	for (let size = Math.min(bankWords.length, words.length - 1); size > 0; size--) {
		if (
			normalizeInstitutionName(words.slice(0, size).join(" ")) ===
			normalizeInstitutionName(bankWords.slice(0, size).join(" "))
		) {
			product = words.slice(size).join(" ");
			break;
		}
	}
	if (!product || normalizeInstitutionName(product) === normalizeInstitutionName(bank))
		product = "Cartão de crédito";
	return [
		product,
		currency && currency !== userCurrency ? currency : null,
		owner ? `de ${owner.trim().split(/\s+/)[0]}` : null,
	]
		.filter(Boolean)
		.join(" · ");
}
