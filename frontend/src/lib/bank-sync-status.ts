export const pendingAuthorizationStatuses = ["AWAITING_AUTHORIZATION", "AUTHORIZATION_STARTED"] as const;

const connectionStatusLabels: Record<string, string> = {
	AUTHORISED: "Autorizada",
	AUTHORIZATION_STARTED: "Autorização em andamento no banco",
	AUTHORIZED: "Autorizada",
	AWAITING_AUTHORIZATION: "Aguardando autorização no banco",
	EXPIRED: "Autorização expirada",
	REJECTED: "Autorização recusada",
	REVOKED: "Autorização revogada",
};

export function isPendingAuthorization(status: string) {
	return (pendingAuthorizationStatuses as readonly string[]).includes(status);
}

export function isAuthorized(status: string) {
	return status === "AUTHORISED" || status === "AUTHORIZED";
}

export function bankSyncStatusLabel(status: string) {
	return connectionStatusLabels[status] ?? status;
}
