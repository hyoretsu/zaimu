import { roundMoney } from "@zaimu/finance/money";
import type { RemoteTransaction } from "./remote";

/**
 * The bank never states the total of an installment purchase, but it lists every installment as its own concrete
 * transaction (past and future bills), all stamped with the purchase's original date and time. When the feed holds
 * the whole plan, one of each number from 1 to N, the total is the sum of those real values: nothing is estimated
 * from a single installment. The description is left out of the key because the bank rewrites it between
 * installments ("Dl*Aliexpress" then "DL*AliExpress BR").
 */
function planKey(tx: RemoteTransaction) {
	const { totalInstallments: count, installmentNumber: number } = tx;
	if (
		tx.totalAmount !== undefined ||
		tx.category ||
		tx.currencyUnknown ||
		!tx.purchaseDate ||
		!tx.purchaseTime ||
		!count ||
		!number ||
		!Number.isInteger(count) ||
		!Number.isInteger(number) ||
		count < 2 ||
		number < 1 ||
		number > count ||
		!(tx.amount > 0)
	)
		return null;
	return [tx.accountId, tx.purchaseDate, tx.purchaseTime, count, tx.currencyCode ?? ""].join("|");
}

/** Total of each complete plan found in `transactions`, by transaction id. Incomplete or ambiguous plans are absent. */
export function installmentPlanTotals(transactions: Iterable<RemoteTransaction>) {
	const plans = new Map<string, RemoteTransaction[]>();
	for (const tx of transactions) {
		const key = planKey(tx);
		if (key) plans.set(key, [...(plans.get(key) ?? []), tx]);
	}
	const totals = new Map<string, number>();
	for (const parts of plans.values()) {
		const count = parts[0]!.totalInstallments!;
		const numbers = new Set(parts.map(part => part.installmentNumber));
		// Two purchases at the same second would repeat a number: which installment is whose is unknowable.
		if (parts.length !== count || numbers.size !== count) continue;
		const total = roundMoney(
			parts.reduce((sum, part) => sum + part.amount, 0),
			parts[0]!.currencyCode ?? "BRL",
		);
		for (const part of parts) totals.set(part.id, total);
	}
	return totals;
}

/** Reads the whole feed, then yields the same pages with the total filled in wherever the plan is complete. */
export async function* withInstallmentTotals(
	pages: AsyncIterable<RemoteTransaction[]>,
	onPage?: () => Promise<void> | void,
) {
	const all: RemoteTransaction[][] = [];
	for await (const page of pages) {
		await onPage?.();
		all.push(page);
	}
	const totals = installmentPlanTotals(all.flat());
	for (const page of all)
		yield page.map(tx => {
			const total = totals.get(tx.id);
			return total === undefined ? tx : { ...tx, totalAmount: total };
		});
}
