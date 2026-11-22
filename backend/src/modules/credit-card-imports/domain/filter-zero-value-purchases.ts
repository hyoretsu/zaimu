export function filterZeroValuePurchases<
	T extends { installmentAmount: number; placeholderOriginal?: boolean; totalAmount: number },
>(purchases: T[]) {
	return purchases.filter(
		purchase =>
			purchase.placeholderOriginal || (purchase.installmentAmount !== 0 && purchase.totalAmount !== 0),
	);
}
