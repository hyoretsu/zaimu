import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import { normalizeInstitutionName } from "@/lib/financial-institution";

const providerInstitutionNames = {
	BANCO_DO_BRASIL: ["Banco do Brasil"],
	BANCO_PAN: ["Banco PAN", "Pan"],
	BTG_PACTUAL: ["BTG Pactual", "Banco BTG Pactual", "BTG"],
	INTER: ["Banco Inter", "Inter"],
	MERCADO_PAGO: ["Mercado Pago"],
	NUBANK: ["Nubank"],
	PICPAY: ["PicPay"],
} as const;

export type TransactionImportProvider = keyof typeof providerInstitutionNames;

export function getTransactionImportProvider(institution?: FinancialInstitution | null) {
	if (!institution) return undefined;
	const names = [institution.name, ...(institution.aliases ?? [])].map(normalizeInstitutionName);
	return (Object.keys(providerInstitutionNames) as TransactionImportProvider[]).find(provider =>
		providerInstitutionNames[provider].some(alias => names.includes(normalizeInstitutionName(alias))),
	);
}

export function supportsTransactionImport(account: FinancialAccount) {
	return (
		account.type !== "CREDIT_CARD" &&
		account.type !== "REWARDS" &&
		account.type !== "CRYPTO" &&
		!!getTransactionImportProvider(account.institution)
	);
}

export function getSelectableImportAccounts(
	accounts: FinancialAccount[],
	institutions: FinancialInstitution[],
	institutionId: string,
) {
	const supportedIds = new Set(
		institutions
			.filter(institution => getTransactionImportProvider(institution))
			.map(institution => institution.id),
	);
	return accounts.filter(
		account =>
			supportsTransactionImport(account) &&
			!!account.institution &&
			supportedIds.has(account.institution.id) &&
			(!institutionId || account.institution.id === institutionId),
	);
}
