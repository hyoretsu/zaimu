import { cardLastFourDigits, normalizeCardNetwork } from "@zaimu/finance/card-identity";
import { isPolpWebhookPayload } from "@zaimu/polp-api/webhooks";
import {
	FIXED_INCOME_ACCOUNT_PREFIX,
	type Institution,
	type RemoteAccount,
	type RemoteBill,
	type RemoteCategory,
	type RemotePosition,
	type RemoteTransaction,
	type TransactionWindow,
	type WebhookKind,
	type WebhookSignal,
} from "../../../domain/remote";

export type Raw = Record<string, unknown>;
const isRaw = (value: unknown): value is Raw =>
	Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) =>
	typeof value === "string" && value.trim()
		? value.trim()
		: typeof value === "number"
			? String(value)
			: null;
function money(value: unknown): { amount: number; currency: string | null } | null {
	if (!isRaw(value)) return null;
	const amount = typeof value.amount === "string" ? Number(value.amount) : value.amount;
	return typeof amount === "number" && Number.isFinite(amount)
		? { amount, currency: text(value.currency)?.toUpperCase() ?? null }
		: null;
}
const integer = (value: unknown) => {
	const parsed = typeof value === "string" ? Number(value) : value;
	return typeof parsed === "number" && Number.isInteger(parsed) ? parsed : undefined;
};

export function mapInstitution(raw: Raw): Institution | null {
	const id = text(raw.id);
	const name = text(raw.name);
	if (!id || !name) return null;
	const type = text(raw.type)?.toUpperCase();
	return {
		id,
		logoUrl: text(raw.logo_url),
		name,
		status: text(raw.status) ?? "UNKNOWN",
		type: type === "BUSINESS" || type === "BOTH" ? type : "PERSONAL",
	};
}
export function mapBankAccount(raw: Raw, bankName: string | null): RemoteAccount | null {
	const id = text(raw.id);
	if (!id) return null;
	const number = text(raw.number);
	const branch = text(raw.branch_code);
	const identification = number ? (branch ? `${branch}-${number}` : number) : null;
	return {
		currencyCode: text(raw.currency)?.toUpperCase() ?? "BRL",
		id,
		kind: "BANK",
		name: [bankName, identification].filter(Boolean).join(" ") || "Conta bancária",
		...(branch && { branchCode: branch }),
		...(number && { accountNumber: number }),
	};
}
const BR_DAY = new Intl.DateTimeFormat("en-CA", {
	day: "2-digit",
	month: "2-digit",
	timeZone: "America/Sao_Paulo",
	year: "numeric",
});
/** Fixed-income positions of one consent as a single investment account (one per bank, not one per title). */
export function mapFixedIncomeAccount(consentId: string, bankName: string | null): RemoteAccount {
	return {
		currencyCode: "BRL",
		id: `${FIXED_INCOME_ACCOUNT_PREFIX}${consentId}`,
		kind: "INVESTMENT",
		name: [bankName, "Renda fixa"].filter(Boolean).join(" "),
	};
}
/**
 * Sums the gross balance of every BRL title: the linked account applies its own taxes (daily or on
 * redemption), so the bank's net amount is not stored. Dated by the freshest reading.
 */
export function mapFixedIncomePosition(rows: Raw[]): RemotePosition | null {
	let cents = 0;
	let latest: Date | null = null;
	for (const row of rows) {
		if (!isRaw(row.balance)) continue;
		const value = money(row.balance.gross_amount);
		if (!value || (value.currency ?? "BRL") !== "BRL") continue;
		cents += Math.round(value.amount * 100);
		const at = new Date(text(row.balance.reference_date_time ?? row.balance.updated_at) ?? "");
		if (!Number.isNaN(at.valueOf()) && (!latest || at > latest)) latest = at;
	}
	return latest
		? { amount: (cents / 100).toFixed(2), currencyCode: "BRL", date: BR_DAY.format(latest) }
		: null;
}
/**
 * Balance of an account payload: available plus blocked plus the amount the bank invests automatically
 * (e.g. Rende Fácil, which leaves `available_amount` at zero), dated by its reading.
 */
export function mapAccountBalance(raw: Raw): RemotePosition | null {
	if (!isRaw(raw.balance)) return null;
	const available = money(raw.balance.available_amount);
	const at = new Date(text(raw.balance.update_date_time ?? raw.balance.updated_at) ?? "");
	if (!available || Number.isNaN(at.valueOf())) return null;
	const currency = available.currency ?? text(raw.currency)?.toUpperCase() ?? "BRL";
	let cents = Math.round(available.amount * 100);
	for (const part of [raw.balance.blocked_amount, raw.balance.automatically_invested_amount]) {
		const value = money(part);
		if (value && (value.currency ?? currency) === currency) cents += Math.round(value.amount * 100);
	}
	return { amount: (cents / 100).toFixed(2), currencyCode: currency, date: BR_DAY.format(at) };
}
export function mapCreditCard(raw: Raw): RemoteAccount | null {
	const id = text(raw.id);
	if (!id) return null;
	const methods = Array.isArray(raw.payment_methods) ? raw.payment_methods : [];
	const identification = isRaw(methods[0]) ? text(methods[0].identification_number) : null;
	const lastFourDigits = cardLastFourDigits(identification);
	const cardNetwork = normalizeCardNetwork(raw.credit_card_network ?? raw.network);
	const limits = Array.isArray(raw.limits) ? raw.limits : [];
	const currency = isRaw(limits[0]) ? money(limits[0].limit_amount)?.currency : null;
	return {
		currencyCode: currency ?? text(raw.currency)?.toUpperCase() ?? "BRL",
		id,
		kind: "CREDIT",
		name: [text(raw.name) ?? "Cartão de crédito", identification].filter(Boolean).join(" "),
		...(cardNetwork && { cardNetwork }),
		...(lastFourDigits && { lastFourDigits }),
	};
}
export function mapBill(raw: Raw): RemoteBill | null {
	const id = text(raw.id ?? raw.bill_id);
	const dueDate = text(raw.due_date);
	if (!id || !dueDate) return null;
	const total = money(raw.bill_total_amount ?? raw.total_amount)?.amount;
	return {
		closingDate: text(raw.bill_closing_date) ?? undefined,
		dueDate,
		id,
		totalAmount: total !== undefined && total >= 0 ? total : undefined,
	};
}

/** Polp's enrichment: the standardised counterparty (alias preferred over legal name) and a category reference. */
const enrichment = (raw: Raw) => ({
	categoryRef: text(raw.category_ref),
	counterpartyName: isRaw(raw.counterparty)
		? (text(raw.counterparty.alias) ?? text(raw.counterparty.name))
		: null,
});

const PENDING_STATUS = new Set(["LANCAMENTO_FUTURO", "TRANSACAO_PROCESSANDO"]);
const sign = (kind: unknown) => {
	const value = text(kind)?.toUpperCase();
	return value === "CREDITO" ? 1 : value === "DEBITO" ? -1 : null;
};
const OFFSET_STAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;
/**
 * Banking day of a transaction. A timestamp with an explicit offset (usually UTC) is converted to the
 * banking timezone first: slicing its date prefix would move late-evening transactions to the next day.
 */
const day = (raw: Raw, local = false) => {
	const value = text(raw.transaction_date ?? raw.transaction_date_time ?? raw.booking_date ?? raw.date);
	if (!value || local || !OFFSET_STAMP.test(value)) return value;
	const at = new Date(value);
	return Number.isNaN(at.getTime()) ? value : BR_DAY.format(at);
};
const BANK_ZONE = new Intl.DateTimeFormat("en-GB", {
	hour: "2-digit",
	hourCycle: "h23",
	minute: "2-digit",
	second: "2-digit",
	timeZone: "America/Sao_Paulo",
});
/**
 * Wall-clock time of a transaction, when the bank supplies one. Timestamps with an explicit offset are
 * converted to the banking timezone; offset-less ones are already local. Midnight is the technical
 * serialization of a date-only value, not a real time, so it yields null. With `local`, the offset is
 * ignored: card feeds label the banking wall-clock time with `Z` (verified against the merchant's receipt).
 */
export function transactionTime(raw: Raw, local = false): string | undefined {
	for (const value of [raw.transaction_date_time, raw.transaction_date, raw.booking_date, raw.date]) {
		const stamp = text(value);
		const parts = stamp
			? /^\d{4}-\d{2}-\d{2}[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(stamp)
			: null;
		if (!stamp || !parts) continue;
		const time = parts[2] && !local ? BANK_ZONE.format(new Date(stamp)) : parts[1];
		if (time.startsWith("Invalid")) continue;
		const full = time.length === 5 ? `${time}:00` : time;
		return full === "00:00:00" ? undefined : full;
	}
	return undefined;
}

/**
 * Movement of one fixed-income title (application, yield, redemption). The sign follows the title's position:
 * money going into it is positive. Providers label the direction either as credit/debit or entry/exit.
 */
export function mapFixedIncomeTransaction(
	raw: Raw,
	accountId: string,
	titleId: string,
): RemoteTransaction | null {
	const value = money(raw.transaction_amount ?? raw.amount ?? raw.transaction_value ?? raw.gross_amount);
	const label = text(raw.credit_debit_type ?? raw.transaction_type ?? raw.direction)?.toUpperCase();
	const direction =
		label === "CREDITO" || label === "ENTRADA" ? 1 : label === "DEBITO" || label === "SAIDA" ? -1 : null;
	const date = day(raw);
	const description = text(raw.transaction_name ?? raw.description ?? raw.type);
	if (!value || !date || !description) return null;
	const signed = direction === null ? value.amount : Math.abs(value.amount) * direction;
	return {
		accountId,
		amount: signed,
		category: null,
		currencyCode: value.currency ?? undefined,
		date,
		description,
		id: text(raw.id) ?? `${titleId}:${date}:${description}:${signed}`,
		...enrichment(raw),
		pending: false,
		provider: "POLP",
	};
}
export function mapAccountTransaction(raw: Raw, accountId: string): RemoteTransaction | null {
	const value = money(raw.transaction_amount);
	const direction = sign(raw.credit_debit_type);
	const id = text(raw.id);
	const date = day(raw);
	const description = text(raw.transaction_name ?? raw.description ?? raw.type);
	if (!value || !direction || !id || !date || !description) return null;
	const type = text(raw.type ?? raw.transaction_type)?.toUpperCase();
	const category: RemoteCategory =
		type === "PAGAMENTO_FATURA"
			? "PAYMENT"
			: type === "RENDIMENTO_APLIC_FINANCEIRA" && direction === 1
				? "YIELD"
				: null;
	const status = text(raw.completed_authorised_payment_type ?? raw.status)?.toUpperCase();
	return {
		accountId,
		amount: Math.abs(value.amount) * direction,
		category,
		currencyCode: value.currency ?? undefined,
		date,
		description,
		id,
		...enrichment(raw),
		pending: status ? PENDING_STATUS.has(status) : false,
		provider: "POLP",
		purchaseTime: transactionTime(raw),
	};
}
/**
 * Some issuers (Inter) label a foreign purchase's `amount` as BRL while `brazilian_amount` carries the
 * converted value: a BRL label contradicted by a materially different BRL amount means the original
 * currency was lost. It cannot be guessed, so the purchase keeps the BRL amount the bank charged and
 * is flagged for the user to inform the original currency.
 */
function lostForeignCurrency(raw: Raw, value: { amount: number; currency: string | null }) {
	if ((value.currency ?? "BRL") !== "BRL") return null;
	const brazilian = money(raw.brazilian_amount);
	return brazilian &&
		(brazilian.currency ?? "BRL") === "BRL" &&
		Math.abs(brazilian.amount - value.amount) > Math.max(0.01, value.amount * 0.01)
		? brazilian.amount
		: null;
}
const CARD_PAYMENT = new Set(["PAGAMENTO_FATURA"]);
const CARD_CHARGE = new Set(["TARIFA", "OPERACOES_CREDITO_CONTRATADAS_CARTAO"]);
const CARD_REFUND = new Set(["ESTORNO", "CASHBACK"]);
export function mapCardTransaction(raw: Raw, accountId: string): RemoteTransaction | null {
	const value = money(raw.amount);
	const direction = sign(raw.credit_debit_type);
	const id = text(raw.id);
	const date = day(raw, true);
	const description = text(raw.transaction_name ?? raw.description ?? raw.type);
	if (!value || !direction || !id || !date || !description) return null;
	const type = text(raw.transaction_type ?? raw.type)?.toUpperCase() ?? "";
	// Cards invert the account convention: debit is a purchase (+), credit a refund or payment (-).
	// PAGAMENTO is the Open Finance type of any card debit, purchases included: only its credit is a bill payment.
	const category: RemoteCategory =
		CARD_PAYMENT.has(type) || (type === "PAGAMENTO" && direction === 1)
			? "PAYMENT"
			: CARD_CHARGE.has(type)
				? "CHARGE"
				: CARD_REFUND.has(type)
					? "REFUND"
					: null;
	const charged = lostForeignCurrency(raw, value);
	const brazilian = money(raw.brazilian_amount);
	// A foreign purchase carries what the bank charged in BRL next to the original amount.
	const billed =
		value.currency && value.currency !== "BRL" && brazilian && (brazilian.currency ?? "BRL") === "BRL"
			? brazilian.amount
			: null;
	return {
		accountId,
		amount: Math.abs(charged ?? value.amount) * -direction,
		billId: text(raw.bill_id),
		category,
		currencyCode: value.currency ?? undefined,
		...(charged !== null && { currencyUnknown: true }),
		...(billed !== null && { billedAmount: Math.abs(billed), billedCurrency: "BRL" }),
		date,
		description,
		id,
		...enrichment(raw),
		// The API documents these names swapped: identificator is the current installment, number the total.
		installmentNumber: integer(raw.charge_identificator),
		provider: "POLP",
		purchaseDate: date,
		purchaseTime: transactionTime(raw, true),
		totalInstallments: integer(raw.charge_number),
	};
}

const KINDS: readonly WebhookKind[] = [
	"consents",
	"accounts",
	"credit_cards",
	"bank_fixed_incomes",
	"credit_fixed_incomes",
	"bills",
	"accounts.transactions",
	"credit_cards.transactions",
];
const WINDOW_KEYS = ["fromUpdatedAt", "toUpdatedAt", "fromDate", "toDate"] as const;
/** Documented events this module does not consume yet (investments, loans, ...) map to null and are acknowledged. */
export function parseWebhookBody(body: unknown): WebhookSignal | null {
	if (!isPolpWebhookPayload(body)) return null;
	const kind = KINDS.find(k => k === body.event);
	const resourceId = text(body.resource_id);
	if (!kind || !resourceId) return null;
	const query = Object.fromEntries(
		new URLSearchParams("query_parameters" in body ? (body.query_parameters ?? "") : ""),
	);
	const window: TransactionWindow = {};
	for (const key of WINDOW_KEYS) {
		const value = text(query[key]);
		// Only plain ISO-like timestamps are forwarded; anything else is dropped rather than relayed.
		if (value && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(value))
			window[key] = value;
	}
	return {
		kind,
		provider: "POLP",
		resourceId,
		window: Object.keys(window).length ? window : null,
	};
}
export { isRaw, text };
