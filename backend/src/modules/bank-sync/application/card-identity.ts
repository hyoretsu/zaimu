import { executeRaw } from "~/shared/infra/sql";
import type { RemoteAccount } from "../domain/remote";

/**
 * Fills the card network and last four digits the bank reports, only where the card has none yet:
 * values the user typed always win over the provider's.
 */
export async function fillCardIdentity(creditCardId: string, account: RemoteAccount) {
	const network = account.cardNetwork ?? null;
	const lastFourDigits = account.lastFourDigits ?? null;
	if (!network && !lastFourDigits) return;
	await executeRaw(
		`UPDATE "CreditCard" SET "cardNetwork"=COALESCE("cardNetwork",$2::varchar), "lastFourDigits"=COALESCE("lastFourDigits",$3::varchar), "updatedAt"=now()
   WHERE "id"=$1 AND (("cardNetwork" IS NULL AND $2::varchar IS NOT NULL) OR ("lastFourDigits" IS NULL AND $3::varchar IS NOT NULL))`,
		[creditCardId, network, lastFourDigits],
	);
}
