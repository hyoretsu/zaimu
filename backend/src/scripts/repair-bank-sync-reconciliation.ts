import type { Binding } from "~/modules/bank-sync/application/candidates";
import { processRecord } from "~/modules/bank-sync/application/process-record";
import { indexTwins, type RecordContext } from "~/modules/bank-sync/application/record-context";
import { SYNC_NAMESPACES } from "~/modules/bank-sync/application/sync";
import { YieldRecalculations } from "~/modules/bank-sync/application/yield-recalculations";
import type { NormalizedRecord } from "~/modules/bank-sync/domain/normalize";
import { withShareRecipients } from "~/shared/infra/cache/worker-cache-commands";
import { withWorkerCacheWrite } from "~/shared/infra/cache/worker-cache-write";
import { closeDatabase, executeRaw, queryRaw, withRawTransaction } from "~/shared/infra/sql";

const help = `Corrige conciliações da sincronização bancária já gravadas, diretamente no banco.

Uso: bun run bank-sync:repair [--user-id ID] [--apply]

1. Lançamentos de conta que absorveram vários registros do banco (mesmo valor/dia) e nunca foram editados
   são excluídos junto com seus registros; os registros voltam a ser processados e geram um lançamento cada.
2. Pendências da sincronização que hoje só têm uma correspondência (ou rendimentos) são conciliadas.
   Pendências editadas pelo usuário e lançamentos editados permanecem como estão.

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
	const merged = await queryRaw<{ localId: string; ids: string[]; unedited: boolean }>(
		`SELECT r."localId", array_agg(r."id" ORDER BY r."id") AS "ids",
   bool_and(t."recurrenceId" IS NULL AND NOT EXISTS (SELECT 1 FROM "TagAssignment" a WHERE a."entityId"=t."id") AND NOT EXISTS (SELECT 1 FROM "DebtSplit" d WHERE d."transactionId"=t."id") AND t."updatedAt"=t."createdAt" AND t."description"=r."snapshot"->>'description') AS "unedited"
   FROM "BankSyncRecord" r JOIN "Transaction" t ON t."id"=r."localId" WHERE r."state"='APPLIED' AND r."localKind"='TRANSACTION' ${scope}
   GROUP BY r."localId" HAVING count(*)>1`,
		values,
	);
	console.log(`Lançamentos que absorveram vários registros: ${merged.length}`);
	const removed: Row[] = [];
	for (const group of merged) {
		console.log(
			`- ${group.localId} (${group.ids.length} registros)${group.unedited ? "" : " editado: mantido"}`,
		);
		if (!group.unedited) continue;
		const rows = await queryRaw<Row>(
			`SELECT "id","userId","remoteAccountId","snapshot" FROM "BankSyncRecord" WHERE "id"=ANY($1::text[])`,
			[group.ids],
		);
		if (apply) {
			await withRawTransaction(async () => {
				await executeRaw(`DELETE FROM "BankSyncRecord" WHERE "id"=ANY($1::text[])`, [group.ids]);
				await executeRaw(`DELETE FROM "Transaction" WHERE "id"=$1`, [group.localId]);
			});
		}
		removed.push(...rows);
	}
	const reviews = await queryRaw<Row>(
		`SELECT r."id", r."userId", r."remoteAccountId", r."snapshot" FROM "BankSyncRecord" r JOIN "BankSyncBinding" b ON b."remoteAccountId"=r."remoteAccountId" AND b."creditCardId" IS NULL WHERE r."state"='REVIEW' ${scope} ORDER BY r."snapshot"->>'date', r."id"`,
		values,
	);
	console.log(`Pendências da sincronização em contas: ${reviews.length}`);
	if (!apply) return console.log("Simulação: nada foi gravado. Use --apply para corrigir.");
	const yields = new YieldRecalculations();
	console.log("Reprocessados após exclusão:", await reprocess(removed, yields));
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
