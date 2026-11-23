import { decimalToUnits } from "@zaimu/finance/asset-amount";
import { registerAssetDecimals } from "@zaimu/finance/money";
import { businessNow } from "@zaimu/finance/time-zone";
import { HttpException } from "~/shared/errors";
import { queryRawDecimal } from "~/shared/infra/sql";
import { businessDateSql } from "~/shared/infra/sql/business-date";
import { assertHoldingDenomination, ensureAccountAssetCatalog } from "./account-assets";
import { monetaryBalancesSql, monetaryBalancesSqlFor } from "./monetary-balances-sql";

export interface AccountHoldingInput {
	assetCode: string;
	/** Required for crypto holdings of a CRYPTO account; absent for fiat. */
	networkId?: string | null;
	balance?: string;
}

interface HoldingRow extends Record<string, unknown> {
	accountId: string;
	assetCode: string;
	networkId: string | null;
	balance: string;
}

export interface AccountHolding {
	assetCode: string;
	networkId: string | null;
	balance: string;
}

const toHolding = (row: HoldingRow): AccountHolding => ({
	assetCode: row.assetCode,
	balance: String(row.balance),
	networkId: row.networkId ?? null,
});

export async function accountHoldings(userId: string, accountId: string) {
	const rows = await queryRawDecimal<HoldingRow>(monetaryBalancesSqlFor('account."id"=$3'), [
		userId,
		[businessNow().toISOString().slice(0, 10)],
		accountId,
	]);
	return rows.map(toHolding);
}

/** Holdings of every account of the user in a single ledger query, grouped by account id. */
export async function accountHoldingsByAccount(userId: string) {
	const rows = await queryRawDecimal<HoldingRow>(monetaryBalancesSql, [
		userId,
		[businessNow().toISOString().slice(0, 10)],
	]);
	const grouped = new Map<string, AccountHolding[]>();
	for (const row of rows) {
		const list = grouped.get(row.accountId) ?? [];
		list.push(toHolding(row));
		grouped.set(row.accountId, list);
	}
	return grouped;
}

/** Holdings of the accounts of several owners (shared views), grouped by account id. */
export async function accountHoldingsForOwners(ownerIds: string[]) {
	const merged = new Map<string, AccountHolding[]>();
	for (const grouped of await Promise.all(ownerIds.map(accountHoldingsByAccount)))
		for (const [accountId, holdings] of grouped) merged.set(accountId, holdings);
	return merged;
}

const holdingKey = (holding: { assetCode: string; networkId?: string | null }) =>
	`${holding.assetCode}:${holding.networkId ?? ""}`;

/** Holdings are denomination declarations, never an alternative ledger write API. */
export async function saveAccountHoldings(accountId: string, assets: AccountHoldingInput[] | undefined) {
	const declared = (assets ?? []).map(asset => ({ ...asset, networkId: asset.networkId || null }));
	if (new Set(declared.map(holdingKey)).size !== declared.length)
		throw new HttpException("Ativos duplicados", 400);
	const [account] = await queryRawDecimal<{ type: string; userId: string }>(
		`SELECT "type"::text AS "type","userId" FROM "FinancialAccount" WHERE "id"=$1`,
		[accountId],
	);
	if (!account) throw new HttpException("Conta não encontrada", 404);
	for (const holding of declared) {
		await ensureAccountAssetCatalog(holding.assetCode);
		const [asset] = await queryRawDecimal<{ kind: string; decimals: number }>(
			`SELECT "kind","decimals" FROM "Asset" WHERE "code"=$1`,
			[holding.assetCode],
		);
		if (!asset) throw new HttpException("Ativo inválido", 400);
		await assertHoldingDenomination(account.userId, account.type, asset.kind, holding.networkId);
		if (asset.kind === "CRYPTO") registerAssetDecimals(holding.assetCode, asset.decimals);
		decimalToUnits(holding.balance ?? "0", holding.assetCode);
	}
	const current = await queryRawDecimal<{ assetCode: string; networkId: string | null }>(
		`SELECT "assetCode",NULL::text AS "networkId" FROM "FinancialAccountAsset" WHERE "financialAccountId"=$1
 UNION ALL SELECT "assetCode","networkId" FROM "CryptoAccountHolding" WHERE "financialAccountId"=$1`,
		[accountId],
	);
	if (assets) {
		const declaredKeys = new Set(declared.map(holdingKey));
		for (const holding of current.filter(holding => !declaredKeys.has(holdingKey(holding)))) {
			const [used] = await queryRawDecimal(
				`SELECT 1 FROM (
 SELECT 1 FROM "BalanceAdjustment" WHERE "financialAccountId"=$1 AND "assetCode"=$2 AND "networkId" IS NOT DISTINCT FROM $3::text
 UNION ALL SELECT 1 FROM "Transaction" WHERE ("originFinancialAccountId"=$1 AND "bookingCurrency"=$2 AND "originNetworkId" IS NOT DISTINCT FROM $3::text) OR ("destinationFinancialAccountId"=$1 AND COALESCE("destinationCurrency","bookingCurrency")=$2 AND "destinationNetworkId" IS NOT DISTINCT FROM $3::text)
 UNION ALL SELECT 1 FROM "Transaction" movement CROSS JOIN LATERAL jsonb_array_elements(movement."fees"::jsonb) fee WHERE movement."originFinancialAccountId"=$1 AND upper(fee->>'assetCode')=$2 AND (fee->>'networkId') IS NOT DISTINCT FROM $3::text
 UNION ALL SELECT 1 FROM "FinancialAccountYield" WHERE "financialAccountId"=$1 AND "assetCode"=$2 AND $3::text IS NULL
 UNION ALL SELECT 1 FROM "LoanPayment" WHERE "financialAccountId"=$1 AND COALESCE("accountCurrency","currency")=$2 AND $3::text IS NULL
 ) history LIMIT 1`,
				[accountId, holding.assetCode, holding.networkId],
			);
			if (used)
				throw new HttpException(
					`O ativo ${holding.assetCode} possui histórico na conta e não pode ser removido`,
					409,
				);
			if (holding.networkId)
				await queryRawDecimal(
					`DELETE FROM "CryptoAccountHolding" WHERE "financialAccountId"=$1 AND "assetCode"=$2 AND "networkId"=$3`,
					[accountId, holding.assetCode, holding.networkId],
				);
			else
				await queryRawDecimal(
					`DELETE FROM "FinancialAccountAsset" WHERE "financialAccountId"=$1 AND "assetCode"=$2`,
					[accountId, holding.assetCode],
				);
		}
	}
	const currentKeys = new Set(current.map(holdingKey));
	for (const holding of declared) {
		const balance = holding.balance ?? "0";
		const units = decimalToUnits(balance, holding.assetCode);
		const existing = currentKeys.has(holdingKey(holding));
		if (holding.networkId)
			await queryRawDecimal(
				`INSERT INTO "CryptoAccountHolding" ("financialAccountId","assetCode","networkId") VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
				[accountId, holding.assetCode, holding.networkId],
			);
		else
			await queryRawDecimal(
				`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ($1,$2,0) ON CONFLICT ("financialAccountId","assetCode") DO NOTHING`,
				[accountId, holding.assetCode],
			);
		if (!existing && units !== 0n)
			await queryRawDecimal(
				`INSERT INTO "BalanceAdjustment" ("id","userId","financialAccountId","assetCode","networkId","balance","date","createdAt","updatedAt") SELECT $3,account."userId",account."id",$2,$5::text,$4::numeric,${businessDateSql},now(),now() FROM "FinancialAccount" account WHERE account."id"=$1`,
				[accountId, holding.assetCode, crypto.randomUUID(), balance, holding.networkId],
			);
	}
}
