import { queryRaw } from "~/shared/infra/sql";
import type { VisibleNetwork } from "./visible-network";

export type NetworkCatalogRow = VisibleNetwork & { userId: string | null };

/** Approved networks plus the viewer's own suggestions; admins see every network. */
export function listNetworkCatalog(userId: string, admin = false) {
	return queryRaw<NetworkCatalogRow>(
		`SELECT "id","name","normalizedName","status","version","userId" FROM "CryptoNetwork"
		 WHERE "status"='APPROVED' OR ($2 AND "status"<>'MERGED') OR ("userId"=$1 AND "status" IN ('PENDING','REJECTED_PRIVATE'))
		 ORDER BY "normalizedName","id"`,
		[userId, admin],
	);
}
