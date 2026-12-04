import { invalidateAllCaches, invalidateUserCaches } from "~/shared/infra/cache/global-invalidation";
import { distributedCache } from "~/shared/infra/cache/runtime";

const help = `Retira entradas do cache distribuído depois de uma escrita fora da API (SQL cru, reparo manual).

Use somente depois de confirmar (commit) a alteração no banco.

  bun run cache:invalidate --user <id> [--user <id> ...]   todos os namespaces desses usuários e de quem os enxerga por compartilhamento
  bun run cache:invalidate --all                           época global: todas as entradas de todos os usuários

O comando usa o REDIS_URL do ambiente: confira que ele aponta para o Redis que atende o banco alterado.`;

const args = process.argv.slice(2);
const users = args.flatMap((arg, index) => (arg === "--user" && args[index + 1] ? [args[index + 1]!] : []));
try {
	if (args.includes("--help") || (!args.includes("--all") && users.length === 0)) {
		console.log(help);
	} else if (args.includes("--all")) {
		await distributedCache.connect();
		await invalidateAllCaches();
		console.log("Cache global invalidado.");
	} else {
		await distributedCache.connect();
		const affected = await invalidateUserCaches(users);
		console.log(`Cache invalidado para ${affected.length} usuário(s): ${affected.join(", ")}`);
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
} finally {
	await (await import("~/shared/infra/sql")).closeDatabase();
}
