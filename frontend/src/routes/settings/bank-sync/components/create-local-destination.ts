import { bankSyncApi } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import type { BankSyncConnectionSummary } from "./types";

type RemoteAccount = BankSyncConnectionSummary["remoteAccounts"][number];

// Used only when the bank reports no bill yet: these match the account form's defaults and are edited afterwards.
const DEFAULT_STATEMENT_DAY = 10;
const DEFAULT_DUE_DAY = 17;

/** Creates the local account or card that mirrors a remote bank account and returns the id to bind. */
export async function createLocalDestination(
	account: RemoteAccount,
	connection: BankSyncConnectionSummary,
): Promise<string> {
	// Closing and due day come from the bank's latest bill; a failed lookup falls back to the defaults.
	const calendar =
		account.kind === "CREDIT"
			? await bankSyncApi.cardCalendar(connection.id, account.id).catch(() => null)
			: null;
	const created = await dataService.accounts.create({
		countryCode: "BR",
		creditCard:
			account.kind === "CREDIT"
				? {
						creditLimit: 0,
						dueDay: calendar?.dueDay ?? DEFAULT_DUE_DAY,
						paymentSuggestionsEnabled: true,
						statementDay: calendar?.statementDay ?? DEFAULT_STATEMENT_DAY,
						workingDueDate: false,
					}
				: undefined,
		institutionName: connection.bankName,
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
