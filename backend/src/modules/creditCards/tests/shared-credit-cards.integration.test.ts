import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "shared-cards-owner",
	recipient = "shared-cards-recipient",
	stranger = "shared-cards-stranger";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
const sharedView = (actorId: string, ...owners: string[]): ViewContext => ({
	actorId,
	includeShared: true,
	key: `view:${owners.join(",")}`,
	ownerIds: [actorId, ...owners],
});
let credit: typeof import("../application/normalized-credit-book");
let overview: typeof import("../application/credit-overview");
let reads: typeof import("../application/statement-reads");
let suggestions: typeof import("../application/payment-suggestions");
let scope: typeof import("~/modules/sharing/application/shared-scope");

beforeAll(async () => {
	process.env.DATABASE_URL = url;
	process.env.BETTER_AUTH_SECRET ??= "local-shared-cards-secret-123456789";
	process.env.BETTER_AUTH_URL ??= "http://localhost:3333";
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
	for (const id of [owner, recipient, stranger])
		await client.query(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await client.query(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('shared-card-account',$1,'Cartão do dono','CREDIT_CARD'),('private-card-account',$1,'Cartão privado','CREDIT_CARD'),('shared-card-payer',$1,'Conta pagadora','CHECKING')`,
		[owner],
	);
	await client.query(
		`INSERT INTO "CreditCard" ("id","financialAccountId","creditLimit","statementDay","dueDay","paymentAccountId") VALUES ('shared-card','shared-card-account',1000,10,20,'shared-card-payer'),('private-card','private-card-account',1000,10,20,NULL)`,
	);
	await client.query(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('shared-cards-share',$1,$2,'ACCEPTED'),('shared-cards-revoked',$1,$3,'REVOKED')`,
		[owner, recipient, stranger],
	);
	await client.query(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","entityType","entityId","permission") VALUES ('shared-cards-rule','shared-cards-share','ENTITY','FINANCIAL_ACCOUNT','shared-card-account','VIEW'),('shared-cards-rule-payer','shared-cards-share','ENTITY','FINANCIAL_ACCOUNT','shared-card-payer','VIEW')`,
	);
	await client.end();
	credit = await import("../application/normalized-credit-book");
	overview = await import("../application/credit-overview");
	reads = await import("../application/statement-reads");
	suggestions = await import("../application/payment-suggestions");
	scope = await import("~/modules/sharing/application/shared-scope");
	await credit.mutateCreditBook(owner, "shared-card", book => {
		credit.newBookPurchase(book, {
			description: "Compra compartilhada",
			installments: 2,
			purchaseDate: "2026-01-05",
			totalAmount: 200,
		});
	});
});
afterAll(() => closeDatabase());

const overviewCards = async (view: ViewContext) =>
	(
		await queryRaw<{ kind: string; data: { id: string } }>(overview.creditOverviewSqlFor(view), [
			...scope.scopeValues(view),
		])
	)
		.filter(row => row.kind === "card")
		.map(row => row.data.id)
		.sort();

describe("shared credit cards", () => {
	test("own view keeps only the viewer's cards", async () => {
		expect(await overviewCards(ownView(owner))).toEqual(["shared-card", "private-card"].sort());
		expect(await overviewCards(ownView(recipient))).toEqual([]);
		const book = await credit.readCreditBook(owner, "shared-card");
		expect(book.purchases).toHaveLength(1);
		await expect(credit.readCreditBook(recipient, "shared-card")).rejects.toThrow("não encontrado");
	});

	test("shared view exposes only shared cards with owner and access", async () => {
		const view = sharedView(recipient, owner);
		expect(await overviewCards(view)).toEqual(["shared-card"]);
		const book = await credit.readCreditBook(recipient, "shared-card", true, view);
		expect(book.card.userId).toBe(owner);
		expect(book.purchases).toHaveLength(1);
		await expect(credit.readCreditBook(recipient, "private-card", true, view)).rejects.toThrow(
			"não encontrado",
		);
		const page = await reads.readStatementPage(recipient, "shared-card", {}, view);
		expect(page.items.length).toBeGreaterThan(0);
		const detail = await reads.readStatementDetail(recipient, "shared-card", page.items[0]!.id, view);
		for (const entry of detail.purchases) {
			expect(entry.ownerId).toBe(owner);
			expect(entry.access).toBe("VIEW");
		}
		const own = await reads.readStatementDetail(owner, "shared-card", page.items[0]!.id);
		for (const entry of own.purchases) {
			expect(entry.ownerId).toBe(owner);
			expect(entry.access).toBe("OWNER");
		}
		expect(
			(await suggestions.getPaymentSuggestions(recipient, view)).every(
				row => row.financialAccountId === "shared-card-payer",
			),
		).toBe(true);
	});

	test("revoked shares fall back to the own view", async () => {
		// requireViewContext drops owners without an accepted share, so a revoked share is the own view.
		expect(await overviewCards(ownView(stranger))).toEqual([]);
		await expect(credit.readCreditBook(stranger, "shared-card", true, ownView(stranger))).rejects.toThrow(
			"não encontrado",
		);
	});
});
