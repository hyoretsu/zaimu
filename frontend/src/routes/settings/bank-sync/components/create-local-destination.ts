import { cardLastFourDigits, normalizeCardNetwork } from "@zaimu/finance/card-identity";
import { bankSyncApi } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import type { BankSyncConnectionSummary } from "./types";

type RemoteAccount = BankSyncConnectionSummary["remoteAccounts"][number];

// Used only when the bank reports no bill yet: these match the account form's defaults and are edited afterwards.
const DEFAULT_STATEMENT_DAY = 10;
const DEFAULT_DUE_DAY = 17;

/** Splits the bank's card name into the name proper plus the network and last four digits it embeds. */
function splitCardName(name: string) {
	const tokens = name.trim().split(/\s+/);
	const last = tokens.at(-1);
	const lastFourDigits =
		tokens.length > 1 && last && /^[\d*]+$/.test(last) ? cardLastFourDigits(last) : null;
	if (lastFourDigits) tokens.pop();
	const networkIndex = tokens.findIndex(token => {
		const network = normalizeCardNetwork(token === "MC" ? "MASTERCARD" : token);
		return network !== null && network !== "OTHER";
	});
	const cardNetwork =
		networkIndex >= 1 || (networkIndex === 0 && tokens.length > 1)
			? normalizeCardNetwork(tokens[networkIndex] === "MC" ? "MASTERCARD" : tokens[networkIndex])
			: null;
	if (cardNetwork) tokens.splice(networkIndex, 1);
	return { cardNetwork, lastFourDigits, name: tokens.join(" ") || name };
}

/** Drops the "branch-number" the bank appends to an account's name; a name that is just the bank's becomes null. */
function bankAccountName(account: RemoteAccount, bankName: string) {
	const { accountNumber, branchCode } = account;
	const identification = accountNumber
		? branchCode
			? `${branchCode}-${accountNumber}`
			: accountNumber
		: null;
	const name = identification
		? account.name.replace(identification, "").replace(/\s+/g, " ").trim()
		: account.name.trim();
	return !name || name.toLowerCase() === bankName.trim().toLowerCase() ? null : name;
}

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
	const bank = account.kind === "BANK" || account.kind === "INVESTMENT";
	const identity = account.kind === "CREDIT" ? splitCardName(account.name) : null;
	const created = await dataService.accounts.create({
		accountNumber: account.kind === "BANK" ? account.accountNumber : undefined,
		branchCode: account.kind === "BANK" ? account.branchCode : undefined,
		countryCode: "BR",
		creditCard:
			account.kind === "CREDIT"
				? {
						cardNetwork: identity?.cardNetwork,
						creditLimit: 0,
						dueDay: calendar?.dueDay ?? DEFAULT_DUE_DAY,
						lastFourDigits: identity?.lastFourDigits,
						paymentSuggestionsEnabled: true,
						statementDay: calendar?.statementDay ?? DEFAULT_STATEMENT_DAY,
						workingDueDate: false,
					}
				: undefined,
		institutionName: connection.bankName,
		name: bank ? bankAccountName(account, connection.bankName) : (identity?.name ?? account.name),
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
