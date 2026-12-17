import { currencyScale } from "@zaimu/finance/money";
import type { DebtEvent } from "@/lib/api";
import { createCurrencyFormatter } from "@/lib/format-currency";

const eventLabelCollator = new Intl.Collator("pt-BR", { sensitivity: "base" });

export function getDebtEventLabel(event: DebtEvent) {
	if (event.description) return event.description;
	if (event.kind === "PURCHASE") return "Compra";
	if (event.kind === "LOAN") return "Empréstimo";
	if (event.kind === "TRANSACTION") return event.effect < 0 ? "Recebimento" : "Pagamento";
	if (event.kind === "MIGRATED_SETTLEMENT") return "Quitação migrada";
	return "Lançamento manual";
}

export function getDebtEventInstallmentLabel(event: DebtEvent) {
	if (!event.installments || event.installments < 2 || event.installmentAmount == null) return null;

	const amount = createCurrencyFormatter(event.currency ?? "BRL").format(event.installmentAmount);
	return `${event.installments}x de ${amount}`;
}

export function getDebtEventKindLabel(event: DebtEvent) {
	if (event.kind === "PURCHASE") return "Compra";
	if (event.kind === "LOAN") return "Empréstimo";
	if (event.kind === "TRANSACTION") return "Transação";
	if (event.kind === "MIGRATED_SETTLEMENT") return "Quitação migrada";
	return "Lançamento";
}

export type DebtEventEffectLabel = "Te deve" | "Te pagou" | "Você deve" | "Você pagou";

const toMinor = (amount: number, currency: string) => Math.round(amount * currencyScale(currency));

/**
 * Labels each event by what it did to the balance at that moment: an entry that moves the balance
 * toward (or across) zero is a payment; one that moves it away from zero is new debt. Purchases and loans always
 * read as debt and migrated settlements always as payment.
 *
 * `events` must be in display order (newest first); walking back from the current per-currency
 * balances yields each event's prior balance in a single pass, so it works on partially loaded pages.
 */
export function getDebtEventEffectLabels(
	events: readonly DebtEvent[],
	balances: readonly { amount: number; currency: string }[],
) {
	const running = new Map(balances.map(row => [row.currency, toMinor(row.amount, row.currency)]));
	const labels = new Map<string, DebtEventEffectLabel>();
	for (const event of events) {
		const currency = event.currency ?? "BRL";
		const effect = toMinor(event.effect, currency);
		const before = (running.get(currency) ?? 0) - effect;
		running.set(currency, before);
		if (effect === 0) continue;
		const isPayment =
			event.kind === "MIGRATED_SETTLEMENT" ||
			(event.kind !== "PURCHASE" &&
				event.kind !== "LOAN" &&
				before !== 0 &&
				Math.sign(before) !== Math.sign(effect));
		labels.set(
			event.id,
			isPayment ? (effect > 0 ? "Você pagou" : "Te pagou") : effect > 0 ? "Te deve" : "Você deve",
		);
	}
	return labels;
}

/** `ownerView`: the list is another account's ledger, where "me" is that owner rather than the signed-in user. */
export function getDebtEventCreatorLabel(event: DebtEvent, ownerView = false) {
	if (event.createdByMe && !ownerView) return "Criado por você";

	const [firstName] = event.createdByName.trim().split(/\s+/);
	return `Criado por ${firstName}`;
}

export function compareDebtEventsByDateTimeThenLabel(left: DebtEvent, right: DebtEvent) {
	if (left.date && right.date) {
		const dateComparison = right.date.localeCompare(left.date);
		if (dateComparison) return dateComparison;
	} else if (left.date) {
		return -1;
	} else if (right.date) {
		return 1;
	}
	if (left.time && right.time) {
		const timeComparison = right.time.localeCompare(left.time);
		if (timeComparison) return timeComparison;
	} else if (left.time) {
		return -1;
	} else if (right.time) {
		return 1;
	}

	return eventLabelCollator.compare(getDebtEventLabel(left), getDebtEventLabel(right));
}
