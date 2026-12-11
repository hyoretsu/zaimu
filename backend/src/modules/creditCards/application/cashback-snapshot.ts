import { cardRulesForPurchase } from "~/modules/accounts/application/institution-card-rules";
import { buildRewardSnapshot, rewardAssetCode } from "~/modules/rewards/application/reward-snapshot";

export async function rewardSnapshot(
	input: { id: string },
	total: number,
	source: string,
	date: string,
	userId: string,
) {
	return snapshot(await rewardContext(input, source, date, userId), total);
}

/** One approval transaction may reuse the same effective policy and exchange quote. */
export function createRewardSnapshotLoader(loadContext: typeof rewardContext = rewardContext) {
	const contexts = new Map<string, ReturnType<typeof rewardContext>>();
	return async (...[input, total, source, date, userId]: Parameters<typeof rewardSnapshot>) => {
		const key = JSON.stringify([input.id, source, date, userId]);
		let context = contexts.get(key);
		if (!context) {
			context = loadContext(input, source, date, userId);
			contexts.set(key, context);
		}
		return snapshot(await context, total);
	};
}

async function rewardContext(input: { id: string }, source: string, date: string, userId: string) {
	const card = await cardRulesForPurchase(input.id, userId, date);
	return { card, currency: await rewardAssetCode(card.cashbackAccountId, userId, source), date, source };
}

function snapshot(
	{ card, currency, source, date }: Awaited<ReturnType<typeof rewardContext>>,
	total: number,
) {
	return buildRewardSnapshot(card, currency, total, source, date);
}
