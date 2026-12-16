import { toCents } from "@zaimu/finance/credit-card";
import type { CreditCard, CreditCardStatement } from "@/lib/api";
import { getCreditCardStatementDisplayBalance } from "@/lib/credit-card-statement-balance";
import { getLocalDateKey, getLocalMonthKey } from "@/lib/date";

export type StatementWindowItem = CreditCardStatement & { isEmptyCycle?: boolean };

/** Payments belong to the statement, so a statement with payments stays visible even without purchases. */
export function hasStatementActivity(statement: StatementWindowItem) {
	return (
		statement.totalAmount !== 0 ||
		toCents(statement.periodPaymentAmount ?? 0) > 0 ||
		toCents(statement.scheduledPaymentAmount ?? 0) > 0
	);
}

function isFullyScheduled(statement: StatementWindowItem) {
	const remaining = toCents(getCreditCardStatementDisplayBalance(statement));
	return remaining > 0 && toCents(statement.scheduledPaymentAmount ?? 0) >= remaining;
}

export function getSelectedStatement(
	statements: StatementWindowItem[],
	selectedId: string | null,
	currentMonth: string,
	today = getLocalDateKey(),
) {
	return (
		statements.find(statement => statement.id === selectedId) ??
		statements
			.filter(
				statement =>
					!statement.isPaid &&
					!statement.isForecast &&
					!isFullyScheduled(statement) &&
					statement.status !== "CARRIED" &&
					statement.dueDate.slice(0, 10) >= today,
			)
			.toSorted(
				(a, b) =>
					a.statementDate.localeCompare(b.statementDate) ||
					a.dueDate.localeCompare(b.dueDate) ||
					a.id.localeCompare(b.id),
			)[0] ??
		statements.find(statement => getLocalMonthKey(statement.dueDate) === currentMonth) ??
		statements[0]
	);
}

export function getFirstActiveStatementMonth(statements: CreditCardStatement[]) {
	return statements
		.filter(hasStatementActivity)
		.map(statement => getLocalMonthKey(statement.dueDate))
		.toSorted()[0];
}

export function getStatementWindowRadius(isDesktop: boolean, viewportSize: number, tabSize: number, gap = 8) {
	if (!isDesktop) return 3;
	return Math.max(1, Math.floor((viewportSize - tabSize) / (2 * (tabSize + gap)))) + 2;
}

export function getStatementWindow(
	_card: Pick<CreditCard, "id" | "dueDay" | "statementDay"> & Partial<Pick<CreditCard, "workingDueDate">>,
	statements: CreditCardStatement[],
	month: string,
	previous: number,
	next: number,
): StatementWindowItem[] {
	const visible = statements
		.filter(hasStatementActivity)
		.toSorted((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
	const currentIndex = visible.findIndex(statement => getLocalMonthKey(statement.dueDate) >= month);
	const center = currentIndex === -1 ? Math.max(0, visible.length - 1) : currentIndex;
	const start = getLocalMonthKey(visible[Math.max(0, center - previous)]?.dueDate ?? `${month}-01`);
	const end = getLocalMonthKey(
		visible[Math.min(visible.length - 1, center + next)]?.dueDate ?? `${month}-01`,
	);
	return visible.filter(
		item => getLocalMonthKey(item.dueDate) >= start && getLocalMonthKey(item.dueDate) <= end,
	);
}
