import { handleBankSyncSync } from "~/modules/bank-sync/application/sync";
import { bankSyncAvailable } from "~/modules/bank-sync/infra/providers";
import { createEventEnvelope } from "~/shared/application/events";
import { closeDatabase, executeRaw, queryRaw } from "~/shared/infra/sql";

const help = `Refaz a busca completa do open finance de todos os usuários com as regras atuais (somente dev).
Uso: bun run bank-sync:resync [--user <id>]
Para cada usuário com vínculo ativo cria uma busca completa e a executa neste processo, sem
depender do RabbitMQ. Registros cujo snapshot normalizado mudou (ex.: horário, datas de fatura,
enriquecimento do provedor) são reaplicados pelo fluxo normal; edições do usuário continuam indo para revisão.
Enriquecimento: o nome padronizado do estabelecimento (contraparte) vira a loja e a categoria do provedor
vira tag no idioma do país do usuário (ex.: BR → "Alimentação", demais → "Food"). Em lançamentos já
existentes só são preenchidos loja e tags vazias; o que o usuário informou nunca é sobrescrito.
Recusa rodar com NODE_ENV=production. Usa DATABASE_URL e REDIS_URL do ambiente configurado.`;

async function main() {
	const args = process.argv.slice(2);
	if (args.includes("--help")) return console.log(help);
	if (process.env.NODE_ENV === "production") throw new Error("Script exclusivo de desenvolvimento");
	const userFlag = args.indexOf("--user");
	const only = userFlag >= 0 ? args[userFlag + 1] : null;
	if (userFlag >= 0 && !only) throw new Error("--user exige um id");
	for (const arg of args.filter((a, i) => a !== only && i !== userFlag))
		throw new Error(`Opção desconhecida: ${arg}`);
	if (!bankSyncAvailable()) throw new Error("Sincronização bancária indisponível neste ambiente");

	const users = await queryRaw<{ userId: string }>(
		`SELECT DISTINCT c."userId" FROM "BankSyncBinding" b JOIN "BankSyncConnection" c ON c."id"=b."connectionId"
 WHERE NOT b."paused" ${only ? 'AND c."userId"=$1' : ""} ORDER BY c."userId"`,
		only ? [only] : [],
	);
	let failures = 0;
	for (const { userId } of users) {
		const runId = crypto.randomUUID();
		await executeRaw(`INSERT INTO "BankSyncRun" ("id","userId","status") VALUES ($1,$2,'QUEUED')`, [
			runId,
			userId,
		]);
		await handleBankSyncSync(
			createEventEnvelope({
				aggregateId: runId,
				aggregateType: "bankSync",
				correlationId: runId,
				eventType: "command.bank-sync-sync",
				payload: { runId, userId },
				userIds: [userId],
			}),
		);
		const [run] = await queryRaw<{
			status: string;
			processed: number;
			imported: number;
			linked: number;
			pending: number;
			errors: Array<{ message: string }>;
		}>(
			`SELECT "status","processed","imported","linked","pending","errors" FROM "BankSyncRun" WHERE "id"=$1`,
			[runId],
		);
		if (run?.status !== "COMPLETED") failures++;
		console.log(
			`${userId}: ${run?.status} — ${run?.processed} processados, ${run?.imported} importados, ${run?.linked} vinculados, ${run?.pending} pendentes`,
		);
		for (const error of run?.errors ?? []) console.error(`  ${error.message}`);
	}
	console.log(`${users.length} usuário(s) processado(s), ${failures} com falha.`);
	if (failures) process.exitCode = 1;
}

main()
	.catch(error => {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	})
	.finally(closeDatabase);
