/** Projected month-end coverage of cash accounts: how much each one lacks to honour what is due. */
export interface ShortfallAccount {
	/** Balance today, already in the consolidation currency. */
	balance: number;
	id: string;
}

export interface ShortfallMovement {
	/** Amount in the consolidation currency. */
	amount: number;
	date: string;
	destinationAccountId?: null | string;
	id?: string;
	originAccountId?: null | string;
	type: "EXPENSE" | "INCOME" | "TRANSFER";
	yieldIncome?: boolean;
}

export interface AccountShortfall {
	accountId: string;
	/** First day the projected balance goes below zero. */
	date: string;
	/** Lowest projected balance until the end of the window. */
	lowestBalance: number;
	/** Amount missing to honour everything due in the window, net of later inflows, rounded up to cents. */
	shortfall: number;
}

const rank = (type: ShortfallMovement["type"]) => (type === "INCOME" ? 0 : type === "TRANSFER" ? 1 : 2);

/**
 * Walks the movements dated after `today` through `through` (inclusive) per account. Movements with no
 * account (such as card payments without a payer) fall on `fallbackAccountId`. The shortfall is the deficit of the projected
 * balance at the end of the window (later inflows reduce it); accounts that end at or above zero are omitted.
 */
export function accountShortfalls(input: {
	accounts: readonly ShortfallAccount[];
	fallbackAccountId?: null | string;
	movements: readonly ShortfallMovement[];
	through: string;
	today: string;
}): AccountShortfall[] {
	const balances = new Map(input.accounts.map(account => [account.id, account.balance]));
	const lowest = new Map(input.accounts.map(account => [account.id, account.balance]));
	const firstNegative = new Map<string, string>();
	const apply = (id: null | string | undefined, delta: number, date: string) => {
		const target = id && balances.has(id) ? id : input.fallbackAccountId;
		if (!target || !balances.has(target) || !delta) return;
		const next = (balances.get(target) ?? 0) + delta;
		balances.set(target, next);
		if (next < (lowest.get(target) ?? 0)) lowest.set(target, next);
		if (next < 0 && !firstNegative.has(target)) firstNegative.set(target, date);
	};
	const ordered = input.movements
		.filter(item => item.date > input.today && item.date <= input.through && !item.yieldIncome)
		.toSorted(
			(a, b) =>
				a.date.localeCompare(b.date) ||
				rank(a.type) - rank(b.type) ||
				(a.id ?? "").localeCompare(b.id ?? ""),
		);
	for (const item of ordered) {
		if (item.type === "INCOME") apply(item.destinationAccountId, item.amount, item.date);
		else if (item.type === "EXPENSE") apply(item.originAccountId, -item.amount, item.date);
		else {
			// Only transfers between tracked accounts move cash here; the untracked side is outside the window.
			if (item.originAccountId && balances.has(item.originAccountId))
				apply(item.originAccountId, -item.amount, item.date);
			if (item.destinationAccountId && balances.has(item.destinationAccountId))
				apply(item.destinationAccountId, item.amount, item.date);
		}
	}
	return input.accounts.flatMap(account => {
		const low = lowest.get(account.id) ?? 0;
		const end = balances.get(account.id) ?? 0;
		const date = firstNegative.get(account.id);
		return end < 0 && date
			? [
					{
						accountId: account.id,
						date,
						lowestBalance: low,
						shortfall: Math.ceil(-end * 100 - 1e-6) / 100,
					},
				]
			: [];
	});
}
