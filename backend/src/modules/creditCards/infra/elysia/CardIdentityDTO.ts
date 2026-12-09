import { CARD_NETWORKS } from "@zaimu/finance/card-identity";
import { t } from "elysia";

export const CardNetworkDTO = t.Union(CARD_NETWORKS.map(network => t.Literal(network)));
export const LastFourDigitsDTO = t.String({ pattern: "^[0-9]{4}$" });

/** Identity printed on the card face: its network and the last four digits of its number. */
export const cardIdentityInput = {
	cardNetwork: t.Optional(t.Nullable(CardNetworkDTO)),
	lastFourDigits: t.Optional(t.Nullable(LastFourDigitsDTO)),
};
// Stored as text: readers check it against CARD_NETWORKS before drawing a mark.
export const cardIdentityReturn = {
	cardNetwork: t.Optional(t.Union([t.Null(), t.String()])),
	lastFourDigits: t.Optional(t.Union([t.Null(), t.String()])),
};
