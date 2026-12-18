import { dataService } from "@/lib/dataService";
import type { BankSyncConnectionSummary } from "./types";

type RemoteAccount = BankSyncConnectionSummary["remoteAccounts"][number];

// The bank feed carries no limit nor calendar: these match the account form's defaults and are edited afterwards.
const DEFAULT_STATEMENT_DAY = 10;
const DEFAULT_DUE_DAY = 17;

/** Creates the local account or card that mirrors a remote bank account and returns the id to bind. */
export async function createLocalDestination(account: RemoteAccount, bankName: string): Promise<string> {
	const created = await dataService.accounts.create({
		countryCode: "BR",
		creditCard:
			account.kind === "CREDIT"
				? {
						creditLimit: 0,
						dueDay: DEFAULT_DUE_DAY,
						paymentSuggestionsEnabled: true,
						statementDay: DEFAULT_STATEMENT_DAY,
						workingDueDate: false,
					}
				: undefined,
		institutionName: bankName,
		name: account.name,
		type:
			account.kind === "CREDIT"
				? "CREDIT_CARD"
				: account.kind === "INVESTMENT"
					? "SAVINGS"
					: "CHECKING",
		yieldCurrency: account.currencyCode,
	} as Parameters<typeof dataService.accounts.create>[0]);
	const target = account.kind === "CREDIT" ? created.creditCard?.id : created.id;
	if (!target) throw new Error("Não foi possível criar o destino automaticamente");
	return target;
}
