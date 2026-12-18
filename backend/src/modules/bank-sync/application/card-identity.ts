import { queryRaw } from "~/shared/infra/sql";
import type { RemoteAccount } from "../domain/remote";

/**
 * Fills the card network and last four digits the bank reports, only where the card has none yet:
 * values the user typed always win over the provider's. Resolves whether the card changed.
 */
export async function fillCardIdentity(creditCardId: string, account: RemoteAccount) {
	const network = account.cardNetwork ?? null;
	const lastFourDigits = account.lastFourDigits ?? null;
	if (!network && !lastFourDigits) return false;
	const updated = await queryRaw<{ id: string }>(
		`UPDATE "CreditCard" SET "cardNetwork"=COALESCE("cardNetwork",$2::varchar), "lastFourDigits"=COALESCE("lastFourDigits",$3::varchar), "updatedAt"=now()
   WHERE "id"=$1 AND (("cardNetwork" IS NULL AND $2::varchar IS NOT NULL) OR ("lastFourDigits" IS NULL AND $3::varchar IS NOT NULL)) RETURNING "id"`,
		[creditCardId, network, lastFourDigits],
	);
	return updated.length > 0;
}

/**
 * Fills the branch code and account number the bank reports, only where the account has none yet:
 * values the user typed always win over the provider's. Resolves whether the account changed.
 */
export async function fillAccountIdentity(financialAccountId: string, account: RemoteAccount) {
	const branchCode = account.branchCode ?? null;
	const accountNumber = account.accountNumber ?? null;
	if (!branchCode && !accountNumber) return false;
	const updated = await queryRaw<{ id: string }>(
		`UPDATE "FinancialAccount" SET "branchCode"=COALESCE("branchCode",$2::varchar), "accountNumber"=COALESCE("accountNumber",$3::varchar), "updatedAt"=now()
   WHERE "id"=$1 AND (("branchCode" IS NULL AND $2::varchar IS NOT NULL) OR ("accountNumber" IS NULL AND $3::varchar IS NOT NULL)) RETURNING "id"`,
		[financialAccountId, branchCode, accountNumber],
	);
	return updated.length > 0;
}
