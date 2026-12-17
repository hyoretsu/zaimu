import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_URL");
let claim: typeof import("../application/jobs").claimAvailableImportFiles;
describe("import file drain claim", () => {
	const client = new Client({ connectionString: url });
	const job = (
		id: string,
		batch: string,
		ordinal: number,
		scope: string,
		createdAt: string,
		user = "owner",
	) =>
		client.query(
			`INSERT INTO "ImportFileJob" ("id","batchId","userId","kind","scopeId","ordinal","status","fileName","fileType","fileBytes","provider","createdAt") VALUES ($1,$2,$6,'account',$3,$4,'QUEUED','f.pdf','application/pdf','bytes','INTER',$5)`,
			[id, batch, scope, ordinal, createdAt, user],
		);
	beforeAll(async () => {
		process.env.DATABASE_URL = url;
		process.env.REDIS_URL = requireFixtureUrl("CACHE_TEST_REDIS_URL");
		process.env.BETTER_AUTH_SECRET = "local-import-drain-secret-123456789";
		process.env.BETTER_AUTH_URL = "http://localhost:3333";
		await client.connect();
		await installContractFixture(
			client,
			await Bun.file(
				new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
			).json(),
		);
		claim = (await import("../application/jobs")).claimAvailableImportFiles;
	});
	afterAll(async () => {
		await client.end();
	});
	test("claims the head of every destination at once and keeps each destination serialized", async () => {
		await job("a1", "batch-1", 0, "scope-a", "2026-01-01T00:00:00Z");
		await job("a2", "batch-1", 1, "scope-a", "2026-01-01T00:00:00Z");
		await job("b1", "batch-2", 0, "scope-b", "2026-01-01T00:00:01Z");
		await job("a3", "batch-3", 0, "scope-a", "2026-01-01T00:00:02Z");
		const first = await claim("token-1", 10, []);
		expect(first.map(row => row.id).sort()).toEqual(["a1", "b1"]);
		// Claimed files are running, so nothing else is available until they finish.
		expect(await claim("token-2", 10, [])).toEqual([]);
		await client.query(
			`UPDATE "ImportFileJob" SET "status"='SUCCEEDED',"workerToken"=NULL,"lockedUntil"=NULL WHERE "id" IN ('a1','b1')`,
		);
		expect((await claim("token-3", 10, [])).map(row => row.id)).toEqual(["a2"]);
		await client.query(`UPDATE "ImportFileJob" SET "status"='FAILED' WHERE "id"='a2'`);
		expect((await claim("token-4", 10, [])).map(row => row.id)).toEqual(["a3"]);
	});
	test("never mixes users in a round", async () => {
		await job("u1", "batch-7", 0, "scope-u1", "2026-03-01T00:00:00Z", "user-1");
		await job("u2", "batch-8", 0, "scope-u2", "2026-03-01T00:00:01Z", "user-2");
		await job("u1b", "batch-9", 0, "scope-u1b", "2026-03-01T00:00:02Z", "user-1");
		expect((await claim("token-6", 10, [])).map(row => row.id).sort()).toEqual(["u1", "u1b"]);
		expect((await claim("token-7", 10, [])).map(row => row.id)).toEqual(["u2"]);
	});
	test("honors the limit and skips files already seen in the drain", async () => {
		await job("c1", "batch-4", 0, "scope-c", "2026-02-01T00:00:00Z");
		await job("d1", "batch-5", 0, "scope-d", "2026-02-01T00:00:01Z");
		await job("e1", "batch-6", 0, "scope-e", "2026-02-01T00:00:02Z");
		expect((await claim("token-5", 2, ["c1"])).map(row => row.id).sort()).toEqual(["d1", "e1"]);
	});
});
