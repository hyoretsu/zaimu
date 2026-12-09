import { type CreditBook, synchronizeImportedStatementDates } from "@zaimu/finance/credit-book";
import { statementDueDate } from "@zaimu/finance/credit-card";
import { purchaseStatementDates } from "@zaimu/finance/credit-purchase";
import { HttpException } from "~/shared/errors";

/** Missing PDF dates retain the registered cycle, or the card calendar for a new cycle. */
function resolveDates(
	dates: { statementDate?: string; dueDate?: string },
	book: Pick<CreditBook, "card" | "statements">,
	statementId?: string,
) {
	const reference = dates.statementDate ?? dates.dueDate;
	if (!reference) throw new HttpException("Não foi possível identificar o período da fatura", 400);
	const candidates = book.statements.filter(statement => !statement.isForecast);
	const exact =
		candidates.find(
			statement => dates.statementDate && statement.statementDate === dates.statementDate,
		) ?? candidates.find(statement => dates.dueDate && statement.dueDate === dates.dueDate);
	const field = dates.statementDate ? "statementDate" : "dueDate";
	const sameMonth = candidates.filter(statement => statement[field].slice(0, 7) === reference.slice(0, 7));
	const partial = !statementId && !exact && (!dates.statementDate || !dates.dueDate);
	if (partial && sameMonth.length > 1)
		throw new HttpException("Mais de uma fatura corresponde ao período importado", 409);
	// A statement reporting one date adopts the only registered cycle of that month.
	const cycle = statementId
		? candidates.find(item => item.id === statementId)
		: (exact ?? (partial ? sameMonth[0] : undefined));
	if (statementId && !cycle) throw new HttpException("Fatura não encontrada", 400);
	if (!cycle) {
		const [year, month] = reference.split("-").map(Number);
		const calendars = [-2, -1, 0, 1, 2].map(offset =>
			purchaseStatementDates(
				book.card,
				new Date(Date.UTC(year!, month! - 1 + offset, 1, 12)).toISOString().slice(0, 10),
			),
		);
		const nominal = calendars.find(calendar => calendar[field].slice(0, 7) === reference.slice(0, 7));
		if (!nominal) throw new HttpException("Não foi possível identificar o calendário da fatura", 400);
		// The card calendar may have changed since this cycle, so one reported date cannot be
		// paired with the other nominal date blindly: due must never precede closing.
		if (dates.statementDate && !dates.dueDate) {
			let dueDate = statementDueDate(book.card, dates.statementDate);
			if (dueDate < dates.statementDate) {
				const next = new Date(`${dates.statementDate.slice(0, 7)}-01T12:00:00Z`);
				next.setUTCMonth(next.getUTCMonth() + 1);
				dueDate = statementDueDate(book.card, next);
			}
			return { dueDate, statementDate: dates.statementDate };
		}
		if (dates.dueDate && !dates.statementDate && nominal.statementDate > dates.dueDate) {
			const closing = calendars
				.map(calendar => calendar.statementDate)
				.filter(date => date <= dates.dueDate!)
				.toSorted()
				.at(-1);
			if (!closing) throw new HttpException("Não foi possível identificar o calendário da fatura", 400);
			return { dueDate: dates.dueDate, statementDate: closing };
		}
		return {
			dueDate: dates.dueDate ?? nominal.dueDate,
			statementDate: dates.statementDate ?? nominal.statementDate,
		};
	}
	// A due-only import must not inherit a registered closing that falls after the reported due
	// date (the card calendar changed): derive the latest calendar closing on or before it.
	if (dates.dueDate && !dates.statementDate && cycle.statementDate > dates.dueDate) {
		const [year, month] = dates.dueDate.split("-").map(Number);
		const closing = [-2, -1, 0, 1]
			.map(
				offset =>
					purchaseStatementDates(
						book.card,
						new Date(Date.UTC(year!, month! - 1 + offset, 1, 12)).toISOString().slice(0, 10),
					).statementDate,
			)
			.filter(date => date <= dates.dueDate!)
			.toSorted()
			.at(-1);
		if (closing) return { dueDate: dates.dueDate, statementDate: closing };
	}
	return {
		dueDate: dates.dueDate ?? cycle.dueDate,
		statementDate: dates.statementDate ?? cycle.statementDate,
	};
}

/** Apply a next-cycle date without marking it synchronized or changing the current invoice. */
export function synchronizeNextImportedStatement(
	book: CreditBook,
	nextStatementDate: string,
	currentStatementDate: string,
) {
	const confirmed = book.statements
		.filter(item => item.isFullySynced && item.statementDate > currentStatementDate)
		.toSorted((a, b) => a.statementDate.localeCompare(b.statementDate))[0];
	if (confirmed) return confirmed;
	if (nextStatementDate <= currentStatementDate)
		throw new RangeError("Fechamento da próxima fatura deve ser posterior ao fechamento atual");
	const pending = book.statements.filter(
		item =>
			!item.isFullySynced &&
			item.statementDate > currentStatementDate &&
			item.statementDate.slice(0, 7) === nextStatementDate.slice(0, 7),
	);
	if (pending.length === 1)
		return synchronizeImportedStatementDates(
			book,
			{ dueDate: pending[0]!.dueDate, statementDate: nextStatementDate },
			pending[0]!.id,
		);
	return synchronizeImportedStatementDates(book, resolveDates({ statementDate: nextStatementDate }, book));
}

/** A batch with a due date before its closing could never be approved, so reject it at upload. */
export function resolveImportStatementDates(
	dates: { statementDate?: string; dueDate?: string },
	book: Pick<CreditBook, "card" | "statements">,
	statementId?: string,
) {
	const resolved = resolveDates(dates, book, statementId);
	if (resolved.dueDate < resolved.statementDate)
		throw new HttpException(
			`Datas da fatura inconsistentes: vencimento ${resolved.dueDate} anterior ao fechamento ${resolved.statementDate}`,
			400,
		);
	return resolved;
}
