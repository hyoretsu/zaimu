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
		// Two purchases at the same second would repeat a number: which installment is whose is unknowable.
		if (!isComplete(parts)) continue;
		const total = totalOf(parts);
		for (const part of parts) totals.set(part.id, total);
	}
	return totals;
}

const isComplete = (parts: RemoteTransaction[]) => {
	const count = parts[0]!.totalInstallments!;
	return parts.length === count && new Set(parts.map(part => part.installmentNumber)).size === count;
};
const totalOf = (parts: RemoteTransaction[]) =>
	roundMoney(
		parts.reduce((sum, part) => sum + part.amount, 0),
		parts[0]!.currencyCode ?? "BRL",
	);

/**
 * Streams the feed: whatever is not an installment of a plan goes out at once, and an installment waits only until
 * every installment of its plan has been read, then the plan goes out together with its total. Installments of a
 * plan the feed never completes go out last, without a total.
 */
export async function* withInstallmentTotals(
	pages: AsyncIterable<RemoteTransaction[]>,
	onPage?: () => Promise<void> | void,
) {
	const held = new Map<string, RemoteTransaction[]>();
	for await (const page of pages) {
		await onPage?.();
		const ready: RemoteTransaction[] = [];
		const completed: RemoteTransaction[][] = [];
		for (const tx of page) {
			const key = planKey(tx);
			if (!key) {
				ready.push(tx);
				continue;
			}
			const parts = [...(held.get(key) ?? []), tx];
			if (isComplete(parts)) {
				held.delete(key);
				const total = totalOf(parts);
				completed.push(parts.map(part => ({ ...part, totalAmount: total })));
			} else held.set(key, parts);
		}
		if (ready.length) yield ready;
		for (const plan of completed) yield plan;
	}
	const rest = [...held.values()].flat();
	if (rest.length) yield rest;
}
