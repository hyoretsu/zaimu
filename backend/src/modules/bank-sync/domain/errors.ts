import { HttpException } from "~/shared/errors";

/** The provider refused to create a consent because one already exists for the same bank and person. */
export class ConnectionConflict extends Error {
	constructor(
		readonly reason: "ALREADY_AUTHORISED" | "LINK_ACTIVE" | "IN_PROGRESS",
		readonly externalId: string | null,
		readonly availableAt: string | null,
	) {
		super("Conexão já existente no provedor");
		this.name = "ConnectionConflict";
	}
}
/** Upstream resource missing (e.g. consent already removed). Never carries upstream bodies. */
export class RemoteNotFound extends HttpException {
	constructor() {
		super("Recurso não encontrado no provedor bancário", 422);
	}
}
export class RemoteRateLimited extends HttpException {
	constructor(readonly retryAfterSeconds: number) {
		super("Limite de consultas ao provedor bancário atingido. Tente novamente mais tarde.", 429);
	}
}
