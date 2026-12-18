import { roundMoney } from "@zaimu/finance/money";
import { ensureCurrencyRates } from "~/modules/currencies/infra/currency-exchange";
import type { NormalizedRecord } from "../domain/normalize";

export async function nativeReviewMoney(
	remote: NormalizedRecord,
	currency: string,
	rate = ensureCurrencyRates,
): Promise<NormalizedRecord> {
	if (remote.currency === currency) return remote;
	const factor = await rate(remote.date, remote.currency, currency);
	return {
		...remote,
		amount: roundMoney(remote.amount * factor, currency),
		currency,
		totalAmount:
			remote.totalAmount == null
				? remote.totalAmount
				: roundMoney(remote.totalAmount * factor, currency),
	};
}

/**
 * Converts a foreign record with the bank's own charge in the native currency, which is what the card was really
 * billed. Null when the bank gave no value in that currency: only an exchange-rate estimate exists then.
 */
export function billedNativeMoney(remote: NormalizedRecord, currency: string): NormalizedRecord | null {
	if (remote.currency === currency) return remote;
	const { billed } = remote;
	if (!billed || billed.currency !== currency || !remote.amount) return null;
	const factor = billed.amount / remote.amount;
	return {
		...remote,
		amount: billed.amount,
		currency,
		totalAmount:
			remote.totalAmount == null
				? remote.totalAmount
				: roundMoney(remote.totalAmount * factor, currency),
	};
}
