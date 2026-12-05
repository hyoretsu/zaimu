import { cryptoAssets } from "@zaimu/finance/crypto-assets";
import { currencyDigits, registerAssetDecimals } from "@zaimu/finance/money";
import { supportedCurrencies } from "~/modules/currencies/application/currency-catalog";
import { visibleNetwork } from "~/modules/networks/application/visible-network";
import { HttpException } from "~/shared/errors";
import { queryRawDecimal } from "~/shared/infra/sql";

export interface AccountAsset extends Record<string, unknown> {
	assetCode: string;
	kind: "FIAT" | "CRYPTO";
	decimals: number;
}

/** Register only catalog-backed denominations; never invent an asset or overwrite provider identity. */
export async function ensureAccountAssetCatalog(assetCode: string) {
	const [existing] = await queryRawDecimal(`SELECT "code" FROM "Asset" WHERE "code"=$1`, [assetCode]);
	if (existing) return;
	const known = cryptoAssets.find(asset => asset.code === assetCode);
	if (known) {
		await queryRawDecimal(
			`INSERT INTO "Asset" ("code","kind","name","decimals","quoteProvider") VALUES ($1,'CRYPTO',$2,$3,$4) ON CONFLICT ("code") DO NOTHING`,
			[known.code, known.name, known.digits, `coinbase:${known.providerId}`],
		);
		return;
	}
	if (!(await supportedCurrencies()).includes(assetCode)) throw new HttpException("Ativo inválido", 400);
	await queryRawDecimal(
		`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ($1,'FIAT',$1,$2) ON CONFLICT ("code") DO NOTHING`,
		[assetCode, currencyDigits(assetCode)],
	);
}

export interface ResolvedAccountAsset extends AccountAsset {
	/** Network of a crypto holding; always null for fiat. */
	networkId: string | null;
}

export interface AccountAssetOptions {
	userId?: string;
	fiatOnly?: boolean;
	create?: boolean;
	/** Crypto holdings are keyed by network: pass it to pick (or, with `create`, declare) the holding. */
	networkId?: string | null;
}

/** Ambiguous containers require an explicit selection; no account-wide currency fallback. */
export async function resolveAccountAsset(
	accountId: string,
	requestedCode?: string | null,
	options: AccountAssetOptions = {},
): Promise<ResolvedAccountAsset> {
	const requested = requestedCode?.trim().toUpperCase();
	if (requested && !/^[A-Z0-9]{2,12}$/.test(requested))
		throw new HttpException("Selecione um ativo válido", 400);
	if (options.create && requested) await attachAccountAsset(accountId, requested, options);
	const rows = await queryRawDecimal<ResolvedAccountAsset>(
		`
 SELECT holding."assetCode",holding."networkId",asset."kind",asset."decimals" FROM (
  SELECT "financialAccountId","assetCode",NULL::text AS "networkId" FROM "FinancialAccountAsset"
  UNION ALL SELECT "financialAccountId","assetCode","networkId" FROM "CryptoAccountHolding"
 ) holding
 JOIN "Asset" asset ON asset."code"=holding."assetCode"
 JOIN "FinancialAccount" account ON account."id"=holding."financialAccountId"
 WHERE holding."financialAccountId"=$1 AND ($2::text IS NULL OR holding."assetCode"=$2)
 AND ($3::text IS NULL OR account."userId"=$3) AND (NOT $4::boolean OR asset."kind"='FIAT')
 AND (NOT $5::boolean OR holding."networkId" IS NOT DISTINCT FROM $6::text)
 ORDER BY holding."assetCode",holding."networkId" NULLS FIRST`,
		[
			accountId,
			requested ?? null,
			options.userId ?? null,
			options.fiatOnly ?? false,
			options.networkId !== undefined,
			options.networkId ?? null,
		],
	);
	if (rows.length > 1 && rows.every(row => row.assetCode === rows[0].assetCode))
		throw new HttpException("Selecione a rede do ativo", 400);
	if (rows.length !== 1)
		throw new HttpException(
			rows.length ? "Selecione o ativo da conta" : "A conta não possui o ativo selecionado",
			400,
		);
	const asset = rows[0];
	if (asset.kind === "CRYPTO") registerAssetDecimals(asset.assetCode, asset.decimals);
	return asset;
}

/** Assets are declared lazily: the first movement in a denomination adds it to the account. */
async function attachAccountAsset(accountId: string, assetCode: string, options: AccountAssetOptions) {
	const [account] = await queryRawDecimal<{ type: string; userId: string }>(
		`SELECT "type"::text AS "type","userId" FROM "FinancialAccount" WHERE "id"=$1 AND ($2::text IS NULL OR "userId"=$2)`,
		[accountId, options.userId ?? null],
	);
	if (!account) return;
	await ensureAccountAssetCatalog(assetCode);
	const [asset] = await queryRawDecimal<{ kind: string }>(`SELECT "kind" FROM "Asset" WHERE "code"=$1`, [
		assetCode,
	]);
	if (!asset) return;
	await assertHoldingDenomination(account.userId, account.type, asset.kind, options.networkId);
	if (account.type === "CRYPTO") {
		await queryRawDecimal(
			`INSERT INTO "CryptoAccountHolding" ("financialAccountId","assetCode","networkId") VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
			[accountId, assetCode, options.networkId],
		);
		return;
	}
	if (options.fiatOnly && asset.kind !== "FIAT") return;
	await queryRawDecimal(
		`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ($1,$2,0) ON CONFLICT ("financialAccountId","assetCode") DO NOTHING`,
		[accountId, assetCode],
	);
	// The default currency is user-chosen; only fill it in when the account has none yet.
	await queryRawDecimal(
		`UPDATE "FinancialAccount" SET "yieldCurrency"=$2 WHERE "id"=$1 AND "yieldCurrency" IS NULL`,
		[accountId, assetCode],
	);
}

/**
 * Crypto accounts hold crypto assets on a visible network; every other account holds fiat and no network.
 * The database triggers enforce the same invariant, this gives callers a precise 400 first.
 */
export async function assertHoldingDenomination(
	userId: string,
	accountType: string,
	assetKind: string,
	networkId?: string | null,
) {
	if (accountType === "CRYPTO") {
		if (assetKind !== "CRYPTO") throw new HttpException("Contas cripto só aceitam ativos cripto", 400);
		if (!networkId) throw new HttpException("Selecione a rede do ativo", 400);
		await visibleNetwork(userId, networkId);
		return;
	}
	if (assetKind === "CRYPTO")
		throw new HttpException("Ativos cripto só podem ser mantidos em contas do tipo Cripto", 400);
	if (networkId) throw new HttpException("Ativos fiduciários não possuem rede", 400);
}

export async function assertFiatHolding(accountId: string, assetCode: string, userId?: string) {
	return resolveAccountAsset(accountId, assetCode, { fiatOnly: true, userId });
}

/** Fiat holdings of an account, ordered by code; yields apply to every one of them. */
export async function fiatHoldingCodes(accountId: string) {
	const rows = await queryRawDecimal<{ assetCode: string }>(
		`SELECT holding."assetCode" FROM "FinancialAccountAsset" holding JOIN "Asset" asset ON asset."code"=holding."assetCode" AND asset."kind"='FIAT' WHERE holding."financialAccountId"=$1 ORDER BY holding."assetCode"`,
		[accountId],
	);
	return rows.map(row => row.assetCode);
}

/**
 * Fiat code that yields run in: the account's chosen currency when held, otherwise the first fiat holding.
 * Holdings are declared lazily, so a fiat account that has not moved yet falls back to its chosen
 * currency and declares it, instead of demanding a fiat asset the user never had to add.
 */
export async function resolveYieldFiatCode(accountId: string, chosenCurrency: string | null | undefined) {
	const fiat = await fiatHoldingCodes(accountId);
	if (chosenCurrency && fiat.includes(chosenCurrency)) return chosenCurrency;
	if (fiat[0]) return fiat[0];
	if (!chosenCurrency) return undefined;
	const asset = await resolveAccountAsset(accountId, chosenCurrency, { create: true, fiatOnly: true });
	return asset.kind === "FIAT" ? asset.assetCode : undefined;
}

/**
 * Fiat code an imported movement is recorded in: the holding of its own currency when the account has one,
 * otherwise the account's default fiat currency, so foreign movements are converted instead of rejected.
 */
export async function resolveImportFiatCode(accountId: string, currency: string, userId: string) {
	const held = await resolveAccountAsset(accountId, currency, { fiatOnly: true, userId }).catch(() => null);
	if (held) return held.assetCode;
	const [account] = await queryRawDecimal<{ yieldCurrency: string | null }>(
		`SELECT "yieldCurrency" FROM "FinancialAccount" WHERE "id"=$1 AND "userId"=$2`,
		[accountId, userId],
	);
	const code = await resolveYieldFiatCode(accountId, account?.yieldCurrency);
	if (!code) throw new HttpException("A conta não possui o ativo selecionado", 400);
	return code;
}
