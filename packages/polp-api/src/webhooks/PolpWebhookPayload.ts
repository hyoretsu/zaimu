import {
	type Static,
	type TLiteral,
	type TObject,
	type TOptional,
	type TString,
	Type,
} from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

/**
 * Celcoin (Open Finance v2) webhook payloads, as documented at https://polp.com.br/docs/celcoin/webhooks/events.
 * Each delivery is a hint: fetch the suggested listing with `query_parameters` instead of trusting the body.
 */
const RESOURCE_EVENTS = {
	accounts: "consents",
	bank_fixed_incomes: "consents",
	bills: "credit-cards",
	credit_cards: "consents",
	credit_fixed_incomes: "consents",
	financings: "consents",
	funds: "consents",
	loans: "consents",
	treasure_titles: "consents",
	variable_incomes: "consents",
} as const;
const TRANSACTION_EVENTS = {
	"accounts.transactions": "accounts",
	"bank_fixed_incomes.transactions": "bank-fixed-incomes",
	"credit_cards.transactions": "credit-cards",
	"credit_fixed_incomes.transactions": "credit-fixed-incomes",
	"funds.transactions": "funds",
	"treasure_titles.transactions": "treasure-titles",
	"variable_incomes.transactions": "variable-incomes",
} as const;
export const POLP_WEBHOOK_EVENTS = [
	"consents",
	...(Object.keys(RESOURCE_EVENTS) as (keyof typeof RESOURCE_EVENTS)[]),
	...(Object.keys(TRANSACTION_EVENTS) as (keyof typeof TRANSACTION_EVENTS)[]),
] as const;
export type PolpWebhookEvent = (typeof POLP_WEBHOOK_EVENTS)[number];

const ResourceId = Type.String({
	description:
		"UUID of the consent (resource events) or of the card/account/investment (bills, *.transactions)",
	maxLength: 200,
	minLength: 1,
});
const QueryParameters = Type.String({
	description:
		"Sync window: fromCreatedAt, toCreatedAt, fromUpdatedAt and toUpdatedAt (ISO 8601), combined with OR",
	maxLength: 2000,
});
type WindowedPayload<E extends string, R extends string> = TObject<{
	event: TLiteral<E>;
	query_parameters: TOptional<TString>;
	resource: TLiteral<R>;
	resource_id: TString;
}>;
const windowed = <E extends string, R extends string>(event: E, resource: R): WindowedPayload<E, R> =>
	Type.Object({
		event: Type.Literal(event),
		query_parameters: Type.Optional(QueryParameters),
		resource: Type.Literal(resource),
		resource_id: ResourceId,
	});
type Windowed<M extends Record<string, string>> = {
	[E in keyof M & string]: WindowedPayload<E, M[E]>;
}[keyof M & string];
const windowedAll = <M extends Record<string, string>>(map: M) =>
	Object.entries(map).map(([event, resource]) => windowed(event, resource)) as Windowed<M>[];

/** Consent status changed (AUTHORISED, REJECTED, EXPIRED, REVOKED, ...). Carries no window: read the consent. */
export const PolpConsentWebhook = Type.Object({
	event: Type.Literal("consents"),
	resource: Type.Literal("consents"),
	resource_id: ResourceId,
});
export const PolpWebhookPayload = Type.Union([
	PolpConsentWebhook,
	...windowedAll(RESOURCE_EVENTS),
	...windowedAll(TRANSACTION_EVENTS),
]);
export type PolpWebhookPayload = Static<typeof PolpWebhookPayload>;
export type PolpWebhookOf<E extends PolpWebhookEvent> = Extract<PolpWebhookPayload, { event: E }>;

export const isPolpWebhookPayload = (value: unknown): value is PolpWebhookPayload =>
	Value.Check(PolpWebhookPayload, value);

/** Parses a raw delivery body; null when it is not JSON or not a documented event. */
export function parsePolpWebhook(raw: string): PolpWebhookPayload | null {
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return null;
	}
	return isPolpWebhookPayload(value) ? value : null;
}
