import type { FinancialAccount } from "./api";

export type AccountType = FinancialAccount["type"];

export const ACCOUNT_TYPE_OPTIONS: { label: string; value: AccountType }[] = [
	{ label: "Conta corrente", value: "CHECKING" },
	{ label: "Poupança", value: "SAVINGS" },
	{ label: "Investimentos", value: "INVESTMENT" },
	{ label: "Dinheiro", value: "CASH" },
	{ label: "Cartão de crédito", value: "CREDIT_CARD" },
	{ label: "Pontos / cashback", value: "REWARDS" },
];

/** Types an institution offers; an empty or missing list means it offers every type. */
export function offeredAccountTypes(institution?: { accountTypes?: string[] | null } | null): AccountType[] {
	const offered = institution?.accountTypes ?? [];
	return ACCOUNT_TYPE_OPTIONS.map(option => option.value).filter(
		type => !offered.length || offered.includes(type),
	);
}

/** Types an institution can offer; cash is an account type without an institution. */
export const INSTITUTION_ACCOUNT_TYPE_OPTIONS = ACCOUNT_TYPE_OPTIONS.filter(
	option => option.value !== "CASH",
);
