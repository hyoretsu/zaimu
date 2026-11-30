import { HttpException } from "~/shared/errors";
import { db, executeStatement, queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { cleanupItemTags, getImport, markStatementAsFullySynced } from "./import-service";

/**
 * Discards one item of a pending batch without importing it. Discarded items count as resolved: when
 * none remain the batch closes and the statement is marked as fully synchronized, exactly as after
 * approving the last item. An item that other items of the batch still depend on cannot be discarded.
 */
export async function discardImportItem(
	userId: string,
	importId: string,
	itemId: string,
): Promise<{ remaining: number; status: "APPROVED" | "PENDING" }> {
	return withRawTransaction(async () => {
		await queryRaw(`SELECT "id" FROM "CreditCardImport" WHERE "id"=$1 AND "userId"=$2 FOR UPDATE`, [
			importId,
			userId,
		]);
		const creditCardImport = await getImport(userId, importId);
		if (creditCardImport.status !== "PENDING") throw new HttpException("Importação já finalizada", 400);
		const [item] = await queryRaw<{ id: string }>(
			`SELECT "id" FROM "CreditCardImportItem" WHERE "id"=$1 AND "creditCardImportId"=$2`,
			[itemId, importId],
		);
		if (!item) throw new HttpException("Item da importação não encontrado", 404);
		const [dependent] = await queryRaw<{ id: string }>(
			`SELECT "id" FROM "CreditCardImportItem" WHERE "creditCardImportId"=$1 AND "id"<>$2
			 AND (starts_with("description", $3) OR "refundReview"->>'purchaseId'=$4) LIMIT 1`,
			[importId, itemId, `[import-source:${itemId}] `, `pending:${itemId}`],
		);
		if (dependent)
			throw new HttpException("Outros itens da fatura dependem deste item; descarte-os primeiro", 409);
		await cleanupItemTags([itemId]);
		await executeStatement(
			db.sql.public.CreditCardImportItem.delete()
				.where((fields, functions) => functions.eq(fields.id, itemId))
				.build(),
		);
		const [{ count } = { count: "0" }] = await queryRaw<{ count: string }>(
			`SELECT COUNT(*) AS "count" FROM "CreditCardImportItem" WHERE "creditCardImportId"=$1`,
			[importId],
		);
		const remaining = Number(count);
		if (remaining > 0) return { remaining, status: "PENDING" as const };
		await executeStatement(
			db.sql.public.CreditCardImport.update({ status: "APPROVED", updatedAt: new Date() })
				.where((fields, functions) => functions.eq(fields.id, importId))
				.build(),
		);
		await markStatementAsFullySynced(creditCardImport);
		return { remaining, status: "APPROVED" as const };
	});
}
