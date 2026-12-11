import { convertAssetAmount } from "~/modules/currencies/infra/asset-exchange";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";

/** Reward terms of one purchase-like record (card purchase or loan), independent of where they came from. */
export interface RewardTerms {
	cashbackAccountId: string | null;
	cashbackRate: number | null;
	cashbackYieldPeriod?: "MONTHLY" | "YEARLY" | null;
	cashbackYieldReferencePercentage?: number | null;
	cashbackYieldReferenceRate?: number | null;
}

/** Asset held by a rewards account of the user; defaults to `fallback` when no account is chosen. */
export async function rewardAssetCode(
	accountId: string | null,
	userId: string,
	fallback: string,
): Promise<string> {
	if (!accountId) return fallback;
	const [account] = await queryRaw<{ assetCode: string }>(
		`SELECT r."assetCode" FROM "RewardsAccount" r JOIN "FinancialAccount" a ON a.id=r."financialAccountId" JOIN "FinancialAccountAsset" h ON h."financialAccountId"=a.id AND h."assetCode"=r."assetCode" WHERE a.id=$1 AND a."userId"=$2`,
		[accountId, userId],
	);
	if (!account) throw new HttpException("Conta de recompensa indisponível", 400);
	return account.assetCode;
}

/** Fiat purchase inputs are numbers; multiplication starts from their decimal text. */
export function rewardPrincipal(total: number, rate: number): string {
	if (!Number.isFinite(total) || total < 0 || !Number.isFinite(rate) || rate < 0)
		throw new HttpException("Valor de recompensa inválido", 400);
	const decimal = (value: number) => {
		const [coefficient, exponent = "0"] = String(value).toLowerCase().split("e");
		const [integer, fraction = ""] = coefficient.split(".");
		const scale = fraction.length - Number(exponent);
		return {
			digits: Math.max(scale, 0),
			units: BigInt(integer + fraction) * (scale < 0 ? 10n ** BigInt(-scale) : 1n),
		};
	};
	const left = decimal(total),
		right = decimal(rate);
	const digits = left.digits + right.digits + 2;
	const text = (left.units * right.units).toString().padStart(digits + 1, "0");
	return `${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

/**
 * Snapshot stored on a record when it is created: destination, amount in the reward asset and yield rule.
 * Later changes to the card or institution never rewrite it.
 */
export async function buildRewardSnapshot(
	terms: RewardTerms,
	currency: string,
	total: number,
	source: string,
	date: string,
) {
	if (!terms.cashbackAccountId || !terms.cashbackRate) return {};
	return {
		cashbackAccountId: terms.cashbackAccountId,
		cashbackAmount: await convertAssetAmount(
			rewardPrincipal(total, terms.cashbackRate),
			source,
			currency,
			date,
		),
		cashbackCurrency: currency,
		cashbackYieldPeriod: terms.cashbackYieldPeriod,
		cashbackYieldReferencePercentage: terms.cashbackYieldReferencePercentage,
		cashbackYieldReferenceRate: terms.cashbackYieldReferenceRate,
	};
}
