import { queryRaw } from "~/shared/infra/sql";

export interface PendingImportSummary {
	creditCardId: string;
	dueDate: string;
	fileName: string;
	id: string;
	pendingItemCount: number;
	statementDate: string;
}

/** Pending card imports the user can review, own or shared; `importIds` narrows them to those imports. */
export function pendingImportSummaries(userId: string, importIds?: readonly string[]) {
	return queryRaw<PendingImportSummary & Record<string, unknown>>(
		`SELECT import."id", import."fileName", import."creditCardId",
				to_char(import."statementDate", 'YYYY-MM-DD') AS "statementDate",
				to_char(import."dueDate", 'YYYY-MM-DD') AS "dueDate",
				count(item."id")::integer AS "pendingItemCount"
			 FROM "CreditCardImport" import
			 LEFT JOIN "CreditCardImportItem" item ON item."creditCardImportId" = import."id"
			 JOIN "CreditCard" card ON card."id" = import."creditCardId"
			 WHERE (import."userId" = $1 OR public.zaimu_shared_access($1, 'CreditCard', to_jsonb(card))) AND import."status" = 'PENDING'${importIds ? ` AND import."id" = ANY($2)` : ""}
			 GROUP BY import."id", import."fileName", import."createdAt"
			 ORDER BY "pendingItemCount" ASC, import."createdAt" DESC`,
		importIds ? [userId, [...importIds]] : [userId],
	);
}
