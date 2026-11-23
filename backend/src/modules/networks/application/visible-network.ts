import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";

export interface VisibleNetwork extends Record<string, unknown> {
	id: string;
	name: string;
	normalizedName: string;
	status: string;
	version: number;
}

/** A network is visible when approved, or while it is the viewer's own pending suggestion. */
export async function visibleNetwork(userId: string, id: string): Promise<VisibleNetwork> {
	const [network] = await queryRaw<VisibleNetwork>(
		`SELECT "id","name","normalizedName","status","version" FROM "CryptoNetwork" WHERE "id"=$1 AND ("status"='APPROVED' OR "userId"=$2)`,
		[id, userId],
	);
	if (!network) throw new HttpException("Rede não encontrada", 404);
	return network;
}
