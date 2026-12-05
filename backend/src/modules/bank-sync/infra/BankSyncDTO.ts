import { t } from "elysia";

const nullableString = t.Nullable(t.String());
export const BindingDTO = t.Object({
	creditCardId: t.Optional(nullableString),
	financialAccountId: t.Optional(nullableString),
	paused: t.Optional(t.Boolean()),
	remoteAccountId: t.String({ maxLength: 200, minLength: 1 }),
});
export const CreateConnectionDTO = t.Object({
	businessTaxId: t.Optional(t.Nullable(t.String({ pattern: "^\\d{14}$" }))),
	institutionId: t.String({ maxLength: 200, minLength: 1 }),
	products: t.Optional(t.Array(t.String({ maxLength: 50, minLength: 1 }), { maxItems: 10 })),
	provider: t.String({ maxLength: 50, minLength: 1 }),
	taxId: t.String({ pattern: "^\\d{11}$" }),
});
export type CreateConnectionDTO = typeof CreateConnectionDTO.static;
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
	provider: t.String(),
	remoteAccounts: t.Array(
		t.Object({
			currencyCode: t.String(),
			id: t.String(),
			kind: t.Union([t.Literal("BANK"), t.Literal("CREDIT")]),
			name: t.String(),
		}),
	),
	status: t.String(),
});
export const ConfigurationReturn = t.Object({
	connections: t.Array(ConnectionReturn),
	lastQueriedAt: nullableString,
	providers: t.Array(
		t.Object({
			available: t.Boolean(),
			countries: t.Array(t.String()),
			id: t.String(),
			name: t.String(),
		}),
	),
});
export type ConfigurationReturn = typeof ConfigurationReturn.static;
export const InstitutionsReturn = t.Array(
	t.Object({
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
export const WebhookErrorReturn = t.Object({ error: t.String() });
export const SyncStartReturn = t.Object({ runId: nullableString });
export const SyncStatusReturn = t.Object({
	reviews: t.Array(t.Object({ count: t.Number(), importId: t.String(), kind: t.String() })),
	run: t.Nullable(
		t.Object({
			errors: t.Array(t.Object({ connectionId: t.String(), message: t.String() })),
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
