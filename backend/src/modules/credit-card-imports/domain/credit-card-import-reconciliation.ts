interface ImportedPurchaseShape {
	description: string;
	installmentAmount: number | string;
	installments: number;
	purchaseDate: Date | string;
	storeName: null | string;
	totalAmount: number | string;
}

interface ExistingPurchaseShape {
	description: string;
	existingInstallments: number;
	installmentAmount: number | string;
	installments: number;
	purchaseDate: Date | string;
	storeName: null | string;
	totalAmount: number | string;
}

const dateKey = (value: Date | string) => new Date(value).toISOString().slice(0, 10);
/** Purchase reconciliation margin: R$ 0.50 per installment (e.g. 15x → R$ 7.50 on the total). */
const toleranceCentsPerInstallment = 50;

export function hasCompatibleInstallmentAmount(
	importedAmount: number | string,
	existingAmount: number | string,
	_installments: number,
) {
	return (
		Math.abs(Math.round(Number(importedAmount) * 100) - Math.round(Number(existingAmount) * 100)) <=
		toleranceCentsPerInstallment
	);
}

function hasCompatibleTotalAmount(
	importedAmount: number | string,
	existingAmount: number | string,
	installments: number,
) {
	return (
		Math.abs(Math.round(Number(importedAmount) * 100) - Math.round(Number(existingAmount) * 100)) <=
		toleranceCentsPerInstallment * installments
	);
}

export function matchesExistingCreditPurchase(
	item: ImportedPurchaseShape,
	candidate: ExistingPurchaseShape,
	dateToleranceDays = 0,
) {
	return (
		candidate.installments === item.installments &&
		candidate.existingInstallments <= item.installments &&
		Math.abs(Date.parse(dateKey(candidate.purchaseDate)) - Date.parse(dateKey(item.purchaseDate))) <=
			dateToleranceDays * 86_400_000 &&
		hasCompatibleInstallmentAmount(
			item.installmentAmount,
			candidate.installmentAmount,
			item.installments,
		) &&
		hasCompatibleTotalAmount(item.totalAmount, candidate.totalAmount, item.installments)
	);
}

/** Marketplaces and payment processors name many unrelated merchants, so they never identify one. */
const genericMerchantTokens = [
	"google",
	"store",
	"parcela",
	"parcelamento",
	"compra",
	"mercado",
	"mercadolivre",
	"mercadopago",
	"pagseguro",
	"paypal",
	"picpay",
];
/** A refinanced total may add interest but never changes by an order of magnitude. */
const refinancingTotalRatio = { max: 2, min: 0.9 };

/** A changed plan can include interest; merchant similarity only suggests explicit review. */
export function isPotentialPurchaseRefinancing(
	item: ImportedPurchaseShape,
	candidate: ExistingPurchaseShape,
) {
	const merchantTokens = (description: string, storeName: null | string) =>
		`${description} ${storeName ?? ""}`
			.normalize("NFKD")
			.replace(/\p{M}/gu, "")
			.toLocaleLowerCase("pt-BR")
			.split(/[^a-z\d]+/u)
			.filter(token => token.length >= 5 && !genericMerchantTokens.includes(token));
	const importedTokens = merchantTokens(item.description, item.storeName);
	const existingTokens = merchantTokens(candidate.description, candidate.storeName);
	return (
		item.installments > 1 &&
		item.installments !== candidate.installments &&
		Number(item.installmentAmount) > 0 &&
		Number(candidate.totalAmount) > 0 &&
		Number(item.totalAmount) / Number(candidate.totalAmount) >= refinancingTotalRatio.min &&
		Number(item.totalAmount) / Number(candidate.totalAmount) <= refinancingTotalRatio.max &&
		dateKey(candidate.purchaseDate) === dateKey(item.purchaseDate) &&
		importedTokens.some(token =>
			existingTokens.some(
				existing => token === existing || token.startsWith(existing) || existing.startsWith(token),
			),
		)
	);
}

/** Editing an import requires explicit field selection before linking it. */
export function requiresPurchaseReconciliation(item: { createdAt: Date | string; updatedAt: Date | string }) {
	return new Date(item.updatedAt).getTime() > new Date(item.createdAt).getTime();
}

/** A metadata-less original (minimum amount) accepts the real purchase of the same merchant once it is imported. */
export function matchesPlaceholderOriginal(item: ImportedPurchaseShape, candidate: ExistingPurchaseShape) {
	const key = (value: string) =>
		value
			.normalize("NFD")
			.replace(/[\u0300-\u036f]/gu, "")
			.replace(/[^a-z\d]/giu, "")
			.toLowerCase();
	const imported = key(item.description);
	const existing = key(candidate.description);
	return (
		Number(candidate.totalAmount) === 0.01 &&
		Number(candidate.installmentAmount) === 0.01 &&
		candidate.installments === 1 &&
		Number(item.installmentAmount) > 0.01 &&
		dateKey(candidate.purchaseDate) >= dateKey(item.purchaseDate) &&
		imported.length >= 3 &&
		existing.length >= 3 &&
		(imported.startsWith(existing) || existing.startsWith(imported))
	);
}
