import { roundMoney } from "@zaimu/finance/money";
import {
	buildRewardSnapshot,
	rewardAssetCode,
	rewardPrincipal,
} from "~/modules/rewards/application/reward-snapshot";
import { HttpException } from "~/shared/errors";

/** Optional purchase attributes of a store-financed loan (e.g. Shopee SParcelado). Bank loans omit all of them. */
export interface LoanPurchaseInput {
	cashbackAccountId?: string | null;
	cashbackRate?: number | null;
	storeName?: string | null;
	time?: string | null;
}

/** Rewards need both a destination and a rate; one without the other is a mistake, not a partial reward. */
export function assertLoanPurchaseInput(input: LoanPurchaseInput) {
	if (Boolean(input.cashbackAccountId) !== Boolean(input.cashbackRate))
		throw new HttpException("Informe conta e taxa de recompensa juntas", 400);
	if (input.time && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(input.time))
		throw new HttpException("Horário inválido", 400);
}

/**
 * Reward snapshot taken once at contracting, over the original total of the installments. Paying off
 * early for less never changes it. `cashbackSourceAmount` keeps the reward in the contract currency so
 * the debt can discount it without converting back.
 */
export async function loanRewardSnapshot(
	input: LoanPurchaseInput,
	userId: string,
	originalTotal: number,
	currency: string,
	date: string,
) {
	if (!input.cashbackAccountId || !input.cashbackRate) return {};
	const assetCode = await rewardAssetCode(input.cashbackAccountId, userId, currency);
	const snapshot = await buildRewardSnapshot(
		{ cashbackAccountId: input.cashbackAccountId, cashbackRate: input.cashbackRate },
		assetCode,
		originalTotal,
		currency,
		date,
	);
	return {
		...snapshot,
		cashbackSourceAmount: roundMoney(
			Number(rewardPrincipal(originalTotal, input.cashbackRate)),
			currency,
		),
	};
}
