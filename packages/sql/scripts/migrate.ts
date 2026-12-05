import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { Client } from "pg";
import { isGraphAncestor } from "./graph";

const root = resolve(import.meta.dir, "..");
const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve("prisma/package.json")), "dist/prisma.js");
const contract = JSON.parse(await readFile(join(root, "out/prisma/contract.json"), "utf8"));
const formatBaseline = "efa9ac37046994263795de8b02599b36361f986220f5132e6253c3b902770efd";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for the explicit migration action");
const connection = new Client({ connectionString: url });
await connection.connect();
let current: string | undefined;
let legacy: string | undefined;
try {
	const present = await connection.query<{ legacy: string | null; signatures: string | null }>(
		"SELECT to_regclass('prisma_contract.marker')::text AS legacy, to_regclass('prisma.signatures')::text AS signatures",
	);
	if (present.rows[0].signatures)
		current = (
			await connection.query<{ core_hash: string }>(
				"SELECT core_hash FROM prisma.signatures WHERE space='app'",
			)
		).rows[0]?.core_hash;
	else if (present.rows[0].legacy)
		// Written by a release candidate before the contract hashes were recomputed (rc.26).
		legacy = (
			await connection.query<{ core_hash: string }>(
				"SELECT core_hash FROM prisma_contract.marker WHERE space='app'",
			)
		).rows[0]?.core_hash;
	if (!current && !legacy) {
		const tables = await connection.query<{ count: string }>(
			"SELECT count(*)::text AS count FROM information_schema.tables WHERE table_schema='public'",
		);
		if (Number(tables.rows[0].count) > 0)
			throw new Error("Database has tables but no contract marker; baseline refused before mutation");
	}
} finally {
	await connection.end();
}
const run = async (...args: string[]) => {
	const child = Bun.spawn(["bun", cli, ...args, "--db", url], {
		cwd: root,
		env: { ...process.env, DO_NOT_TRACK: "1", PRISMA_TELEMETRY_DISABLED: "1" },
		stderr: "inherit",
		stdout: "inherit",
	});
	if (await child.exited) throw new Error(`Prisma ${args.join(" ")} failed`);
};
if (legacy) {
	// Move Prisma's own tables to the `prisma` schema and re-sign under the recomputed hash, once.
	const legacyHashes: Record<string, string> = JSON.parse(
		await readFile(join(root, "scripts/legacy-hashes.json"), "utf8"),
	);
	const recomputed = legacyHashes[legacy];
	if (!recomputed) throw new Error("Unknown database marker; migration refused before mutation");
	if (recomputed === contract.storage.storageHash) {
		await run("db", "sign", "--no-advance-ref");
	} else {
		const migrations = await readdir(join(root, "migrations/app"), { withFileTypes: true });
		let directory: string | undefined;
		for (const entry of migrations) {
			if (!entry.isDirectory() || entry.name === "refs") continue;
			const manifest = await Bun.file(
				join(root, "migrations/app", entry.name, "migration.json"),
			).json();
			if (manifest.to === recomputed) directory = entry.name;
		}
		if (!directory) throw new Error("Unknown database marker; migration refused before mutation");
		await run("db", "sign", "--no-advance-ref", directory);
	}
	current = recomputed;
}
const native =
	current && (await isGraphAncestor(join(root, "migrations/app"), current, contract.storage.storageHash));
// No marker: an empty database is built by the native baseline below.
if (current && current !== contract.storage.storageHash && current !== formatBaseline && !native) {
	throw new Error("Unknown database marker; migration refused before mutation");
}
if (!current || contract.storage.storageHash !== formatBaseline) await run("db", "migrate");
await run("db", "verify");
