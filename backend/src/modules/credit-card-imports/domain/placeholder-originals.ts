interface PlaceholderPurchase {
	description: string;
	externalId: string;
	financingSourceExternalId?: string;
	installments: number;
	placeholderOriginal?: boolean;
	purchaseDate: string;
	reconciledCreditPurchaseId?: null | string;
}

interface ExistingOriginal {
	description: string;
	externalId: null | string;
	installments: number;
	purchaseDate: Date | string;
	totalAmount: number | string;
}

const merchantKey = (value: string) =>
	value
		.normalize("NFD")
		.replace(/[̀-ͯ]/gu, "")
		.replace(/[^a-z\d]/giu, "")
		.toLowerCase();

/**
 * A placeholder original is only created when no original exists yet: a financing already
 * reconciled with an existing purchase keeps its link, and a single existing purchase of the
 * same merchant becomes the original instead.
 */
export function resolvePlaceholderOriginals<T extends PlaceholderPurchase>(
	purchases: T[],
	existing: ExistingOriginal[],
) {
	const dropped = new Set<T>();
	for (const placeholder of purchases) {
		if (!placeholder.placeholderOriginal) continue;
		const target = purchases.find(
			purchase => purchase.financingSourceExternalId === placeholder.externalId,
		);
		if (!target) {
			dropped.add(placeholder);
			continue;
		}
		if (target.reconciledCreditPurchaseId) {
			dropped.add(placeholder);
			delete target.financingSourceExternalId;
			continue;
		}
		const merchant = merchantKey(placeholder.description);
		const matches = existing.filter(entry => {
			const candidate = merchantKey(entry.description);
			return (
				entry.externalId &&
				entry.installments === 1 &&
				Number(entry.totalAmount) > 0.01 &&
				new Date(entry.purchaseDate).toISOString().slice(0, 10) <= placeholder.purchaseDate &&
				merchant.length >= 3 &&
				(candidate.startsWith(merchant) || merchant.startsWith(candidate))
			);
		});
		if (matches.length !== 1) continue;
		dropped.add(placeholder);
		target.financingSourceExternalId = matches[0]!.externalId!;
	}
	return purchases.filter(purchase => !dropped.has(purchase));
}
