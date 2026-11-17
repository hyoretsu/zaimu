import { afterAll, beforeAll, expect, test } from "bun:test";
import { Client } from "pg";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { type DashboardDataRange, loadDashboardRows } from "../application/load-dashboard-data";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "dash-owner",
	recipient = "dash-recipient";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
const day = new Date("2026-03-10T12:00:00");
const range: DashboardDataRange = {
	balanceDates: [],
	comparisonEnd: new Date("2026-03-31T12:00:00"),
	comparisonStart: new Date("2026-03-01T12:00:00"),
	periodEnd: new Date("2026-03-31T12:00:00"),
	periodStart: new Date("2026-03-01T12:00:00"),
	projectionStart: new Date("2026-03-11T12:00:00"),
	today: day,
};
const shared: ViewContext = {
	actorId: recipient,
	includeShared: true,
	key: `view:${owner}`,
	ownerIds: [recipient, owner],
};
const load = (view: ViewContext) => loadDashboardRows(queryRaw, view.actorId, range, true, view);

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
		await sql("../../../../../packages/sql/migrations/app/20261116T1910_data_sharing/sharing.sql"),
	);
	await client.end();
	for (const id of [owner, recipient])
		await queryRaw(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await queryRaw(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('dash-own',$1,'Minha','CHECKING'),('dash-shared',$2,'Reserva','SAVINGS'),('dash-private',$2,'Privada','CHECKING')`,
		[recipient, owner],
	);
	await queryRaw(
		`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ('dash-tx-own',$1,3,'2026-03-05','EXPENSE','dash-own'),('dash-tx-shared',$2,7,'2026-03-06','EXPENSE','dash-shared'),('dash-tx-private',$2,9,'2026-03-06','EXPENSE','dash-private')`,
		[recipient, owner],
	);
	await queryRaw(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('dash-share',$1,$2,'ACCEPTED')`,
		[owner, recipient],
	);
	await queryRaw(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","entityType","entityId","permission") VALUES ('dash-rule','dash-share','ENTITY','FINANCIAL_ACCOUNT','dash-shared','EDIT')`,
	);
});
afterAll(() => closeDatabase());

test("own view only loads the viewer's accounts and flows", async () => {
	const loaded = await load(ownView(recipient));
	expect(loaded.accounts.map(account => [account.id, account.ownerId, account.access])).toEqual([
		["dash-own", recipient, "OWNER"],
	]);
	expect(loaded.flows.map(flow => flow.id)).toEqual(["dash-tx-own"]);
});

test("shared view adds only the shared account and its movements with owner and access", async () => {
	const loaded = await load(shared);
	expect(loaded.accounts.map(account => [account.id, account.ownerId, account.access]).toSorted()).toEqual([
		["dash-own", recipient, "OWNER"],
		["dash-shared", owner, "EDIT"],
	]);
	expect(loaded.flows.map(flow => flow.id).toSorted()).toEqual(["dash-tx-own", "dash-tx-shared"]);
});

test("revoked shares fall out of the view", async () => {
	await queryRaw(`UPDATE "DataShare" SET "status"='REVOKED' WHERE "id"='dash-share'`);
	const loaded = await load(shared);
	expect(loaded.accounts.map(account => account.id)).toEqual(["dash-own"]);
	expect(loaded.flows.map(flow => flow.id)).toEqual(["dash-tx-own"]);
});
