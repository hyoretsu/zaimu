import { closeDatabase, executeRaw, queryRaw, withRawTransaction } from "~/shared/infra/sql";

const help = `Remove rascunhos órfãos da sincronização bancária, diretamente no banco.

Uso: bun run bank-sync:repair-orphans [--user-id ID] [--apply]

Um rascunho órfão é um item de importação pendente (BANK_SYNC) que nenhum registro da sincronização acompanha
e cuja referência externa já pertence a outro registro (outro rascunho ou lançamento). Rascunhos editados
pelo usuário são mantidos (cartão: campos editados; conta: atualizado depois de criado). A conciliação
automática com uma compra não conta como edição. Lotes que ficarem vazios são apagados.

Sem --apply: simulação, nenhuma gravação.`;

const args = process.argv.slice(2);
if (args.includes("--help")) {
	console.log(help);
	process.exit(0);
}
const apply = args.includes("--apply");
const userId = args.includes("--user-id") ? args[args.indexOf("--user-id") + 1] : null;

const reference = (userIdColumn: string, accountColumn: string, identityColumn: string) =>
	`'banksync:' || encode(sha256(convert_to(${userIdColumn} || ':' || ${accountColumn} || ':' || ${identityColumn}, 'UTF8')), 'hex')`;

async function orphans(kind: "card" | "transaction") {
	const [item, batch, link] =
		kind === "card"
			? (["CreditCardImportItem", "CreditCardImport", "creditCardImportId"] as const)
			: (["TransactionImportItem", "TransactionImport", "transactionImportId"] as const);
	return queryRaw<{ batchId: string; edited: boolean; id: string }>(
		`SELECT i."id", i."${link}" AS "batchId", ${kind === "card" ? `COALESCE(jsonb_array_length(to_jsonb(i."editedFields")), 0) > 0` : `i."updatedAt" > i."createdAt" + interval '1 second'`} AS "edited"
		 FROM "${item}" i JOIN "${batch}" b ON b."id"=i."${link}"
		 WHERE b."provider"='BANK_SYNC' AND b."status"='PENDING' ${userId ? `AND b."userId"=$1` : ""}
		   AND NOT EXISTS (SELECT 1 FROM "BankSyncRecord" r WHERE r."reviewItemId"=i."id")
		   AND EXISTS (
		     SELECT 1 FROM "BankSyncRecord" r
		     WHERE r."userId"=b."userId" AND i."externalId" = ${reference('r."userId"', 'r."remoteAccountId"', 'r."identity"')}
		       AND (r."reviewItemId" IS NOT NULL OR r."state" IN ('APPLIED','IGNORED','DISCARDED')))`,
		userId ? [userId] : [],
	);
}

await withRawTransaction(async () => {
	for (const kind of ["card", "transaction"] as const) {
		const found = await orphans(kind);
		const removable = found.filter(row => !row.edited);
		console.log(
			`${kind}: ${found.length} órfãos, ${removable.length} removíveis, ${found.length - removable.length} editados mantidos`,
		);
		if (!apply || !removable.length) continue;
		const [item, batch, link, entity] =
			kind === "card"
				? ([
						"CreditCardImportItem",
						"CreditCardImport",
						"creditCardImportId",
						"CREDIT_CARD_IMPORT_ITEM",
					] as const)
				: ([
						"TransactionImportItem",
						"TransactionImport",
						"transactionImportId",
						"TRANSACTION_IMPORT_ITEM",
					] as const);
		const ids = removable.map(row => row.id);
		await executeRaw(`DELETE FROM "TagAssignment" WHERE "entityType"=$1 AND "entityId"=ANY($2::text[])`, [
			entity,
			ids,
		]);
		await executeRaw(`DELETE FROM "${item}" WHERE "id"=ANY($1::text[])`, [ids]);
		const batches = [...new Set(removable.map(row => row.batchId))];
		const gone = await queryRaw<{ id: string }>(
			`DELETE FROM "${batch}" b WHERE b."id"=ANY($1::text[]) AND NOT EXISTS (SELECT 1 FROM "${item}" i WHERE i."${link}"=b."id") RETURNING b."id"`,
			[batches],
		);
		console.log(`${kind}: ${gone.length} lotes vazios apagados`);
	}
	if (!apply) console.log("Simulação: nada foi gravado. Use --apply.");
});
await closeDatabase();
