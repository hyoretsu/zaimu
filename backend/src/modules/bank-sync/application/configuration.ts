import { assertFiatHolding } from "~/modules/accounts/application/account-assets";
import { assertSupportedCurrency } from "~/modules/currencies/application/currency-defaults";
import { ensureAccountCoverage } from "~/modules/yield-calendar/ensure-coverage";
import { HttpException } from "~/shared/errors";
import { executeRaw, queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { ConnectionConflict } from "../domain/errors";
import type { ConnectInput, RemoteAccount, RemoteConnection } from "../domain/remote";
import { findProvider, getProvider, listProviders } from "../infra/providers";
import type { Binding } from "./candidates";

export interface ConnectionRow extends Record<string, unknown> {
	id: string;
	provider: string;
	externalId: string;
	institutionId: string | null;
	bankName: string;
	status: string;
	bankUpdatedAt: Date | null;
	remoteAccounts: RemoteAccount[];
}
const FALLBACK_BANK_NAME = "Banco conectado";

export async function lockConfiguration(userId: string) {
	await executeRaw(`INSERT INTO "BankSyncConfig" ("userId") VALUES ($1) ON CONFLICT DO NOTHING`, [userId]);
	await queryRaw('SELECT "userId" FROM "BankSyncConfig" WHERE "userId"=$1 FOR UPDATE', [userId]);
}
function connectionView(c: ConnectionRow, bindings: Binding[]) {
	return {
		bankName: c.bankName,
		bankUpdatedAt: c.bankUpdatedAt?.toISOString() ?? null,
		bindings: bindings
			.filter(b => b.connectionId === c.id)
			.map(b => ({
				connectionId: b.connectionId,
				creditCardId: b.creditCardId,
				financialAccountId: b.financialAccountId,
				id: b.id,
				paused: b.paused,
				remoteAccountId: b.remoteAccountId,
			})),
		externalId: c.externalId,
		id: c.id,
		institutionId: c.institutionId,
		provider: c.provider,
		remoteAccounts: c.remoteAccounts.map(a => ({
			currencyCode: a.currencyCode ?? "BRL",
			id: a.id,
			kind: a.kind,
			name: a.name,
		})),
		status: c.status,
	};
}
export async function getConfiguration(userId: string) {
	const [config] = await queryRaw<{ lastQueriedAt: Date | null }>(
		'SELECT "lastQueriedAt" FROM "BankSyncConfig" WHERE "userId"=$1',
		[userId],
	);
	const connections = await queryRaw<ConnectionRow>(
		`SELECT "id", "provider", "externalId", "institutionId", "bankName", "status", "bankUpdatedAt", "remoteAccounts" FROM "BankSyncConnection" WHERE "userId"=$1 ORDER BY "createdAt", "id"`,
		[userId],
	);
	const bindings = await queryRaw<Binding>(
		`SELECT b.* FROM "BankSyncBinding" b JOIN "BankSyncConnection" c ON c."id"=b."connectionId" WHERE c."userId"=$1`,
		[userId],
	);
	return {
		connections: connections.map(c => connectionView(c, bindings)),
		lastQueriedAt: config?.lastQueriedAt?.toISOString() ?? null,
		providers: listProviders().map(p => ({
			available: p.available(),
			countries: p.countries,
			id: p.id,
			name: p.name,
		})),
	};
}
export async function listInstitutions(providerId: string) {
	return getProvider(providerId).institutions();
}
export async function connectionById(userId: string, connectionId: string) {
	const { connections } = await getConfiguration(userId);
	const view = connections.find(c => c.id === connectionId);
	if (!view) throw new HttpException("Conexão não encontrada", 404);
	return view;
}
const hasDigits = (value: string, length: number) => new RegExp(`^\\d{${length}}$`).test(value);
export function assertTaxIds(input: Pick<ConnectInput, "taxId" | "businessTaxId">) {
	if (!hasDigits(input.taxId, 11)) throw new HttpException("CPF inválido: informe 11 dígitos", 422);
	if (input.businessTaxId && !hasDigits(input.businessTaxId, 14))
		throw new HttpException("CNPJ inválido: informe 14 dígitos", 422);
}
/** Inserts or updates the connection for this user. Returns null when another user owns the external id. */
async function persistConnection(
	userId: string,
	provider: string,
	remote: Pick<RemoteConnection, "externalId" | "status" | "institutionId" | "updatedAt" | "bankName"> & {
		accounts: RemoteAccount[] | null;
	},
	fallbackName: string | null,
) {
	return withRawTransaction(async () => {
		await lockConfiguration(userId);
		const [row] = await queryRaw<{ id: string }>(
			`INSERT INTO "BankSyncConnection" ("id", "userId", "provider", "externalId", "institutionId", "bankName", "status", "bankUpdatedAt", "remoteAccounts") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)
  ON CONFLICT ("provider", "externalId") DO UPDATE SET "institutionId"=COALESCE(EXCLUDED."institutionId", "BankSyncConnection"."institutionId"), "bankName"=EXCLUDED."bankName", "status"=EXCLUDED."status", "bankUpdatedAt"=COALESCE(EXCLUDED."bankUpdatedAt", "BankSyncConnection"."bankUpdatedAt"), "remoteAccounts"=CASE WHEN $10 THEN EXCLUDED."remoteAccounts"::jsonb ELSE "BankSyncConnection"."remoteAccounts"::jsonb END
  WHERE "BankSyncConnection"."userId"=EXCLUDED."userId" RETURNING "id"`,
			[
				crypto.randomUUID(),
				userId,
				provider,
				remote.externalId,
				remote.institutionId,
				remote.bankName ?? fallbackName ?? FALLBACK_BANK_NAME,
				remote.status,
				remote.updatedAt,
				JSON.stringify(remote.accounts ?? []),
				remote.accounts !== null,
			],
		);
		return row?.id ?? null;
	});
}
const ownedElsewhere = () =>
	new HttpException("Este consentimento já está vinculado a outro usuário deste servidor", 409);

export async function createConnection(userId: string, input: ConnectInput & { provider: string }) {
	assertTaxIds(input);
	const provider = getProvider(input.provider);
	const institution = (await provider.institutions()).find(i => i.id === input.institutionId);
	if (!institution) throw new HttpException("Instituição não encontrada", 422);
	if (input.businessTaxId && institution.type === "PERSONAL")
		throw new HttpException("Esta instituição não aceita conta empresarial", 422);
	let externalId: string;
	let status: string;
	let authorizeUrl: string | null = null;
	let availableAt: string | null = null;
	try {
		// CPF/CNPJ travel only in this request; they are neither stored nor logged.
		const result = await provider.connect(input);
		({ externalId, status, authorizeUrl, availableAt } = result);
	} catch (error) {
		if (!(error instanceof ConnectionConflict)) throw error;
		if (error.reason === "IN_PROGRESS")
			throw new HttpException(
				"Já existe uma autorização sendo criada para este banco. Aguarde alguns segundos.",
				409,
			);
		if (!error.externalId) throw new HttpException("Conflito ao criar a conexão no provedor", 409);
		externalId = error.externalId;
		availableAt = error.availableAt;
		status = error.reason === "ALREADY_AUTHORISED" ? "AUTHORISED" : "AWAITING_AUTHORIZATION";
	}
	const remote =
		status === "AUTHORISED"
			? await provider.connection(externalId)
			: {
					accounts: null,
					bankName: institution.name,
					externalId,
					institutionId: institution.id,
					status,
					updatedAt: null,
				};
	const connectionId = await persistConnection(
		userId,
		provider.id,
		{
			...remote,
			accounts: remote.status === "AUTHORISED" ? remote.accounts : null,
			bankName: remote.bankName ?? institution.name,
			institutionId: remote.institutionId ?? institution.id,
		},
		institution.name,
	);
	if (!connectionId) throw ownedElsewhere();
	return { authorizeUrl, availableAt, connection: await connectionById(userId, connectionId) };
}
/** Pulls the consent and its accounts and stores them. Non-authorised consents keep the known accounts. */
export async function applyRemoteConnection(userId: string, connectionId: string, remote: RemoteConnection) {
	await withRawTransaction(async () => {
		await lockConfiguration(userId);
		await executeRaw(
			`UPDATE "BankSyncConnection" SET "status"=$3, "bankUpdatedAt"=COALESCE($4, "bankUpdatedAt"), "bankName"=COALESCE($5, "bankName"), "institutionId"=COALESCE($6, "institutionId"), "remoteAccounts"=CASE WHEN $7 THEN $8::jsonb ELSE "remoteAccounts"::jsonb END WHERE "id"=$1 AND "userId"=$2`,
			[
				connectionId,
				userId,
				remote.status,
				remote.updatedAt,
				remote.bankName,
				remote.institutionId,
				remote.status === "AUTHORISED",
				JSON.stringify(remote.accounts),
			],
		);
	});
}
export async function refreshConnection(userId: string, connectionId: string) {
	const [connection] = await queryRaw<{ provider: string; externalId: string }>(
		'SELECT "provider", "externalId" FROM "BankSyncConnection" WHERE "id"=$1 AND "userId"=$2',
		[connectionId, userId],
	);
	if (!connection) throw new HttpException("Conexão não encontrada", 404);
	const remote = await getProvider(connection.provider).connection(connection.externalId);
	await applyRemoteConnection(userId, connectionId, remote);
	return getConfiguration(userId);
}
export async function saveBinding(
	userId: string,
	connectionId: string,
	input: {
		remoteAccountId: string;
		financialAccountId?: string | null;
		creditCardId?: string | null;
		paused?: boolean;
	},
) {
	return withRawTransaction(async () => {
		await lockConfiguration(userId);
		const [connection] = await queryRaw<{ remoteAccounts: RemoteAccount[] }>(
			'SELECT "remoteAccounts" FROM "BankSyncConnection" WHERE "id"=$1 AND "userId"=$2',
			[connectionId, userId],
		);
		const remote = connection?.remoteAccounts.find(a => a.id === input.remoteAccountId);
		if (!remote) throw new HttpException("Conta remota não encontrada", 404);
		const card = remote.kind === "CREDIT";
		if (!input.financialAccountId && !input.creditCardId) {
			await executeRaw(
				'DELETE FROM "BankSyncBinding" WHERE "connectionId"=$1 AND "remoteAccountId"=$2',
				[connectionId, input.remoteAccountId],
			);
			return;
		}
		const currency = await assertSupportedCurrency(remote.currencyCode ?? "BRL");
		const [destination] = await queryRaw<{ id: string; currency: string; countryCode: string | null }>(
			card
				? `SELECT c."id", c."currency", a."countryCode" FROM "CreditCard" c JOIN "FinancialAccount" a ON a."id"=c."financialAccountId" WHERE c."id"=$1 AND a."userId"=$2`
				: `SELECT "id", "countryCode" FROM "FinancialAccount" WHERE "id"=$1 AND "userId"=$2 AND "type" IN ('CHECKING','SAVINGS','CASH')`,
			[card ? input.creditCardId : input.financialAccountId, userId],
		);
		if (
			!destination ||
			(card && destination.currency !== currency) ||
			(card ? Boolean(input.financialAccountId) : Boolean(input.creditCardId)) ||
			(!card && remote.kind !== "BANK")
		)
			throw new HttpException("Selecione um destino compatível pertencente à sua conta", 422);
		if (!card) await assertFiatHolding(destination.id, currency, userId);
		await ensureAccountCoverage(currency, destination.countryCode);
		await executeRaw(
			`INSERT INTO "BankSyncBinding" ("id", "connectionId", "remoteAccountId", "financialAccountId", "creditCardId", "paused") VALUES ($1,$2,$3,$4,$5,$6)
   ON CONFLICT ("connectionId", "remoteAccountId") DO UPDATE SET "financialAccountId"=EXCLUDED."financialAccountId", "creditCardId"=EXCLUDED."creditCardId", "paused"=EXCLUDED."paused"`,
			[
				crypto.randomUUID(),
				connectionId,
				input.remoteAccountId,
				input.financialAccountId ?? null,
				input.creditCardId ?? null,
				input.paused ?? false,
			],
		);
	});
}
/** Revokes at the provider (best effort) and then removes local state. Records and identities are kept. */
export async function disconnect(userId: string, connectionId?: string) {
	const connections = await queryRaw<{ id: string; provider: string; externalId: string }>(
		`SELECT "id", "provider", "externalId" FROM "BankSyncConnection" WHERE "userId"=$1 ${connectionId ? 'AND "id"=$2' : ""}`,
		connectionId ? [userId, connectionId] : [userId],
	);
	if (connectionId && !connections.length) throw new HttpException("Conexão não encontrada", 404);
	for (const connection of connections) {
		const provider = findProvider(connection.provider);
		if (!provider?.available()) continue;
		// A failed revocation must not strand the local session; the consent can be adopted again on reconnect.
		await provider
			.revoke(connection.externalId)
			.catch(() => console.warn("Bank sync consent revocation failed"));
	}
	await withRawTransaction(async () => {
		await lockConfiguration(userId);
		await executeRaw(
			`DELETE FROM "BankSyncBinding" WHERE "connectionId" IN (SELECT "id" FROM "BankSyncConnection" WHERE "userId"=$1 ${connectionId ? 'AND "id"=$2' : ""})`,
			connectionId ? [userId, connectionId] : [userId],
		);
		await executeRaw(
			`DELETE FROM "BankSyncConnection" WHERE "userId"=$1 ${connectionId ? 'AND "id"=$2' : ""}`,
			connectionId ? [userId, connectionId] : [userId],
		);
		if (!connectionId)
			await executeRaw(
				`UPDATE "BankSyncRun" SET "status"='CANCELED', "finishedAt"=now(), "lockedUntil"=NULL WHERE "userId"=$1 AND "status" IN ('RUNNING','QUEUED')`,
				[userId],
			);
	});
}
