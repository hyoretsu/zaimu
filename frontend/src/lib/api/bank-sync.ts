import type { BankSyncBinding } from "./domain";
import { deleteBankSync } from "./generated/api/clients/deleteBankSync";
import { deleteBankSyncConnectionsById } from "./generated/api/clients/deleteBankSyncConnectionsById";
import { getBankSync } from "./generated/api/clients/getBankSync";
import { getBankSyncConnectionsByIdAccountsByAccountIdCardCalendar } from "./generated/api/clients/getBankSyncConnectionsByIdAccountsByAccountIdCardCalendar";
import { getBankSyncConnectionsByIdAccountsByAccountIdTransactions } from "./generated/api/clients/getBankSyncConnectionsByIdAccountsByAccountIdTransactions";
import { getBankSyncCountries } from "./generated/api/clients/getBankSyncCountries";
import { getBankSyncProvidersByProviderInstitutions } from "./generated/api/clients/getBankSyncProvidersByProviderInstitutions";
import { getBankSyncSync } from "./generated/api/clients/getBankSyncSync";
import { postBankSyncConnections } from "./generated/api/clients/postBankSyncConnections";
import { postBankSyncConnectionsByIdReauthorize } from "./generated/api/clients/postBankSyncConnectionsByIdReauthorize";
import { postBankSyncConnectionsByIdRefresh } from "./generated/api/clients/postBankSyncConnectionsByIdRefresh";
import { postBankSyncSync } from "./generated/api/clients/postBankSyncSync";
import { putBankSyncConnectionsByIdBindings } from "./generated/api/clients/putBankSyncConnectionsByIdBindings";

export type BankSyncOverview = Awaited<ReturnType<typeof getBankSync>>["data"];
export type BankSyncStatus = Awaited<ReturnType<typeof getBankSyncSync>>["data"];
export type BankSyncRun = NonNullable<BankSyncStatus["run"]>;
export type BankSyncProvider = BankSyncOverview["providers"][number];
export type BankSyncCredentials = NonNullable<BankSyncProvider["credentials"]>;
export type BankSyncCredentialField = BankSyncCredentials["personal"];
export type BankSyncInstitution = Awaited<
	ReturnType<typeof getBankSyncProvidersByProviderInstitutions>
>["data"][number];
export type BankSyncConnectionInput = Parameters<typeof postBankSyncConnections>[0]["body"];

export type BankSyncReauthorizeInput = Parameters<typeof postBankSyncConnectionsByIdReauthorize>[0]["body"];

export const bankSyncApi = {
	cardCalendar: (connectionId: string, accountId: string) =>
		getBankSyncConnectionsByIdAccountsByAccountIdCardCalendar({
			path: { accountId, id: connectionId },
		}).then(result => result.data),
	connect: (body: BankSyncConnectionInput) => postBankSyncConnections({ body }).then(result => result.data),
	countries: () => getBankSyncCountries({}).then(result => result.data.countries),
	disconnect: (connectionId?: string) =>
		connectionId
			? deleteBankSyncConnectionsById({ path: { id: connectionId } }).then(result => result.data)
			: deleteBankSync({}).then(result => result.data),
	institutions: (provider: string) =>
		getBankSyncProvidersByProviderInstitutions({ path: { provider } }).then(result => result.data),
	overview: () => getBankSync({}).then(result => result.data),
	reauthorizeConnection: (connectionId: string, body: BankSyncReauthorizeInput) =>
		postBankSyncConnectionsByIdReauthorize({ body, path: { id: connectionId } }).then(
			result => result.data,
		),
	refreshConnection: (connectionId: string) =>
		postBankSyncConnectionsByIdRefresh({ path: { id: connectionId } }).then(result => result.data),
	remoteTransactions: (connectionId: string, accountId: string) =>
		getBankSyncConnectionsByIdAccountsByAccountIdTransactions({
			path: { accountId, id: connectionId },
		}).then(result => result.data),
	saveBinding: (
		connectionId: string,
		input: Pick<BankSyncBinding, "remoteAccountId" | "creditCardId" | "financialAccountId" | "paused">,
	) =>
		putBankSyncConnectionsByIdBindings({ body: input, path: { id: connectionId } }).then(
			result => result.data,
		),
	status: () => getBankSyncSync({}).then(result => result.data),
	sync: (force = false, full = false) =>
		postBankSyncSync({ body: { force, full } }).then(result => result.data),
};
