import type { OpenFinanceBinding } from "./domain";
import { deleteOpenFinance } from "./generated/api/clients/deleteOpenFinance";
import { deleteOpenFinanceConnectionsById } from "./generated/api/clients/deleteOpenFinanceConnectionsById";
import { getOpenFinance } from "./generated/api/clients/getOpenFinance";
import { getOpenFinanceSync } from "./generated/api/clients/getOpenFinanceSync";
import { postOpenFinanceConnections } from "./generated/api/clients/postOpenFinanceConnections";
import { postOpenFinanceConnectionsDiscover } from "./generated/api/clients/postOpenFinanceConnectionsDiscover";
import { postOpenFinanceSync } from "./generated/api/clients/postOpenFinanceSync";
import { putOpenFinanceConnectionsByIdBindings } from "./generated/api/clients/putOpenFinanceConnectionsByIdBindings";
import { putOpenFinanceCredentials } from "./generated/api/clients/putOpenFinanceCredentials";

export const openFinanceApi = {
	addConnection: (itemId: string) =>
		postOpenFinanceConnections({ body: { itemId } }).then(result => result.data),
	configuration: () => getOpenFinance({}).then(result => result.data),
	disconnect: (connectionId?: string) =>
		connectionId
			? deleteOpenFinanceConnectionsById({ path: { id: connectionId } }).then(result => result.data)
			: deleteOpenFinance({}).then(result => result.data),
	discoverConnections: () => postOpenFinanceConnectionsDiscover({}).then(result => result.data),
	saveBinding: (
		connectionId: string,
		input: Pick<OpenFinanceBinding, "remoteAccountId" | "creditCardId" | "financialAccountId" | "paused">,
	) =>
		putOpenFinanceConnectionsByIdBindings({ body: input, path: { id: connectionId } }).then(
			result => result.data,
		),
	saveCredentials: (clientId: string, clientSecret: string) =>
		putOpenFinanceCredentials({ body: { clientId, clientSecret } }).then(result => result.data),
	status: () => getOpenFinanceSync({}).then(result => result.data),
	sync: (force = false) => postOpenFinanceSync({ body: { force } }).then(result => result.data),
};
