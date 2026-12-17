import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { associateRecurrence } from "../application/associate-recurrence";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "cov-owner";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

beforeAll(async () => {
	process.env.DATABASE_URL = url;
	process.env.BETTER_AUTH_SECRET ??= "local-shared-writes-secret-123456789";
	process.env.BETTER_AUTH_URL ??= "http://localhost:3333";
	const client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(
		client,
		await Bun.file(
			new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
		).json(),
	);
	for (const extension of ["pgcrypto", "pg_trgm", "unaccent"])
		await client.query(`CREATE EXTENSION IF NOT EXISTS ${extension} WITH SCHEMA public`);
	await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
	await client.query(await sql("../../../../../packages/sql/scripts/data-sharing.sql"));
	await client.end();
	await queryRaw(
		`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
		[owner, `${owner}@example.test`],
	);
	await queryRaw(
		`INSERT INTO "Recurrence" ("id","userId","name","amount","movement","unit","interval","dayOfWeek","startDate","materializedThrough") VALUES ('cov-weekly',$1,'Psicóloga',290,'EXPENSE','WEEK',1,1,'2026-10-01','2026-09-30')`,
		[owner],
	);
	await queryRaw(
		`INSERT INTO "Transaction" ("id","userId","amount","date","description","type") VALUES ('cov-paid',$1,580,'2026-10-05','Psicóloga','EXPENSE'),('cov-other',$1,290,'2026-10-12','Psicóloga','EXPENSE')`,
		[owner],
	);
});
afterAll(() => closeDatabase());

const occurrences = () =>
	queryRaw<{ date: string; transactionId: string | null }>(
		`SELECT "date"::text AS "date","transactionId" FROM "RecurrenceOccurrence" WHERE "recurrenceId"='cov-weekly' ORDER BY "date"`,
	);

describe("recurrence payments covering a period", () => {
	test("a monthly reference settles every open weekly occurrence with one transaction", async () => {
		await associateRecurrence(owner, "cov-weekly", {
			coverUnit: "MONTH",
			date: "2026-10-01",
			kind: "TRANSACTION",
			recordId: "cov-paid",
		});
		expect((await occurrences()).map(row => [row.date, row.transactionId])).toEqual([
			["2026-10-05", "cov-paid"],
			["2026-10-12", "cov-paid"],
			["2026-10-19", "cov-paid"],
			["2026-10-26", "cov-paid"],
		]);
		const [paid] = await queryRaw<{ recurrenceOccurrenceDate: string }>(
			`SELECT "recurrenceOccurrenceDate"::text AS "recurrenceOccurrenceDate" FROM "Transaction" WHERE "id"='cov-paid'`,
		);
		expect(paid?.recurrenceOccurrenceDate).toBe("2026-10-05");
	});

	test("repeating the coverage is a no-op and another payment absorbs the first one", async () => {
		const input = { coverUnit: "MONTH" as const, date: "2026-10-20", kind: "TRANSACTION" as const };
		await associateRecurrence(owner, "cov-weekly", { ...input, recordId: "cov-paid" });
		expect(await occurrences()).toHaveLength(4);
		expect((await occurrences()).every(row => row.transactionId === "cov-paid")).toBe(true);
		// Another record for the same period replaces the first one: its transaction is absorbed and removed.
		await associateRecurrence(owner, "cov-weekly", { ...input, recordId: "cov-other" });
		expect((await occurrences()).map(row => row.transactionId)).toEqual(Array(4).fill("cov-other"));
		expect(await queryRaw(`SELECT 1 FROM "Transaction" WHERE "id"='cov-paid'`)).toHaveLength(0);
	});

	test("a reference that is not coarser than the schedule is rejected", async () => {
		await expect(
			associateRecurrence(owner, "cov-weekly", {
				coverUnit: "WEEK",
				date: "2026-11-02",
				kind: "TRANSACTION",
				recordId: "cov-other",
			}),
		).rejects.toThrow("maior");
	});

	test("a monthly reference absorbs biweekly occurrences already generated for the period", async () => {
		await queryRaw(
			`INSERT INTO "Recurrence" ("id","userId","name","amount","movement","unit","interval","dayOfWeek","startDate","materializedThrough") VALUES ('cov-biweekly',$1,'Psicóloga',290,'EXPENSE','WEEK',2,1,'2026-10-05','2026-11-30')`,
			[owner],
		);
		await queryRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","description","type","recurrenceId","recurrenceOccurrenceDate") VALUES ('gen-1',$1,290,'2026-10-05','Psicóloga','EXPENSE','cov-biweekly','2026-10-05'),('gen-2',$1,290,'2026-10-19','Psicóloga','EXPENSE','cov-biweekly','2026-10-19'),('bi-paid',$1,580,'2026-11-01','Psicóloga','EXPENSE',NULL,NULL)`,
			[owner],
		);
		await queryRaw(
			`INSERT INTO "RecurrenceOccurrence" ("recurrenceId","date","transactionId") VALUES ('cov-biweekly','2026-10-05','gen-1'),('cov-biweekly','2026-10-19','gen-2')`,
		);
		await associateRecurrence(owner, "cov-biweekly", {
			coverUnit: "MONTH",
			date: "2026-10-01",
			kind: "TRANSACTION",
			recordId: "bi-paid",
		});
		const rows = await queryRaw<{ date: string; transactionId: string | null }>(
			`SELECT "date"::text AS "date","transactionId" FROM "RecurrenceOccurrence" WHERE "recurrenceId"='cov-biweekly' ORDER BY "date"`,
		);
		expect(rows.map(row => [row.date, row.transactionId])).toEqual([
			["2026-10-05", "bi-paid"],
			["2026-10-19", "bi-paid"],
		]);
		const left = await queryRaw<{ id: string }>(
			`SELECT "id" FROM "Transaction" WHERE "id" IN ('gen-1','gen-2')`,
		);
		expect(left).toEqual([]);
	});
	test("a monthly reference re-covers weekly occurrences that were deleted", async () => {
		await queryRaw(
			`INSERT INTO "Recurrence" ("id","userId","name","amount","movement","unit","interval","dayOfWeek","startDate","materializedThrough") VALUES ('cov-deleted',$1,'Psicóloga',290,'EXPENSE','WEEK',1,1,'2026-11-02','2026-11-30')`,
			[owner],
		);
		await queryRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","description","type") VALUES ('del-paid',$1,1160,'2026-11-01','Psicóloga','EXPENSE')`,
			[owner],
		);
		await queryRaw(
			`INSERT INTO "RecurrenceOccurrence" ("recurrenceId","date","deletedAt") VALUES ('cov-deleted','2026-11-02',now()),('cov-deleted','2026-11-09',now())`,
		);
		await associateRecurrence(owner, "cov-deleted", {
			coverUnit: "MONTH",
			date: "2026-11-01",
			kind: "TRANSACTION",
			recordId: "del-paid",
		});
		const rows = await queryRaw<{ date: string; transactionId: string | null }>(
			`SELECT "date"::text AS "date","transactionId" FROM "RecurrenceOccurrence" WHERE "recurrenceId"='cov-deleted' AND "deletedAt" IS NULL ORDER BY "date"`,
		);
		expect(rows.map(row => row.transactionId)).toEqual(Array(rows.length).fill("del-paid"));
		expect(rows.length).toBeGreaterThanOrEqual(4);
	});
});
