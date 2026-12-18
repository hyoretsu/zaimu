import { describe, expect, test } from "bun:test";
import { normalizeTransaction } from "../../../domain/normalize";
import {
	mapAccountBalance,
	mapAccountTransaction,
	mapBill,
	mapCardTransaction,
	mapCreditCard,
	transactionTime,
} from "./mapping";

const account = (changes: object = {}) => ({
	completed_authorised_payment_type: "TRANSACAO_EFETIVADA",
	credit_debit_type: "DEBITO",
	id: "t1",
	transaction_amount: { amount: "15.50", currency: "BRL" },
	transaction_date: "2026-02-01",
	transaction_name: "Mercado",
	type: "PIX",
	...changes,
});
const card = (changes: object = {}) => ({
	amount: { amount: "100.00", currency: "BRL" },
	bill_id: "bill-1",
	charge_identificator: "2",
	charge_number: "3",
	credit_debit_type: "DEBITO",
	id: "c1",
	transaction_date: "2026-01-10",
	transaction_name: "Loja",
	transaction_type: "COMPRA",
	...changes,
});

test("account transactions: credit is positive, debit negative", () => {
	expect(mapAccountTransaction(account(), "a")?.amount).toBe(-15.5);
	expect(mapAccountTransaction(account({ credit_debit_type: "CREDITO" }), "a")?.amount).toBe(15.5);
});
test("account pending statuses, bill payments and yield", () => {
	expect(
		mapAccountTransaction(account({ completed_authorised_payment_type: "LANCAMENTO_FUTURO" }), "a")
			?.pending,
	).toBe(true);
	expect(
		mapAccountTransaction(account({ completed_authorised_payment_type: "TRANSACAO_PROCESSANDO" }), "a")
			?.pending,
	).toBe(true);
	expect(mapAccountTransaction(account(), "a")?.pending).toBe(false);
	expect(mapAccountTransaction(account({ type: "PAGAMENTO_FATURA" }), "a")?.category).toBe("PAYMENT");
	const yielded = account({ credit_debit_type: "CREDITO", type: "RENDIMENTO_APLIC_FINANCEIRA" });
	expect(normalizeTransaction(mapAccountTransaction(yielded, "a")!, false).operation).toBe("YIELD");
	expect(mapAccountTransaction(account({ type: "RENDIMENTO_APLIC_FINANCEIRA" }), "a")?.category).toBeNull();
});
test("card purchase labelled BRL but converted to a different BRL amount has an unknown currency", () => {
	const lost = mapCardTransaction(
		card({
			amount: { amount: "99.00", currency: "BRL" },
			brazilian_amount: { amount: "601.48", currency: "BRL" },
		}),
		"k",
	)!;
	expect(lost.currencyUnknown).toBe(true);
	expect(lost.currencyCode).toBe("BRL");
	expect(lost.amount).toBe(601.48);
	expect(normalizeTransaction(lost, true).incomplete).toContain("currency");
	const same = mapCardTransaction(
		card({
			amount: { amount: "21.05", currency: "BRL" },
			brazilian_amount: { amount: "21.05", currency: "BRL" },
		}),
		"k",
	)!;
	expect(same.currencyUnknown).toBeUndefined();
	expect(normalizeTransaction(same, true).incomplete).not.toContain("currency");
	const labelled = mapCardTransaction(
		card({
			amount: { amount: "10.00", currency: "USD" },
			brazilian_amount: { amount: "60.85", currency: "BRL" },
		}),
		"k",
	)!;
	expect(labelled.currencyCode).toBe("USD");
	expect(labelled.currencyUnknown).toBeUndefined();
});
test("card transactions: debit is a purchase, credit a refund; types map to operations", () => {
	const purchase = mapCardTransaction(card(), "k")!;
	expect(purchase.amount).toBe(100);
	expect(normalizeTransaction(purchase, true).operation).toBe("PURCHASE");
	const refund = mapCardTransaction(
		card({ credit_debit_type: "CREDITO", transaction_type: "ESTORNO" }),
		"k",
	)!;
	expect(refund.amount).toBe(-100);
	expect(normalizeTransaction(refund, true).operation).toBe("REFUND");
	expect(
		normalizeTransaction(
			mapCardTransaction(
				card({ credit_debit_type: "CREDITO", transaction_type: "PAGAMENTO_FATURA" }),
				"k",
			)!,
			true,
		).operation,
	).toBe("PAYMENT");
	expect(
		normalizeTransaction(mapCardTransaction(card({ transaction_type: "PAGAMENTO" }), "k")!, true)
			.operation,
	).toBe("PURCHASE");
	expect(
		normalizeTransaction(
			mapCardTransaction(card({ credit_debit_type: "CREDITO", transaction_type: "PAGAMENTO" }), "k")!,
			true,
		).operation,
	).toBe("PAYMENT");
	expect(
		normalizeTransaction(mapCardTransaction(card({ transaction_type: "TARIFA" }), "k")!, true).operation,
	).toBe("CHARGE");
});
test("installments use charge_identificator as current and charge_number as total", () => {
	expect(mapCardTransaction(card(), "k")).toMatchObject({ installmentNumber: 2, totalInstallments: 3 });
});
test("card transaction resolves its bill calendar; no bill keeps the calendar incomplete", () => {
	const bill = mapBill({ bill_closing_date: "2026-01-20", due_date: "2026-01-28", id: "bill-1" })!;
	expect(
		normalizeTransaction(
			mapCardTransaction(card({ charge_identificator: "1", charge_number: "1" }), "k")!,
			true,
			[bill],
		),
	).toMatchObject({
		dueDate: "2026-01-28",
		incomplete: [],
		statementDate: "2026-01-20",
	});
	expect(
		normalizeTransaction(
			mapCardTransaction(card({ bill_id: null, charge_identificator: "1", charge_number: "1" }), "k")!,
			true,
			[bill],
		).incomplete,
	).toEqual(["calendar"]);
});
test("malformed rows are rejected instead of guessed", () => {
	expect(mapAccountTransaction(account({ credit_debit_type: "?" }), "a")).toBeNull();
	expect(mapCardTransaction(card({ amount: { amount: "abc" } }), "k")).toBeNull();
});

test("transaction time comes from the timestamp in the banking timezone and ignores midnight", () => {
	expect(transactionTime({ transaction_date_time: "2026-02-01T11:30:15Z" })).toBe("08:30:15");
	expect(transactionTime({ transaction_date_time: "2026-02-01T08:30:00" })).toBe("08:30:00");
	expect(transactionTime({ transaction_date_time: "2026-02-01T03:00:00Z" })).toBeUndefined();
	expect(transactionTime({ transaction_date: "2026-02-01T00:00:00" })).toBeUndefined();
	expect(transactionTime({ transaction_date: "2026-02-01" })).toBeUndefined();
	expect(
		mapAccountTransaction(account({ transaction_date_time: "2026-02-01T14:05:00Z" }), "a")?.purchaseTime,
	).toBe("11:05:00");
	expect(mapCardTransaction(card({ transaction_date: "2026-01-10T19:20:00" }), "a")?.purchaseTime).toBe(
		"19:20:00",
	);
});

test("maps the card network and the last four digits of a credit card", () => {
	expect(
		mapCreditCard({
			credit_card_network: "MASTERCARD",
			id: "k1",
			name: "Ultravioleta",
			payment_methods: [{ identification_number: "4821" }],
		}),
	).toEqual({
		cardNetwork: "MASTERCARD",
		currencyCode: "BRL",
		id: "k1",
		kind: "CREDIT",
		lastFourDigits: "4821",
		name: "Ultravioleta 4821",
	});
	expect(mapCreditCard({ credit_card_network: "BANDEIRA_DESCONHECIDA", id: "k2" })).toEqual({
		currencyCode: "BRL",
		id: "k2",
		kind: "CREDIT",
		name: "Cartão de crédito",
	});
});

test("reads the provider's counterparty (alias first) and category reference", () => {
	const counterparty = { alias: null, name: "Rida Lanches LTDA", tax_id: "1" };
	expect(
		mapCardTransaction(card({ category_ref: "FOOD_AND_DRINK_FAST_FOOD", counterparty }), "a"),
	).toMatchObject({ categoryRef: "FOOD_AND_DRINK_FAST_FOOD", counterpartyName: "Rida Lanches LTDA" });
	expect(
		mapAccountTransaction(account({ counterparty: { ...counterparty, alias: "Rida" } }), "a")
			?.counterpartyName,
	).toBe("Rida");
	expect(mapAccountTransaction(account({ counterparty: null }), "a")).toMatchObject({
		categoryRef: null,
		counterpartyName: null,
	});
});

test("transaction day follows the banking timezone when the timestamp carries an offset", () => {
	const late = account({ transaction_date: "2026-12-11T02:56:00Z" });
	expect(mapAccountTransaction(late, "a")).toMatchObject({ date: "2026-12-10", purchaseTime: "23:56:00" });
	expect(
		mapCardTransaction(card({ transaction_date: "2026-12-11T02:56:00Z" }), "a")?.purchaseDate,
	).toStartWith("2026-12-11");
	expect(
		mapAccountTransaction(account({ transaction_date: "2026-12-10T23:56:00" }), "a")?.date,
	).toStartWith("2026-12-10");
	expect(mapAccountTransaction(account({ transaction_date: "2026-12-10" }), "a")?.date).toBe("2026-12-10");
});

test("bill carries the bank's total amount when informed", () => {
	const raw = { bill_closing_date: "2026-01-20", due_date: "2026-01-28", id: "bill-1" };
	expect(mapBill({ ...raw, bill_total_amount: { amount: "1234.56", currency: "BRL" } })?.totalAmount).toBe(
		1234.56,
	);
	expect(mapBill(raw)?.totalAmount).toBeUndefined();
});
test("foreign card purchase keeps the BRL value the bank charged", () => {
	const foreign = mapCardTransaction(
		card({
			amount: { amount: "11.17", currency: "USD" },
			brazilian_amount: { amount: "63.54", currency: "BRL" },
		}),
		"a",
	);
	expect(foreign).toMatchObject({ billedAmount: 63.54, billedCurrency: "BRL", currencyCode: "USD" });
	expect(normalizeTransaction(foreign!, true).billed).toEqual({ amount: 63.54, currency: "BRL" });
	expect(
		mapCardTransaction(card({ amount: { amount: "11.17", currency: "USD" } }), "a"),
	).not.toHaveProperty("billedAmount");
});

test("card timestamps keep the wall-clock time the provider labels with Z", () => {
	const purchase = mapCardTransaction(card({ transaction_date: "2026-12-08T17:09:45.001Z" }), "a");
	expect(purchase?.purchaseDate).toStartWith("2026-12-08");
	expect(purchase?.purchaseTime).toBe("17:09:45");
});

describe("mapAccountBalance", () => {
	const balance = (extra: Record<string, unknown>) => ({
		balance: {
			available_amount: { amount: "0.00", currency: "BRL" },
			update_date_time: "2026-12-18T12:48:07Z",
			...extra,
		},
	});
	test("sums available, blocked and automatically invested amounts", () => {
		expect(
			mapAccountBalance(
				balance({
					automatically_invested_amount: { amount: "1680.57", currency: "BRL" },
					blocked_amount: { amount: "10.00", currency: "BRL" },
				}),
			),
		).toEqual({ amount: "1690.57", currencyCode: "BRL", date: "2026-12-18" });
	});
	test("works with only the available amount", () => {
		expect(mapAccountBalance(balance({}))?.amount).toBe("0.00");
	});
});
