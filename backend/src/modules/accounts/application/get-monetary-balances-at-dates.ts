import { queryRawDecimal } from "~/shared/infra/sql";
import { monetaryBalancesSql } from "./monetary-balances-sql";

interface MonetaryBalanceRow {
	[key: string]: unknown;
	accountId: string;
	assetCode: string;
	assetKind: "FIAT" | "CRYPTO";
	balance: string;
	currency: string;
	date: string;
}

/**
 * Balances of every ledger account on each date. `accountIds` narrows the ledger scan to those accounts:
 * an account's balance only depends on its own movements, so the rows returned for them are unchanged.
 */
export async function getAccountBalancesAtDates(userId: string, dates: Date[], accountIds?: string[]) {
	const dateKeys = [...new Set(dates.map(date => date.toISOString().slice(0, 10)))];
	if (dateKeys.length === 0) return [];
	if (accountIds)
		return queryRawDecimal<MonetaryBalanceRow>(
			monetaryBalancesSql.replace(
				'WHERE account."userId"=$1',
				'WHERE account."userId"=$1 AND account."id"=ANY($3::text[])',
			),
			[userId, dateKeys, [...new Set(accountIds)]],
		);
	return queryRawDecimal<MonetaryBalanceRow>(monetaryBalancesSql, [userId, dateKeys]);
}

export async function getMonetaryBalancesAtDates(userId: string, dates: Date[]) {
	const dateKeys = [...new Set(dates.map(date => date.toISOString().slice(0, 10)))];
	if (dateKeys.length === 0) return new Map<string, Array<{ currency: string; amount: number }>>();
	const rows = await getAccountBalancesAtDates(userId, dates);
	const balances = new Map<string, Array<{ currency: string; amount: number }>>(
		dateKeys.map(date => [date, []]),
	);
	for (const row of rows) {
		const values = balances.get(row.date)!;
		const existing = values.find(value => value.currency === row.currency);
		if (existing) existing.amount += Number(row.balance);
		else values.push({ amount: Number(row.balance), currency: row.currency });
	}
	return balances;
}
