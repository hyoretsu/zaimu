/** Polp Open Finance v2 (Celcoin) REST API: https://polp.com.br/docs/celcoin */
export const POLP_API_BASE_URL = "https://api.polp.com.br/api/v2";

export interface PolpCredentials {
	client: string;
	secret: string;
}

/** The sandbox mirrors every v2 route under `/sandbox`, with the same credentials and no billing. */
export const polpApiBaseUrl = (sandbox = false) => `${POLP_API_BASE_URL}${sandbox ? "/sandbox" : ""}`;

export const polpAuthHeaders = ({ client, secret }: PolpCredentials) => ({
	"x-api-client": client,
	"x-api-secret": secret,
});
