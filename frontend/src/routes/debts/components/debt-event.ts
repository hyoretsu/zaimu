import type { DebtEvent } from "@/lib/api";
import { createCurrencyFormatter } from "@/lib/format-currency";

const eventLabelCollator = new Intl.Collator("pt-BR", { sensitivity: "base" });

export function getDebtEventLabel(event: DebtEvent) {
	if (event.description) return event.description;
	if (event.kind === "PURCHASE") return "Compra";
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
	if (event.kind === "TRANSACTION") return "Transação";
	if (event.kind === "MIGRATED_SETTLEMENT") return "Quitação migrada";
	return "Lançamento";
}

export function getDebtEventEffectLabel(event: DebtEvent) {
	if (event.kind === "ORIGIN") return event.effect > 0 ? "Você pagou" : "Te pagou";
	return event.effect > 0 ? "Te deve" : "Você deve";
}

export function getDebtEventCreatorLabel(event: DebtEvent) {
	if (event.createdByMe) return "Criado por você";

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
