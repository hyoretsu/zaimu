import type { Binding } from "~/modules/bank-sync/application/candidates";
import { processRecord } from "~/modules/bank-sync/application/process-record";
import { indexTwins, type RecordContext } from "~/modules/bank-sync/application/record-context";
import { SYNC_NAMESPACES } from "~/modules/bank-sync/application/sync";
import { YieldRecalculations } from "~/modules/bank-sync/application/yield-recalculations";
import { externalReference, type NormalizedRecord } from "~/modules/bank-sync/domain/normalize";
import { withShareRecipients } from "~/shared/infra/cache/worker-cache-commands";
import { withWorkerCacheWrite } from "~/shared/infra/cache/worker-cache-write";
import { closeDatabase, executeRaw, queryRaw, withRawTransaction } from "~/shared/infra/sql";

const help = `Corrige conciliações da sincronização bancária já gravadas, diretamente no banco.

Uso: bun run bank-sync:repair [--user-id ID] [--apply]

1. Lançamentos de conta que absorveram mais de um registro da mesma conta do banco (uma transferência admite
   um por conta) ficam com o registro de mesmo horário; os demais são desvinculados e voltam a ser
   processados, gerando um lançamento cada. O lançamento mantido e suas edições não são alterados.
2. Pendências da sincronização que hoje só têm uma correspondência (ou rendimentos) são conciliadas.
   Pendências editadas pelo usuário permanecem como estão.

Sem --apply: simulação, nenhuma gravação. Usa os registros já guardados; não consulta o banco (Polp).`;

interface Row extends Record<string, unknown> {
	id: string;
	userId: string;
	remoteAccountId: string;
	snapshot: NormalizedRecord;
}
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const userFilter = args.includes("--user-id") ? args[args.indexOf("--user-id") + 1] : null;

async function bindingOf(row: Row) {
	const [binding] = await queryRaw<Binding>(
		`SELECT b.* FROM "BankSyncBinding" b JOIN "BankSyncConnection" c ON c."id"=b."connectionId" WHERE c."userId"=$1 AND b."remoteAccountId"=$2 AND NOT b."paused" AND b."creditCardId" IS NULL`,
		[row.userId, row.remoteAccountId],
	);
	return binding ?? null;
}
async function reprocess(rows: Row[], yields: YieldRecalculations) {
	const claimed = new Set<string>();
	const outcomes: Record<string, number> = {};
	const twinsOf = indexTwins(rows.map(row => row.snapshot));
	for (const row of rows) {
		const binding = await bindingOf(row);
		if (!binding) continue;
		const context: RecordContext = { claimed, twins: twinsOf(row.snapshot) };
		const affected = await withShareRecipients([row.userId]);
		const outcome = await withWorkerCacheWrite(affected, SYNC_NAMESPACES, () =>
			withRawTransaction(async () => {
				await queryRaw('SELECT "userId" FROM "BankSyncConfig" WHERE "userId"=$1 FOR UPDATE', [
					row.userId,
				]);
				return processRecord(row.userId, binding, row.snapshot, yields, context);
			}),
		);
		outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
	}
	return outcomes;
}

async function main() {
	if (args.includes("--help")) return console.log(help);
	const scope = userFilter ? 'AND r."userId"=$1' : "";
	const values = userFilter ? [userFilter] : [];
	const merged = await queryRaw<{ localId: string; time: string | null; rows: Row[] }>(
		`SELECT t."id" AS "localId", t."time" AS "time",
   json_agg(json_build_object('id', r."id", 'userId', r."userId", 'remoteAccountId', r."remoteAccountId", 'snapshot', r."snapshot") ORDER BY r."id") AS "rows"
   FROM "BankSyncRecord" r JOIN "Transaction" t ON t."id"=r."localId" WHERE r."state"='APPLIED' AND r."localKind"='TRANSACTION' ${scope}
   GROUP BY t."id", r."remoteAccountId" HAVING count(*) > 1`,
		values,
	);
	console.log(`Lançamentos que absorveram registros demais: ${merged.length}`);
	const detached: Row[] = [];
	for (const group of merged) {
		// The record the entry was built from (same time) keeps it; the others each get an entry of their own.
		const ordered = [...group.rows].sort(
			(a, b) => Number(b.snapshot.time === group.time) - Number(a.snapshot.time === group.time),
		);
		const extra = ordered.slice(1);
		console.log(
			`- ${group.localId} (${group.rows.length} registros da mesma conta): ${extra.length} desvinculados`,
		);
		if (apply)
			await withRawTransaction(async () => {
				for (const row of extra)
					await executeRaw(
						`DELETE FROM "TransactionExternalReference" WHERE "transactionId"=$1 AND "externalId"=ANY($2::text[])`,
						[
							group.localId,
							row.snapshot.aliases.map(alias =>
								externalReference(row.userId, row.remoteAccountId, alias),
							),
						],
					);
				await executeRaw(
					`UPDATE "BankSyncRecord" SET "state"='NEW', "localKind"=NULL, "localId"=NULL, "appliedSnapshot"=NULL, "updatedAt"=now() WHERE "id"=ANY($1::text[])`,
					[extra.map(row => row.id)],
				);
			});
		detached.push(...extra);
	}
	const reviews = await queryRaw<Row>(
		`SELECT r."id", r."userId", r."remoteAccountId", r."snapshot" FROM "BankSyncRecord" r JOIN "BankSyncBinding" b ON b."remoteAccountId"=r."remoteAccountId" AND b."creditCardId" IS NULL WHERE r."state"='REVIEW' ${scope} ORDER BY r."snapshot"->>'date', r."id"`,
		values,
	);
	console.log(`Pendências da sincronização em contas: ${reviews.length}`);
	if (!apply) return console.log("Simulação: nada foi gravado. Use --apply para corrigir.");
	const yields = new YieldRecalculations();
	console.log("Reprocessados após desvincular:", await reprocess(detached, yields));
	console.log("Pendências reavaliadas:", await reprocess(reviews, yields));
	await yields.flush(`bank-sync-repair:${crypto.randomUUID()}`);
	const [left] = await queryRaw<{ count: number }>(
		`SELECT count(*)::integer AS "count" FROM "BankSyncRecord" WHERE "state"='REVIEW'`,
	);
	console.log(`Pendências restantes (todas): ${left.count}`);
}

try {
	await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
} finally {
	await closeDatabase();
}
