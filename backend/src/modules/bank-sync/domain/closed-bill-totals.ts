import { bankDate } from "./normalize";
import type { RemoteBill } from "./remote";

export interface ClosedBillTotal {
	amount: number;
	dueDate: string;
	statementDate: string;
}

/** A bill whose closing day has come is final: the bank's total is the statement total, whatever was imported. */
export function closedBillTotals(bills: RemoteBill[], today: string): ClosedBillTotal[] {
	const totals = new Map<string, ClosedBillTotal>();
	for (const bill of bills) {
		if (!bill.closingDate || bill.totalAmount === undefined) continue;
		try {
			const statementDate = bankDate(bill.closingDate);
			const dueDate = bankDate(bill.dueDate);
			if (statementDate > today || dueDate < statementDate) continue;
			totals.set(statementDate, {
				amount: Math.round(bill.totalAmount * 100) / 100,
				dueDate,
				statementDate,
			});
		} catch {}
	}
	return [...totals.values()];
}
