import { createHash } from "node:crypto";
import { roundMoney } from "@zaimu/finance/money";
import { categoryTags } from "./category-tags";
import type { RemoteBill, RemoteTransaction } from "./remote";

export type Operation = "YIELD" | "TRANSACTION" | "PURCHASE" | "PAYMENT" | "REFUND" | "CHARGE";
export interface NormalizedRecord {
	aliases: string[];
	identity: string;
	date: string;
	time: string | null;
	amount: number;
	description: string;
	operation: Operation;
	pending: boolean;
	currency: string;
	installments: number;
	installmentNumber: number;
	totalAmount: number | null;
	statementDate: string | null;
	dueDate: string | null;
	incomplete: string[];
	/** Foreign purchase only: the bank's own charge in the card currency (same sign as `amount`). */
	billed?: { amount: number; currency: string };
	/** Establishment name resolved by the provider; null when it has none. */
	storeName: string | null;
	/** Spending tags derived from the provider's category, already in the user's language. */
	tags: string[];
}
export const normalizeDescription = (value: string) =>
	value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim();
export function bankDate(value: string) {
	const date = /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0];
	if (
		!date ||
		Number.isNaN(Date.parse(date)) ||
		new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
	)
		throw new Error("Data bancária inválida");
	return date;
}
// Transaction date is a banking date, often serialized at technical midnight.
// Only explicitly supplied purchaseTime is an actual time of purchase.
export function bankTime(value?: string) {
	if (!value) return null;
	const time = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
	return time && Number(time[1]) < 24 && Number(time[2]) < 60 && Number(time[3] ?? 0) < 60
		? `${time[1]}:${time[2]}:${time[3] ?? "00"}`
		: null;
}
export function classifyOperation(tx: RemoteTransaction, card: boolean): Operation {
	if (
		tx.category === "PAYMENT" ||
		/^(pagamento (de |da )?fatura|pagamento recebido|payment received)$/i.test(tx.description.trim())
	)
		return "PAYMENT";
	if (!card) {
		if (tx.amount > 0 && (tx.category === "YIELD" || /\brendimentos?\b/i.test(tx.description)))
			return "YIELD";
		return "TRANSACTION";
	}
	if (tx.category === "REFUND" || tx.amount < 0) return "REFUND";
	if (tx.category === "CHARGE") return "CHARGE";
	return "PURCHASE";
}
export function normalizeTransaction(
	tx: RemoteTransaction,
	card: boolean,
	bills: RemoteBill[] = [],
	country: string | null = null,
): NormalizedRecord {
	if (!tx.id || !Number.isFinite(tx.amount) || !tx.description?.trim())
		throw new Error("Transação bancária inválida");
	const operation = classifyOperation(tx, card);
	const installments = tx.totalInstallments ?? 1;
	const installmentNumber = tx.installmentNumber ?? 1;
	const bill = tx.billId ? bills.find(b => b.id === tx.billId) : undefined;
	const totalAmount = card
		? (tx.totalAmount ??
			(Number.isInteger(installments) && installments >= 1
				? roundMoney(Math.abs(tx.amount) * installments, tx.currencyCode ?? "BRL")
				: null))
		: Math.abs(tx.amount);
	const incomplete: string[] = [];
	if (card && operation !== "PAYMENT") {
		if (tx.currencyUnknown) incomplete.push("currency");
		if (!bill?.closingDate || !bill.dueDate) incomplete.push("calendar");
		if (!Number.isFinite(totalAmount) || totalAmount === null || totalAmount <= 0)
			incomplete.push("total");
		if (
			!Number.isInteger(installments) ||
			!Number.isInteger(installmentNumber) ||
			installmentNumber < 1 ||
			installmentNumber > installments
		)
			incomplete.push("installments");
		if (installments > 1 && !tx.purchaseDate) incomplete.push("purchaseDate");
	}
	const currency = (tx.currencyCode ?? "BRL").toUpperCase();
	const billedCurrency = tx.billedCurrency?.toUpperCase();
	const billed =
		card &&
		billedCurrency &&
		billedCurrency !== currency &&
		Number.isFinite(tx.billedAmount) &&
		tx.billedAmount! > 0 &&
		tx.amount !== 0
			? {
					amount: roundMoney(Math.abs(tx.billedAmount!) * Math.sign(tx.amount), billedCurrency),
					currency: billedCurrency,
				}
			: undefined;
	const identity = `${tx.provider.toLowerCase()}:${tx.id}`;
	return {
		aliases: [identity],
		amount: roundMoney(tx.amount, tx.currencyCode ?? "BRL"),
		...(billed && { billed }),
		currency,
		date: bankDate(tx.purchaseDate ?? tx.date),
		description: tx.description.trim(),
		dueDate: bill?.dueDate ? bankDate(bill.dueDate) : null,
		identity,
		incomplete,
		installmentNumber,
		installments,
		operation,
		pending: tx.pending === true,
		statementDate: bill?.closingDate ? bankDate(bill.closingDate) : null,
		storeName: tx.counterpartyName?.trim().slice(0, 100) || null,
		tags: operation === "PAYMENT" ? [] : categoryTags(tx.categoryRef, country),
		time: bankTime(tx.purchaseTime),
		totalAmount,
	};
}
export const externalReference = (userId: string, accountId: string, identity: string) =>
	`banksync:${createHash("sha256").update(`${userId}:${accountId}:${identity}`).digest("hex")}`;
export function exactMatch(a: NormalizedRecord, b: NormalizedRecord) {
	return (
		a.date === b.date &&
		a.amount === b.amount &&
		a.currency === b.currency &&
		a.operation === b.operation &&
		normalizeDescription(a.description) === normalizeDescription(b.description) &&
		(!a.time || !b.time || a.time === b.time) &&
		a.installments === b.installments &&
		a.installmentNumber === b.installmentNumber
	);
}

const secondsOfDay = (time: string) => {
	const [hours, minutes, seconds] = time.split(":").map(Number);
	return hours * 3600 + minutes * 60 + (seconds ?? 0);
};
/** A missing time never contradicts; two real times must be within the tolerance (default 15 minutes). */
export function compatibleTimes(a: string | null, b: string | null, toleranceSeconds = 15 * 60) {
	return !a || !b || Math.abs(secondsOfDay(a) - secondsOfDay(b)) <= toleranceSeconds;
}
/** Amounts that differ at most by this fraction still describe the same recurring bill (e.g. a variable utility). */
export const RECURRENCE_AMOUNT_TOLERANCE = 0.25;
/** The remote description names the local one (or the reverse), ignoring case and accents. */
export function relatedDescriptions(a: string, b: string) {
	const left = normalizeDescription(a);
	const right = normalizeDescription(b);
	return left.length >= 4 && right.length >= 4 && (left.includes(right) || right.includes(left));
}
const dayNumber = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
export const daysApart = (a: string, b: string) => Math.abs(dayNumber(a) - dayNumber(b));
/** Whether a local entry created by a recurrence is plausibly the bank record of that same occurrence. */
export function recurrenceOccurrenceMatch(
	remote: Pick<NormalizedRecord, "amount" | "date" | "description">,
	local: { amount: number; date: string; description: string },
) {
	if (Math.sign(remote.amount) !== Math.sign(local.amount)) return false;
	const gap = daysApart(remote.date, local.date);
	if (remote.amount === local.amount) return gap <= 3;
	if (gap !== 0) return false;
	return (
		Math.abs(remote.amount - local.amount) <= Math.abs(local.amount) * RECURRENCE_AMOUNT_TOLERANCE ||
		relatedDescriptions(remote.description, local.description)
	);
}
