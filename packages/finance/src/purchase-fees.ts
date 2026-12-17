import { roundMoney } from "./money";

export interface PurchaseFee {
	name: string;
	/** Generated clients carry decimals as strings. */
	amount: number | string;
	/** Asset the fee is paid in; absent means the card's currency. */
	assetCode?: string;
	type: "FIXED" | "PERCENTAGE";
}

interface FeePurchase {
	/** Currency the purchase was made in. */
	currency?: string | null;
	/** The card's currency, which the statement is booked in. */
	bookingCurrency: string;
	/** Principal in `currency`, before fees. */
	originalAmount?: number | null;
	/** Rate that took `currency` to the card's currency. */
	exchangeRate?: number | null;
	fees?: readonly PurchaseFee[] | null;
}

const chargeFor = (fees: readonly PurchaseFee[], principal: number) =>
	fees.reduce(
		(sum, fee) =>
			sum + (fee.type === "PERCENTAGE" ? (principal * Number(fee.amount)) / 100 : Number(fee.amount)),
		0,
	);

/**
 * Fees of a purchase in the card's currency, derived from `fees` alone. Fees in the purchase's currency are converted
 * with the purchase's own rate and fees already in the card's currency are added as they are, which is how the amounts
 * were originally booked. Percentages apply to the principal in the fee's own currency. Without the principal only fixed
 * fees can be known.
 */
export function purchaseFeeTotal(purchase: FeePurchase) {
	const booking = purchase.bookingCurrency.toUpperCase();
	const currency = (purchase.currency ?? booking).toUpperCase();
	const rate = currency === booking ? 1 : (purchase.exchangeRate ?? 1);
	const fees = (purchase.fees ?? []).map(fee => ({
		...fee,
		assetCode: (fee.assetCode ?? booking).toUpperCase(),
	}));
	const original = purchase.originalAmount ?? 0;
	const bookedPrincipal = roundMoney(original * rate, booking);
	const inCardCurrency = fees.filter(fee => fee.assetCode === booking);
	const inPurchaseCurrency = currency === booking ? [] : fees.filter(fee => fee.assetCode === currency);
	return roundMoney(
		roundMoney(chargeFor(inPurchaseCurrency, original) * rate, booking) +
			roundMoney(chargeFor(inCardCurrency, bookedPrincipal), booking),
		booking,
	);
}

/** Names of the fees, as one label for places that show a single line. */
export const purchaseFeeLabel = (fees: readonly PurchaseFee[] | null | undefined) =>
	fees?.length ? fees.map(fee => fee.name).join(", ") : null;

/** Rows from before `fees` existed only hold one fee in `feeAmount`/`feeDescription`; those become a fee of the card. */
export function legacyPurchaseFees<Fee extends PurchaseFee = PurchaseFee>(row: {
	fees?: readonly Fee[] | string | null;
	feeAmount?: number | string | null;
	feeDescription?: string | null;
}): Fee[] {
	const stored = typeof row.fees === "string" ? (JSON.parse(row.fees) as Fee[]) : row.fees;
	if (stored?.length) return [...stored];
	const amount = Number(row.feeAmount ?? 0);
	return Number.isFinite(amount) && amount > 0
		? [{ amount, name: row.feeDescription || "Taxa", type: "FIXED" } as Fee]
		: [];
}
