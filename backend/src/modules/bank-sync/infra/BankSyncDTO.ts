import { t } from "elysia";

const nullableString = t.Nullable(t.String());
export const BindingDTO = t.Object({
	creditCardId: t.Optional(nullableString),
	financialAccountId: t.Optional(nullableString),
	paused: t.Optional(t.Boolean()),
	remoteAccountId: t.String({ maxLength: 200, minLength: 1 }),
});
// Document formats depend on the user's country; the exact length is checked against the provider's credentials.
export const CreateConnectionDTO = t.Object({
	businessTaxId: t.Optional(t.Nullable(t.String({ pattern: "^\\d{1,32}$" }))),
	institutionId: t.String({ maxLength: 200, minLength: 1 }),
	provider: t.String({ maxLength: 50, minLength: 1 }),
	taxId: t.String({ pattern: "^\\d{1,32}$" }),
});
export type CreateConnectionDTO = typeof CreateConnectionDTO.static;
export const ReauthorizeConnectionDTO = t.Object({
	businessTaxId: t.Optional(t.Nullable(t.String({ pattern: "^\\d{1,32}$" }))),
	taxId: t.String({ pattern: "^\\d{1,32}$" }),
});
export type ReauthorizeConnectionDTO = typeof ReauthorizeConnectionDTO.static;
export const ConnectionReturn = t.Object({
	bankName: t.String(),
	bankUpdatedAt: nullableString,
	bindings: t.Array(
		t.Object({
			connectionId: t.String(),
			creditCardId: nullableString,
			financialAccountId: nullableString,
			id: t.String(),
			paused: t.Boolean(),
			remoteAccountId: t.String(),
		}),
	),
	externalId: t.String(),
	id: t.String(),
	institutionId: nullableString,
	logoUrl: nullableString,
	provider: t.String(),
	remoteAccounts: t.Array(
		t.Object({
			accountNumber: nullableString,
			branchCode: nullableString,
			cardNetwork: nullableString,
			currencyCode: t.String(),
			id: t.String(),
			kind: t.Union([t.Literal("BANK"), t.Literal("CREDIT"), t.Literal("INVESTMENT")]),
			lastFourDigits: nullableString,
			name: t.String(),
		}),
	),
	status: t.String(),
});
const CredentialFieldReturn = t.Object({ digits: t.Number(), label: t.String(), mask: t.String() });
export const ConfigurationReturn = t.Object({
	connections: t.Array(ConnectionReturn),
	/** The user's preferred country; bank sync is offered only where a provider serves it. */
	country: nullableString,
	lastQueriedAt: nullableString,
	providers: t.Array(
		t.Object({
			/** Configured on this server and serving the user's country. */
			available: t.Boolean(),
			countries: t.Array(t.String()),
			/** Documents the consent asks for in the user's country; null when the provider does not serve it. */
			credentials: t.Nullable(
				t.Object({ business: t.Nullable(CredentialFieldReturn), personal: CredentialFieldReturn }),
			),
			id: t.String(),
			name: t.String(),
			/** The provider's webhooks reach this server: connection changes are pushed over the realtime stream. */
			webhooks: t.Boolean(),
		}),
	),
});
export const SupportedCountriesReturn = t.Object({ countries: t.Array(t.String()) });
export type ConfigurationReturn = typeof ConfigurationReturn.static;
export const InstitutionsReturn = t.Array(
	t.Object({
		/** Zaimu institution this provider institution maps to; null until discovery links it. */
		financialInstitutionId: nullableString,
		id: t.String(),
		logoUrl: nullableString,
		name: t.String(),
		status: t.String(),
		type: t.Union([t.Literal("PERSONAL"), t.Literal("BUSINESS"), t.Literal("BOTH")]),
	}),
);
export const CreateConnectionReturn = t.Object({
	authorizeUrl: nullableString,
	availableAt: nullableString,
	connection: ConnectionReturn,
});
export const SuccessReturn = t.Object({ success: t.Boolean() });
export const SyncStartReturn = t.Object({ runId: nullableString });
export const SyncStatusReturn = t.Object({
	reviews: t.Array(
		t.Object({
			count: t.Number(),
			financialAccountId: t.String(),
			importIds: t.Array(t.String()),
			kind: t.String(),
			name: t.String(),
		}),
	),
	run: t.Nullable(
		t.Object({
			errors: t.Array(
				t.Object({
					connectionId: t.String(),
					message: t.String(),
					remoteAccountId: t.Optional(t.String()),
				}),
			),
			finishedAt: nullableString,
			id: t.String(),
			imported: t.Number(),
			linked: t.Number(),
			pending: t.Number(),
			processed: t.Number(),
			startedAt: t.String(),
			status: t.String(),
		}),
	),
});
export type SyncStatusReturn = typeof SyncStatusReturn.static;
export const RemoteTransactionsReturn = t.Array(
	t.Object({
		amount: t.Number(),
		currencyCode: t.String(),
		date: t.String(),
		description: t.String(),
		id: t.String(),
		pending: t.Boolean(),
	}),
);
export const CardCalendarReturn = t.Object({
	dueDay: t.Nullable(t.Number()),
	statementDay: t.Nullable(t.Number()),
});
