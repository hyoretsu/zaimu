import { registerAssetDecimals } from "@zaimu/finance/money";
import { ensureAccountAssetCatalog } from "~/modules/accounts/application/account-assets";
import { cryptoAccountRejection } from "~/modules/auth/ownership";
import { visibleNetwork } from "~/modules/networks/application/visible-network";
import { HttpException } from "~/shared/errors";
import { executeRaw, queryRaw } from "~/shared/infra/sql";

export type TransactionKind = "EXPENSE" | "INCOME" | "TRANSFER";

export interface NetworkAwareFee {
	amount: number | string;
	assetCode?: string;
	name?: string;
	networkId?: string | null;
	type?: "FIXED" | "PERCENTAGE";
}

export interface TransactionNetworkInput {
	userId: string;
	type: TransactionKind;
	originAccountId?: string | null;
	destinationAccountId?: string | null;
	originNetworkId?: string | null;
	destinationNetworkId?: string | null;
	/** Currency of the principal as typed; fees without an asset are paid in it. */
	currency: string;
	bookingCurrency: string;
	destinationCurrency?: string | null;
	fees?: readonly NetworkAwareFee[];
	/** Card payments and recurrences are fiat-only: they cannot touch crypto accounts. */
	fiatOnly?: boolean;
}

/** Catalog entry of an asset, registering crypto decimals so exact amounts can be parsed. */
export async function resolveAssetKind(assetCode: string): Promise<"CRYPTO" | "FIAT"> {
	const code = assetCode.toUpperCase();
	await ensureAccountAssetCatalog(code);
	const [asset] = await queryRaw<{ decimals: number; kind: "CRYPTO" | "FIAT" }>(
		`SELECT "kind","decimals" FROM "Asset" WHERE "code"=$1`,
		[code],
	);
	if (!asset) throw new HttpException("Ativo inválido", 400);
	if (asset.kind === "CRYPTO") registerAssetDecimals(code, asset.decimals);
	return asset.kind;
}

export async function accountTypesById(accountIds: readonly (string | null | undefined)[]) {
	const ids = [...new Set(accountIds.filter((id): id is string => Boolean(id)))];
	if (!ids.length) return new Map<string, string>();
	const rows = await queryRaw<{ id: string; type: string }>(
		`SELECT "id","type"::text AS "type" FROM "FinancialAccount" WHERE "id"=ANY($1::varchar[])`,
		[ids],
	);
	return new Map(rows.map(row => [row.id, row.type]));
}

/** Holdings are declared lazily: the first movement of an asset on a network adds it to the account. */
export async function attachCryptoHolding(accountId: string, assetCode: string, networkId: string) {
	await executeRaw(
		`INSERT INTO "CryptoAccountHolding" ("financialAccountId","assetCode","networkId") VALUES ($1,$2,$3) ON CONFLICT ("financialAccountId","assetCode","networkId") DO NOTHING`,
		[accountId, assetCode.toUpperCase(), networkId],
	);
}

/** Resolves and declares the crypto asset an account side moves on a network. */
export async function resolveCryptoSideAsset(
	accountId: string,
	requestedAsset: string | undefined,
	networkId: string | null | undefined,
	userId: string,
) {
	if (!requestedAsset) throw new HttpException("Informe o ativo cripto da conta", 400);
	const assetCode = requestedAsset.toUpperCase();
	if ((await resolveAssetKind(assetCode)) !== "CRYPTO")
		throw new HttpException("Contas cripto aceitam apenas ativos cripto", 400);
	if (!networkId) throw new HttpException("Informe a rede da movimentação cripto", 400);
	await visibleNetwork(userId, networkId);
	await attachCryptoHolding(accountId, assetCode, networkId);
	return assetCode;
}

/** A fiat account only denominates fiat assets, never on a network. */
export async function assertFiatSide(assetCode: string | undefined, networkId?: string | null) {
	if (networkId) throw new HttpException("Contas que não são cripto não aceitam rede", 400);
	if (assetCode && (await resolveAssetKind(assetCode)) === "CRYPTO")
		throw new HttpException("Ativos cripto exigem uma conta cripto", 400);
}

async function checkSide(
	label: "destino" | "origem",
	accountId: string | null | undefined,
	accountType: string | undefined,
	assetCode: string,
	networkId: string | null | undefined,
	userId: string,
) {
	if (!accountId || !accountType) {
		if (networkId) throw new HttpException(`A rede de ${label} exige uma conta de ${label}`, 400);
		return null;
	}
	if (accountType === "CRYPTO") {
		await resolveCryptoSideAsset(accountId, assetCode, networkId, userId);
		return networkId ?? null;
	}
	await assertFiatSide(assetCode, networkId);
	return null;
}

/**
 * Application-layer mirror of the Transaction denomination trigger: crypto sides carry a crypto asset and a
 * visible network, other sides are fiat without a network. Fees debit the origin account.
 */
export async function resolveTransactionNetworks(input: TransactionNetworkInput) {
	const types = await accountTypesById([input.originAccountId, input.destinationAccountId]);
	const originType = input.originAccountId ? types.get(input.originAccountId) : undefined;
	const destinationType = input.destinationAccountId ? types.get(input.destinationAccountId) : undefined;
	if (input.fiatOnly && (originType === "CRYPTO" || destinationType === "CRYPTO"))
		throw new HttpException(cryptoAccountRejection, 400);
	const bookingCurrency = input.bookingCurrency.toUpperCase();
	const destinationCurrency = (input.destinationCurrency ?? bookingCurrency).toUpperCase();
	const originNetworkId = await checkSide(
		"origem",
		input.originAccountId,
		originType,
		bookingCurrency,
		input.originNetworkId,
		input.userId,
	);
	const destinationNetworkId = await checkSide(
		"destino",
		input.destinationAccountId,
		destinationType,
		destinationCurrency,
		input.destinationNetworkId,
		input.userId,
	);
	if (
		input.originAccountId &&
		input.originAccountId === input.destinationAccountId &&
		bookingCurrency === destinationCurrency &&
		originNetworkId === destinationNetworkId
	)
		throw new HttpException(
			"Origem e destino não podem ser a mesma conta com o mesmo ativo e a mesma rede",
			409,
		);
	for (const fee of input.fees ?? []) {
		const feeAsset = (fee.assetCode ?? input.currency).toUpperCase();
		if ((await resolveAssetKind(feeAsset)) === "FIAT") {
			if (fee.networkId) throw new HttpException("Taxas em moeda fiat não aceitam rede", 400);
			if (originType === "CRYPTO")
				throw new HttpException("Taxa em moeda fiat exige conta de origem que não seja cripto", 400);
			continue;
		}
		if (originType !== "CRYPTO" || !input.originAccountId)
			throw new HttpException("Taxa em cripto exige conta de origem cripto", 400);
		if (!fee.networkId) throw new HttpException(`Informe a rede da taxa em ${feeAsset}`, 400);
		await visibleNetwork(input.userId, fee.networkId);
		// A fee in the booked asset is folded into the origin debit, so it can only live on the origin network.
		if (feeAsset === bookingCurrency && fee.networkId !== originNetworkId)
			throw new HttpException("A taxa no mesmo ativo da movimentação deve usar a rede de origem", 409);
		await attachCryptoHolding(input.originAccountId, feeAsset, fee.networkId);
	}
	return { destinationNetworkId, originNetworkId };
}
