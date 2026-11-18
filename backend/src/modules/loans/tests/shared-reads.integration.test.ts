import { afterAll, beforeAll, expect, test } from "bun:test";
import { Client } from "pg";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { listViewMonthlyBudgets } from "~/modules/monthly-budgets/application/monthly-budgets";
import { getViewRecurrence, listViewRecurrenceSummaries } from "~/modules/recurring/application/recurrences";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { visibleLoanOwner } from "../application/loan-contracts";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "sr-owner";
const viewer = "sr-viewer";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
const shared: ViewContext = {
	actorId: viewer,
	includeShared: true,
	key: `view:${owner}`,
	ownerIds: [viewer, owner],
};

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(
		client,
		await Bun.file(
			new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
		).json(),
	);
	await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
	await client.query(
		await sql("../../../../../packages/sql/migrations/app/20261118T2010_data_sharing/sharing.sql"),
	);
	await client.end();
	for (const id of [owner, viewer])
		await queryRaw(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await queryRaw(
		`INSERT INTO "Loan" ("id","userId","lender","principalAmount","interestRate","totalInstallments","installmentAmount","dueDay","startDate","firstDueDate","updatedAt") VALUES ('sr-loan-own',$2,'Banco',100,0.01,1,101,5,'2026-01-01','2026-02-05',now()),('sr-loan-shared',$1,'Banco',100,0.01,1,101,5,'2026-01-01','2026-02-05',now()),('sr-loan-private',$1,'Banco',100,0.01,1,101,5,'2026-01-01','2026-02-05',now())`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "MonthlyBudget" ("id","userId","name","source","amount","currency","startMonth","updatedAt") VALUES ('sr-budget-own',$2,'Meu','CUSTOM',10,'BRL','2026-01',now()),('sr-budget-shared',$1,'Dele','CUSTOM',20,'BRL','2026-01',now()),('sr-budget-private',$1,'Privado','CUSTOM',30,'BRL','2026-01',now())`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "Recurrence" ("id","userId","name","amount","movement","unit","startDate","updatedAt") VALUES ('sr-rec-own',$2,'Minha','10','EXPENSE','MONTH','2026-01-01',now()),('sr-rec-shared',$1,'Dela','20','EXPENSE','MONTH','2026-01-01',now()),('sr-rec-private',$1,'Privada','30','EXPENSE','MONTH','2026-01-01',now())`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('sr-share',$1,$2,'ACCEPTED')`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","entityType","entityId","permission") VALUES ('sr-r-loan','sr-share','ENTITY','LOAN','sr-loan-shared','VIEW'),('sr-r-budget','sr-share','ENTITY','BUDGET','sr-budget-shared','EDIT'),('sr-r-rec','sr-share','ENTITY','RECURRENCE','sr-rec-shared','VIEW')`,
	);
});
afterAll(() => closeDatabase());

test("own view only returns own rows with OWNER access", async () => {
	const view = ownView(viewer);
	expect((await listViewMonthlyBudgets(view)).map(row => [row.id, row.ownerId, row.access])).toEqual([
		["sr-budget-own", viewer, "OWNER"],
	]);
	expect((await listViewRecurrenceSummaries(view)).map(row => [row.id, row.ownerId, row.access])).toEqual([
		["sr-rec-own", viewer, "OWNER"],
	]);
	expect(await visibleLoanOwner(view, "sr-loan-own")).toBe(viewer);
	await expect(visibleLoanOwner(view, "sr-loan-shared")).rejects.toThrow("Empréstimo não encontrado");
});

test("shared view adds only shared rows with owner and access", async () => {
	expect((await listViewMonthlyBudgets(shared)).map(row => [row.id, row.ownerId, row.access])).toEqual([
		["sr-budget-shared", owner, "EDIT"],
		["sr-budget-own", viewer, "OWNER"],
	]);
	expect((await listViewRecurrenceSummaries(shared)).map(row => [row.id, row.ownerId, row.access])).toEqual(
		[
			["sr-rec-shared", owner, "VIEW"],
			["sr-rec-own", viewer, "OWNER"],
		],
	);
	expect(await getViewRecurrence(shared, "sr-rec-shared")).toMatchObject({
		access: "VIEW",
		ownerId: owner,
	});
	await expect(getViewRecurrence(shared, "sr-rec-private")).rejects.toThrow("Recorrência não encontrada");
	expect(await visibleLoanOwner(shared, "sr-loan-shared")).toBe(owner);
	await expect(visibleLoanOwner(shared, "sr-loan-private")).rejects.toThrow("Empréstimo não encontrado");
});

test("revoked shares disappear from the shared view", async () => {
	await queryRaw(`UPDATE "DataShare" SET "status"='REVOKED' WHERE "id"='sr-share'`);
	expect((await listViewMonthlyBudgets(shared)).map(row => row.id)).toEqual(["sr-budget-own"]);
	expect((await listViewRecurrenceSummaries(shared)).map(row => row.id)).toEqual(["sr-rec-own"]);
	await expect(visibleLoanOwner(shared, "sr-loan-shared")).rejects.toThrow("Empréstimo não encontrado");
});
