import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createEventEnvelope } from "~/shared/application/events";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import type { Binding } from "../application/candidates";
import type { RecordContext } from "../application/record-context";
import { normalizeTransaction } from "../domain/normalize";
import type { WebhookSignal } from "../domain/remote";

const url = requireFixtureUrl("BANK_SYNC_TEST_URL");
const originalFetch = globalThis.fetch;
let sql: typeof import("~/shared/infra/sql");
let processRecord: typeof import("../application/process-record").processRecord;
let startSync: typeof import("../application/sync").startSync;
let applyClosedBillTotals: typeof import("../application/closed-bill-totals").applyClosedBillTotals;
let disconnect: typeof import("../application/configuration").disconnect;
const binding: Binding = {
	connectionId: "connection",
	creditCardId: null,
	financialAccountId: "account",
	id: "binding",
	paused: false,
	remoteAccountId: "remote",
	syncedThrough: null,
};
interface PolpRequest {
	method: string;
	path: string;
	search: string;
}
/** Simulated Polp transport: custom handlers first, then consent/account defaults. Nothing leaves the machine. */
const polpMock = (handler: (request: PolpRequest) => Response | null) =>
	(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url = new URL(String(input));
		const request = {
			method: init?.method ?? "GET",
			path: url.pathname.replace(/^\/api\/v2(\/sandbox)?/, ""),
			search: url.search,
		};
		const custom = handler(request);
		if (custom) return custom;
		const consent = request.path.match(/^\/consents\/([^/]+)(\/accounts|\/credit-cards)?$/);
		if (consent && request.method === "GET") {
			if (!consent[2])
				return Response.json({
					data: { id: consent[1], institution: { name: "Banco Teste" }, status: "AUTHORISED" },
				});
			if (consent[2] === "/credit-cards") return Response.json({ data: [], meta: {} });
			const accountId =
				{ item: "remote", "item-two": "remote-two" }[consent[1]] ?? `${consent[1]}-account`;
			return Response.json({ data: [{ currency: "BRL", id: accountId, number: "1" }], meta: {} });
		}
		if (/^\/consents\/[^/]+\/(bank|credit)-fixed-incomes$/.test(request.path))
			return Response.json({ data: [], meta: {} });
		if (/^\/accounts\/[^/]+$/.test(request.path) && request.method === "GET")
			return Response.json({ data: { balance: null } });
		throw new Error("Unexpected outbound request blocked");
	}) as unknown as typeof fetch;
const accountTransaction = (id: string, amount: string) => ({
	completed_authorised_payment_type: "TRANSACAO_EFETIVADA",
	credit_debit_type: "DEBITO",
	id,
	transaction_amount: { amount, currency: "BRL" },
	transaction_date: "2026-05-01",
	transaction_name: `Worker ${id}`,
	type: "PIX",
});
const syncEvent = (runId: string) =>
	createEventEnvelope({
		aggregateId: runId,
		aggregateType: "bankSync",
		correlationId: runId,
		eventType: "command.bank-sync-sync",
		payload: { runId, userId: "owner" },
		userIds: ["owner"],
	});
const createSignalEvent = (signal: WebhookSignal) =>
	createEventEnvelope({
		aggregateId: "signal",
		aggregateType: "bankSync",
		correlationId: "signal",
		eventType: "command.bank-sync-signal",
		payload: { signal, userId: "owner" },
		userIds: ["owner"],
	});
const remote = (id = "first", changes = {}) =>
	normalizeTransaction(
		{
			accountId: "remote",
			amount: -100,
			date: "2026-01-15",
			description: "Mercado",
			id,
			provider: "POLP",
			...changes,
		},
		false,
	);
async function processRemote(input = remote(), target = binding, userId = "owner", context?: RecordContext) {
	return sql.withRawTransaction(async () => {
		await sql.queryRaw('SELECT "userId" FROM "BankSyncConfig" WHERE "userId"=$1 FOR UPDATE', [userId]);
		return processRecord(userId, target, input, undefined, context);
	});
}
describe("bank sync local integration", () => {
	beforeAll(async () => {
		globalThis.fetch = (async () => {
			throw new Error("Unexpected external request in local bank sync integration");
		}) as unknown as typeof fetch;
		process.env.DATABASE_URL = url;
		process.env.POLP_API_CLIENT = "test-client";
		process.env.POLP_API_SECRET = "test-secret";
		process.env.POLP_WEBHOOK_SECRET = "test-hook";
		process.env.REDIS_URL = requireFixtureUrl("CACHE_TEST_REDIS_URL");
		sql = await import("~/shared/infra/sql");
		({ processRecord } = await import("../application/process-record"));
		({ startSync } = await import("../application/sync"));
		({ applyClosedBillTotals } = await import("../application/closed-bill-totals"));
		({ disconnect } = await import("../application/configuration"));
		await sql.executeRaw(
			`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2),('USD','FIAT','US dollar',2),('EUR','FIAT','Euro',2) ON CONFLICT DO NOTHING`,
		);
		await sql.executeRaw(`INSERT INTO "user" ("id","email","name") VALUES ('owner','owner@example.test','Owner'),('other','other@example.test','Other');
   WITH inserted_accounts AS (INSERT INTO "FinancialAccount" ("id","userId","type") VALUES ('account','owner','CHECKING'),('other-account','other','CHECKING') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('account','BRL',0),('other-account','BRL',0);
   INSERT INTO "BankSyncConfig" ("userId") VALUES ('owner'),('other');
   INSERT INTO "BankSyncConnection" ("id","userId","provider","externalId","bankName","status","remoteAccounts") VALUES ('connection','owner','POLP','item','Bank','AUTHORISED','[]');
   INSERT INTO "BankSyncBinding" ("id","connectionId","remoteAccountId","financialAccountId") VALUES ('binding','connection','remote','account');`);
	}, 120000);
	afterAll(async () => {
		globalThis.fetch = originalFetch;
		if (sql) await sql.closeDatabase();
	});
	test("yield sync replaces calculated value and keeps its local identity on correction", async () => {
		await sql.executeRaw(
			`INSERT INTO "FinancialAccountYield" ("id","financialAccountId","date","amount","kind","origin","time","assetCode") VALUES ('calculated-yield','account','2026-03-02',1,'AUTOMATIC','SYSTEM','18:45','BRL')`,
		);
		const input = {
			...remote("yield", { amount: 2, date: "2026-03-02", description: "Rendimentos" }),
			time: "12:30",
		};
		expect(await processRemote(input)).toBe("imported");
		expect(await processRemote(input)).toBe("unchanged");
		const [saved] = await sql.queryRaw<{ id: string; amount: string; kind: string; time: string | null }>(
			`SELECT "id","amount"::text AS "amount","kind","time" FROM "FinancialAccountYield" WHERE "financialAccountId"='account' AND "date"='2026-03-02'`,
		);
		expect(saved).toMatchObject({
			amount: "2.000000000000000000",
			id: "calculated-yield",
			kind: "MANUAL",
			time: "18:45:00",
		});
		const [record] = await sql.queryRaw<{ localKind: string; localId: string; state: string }>(
			`SELECT "localKind","localId","state" FROM "BankSyncRecord" WHERE "identity"='polp:yield'`,
		);
		expect(record).toMatchObject({ localId: saved.id, localKind: "YIELD", state: "APPLIED" });
		expect(await processRemote({ ...input, amount: 3, time: null })).toBe("imported");
		expect(
			(
				await sql.queryRaw<{ amount: string; time: string }>(
					`SELECT "amount"::text AS "amount","time" FROM "FinancialAccountYield" WHERE "id"=$1`,
					[saved.id],
				)
			)[0],
		).toMatchObject({ amount: "3.000000000000000000", time: "18:45:00" });
	});

	test("yield imports use bank time for new entries and existing entries without a time", async () => {
		await sql.executeRaw(
			`INSERT INTO "FinancialAccountYield" ("id","financialAccountId","date","amount","kind","origin","assetCode") VALUES ('untimed-yield','account','2026-03-03',1,'AUTOMATIC','SYSTEM','BRL')`,
		);
		for (const date of ["2026-03-03", "2026-03-04"]) {
			const input = {
				...remote(`yield-${date}`, { amount: 2, date, description: "Rendimentos" }),
				time: "12:30",
			};
			expect(await processRemote(input)).toBe("imported");
			const [saved] = await sql.queryRaw<{ id: string; time: string }>(
				`SELECT "id","time" FROM "FinancialAccountYield" WHERE "financialAccountId"='account' AND "date"=$1`,
				[date],
			);
			expect(saved.time).toBe("12:30:00");
			if (date === "2026-03-03") expect(saved.id).toBe("untimed-yield");
		}
	});

	test("repeated and concurrent deliveries materialize once", async () => {
		expect(await processRemote()).toBe("imported");
		expect(await processRemote()).toBe("unchanged");
		await Promise.all([
			processRemote(remote("concurrent", { date: "2026-01-16" })),
			processRemote(remote("concurrent", { date: "2026-01-16" })),
		]);
		expect(
			(
				await sql.queryRaw<{ count: number }>(
					'SELECT count(*)::integer AS "count" FROM "Transaction"',
				)
			)[0].count,
		).toBe(2);
	});
	test("user isolation and reconnection aliases", async () => {
		expect(
			await processRemote(
				remote("first"),
				{ ...binding, financialAccountId: "other-account" },
				"other",
			),
		).toBe("imported");
		// A reconnection brings a new remote account: it adopts the entries the old one had bound.
		expect(
			await processRemote(remote("reconnected", { description: " MERCADO " }), {
				...binding,
				remoteAccountId: "remote-reconnected",
			}),
		).toBe("linked");
		expect(
			(
				await sql.queryRaw<{ count: number }>(
					'SELECT count(*)::integer AS "count" FROM "Transaction" WHERE "userId"=$1',
					["owner"],
				)
			)[0].count,
		).toBe(2);
	});
	test("corrections apply without edits and preserve locally edited records", async () => {
		expect(await processRemote(remote("first", { amount: -120 }))).toBe("imported");
		const [record] = await sql.queryRaw<{ localId: string }>(
			'SELECT "localId" FROM "BankSyncRecord" WHERE "userId"=$1 AND "identity"=$2',
			["owner", "polp:first"],
		);
		await sql.executeRaw('UPDATE "Transaction" SET "description"=$2 WHERE "id"=$1', [
			record.localId,
			"Local edit",
		]);
		expect(await processRemote(remote("first", { amount: -120 }))).toBe("unchanged");
		expect(await processRemote(remote("first", { amount: -130 }))).toBe("pending");
		const [local] = await sql.queryRaw<{ description: string; amount: number }>(
			'SELECT "description","amount" FROM "Transaction" WHERE "id"=$1',
			[record.localId],
		);
		expect(local.description).toBe("Local edit");
		expect(local.amount).toBe(120);
		expect(await processRemote(remote("first", { amount: -130 }))).toBe("unchanged");
	});
	test("an imported entry left without any account returns to the bound account, keeping local edits", async () => {
		expect(await processRemote(remote("orphan", { amount: -75 }))).toBe("imported");
		const [record] = await sql.queryRaw<{ localId: string }>(
			'SELECT "localId" FROM "BankSyncRecord" WHERE "userId"=$1 AND "identity"=$2',
			["owner", "polp:orphan"],
		);
		await sql.executeRaw('UPDATE "Transaction" SET "description"=$2 WHERE "id"=$1', [
			record.localId,
			"Local edit",
		]);
		// What deleting the account does to its entries.
		await sql.executeRaw(
			'UPDATE "Transaction" SET "originFinancialAccountId"=NULL, "destinationFinancialAccountId"=NULL WHERE "id"=$1',
			[record.localId],
		);
		expect(await processRemote(remote("orphan", { amount: -75 }))).toBe("unchanged");
		const [local] = await sql.queryRaw<{
			description: string;
			origin: string | null;
			destination: string | null;
		}>(
			'SELECT "description", "originFinancialAccountId" AS "origin", "destinationFinancialAccountId" AS "destination" FROM "Transaction" WHERE "id"=$1',
			[record.localId],
		);
		expect(local).toEqual({ description: "Local edit", destination: null, origin: "account" });
		const [review] = await sql.queryRaw<{ count: string }>(
			'SELECT count(*)::text AS "count" FROM "BankSyncRecord" WHERE "userId"=$1 AND "identity"=$2 AND "state"<>\'APPLIED\'',
			["owner", "polp:orphan"],
		);
		expect(review.count).toBe("0");
	});
	test("provider enrichment names the store and tags new entries, and only fills blanks of existing ones", async () => {
		const enriched = (id: string, amount: number) =>
			normalizeTransaction(
				{
					accountId: "remote",
					amount,
					categoryRef: "FOOD_AND_DRINK_FAST_FOOD",
					counterpartyName: "KFC",
					date: "2026-03-11",
					description: `IFD*${id}`,
					id,
					provider: "POLP",
				},
				false,
				[],
				"BR",
			);
		expect(await processRemote(enriched("enriched-new", -37.11))).toBe("imported");
		const [created] = await sql.queryRaw<{ id: string; storeName: string | null; tags: string[] }>(
			`SELECT t."id", t."storeName", COALESCE((SELECT array_agg(a."tag") FROM "TagAssignment" a WHERE a."entityId"=t."id"), '{}') AS "tags" FROM "Transaction" t JOIN "BankSyncRecord" r ON r."localId"=t."id" WHERE r."identity"='polp:enriched-new'`,
		);
		expect(created).toMatchObject({ storeName: "KFC", tags: ["Alimentação"] });

		// A record stored before enrichment existed, on an entry the user edited and tagged by hand.
		const legacy = { ...enriched("enriched-legacy", -41.22), storeName: null, tags: [] as string[] };
		expect(await processRemote(legacy)).toBe("imported");
		const [{ localId }] = await sql.queryRaw<{ localId: string }>(
			`SELECT "localId" FROM "BankSyncRecord" WHERE "identity"='polp:enriched-legacy'`,
		);
		await sql.executeRaw('UPDATE "Transaction" SET "description"=$2 WHERE "id"=$1', [localId, "Almoço"]);
		await sql.executeRaw(
			`INSERT INTO "TagAssignment" ("id","userId","tag","entityType","entityId") VALUES ('manual-tag','owner','Trabalho','TRANSACTION',$1)`,
			[localId],
		);
		expect(await processRemote(enriched("enriched-legacy", -41.22))).toBe("unchanged");
		const [kept] = await sql.queryRaw<{ description: string; storeName: string | null; tags: string[] }>(
			`SELECT t."description", t."storeName", COALESCE((SELECT array_agg(a."tag") FROM "TagAssignment" a WHERE a."entityId"=t."id"), '{}') AS "tags" FROM "Transaction" t WHERE t."id"=$1`,
			[localId],
		);
		expect(kept).toEqual({ description: "Almoço", storeName: "KFC", tags: ["Trabalho"] });
		const reviews = await sql.queryRaw<{ id: string }>(
			`SELECT "id" FROM "BankSyncRecord" WHERE "identity"='polp:enriched-legacy' AND "state"='REVIEW'`,
		);
		expect(reviews).toHaveLength(0);
	});
	test("PDF pending exact matches link and multiple candidates stay in review", async () => {
		await sql.executeRaw(`INSERT INTO "TransactionImport" ("id","userId","financialAccountId","provider","fileName") VALUES ('pdf','owner','account','NUBANK','PDF');
   INSERT INTO "TransactionImportItem" ("id","transactionImportId","amount","date","description","type","originFinancialAccountId") VALUES ('pdf-item','pdf',45,'2026-02-01','PDF market','EXPENSE','account');`);
		expect(
			await processRemote(
				remote("pdf", { amount: -45, date: "2026-02-01", description: "PDF market" }),
			),
		).toBe("linked");
		await sql.executeRaw(
			`INSERT INTO "Transaction" ("userId","amount","date","description","type","originFinancialAccountId") VALUES ('owner',45,'2026-02-01','PDF market','EXPENSE','account'),('owner',45,'2026-02-01','PDF market','EXPENSE','account');`,
		);
		expect(
			await processRemote(
				remote("ambiguous", { amount: -45, date: "2026-02-01", description: "PDF market" }),
			),
		).toBe("pending");
	});
	test("pending transactions wait for confirmation and discarded records are collected again", async () => {
		expect(await processRemote(remote("waiting", { date: "2026-03-02", pending: true }))).toBe("pending");
		expect(await processRemote(remote("waiting", { date: "2026-03-02", pending: false }))).toBe(
			"imported",
		);
		const { settleExternalReview } = await import("../application/review-tracking");
		const [review] = await sql.queryRaw<{ reviewItemId: string }>(
			'SELECT "reviewItemId" FROM "BankSyncRecord" WHERE "identity"=$1',
			["polp:ambiguous"],
		);
		await settleExternalReview(review.reviewItemId);
		expect(
			await sql.queryRaw('SELECT 1 FROM "BankSyncRecord" WHERE "identity"=$1', ["polp:ambiguous"]),
		).toHaveLength(0);
		expect(
			await processRemote(
				remote("ambiguous", { amount: -45, date: "2026-02-01", description: "PDF market" }),
			),
		).toBe("pending");
	});
	test("batch discard settles only selected external reviews", async () => {
		const { discardExternalReviews } = await import("../application/review-tracking");
		await processRemote(
			remote("batch-a", { amount: -45, date: "2026-02-01", description: "PDF market" }),
		);
		await processRemote(
			remote("batch-b", { amount: -45, date: "2026-02-01", description: "PDF market" }),
		);
		const rows = await sql.queryRaw<{ identity: string; reviewItemId: string }>(
			`SELECT "identity", "reviewItemId" FROM "BankSyncRecord" WHERE "identity"=ANY($1::text[]) ORDER BY "identity"`,
			[["polp:batch-a", "polp:batch-b"]],
		);
		expect(rows).toHaveLength(2);
		expect(rows.every(row => Boolean(row.reviewItemId))).toBeTrue();
		await discardExternalReviews([rows[0]!.reviewItemId, rows[0]!.reviewItemId, "missing"]);
		const states = await sql.queryRaw<{
			identity: string;
			state: string;
			reviewItemId: string | null;
			appliedSnapshot: unknown;
		}>(
			`SELECT "identity", "state", "reviewItemId", "appliedSnapshot" FROM "BankSyncRecord" WHERE "identity"=ANY($1::text[]) ORDER BY "identity"`,
			[["polp:batch-a", "polp:batch-b"]],
		);
		expect(states).toHaveLength(1);
		expect(states[0]).toMatchObject({ identity: "polp:batch-b", reviewItemId: rows[1]!.reviewItemId });
		expect(
			await processRemote(
				remote("batch-a", { amount: -45, date: "2026-02-01", description: "PDF market" }),
			),
		).toBe("pending");
	});
	test("forgetting a record rewinds the checkpoint only back to its bank date", async () => {
		const { discardExternalReviews } = await import("../application/review-tracking");
		await processRemote(remote("rewind", { amount: -45, date: "2026-02-01", description: "PDF market" }));
		const [row] = await sql.queryRaw<{ reviewItemId: string }>(
			'SELECT "reviewItemId" FROM "BankSyncRecord" WHERE "identity"=$1',
			["polp:rewind"],
		);
		const checkpoint = async () =>
			(
				await sql.queryRaw<{ syncedThrough: Date | null }>(
					`SELECT "syncedThrough" FROM "BankSyncBinding" WHERE "id"='binding'`,
				)
			)[0]!.syncedThrough;
		await sql.executeRaw(`UPDATE "BankSyncBinding" SET "syncedThrough"='2026-06-01T00:00:00Z'`);
		await discardExternalReviews([row!.reviewItemId]);
		expect((await checkpoint())!.toISOString().slice(0, 10)).toBe("2026-02-01");
		await processRemote(remote("rewind", { amount: -45, date: "2026-02-01", description: "PDF market" }));
		const [again] = await sql.queryRaw<{ reviewItemId: string }>(
			'SELECT "reviewItemId" FROM "BankSyncRecord" WHERE "identity"=$1',
			["polp:rewind"],
		);
		await sql.executeRaw(`UPDATE "BankSyncBinding" SET "syncedThrough"='2026-01-01T00:00:00Z'`);
		await discardExternalReviews([again!.reviewItemId]);
		expect((await checkpoint())!.toISOString().slice(0, 10)).toBe("2026-01-01");
		await sql.executeRaw(`UPDATE "BankSyncBinding" SET "syncedThrough"=NULL`);
	});
	test("persistent user lock coalesces starts and respects interval", async () => {
		const starts = await Promise.all([startSync("owner", true), startSync("owner", true)]);
		expect(starts[0].runId).toBe(starts[1].runId);
		expect(starts[0].runId).not.toBeNull();
		await sql.executeRaw(`UPDATE "BankSyncRun" SET "status"='COMPLETED' WHERE "id"=$1`, [
			starts[0].runId,
		]);
		expect((await startSync("owner")).runId).toBeNull();
	});
	test("successive card installments share a purchase and retain imported amounts", async () => {
		await sql.executeRaw(`WITH inserted_accounts AS (INSERT INTO "FinancialAccount" ("id","userId","type") VALUES ('card-account','owner','CREDIT_CARD') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('card-account','BRL',0);
   INSERT INTO "CreditCard" ("id","financialAccountId","creditLimit","dueDay","statementDay") VALUES ('card','card-account',1000,10,1);`);
		const cardBinding = {
			...binding,
			creditCardId: "card",
			financialAccountId: null,
			remoteAccountId: "remote-card",
		};
		const purchase = (number: number) =>
			normalizeTransaction(
				{
					accountId: "remote-card",
					amount: 50,
					billId: `bill-${number}`,
					date: "2026-01-15",
					description: "Parcelada",
					id: `installment-${number}`,
					installmentNumber: number,
					provider: "POLP",
					purchaseDate: "2026-01-15",
					totalAmount: 100,
					totalInstallments: 2,
				},
				true,
				[
					{
						closingDate: `2026-0${number + 1}-01`,
						dueDate: `2026-0${number + 1}-10`,
						id: `bill-${number}`,
					},
				],
			);
		expect(await processRemote(purchase(1), cardBinding)).toBe("imported");
		expect(await processRemote(purchase(2), cardBinding)).toBe("linked");
		expect(await processRemote(purchase(2), cardBinding)).toBe("unchanged");
		expect(
			await processRemote(
				{ ...purchase(2), dueDate: "2026-04-10", statementDate: "2026-04-01" },
				cardBinding,
			),
		).toBe("imported");
		const [calendar] = await sql.queryRaw<{ dueDate: string }>(
			`SELECT s."dueDate"::text FROM "CreditInstallmentRecord" i JOIN "CreditCardStatement" s ON s."id"=i."statementId" WHERE i."number"=2`,
		);
		expect(calendar.dueDate).toBe("2026-04-10");
		const purchases = await sql.queryRaw('SELECT * FROM "CreditPurchaseRecord"');
		expect(purchases).toHaveLength(1);
		const installments = await sql.queryRaw<{ amount: number; hasImportedAmount: boolean }>(
			'SELECT "amount","hasImportedAmount" FROM "CreditInstallmentRecord" ORDER BY "number"',
		);
		expect(installments).toEqual([
			{ amount: 50, hasImportedAmount: true },
			{ amount: 50, hasImportedAmount: true },
		]);
		expect(
			await processRemote(
				normalizeTransaction(
					{
						accountId: "remote-card",
						amount: 50,
						date: "2026-01-15",
						description: "Dados incompletos",
						id: "incomplete",
						installmentNumber: 1,
						provider: "POLP",
						totalInstallments: 2,
					},
					true,
				),
				cardBinding,
			),
		).toBe("pending");
	});
	test("closed bills record the bank's statement total and open ones do not", async () => {
		await sql.executeRaw(`WITH inserted_accounts AS (INSERT INTO "FinancialAccount" ("id","userId","type") VALUES ('total-account','owner','CREDIT_CARD') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('total-account','BRL',0);
   INSERT INTO "CreditCard" ("id","financialAccountId","creditLimit","dueDay","statementDay") VALUES ('total-card','total-account',1000,10,1);`);
		const bills = [
			{ closingDate: "2020-01-01", dueDate: "2020-01-10", id: "closed", totalAmount: 321.45 },
			{ closingDate: "2999-01-01", dueDate: "2999-01-10", id: "open", totalAmount: 99 },
		];
		expect(await applyClosedBillTotals("owner", "total-card", bills)).toBe(true);
		expect(await applyClosedBillTotals("owner", "total-card", bills)).toBe(false);
		const statements = await sql.queryRaw<{ manualTotalAmount: string; statementDate: string }>(
			`SELECT "statementDate"::text AS "statementDate","manualTotalAmount"::text AS "manualTotalAmount" FROM "CreditCardStatement" WHERE "creditCardId"='total-card'`,
		);
		expect(statements).toEqual([{ manualTotalAmount: "321.450000", statementDate: "2020-01-01" }]);
	});
	test("failed execution resumes confirmed effects without duplication", async () => {
		const input = remote("rollback", { amount: -67, date: "2026-04-01" });
		await expect(
			sql.withRawTransaction(async () => {
				await processRecord("owner", binding, input);
				throw new Error("simulated interruption");
			}),
		).rejects.toThrow("simulated interruption");
		expect(await processRemote(input)).toBe("imported");
		expect(await processRemote(input)).toBe("unchanged");
	});
	test("worker isolates failed connections and resumes expired leases", async () => {
		await sql.executeRaw(
			`INSERT INTO "BankSyncConnection" ("id","userId","provider","externalId","bankName","status","remoteAccounts") VALUES ('connection-two','owner','POLP','item-two','Second bank','AUTHORISED','[]'); INSERT INTO "BankSyncBinding" ("id","connectionId","remoteAccountId","financialAccountId") VALUES ('binding-two','connection-two','remote-two','account');`,
		);
		await sql.executeRaw(`UPDATE "BankSyncConnection" SET "status"='AUTHORISED' WHERE "id"='connection'`);
		const previousFetch = globalThis.fetch;
		let failFirst = true;
		globalThis.fetch = polpMock(request => {
			const accountId = request.path.match(/^\/accounts\/([^/]+)\/transactions$/)?.[1];
			if (!accountId) return null;
			if (accountId === "remote" && failFirst) return new Response(null, { status: 429 });
			return Response.json({
				data: [accountTransaction(accountId, accountId === "remote" ? "21.00" : "32.00")],
				meta: {},
			});
		});
		try {
			const { handleBankSyncSync, recoverBankSyncRuns, syncStatus } =
				await import("../application/sync");
			const first = await startSync("owner", true);
			const queued = await syncStatus("owner", first.runId!);
			expect(queued.run?.status).toBe("QUEUED");
			expect(queued.run?.errors).toEqual([]);
			await handleBankSyncSync(syncEvent(first.runId!));
			const result = await syncStatus("owner", first.runId!);
			expect(result.run?.status).toBe("PARTIAL");
			expect(result.run?.imported).toBe(1);
			expect(result.run?.errors[0].message).toContain("Limite de consultas");
			failFirst = false;
			const second = await startSync("owner", true);
			await sql.executeRaw(
				`UPDATE "BankSyncRun" SET "status"='RUNNING', "lockedUntil"=now()-interval '1 minute', "workerToken"='abandoned' WHERE "id"=$1`,
				[second.runId],
			);
			await recoverBankSyncRuns();
			await handleBankSyncSync(syncEvent(second.runId!));
			await handleBankSyncSync(syncEvent(second.runId!));
			expect((await syncStatus("owner", second.runId!)).run?.status).toBe("COMPLETED");
			expect(
				await sql.queryRaw(`SELECT * FROM "Transaction" WHERE "description" LIKE 'Worker %'`),
			).toHaveLength(2);
		} finally {
			globalThis.fetch = previousFetch;
		}
	}, 120000);
	test("manual searches read only what changed since the last complete read, unless asked for everything", async () => {
		await sql.executeRaw(`UPDATE "BankSyncBinding" SET "syncedThrough"=NULL`);
		const previousFetch = globalThis.fetch;
		const windows: Array<string | null> = [];
		let failing = false;
		globalThis.fetch = polpMock(request => {
			const accountId = request.path.match(/^\/accounts\/([^/]+)\/transactions$/)?.[1];
			if (!accountId) return null;
			if (accountId === "remote")
				windows.push(new URLSearchParams(request.search).get("fromUpdatedAt"));
			if (failing) return new Response(null, { status: 429 });
			return Response.json({ data: [], meta: {} });
		});
		try {
			const { handleBankSyncSync } = await import("../application/sync");
			const run = async (full: boolean) => {
				const started = await startSync("owner", true, full);
				await handleBankSyncSync(syncEvent(started.runId!));
				return started.runId!;
			};
			await run(false);
			expect(windows).toEqual([null]);
			const [checkpoint] = await sql.queryRaw<{ syncedThrough: Date | null }>(
				`SELECT "syncedThrough" FROM "BankSyncBinding" WHERE "id"='binding'`,
			);
			expect(checkpoint.syncedThrough).not.toBeNull();
			await run(false);
			expect(windows[1]).toBe(new Date(checkpoint.syncedThrough!.getTime() - 86_400_000).toISOString());
			await run(true);
			expect(windows[2]).toBeNull();
			// A failed read keeps the previous checkpoint, so the next search covers the same changes again.
			const [before] = await sql.queryRaw<{ syncedThrough: Date }>(
				`SELECT "syncedThrough" FROM "BankSyncBinding" WHERE "id"='binding'`,
			);
			failing = true;
			await run(false);
			const [after] = await sql.queryRaw<{ syncedThrough: Date }>(
				`SELECT "syncedThrough" FROM "BankSyncBinding" WHERE "id"='binding'`,
			);
			expect(after.syncedThrough.getTime()).toBe(before.syncedThrough.getTime());
		} finally {
			globalThis.fetch = previousFetch;
		}
	}, 120000);
	test("runs push their progress, final status and what they changed to the owner after committing", async () => {
		await sql.executeRaw(`UPDATE "BankSyncBinding" SET "syncedThrough"=NULL`);
		const { userEventBus } = await import("~/shared/infra/realtime");
		const { handleBankSyncSync } = await import("../application/sync");
		const { handleBankSyncSignal } = await import("../application/signals");
		const { findProvider } = await import("../infra/providers");
		const messages: import("~/shared/infra/realtime").RealtimeMessage[] = [];
		const unsubscribe = await userEventBus.subscribe("owner", message => messages.push(message));
		const waitFor = async (predicate: (message: (typeof messages)[number]) => boolean) => {
			for (let attempt = 0; attempt < 100; attempt++) {
				const found = messages.find(predicate);
				if (found) return found;
				await Bun.sleep(50);
			}
			throw new Error("Realtime message not received");
		};
		const previousFetch = globalThis.fetch;
		globalThis.fetch = polpMock(request => {
			const accountId = request.path.match(/^\/accounts\/([^/]+)\/transactions$/)?.[1];
			if (!accountId) return null;
			return Response.json({
				data: accountId === "remote" ? [accountTransaction("pushed", "7.00")] : [],
				meta: {},
			});
		});
		try {
			const run = async () => {
				const { runId } = await startSync("owner", true);
				await handleBankSyncSync(syncEvent(runId!));
				const finished = await waitFor(
					message =>
						message.aggregateType === "bankSyncRun" &&
						message.aggregateId === runId &&
						message.eventType === "finished",
				);
				return { finished, runId: runId! };
			};
			const first = await run();
			const started = messages.find(
				message => message.aggregateId === first.runId && message.eventType === "progress",
			);
			expect(started?.payload).toMatchObject({ run: { id: first.runId, status: "RUNNING" } });
			const payload = first.finished.payload as {
				scoped: boolean;
				status: { run: { id: string; status: string; imported: number } };
				touched: string[];
			};
			expect(payload.scoped).toBe(false);
			expect(payload.status.run).toMatchObject({ id: first.runId, imported: 1, status: "COMPLETED" });
			expect(payload.touched).toEqual(["ledger"]);
			// Committed before the push: a client refetching on it reads the new entry.
			expect(
				await sql.queryRaw(`SELECT 1 FROM "Transaction" WHERE "description"='Worker pushed'`),
			).toHaveLength(1);
			// Nothing new: the finish push names nothing to refetch.
			const second = await run();
			expect((second.finished.payload as { touched: string[] }).touched).toEqual([]);
			// A consent webhook pushes the refreshed connection so an open screen stops waiting on its poll.
			const consent = findProvider("POLP")!.parseWebhook({
				event: "consents",
				resource: "consents",
				resource_id: "item",
			})!;
			await handleBankSyncSignal(createSignalEvent(consent));
			expect(await waitFor(message => message.aggregateType === "bankSyncConnection")).toMatchObject({
				aggregateId: "connection",
				eventType: "updated",
				payload: { status: "AUTHORISED" },
			});
		} finally {
			unsubscribe();
			globalThis.fetch = previousFetch;
		}
	}, 120000);
	test("bank bill payments require a card and known payments retain their link on correction", async () => {
		const input = remote("bill-payment", {
			category: "PAYMENT",
			date: "2026-06-05",
			description: "Pagamento da fatura",
		});
		expect(await processRemote(input)).toBe("pending");
		const [record] = await sql.queryRaw<{ reviewItemId: string }>(
			`SELECT "reviewItemId" FROM "BankSyncRecord" WHERE "identity"='polp:bill-payment'`,
		);
		const [item] = await sql.queryRaw<
			import("../../transaction-imports/application/import-service").ImportItemToApprove &
				Record<string, unknown>
		>(`SELECT * FROM "TransactionImportItem" WHERE "id"=$1`, [record.reviewItemId]);
		const { prepareImportItem } = await import("../../transaction-imports/application/import-service");
		await expect(prepareImportItem(item, "owner")).rejects.toThrow("Selecione o cartão");
		await expect(prepareImportItem({ ...item, paymentCreditCardId: "card" }, "owner")).resolves.toEqual(
			[],
		);
		await sql.executeRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","description","type","originFinancialAccountId","paymentCreditCardId") VALUES ('known-payment','owner',81,'2026-06-06','Pagamento de fatura','EXPENSE','account','card')`,
		);
		const known = remote("known-payment", {
			amount: -81,
			category: "PAYMENT",
			date: "2026-06-06",
			description: "Pagamento de fatura",
		});
		expect(await processRemote(known)).toBe("linked");
		expect(await processRemote({ ...known, amount: -82 })).toBe("imported");
		const [payment] = await sql.queryRaw<{ amount: number; paymentCreditCardId: string }>(
			`SELECT "amount","paymentCreditCardId" FROM "Transaction" WHERE "id"='known-payment'`,
		);
		expect(payment).toEqual({ amount: 82, paymentCreditCardId: "card" });
	});
	test("untouched reviews follow corrections but draft edits are preserved", async () => {
		await sql.executeRaw(
			`INSERT INTO "CurrencyRateSnapshot" ("date","baseCurrency","rates") VALUES ('2026-07-01','USD','{"BRL":5}'),('2026-07-01','BRL','{"USD":0.2}')`,
		);
		const input = remote("review-update", {
			currencyCode: "USD",
			date: "2026-07-01",
			description: "Review change",
		});
		expect(await processRemote(input)).toBe("pending");
		expect(await processRemote({ ...input, amount: -111 })).toBe("unchanged");
		const [record] = await sql.queryRaw<{ reviewItemId: string }>(
			`SELECT "reviewItemId" FROM "BankSyncRecord" WHERE "identity"='polp:review-update'`,
		);
		expect(
			(
				await sql.queryRaw<{ amount: number }>(
					`SELECT "amount" FROM "TransactionImportItem" WHERE "id"=$1`,
					[record.reviewItemId],
				)
			)[0].amount,
		).toBe(555);
		await sql.executeRaw(`UPDATE "TransactionImportItem" SET "description"='Draft edit' WHERE "id"=$1`, [
			record.reviewItemId,
		]);
		await processRemote({ ...input, amount: -112 });
		expect(
			(
				await sql.queryRaw<{ amount: number }>(
					`SELECT "amount" FROM "TransactionImportItem" WHERE "id"=$1`,
					[record.reviewItemId],
				)
			)[0].amount,
		).toBe(555);
	});
	test("mapping changes preserve history and route corrections to the original destination", async () => {
		const input = remote("mapping-change", { date: "2026-07-02", description: "Mapping change" });
		expect(await processRemote(input)).toBe("imported");
		await sql.executeRaw(
			`WITH inserted_accounts AS (INSERT INTO "FinancialAccount" ("id","userId","type") VALUES ('new-destination','owner','CHECKING') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('new-destination','BRL',0)`,
		);
		const changed = { ...binding, financialAccountId: "new-destination" };
		expect(await processRemote(input, changed)).toBe("unchanged");
		expect(await processRemote({ ...input, amount: -101 }, changed)).toBe("pending");
		const [review] = await sql.queryRaw<{ financialAccountId: string }>(
			`SELECT b."financialAccountId" FROM "BankSyncRecord" r JOIN "TransactionImport" b ON b."id"=r."importId" WHERE r."identity"='polp:mapping-change'`,
		);
		expect(review.financialAccountId).toBe("account");
	});
	test("card financial conflicts become a review without partial purchases", async () => {
		const input = normalizeTransaction(
			{
				accountId: "remote-card",
				amount: 50,
				billId: "old-bill",
				date: "2026-08-20",
				description: "Invalid chronology",
				id: "chronology",
				installmentNumber: 1,
				provider: "POLP",
				purchaseDate: "2026-08-20",
				totalAmount: 100,
				totalInstallments: 2,
			},
			true,
			[{ closingDate: "2026-07-01", dueDate: "2026-07-10", id: "old-bill" }],
		);
		expect(
			await processRemote(input, {
				...binding,
				creditCardId: "card",
				financialAccountId: null,
				remoteAccountId: "remote-card",
			}),
		).toBe("pending");
		expect(
			await sql.queryRaw(
				`SELECT * FROM "CreditPurchaseRecord" WHERE "description"='Invalid chronology'`,
			),
		).toHaveLength(0);
		expect(
			await sql.queryRaw(
				`SELECT * FROM "CreditCardImportItem" WHERE "description"='Invalid chronology'`,
			),
		).toHaveLength(1);
	});
	test("a card purchase matching one unclaimed purchase links to it, whatever the bank calls it", async () => {
		const target = {
			...binding,
			creditCardId: "card",
			financialAccountId: null,
			remoteAccountId: "remote-card",
		};
		const bank = (id: string, description: string) =>
			normalizeTransaction(
				{
					accountId: "remote-card",
					amount: 33,
					billId: "auto-bill",
					date: "2026-10-05",
					description,
					id,
					installmentNumber: 1,
					provider: "POLP",
					purchaseDate: "2026-10-05",
					totalAmount: 33,
					totalInstallments: 1,
				},
				true,
				[{ closingDate: "2026-11-01", dueDate: "2026-11-10", id: "auto-bill" }],
			);
		expect(await processRemote(bank("auto-first", "Loja Antiga"), target)).toBe("imported");
		// The purchase stays on the card, but no bank record holds it any more.
		await sql.executeRaw(
			`UPDATE "BankSyncRecord" SET "state"='DISCARDED' WHERE "identity"='polp:auto-first'`,
		);
		expect(await processRemote(bank("auto-second", "Outro Nome"), target)).toBe("linked");
		expect(
			await sql.queryRaw(`SELECT * FROM "CreditCardImportItem" WHERE "description"='Outro Nome'`),
		).toHaveLength(0);
		// That purchase is now held by a record, so an identical one is a different purchase and needs review.
		expect(await processRemote(bank("auto-third", "Terceiro Nome"), target)).toBe("pending");
		expect(
			await sql.queryRaw(`SELECT * FROM "CreditCardImportItem" WHERE "description"='Terceiro Nome'`),
		).toHaveLength(1);
		// Once the purchase is free again the untouched draft settles itself and links on the next read.
		await sql.executeRaw(
			`UPDATE "BankSyncRecord" SET "state"='DISCARDED' WHERE "identity"='polp:auto-second'`,
		);
		expect(await processRemote(bank("auto-third", "Terceiro Nome"), target)).toBe("linked");
		expect(
			await sql.queryRaw(`SELECT * FROM "CreditCardImportItem" WHERE "description"='Terceiro Nome'`),
		).toHaveLength(0);
	});
	test("a card draft the review reconciled to one purchase links to it without being deleted by hand", async () => {
		const target = {
			...binding,
			creditCardId: "card",
			financialAccountId: null,
			remoteAccountId: "remote-card",
		};
		const bank = (id: string, calendar: boolean, description = "Potteryprincess") =>
			normalizeTransaction(
				{
					accountId: "remote-card",
					amount: 17.69,
					...(calendar ? { billId: "rec-bill" } : {}),
					date: "2026-10-08",
					description,
					id,
					installmentNumber: 1,
					provider: "POLP",
					purchaseDate: "2026-10-08",
					totalAmount: 17.69,
					totalInstallments: 1,
				},
				true,
				calendar ? [{ closingDate: "2026-11-01", dueDate: "2026-11-10", id: "rec-bill" }] : [],
			);
		expect(await processRemote(bank("rec-seed", true, "Compra digitada"), target)).toBe("imported");
		const [seed] = await sql.queryRaw<{ localId: string }>(
			`SELECT "localId" FROM "BankSyncRecord" WHERE "identity"='polp:rec-seed'`,
		);
		// Held by another record, the purchase is not a safe match, so the bank's record waits in review.
		expect(await processRemote(bank("rec-draft", false), target)).toBe("pending");
		// The purchase was typed by hand (no bank-confirmed amount) and the other record let go of it.
		await sql.executeRaw(
			`UPDATE "BankSyncRecord" SET "state"='DISCARDED' WHERE "identity"='polp:rec-seed'; UPDATE "CreditInstallmentRecord" SET "hasImportedAmount"=false WHERE "purchaseId"='${seed.localId}'`,
		);
		const [draft] = await sql.queryRaw<{ id: string }>(
			`SELECT "id" FROM "CreditCardImportItem" WHERE "description"='Potteryprincess'`,
		);
		// What opening the review does: match the draft to the purchase and copy the purchase's tags into it.
		await sql.executeRaw(
			`UPDATE "CreditCardImportItem" SET "reconciledCreditPurchaseId"='${seed.localId}', "storeName"='Loja do usuário' WHERE "id"='${draft.id}'; INSERT INTO "TagAssignment" ("id","userId","tag","entityType","entityId") VALUES ('rec-tag','owner','Etiqueta da compra','CREDIT_CARD_IMPORT_ITEM','${draft.id}')`,
		);
		expect(await processRemote(bank("rec-draft", false), target)).toBe("linked");
		expect(
			await sql.queryRaw(`SELECT * FROM "CreditCardImportItem" WHERE "description"='Potteryprincess'`),
		).toHaveLength(0);
		const [bound] = await sql.queryRaw<{ localId: string; state: string }>(
			`SELECT "localId","state" FROM "BankSyncRecord" WHERE "identity"='polp:rec-draft'`,
		);
		expect(bound).toEqual({ localId: seed.localId, state: "APPLIED" });
	});
	test("reading the review approves a draft the review reconciled to a single purchase", async () => {
		const target = {
			...binding,
			creditCardId: "card",
			financialAccountId: null,
			remoteAccountId: "remote-card",
		};
		const bank = (id: string, calendar: boolean, description: string) =>
			normalizeTransaction(
				{
					accountId: "remote-card",
					amount: 23.45,
					...(calendar ? { billId: "auto-bill" } : {}),
					date: "2026-10-09",
					description,
					id,
					installmentNumber: 1,
					provider: "POLP",
					purchaseDate: "2026-10-09",
					totalAmount: 23.45,
					totalInstallments: 1,
				},
				true,
				calendar ? [{ closingDate: "2026-11-01", dueDate: "2026-11-10", id: "auto-bill" }] : [],
			);
		expect(await processRemote(bank("auto-seed", true, "Compra manual"), target)).toBe("imported");
		const [seed] = await sql.queryRaw<{ localId: string }>(
			`SELECT "localId" FROM "BankSyncRecord" WHERE "identity"='polp:auto-seed'`,
		);
		expect(await processRemote(bank("auto-draft", false, "Nome do banco"), target)).toBe("pending");
		await sql.executeRaw(
			`UPDATE "BankSyncRecord" SET "state"='DISCARDED' WHERE "identity"='polp:auto-seed'; UPDATE "CreditInstallmentRecord" SET "hasImportedAmount"=false WHERE "purchaseId"='${seed.localId}'`,
		);
		const [draft] = await sql.queryRaw<{ importId: string }>(
			`SELECT "creditCardImportId" AS "importId" FROM "CreditCardImportItem" WHERE "description"='Nome do banco'`,
		);
		await sql.executeRaw(
			`INSERT INTO "BankSyncBinding" ("id","connectionId","remoteAccountId","creditCardId") VALUES ('binding-card','connection','remote-card','card') ON CONFLICT DO NOTHING`,
		);
		const { getImportReturn } = await import("~/modules/credit-card-imports/application/import-service");
		await getImportReturn("owner", draft.importId);
		const [bound] = await sql.queryRaw<{ localId: string; state: string }>(
			`SELECT "localId","state" FROM "BankSyncRecord" WHERE "identity"='polp:auto-draft'`,
		);
		expect(bound).toEqual({ localId: seed.localId, state: "APPLIED" });
	});
	test("inconsistent totals stay in review without creating a purchase", async () => {
		const input = normalizeTransaction(
			{
				accountId: "remote-card",
				amount: 50,
				billId: "new-bill",
				date: "2026-08-20",
				description: "Invalid total",
				id: "invalid-total",
				installmentNumber: 1,
				provider: "POLP",
				purchaseDate: "2026-08-20",
				totalAmount: 10,
				totalInstallments: 2,
			},
			true,
			[{ closingDate: "2026-09-01", dueDate: "2026-09-10", id: "new-bill" }],
		);
		expect(
			await processRemote(input, {
				...binding,
				creditCardId: "card",
				financialAccountId: null,
				remoteAccountId: "remote-card",
			}),
		).toBe("pending");
		expect(
			await sql.queryRaw(`SELECT * FROM "CreditPurchaseRecord" WHERE "description"='Invalid total'`),
		).toHaveLength(0);
	});
	test("statement charges reconcile PDF identities and allow safe bank corrections", async () => {
		const target = {
			...binding,
			creditCardId: "card",
			financialAccountId: null,
			remoteAccountId: "remote-card",
		};
		const input = normalizeTransaction(
			{
				accountId: "remote-card",
				amount: 9,
				billId: "charge-bill",
				category: "CHARGE",
				date: "2026-08-01",
				description: "IOF",
				id: "charge",
				provider: "POLP",
			},
			true,
			[{ closingDate: "2026-09-01", dueDate: "2026-09-10", id: "charge-bill" }],
		);
		expect(await processRemote(input, target)).toBe("imported");
		expect(
			await processRemote(
				{ ...input, aliases: ["polp:charge-alias"], identity: "polp:charge-alias" },
				target,
			),
		).toBe("linked");
		expect(await processRemote({ ...input, amount: 10, totalAmount: 10 }, target)).toBe("imported");
		expect(
			await sql.queryRaw(`SELECT * FROM "CreditStatementCharge" WHERE "description"='IOF'`),
		).toHaveLength(1);
	});
	test("connecting creates a consent, adopts authorised conflicts and never stores or accepts others' consents", async () => {
		const { createConnection } = await import("../application/configuration");
		await sql.executeRaw(
			`INSERT INTO "BankSyncConnection" ("id","userId","provider","externalId","bankName","status","remoteAccounts") VALUES ('connection-other','other','POLP','other-consent','Bank','AUTHORISED','[]')`,
		);
		const previousFetch = globalThis.fetch;
		let mode: "created" | "authorised" | "other" | "active" | "progress" = "created";
		globalThis.fetch = polpMock(request => {
			if (request.path === "/institutions")
				return Response.json({
					data: [{ id: "bank", name: "Banco Teste", status: "OPERATIONAL", type: "PERSONAL" }],
					meta: {},
				});
			if (request.method === "POST" && request.path === "/consents") {
				if (mode === "created")
					return Response.json({
						data: {
							id: "consent-new",
							status: "AWAITING_AUTHORIZATION",
							url_to_authenticate: "https://bank.example/authorize",
						},
					});
				if (mode === "progress")
					return Response.json({ code: "CONSENT_CREATION_IN_PROGRESS" }, { status: 409 });
				const consent =
					mode === "authorised"
						? "consent-adopted"
						: mode === "active"
							? "consent-new"
							: "other-consent";
				return Response.json(
					{
						available_at: "2026-12-01T00:00:00Z",
						code: mode === "active" ? "AUTHORIZATION_LINK_ACTIVE" : "CONSENT_ALREADY_AUTHORISED",
						consent_id: consent,
					},
					{ status: 409 },
				);
			}
			return null;
		});
		const input = { institutionId: "bank", provider: "POLP", taxId: "12345678901" };
		try {
			// Bank sync is offered per country: Polp serves Brazil only.
			await expect(createConnection("owner", input)).rejects.toThrow("indisponível no seu país");
			await sql.executeRaw(`UPDATE "user" SET "preferredCountry"='US' WHERE "id"='owner'`);
			await expect(createConnection("owner", input)).rejects.toThrow("indisponível no seu país");
			await sql.executeRaw(`UPDATE "user" SET "preferredCountry"='BR' WHERE "id"='owner'`);
			await expect(createConnection("owner", { ...input, taxId: "123" })).rejects.toThrow(
				"CPF inválido",
			);
			const created = await createConnection("owner", input);
			expect(created.authorizeUrl).toBe("https://bank.example/authorize");
			expect(created.connection).toMatchObject({
				bankName: "Banco Teste",
				externalId: "consent-new",
				provider: "POLP",
				status: "AWAITING_AUTHORIZATION",
			});
			mode = "active";
			const active = await createConnection("owner", input);
			expect(active).toMatchObject({ authorizeUrl: null, availableAt: "2026-12-01T00:00:00Z" });
			expect(active.connection.id).toBe(created.connection.id);
			mode = "authorised";
			const adopted = await createConnection("owner", input);
			expect(adopted.connection).toMatchObject({ externalId: "consent-adopted", status: "AUTHORISED" });
			expect(adopted.connection.remoteAccounts.map(a => a.kind)).toEqual(["BANK"]);
			mode = "other";
			await expect(createConnection("owner", input)).rejects.toThrow("outro usuário");
			mode = "progress";
			await expect(createConnection("owner", input)).rejects.toThrow("Aguarde");
			expect(
				await sql.queryRaw(`SELECT 1 FROM "BankSyncConnection" c WHERE c::text LIKE '%12345678901%'`),
			).toHaveLength(0);
			expect(
				await sql.queryRaw(
					`SELECT 1 FROM "BankSyncConnection" WHERE "userId"='other' AND "externalId"='other-consent'`,
				),
			).toHaveLength(1);
		} finally {
			globalThis.fetch = previousFetch;
		}
	});
	test("provider institutions map to the catalog and reserve unknown ones with null configuration", async () => {
		const { syncProviderInstitutions } = await import("../application/institution-links");
		const { proposeInstitution } = await import("~/modules/accounts/application/universal-institutions");
		await sql.executeRaw(
			`INSERT INTO "user" ("id","email","name","role") VALUES ('catalog-admin','admin@example.test','Admin','ADMIN');
			 INSERT INTO "FinancialInstitution" ("id","name","normalizedName","status","aliases","operatingCountryCodes","accountTypes","updatedAt") VALUES ('approved-bank','Banco Aprovado','banco aprovado','APPROVED','{"Aprovado S.A."}','{BR}','{}',NOW())`,
		);
		const remote = [
			{
				id: "by-alias",
				logoUrl: null,
				name: "aprovado  s.a.",
				status: "OPERATIONAL",
				type: "PERSONAL" as const,
			},
			{
				id: "unknown",
				logoUrl: "http://insecure.example/logo.png",
				name: "Credi Teste",
				status: "OPERATIONAL",
				type: "BOTH" as const,
			},
			{
				id: "unknown-twin",
				logoUrl: null,
				name: "CREDI TESTE",
				status: "OPERATIONAL",
				type: "PERSONAL" as const,
			},
		];
		await syncProviderInstitutions("POLP", remote);
		await syncProviderInstitutions("POLP", remote);
		const links = await sql.queryRaw<{
			externalId: string;
			institutionId: string;
			logoUrl: string | null;
		}>(
			`SELECT "externalId","institutionId","logoUrl" FROM "FinancialInstitutionProviderLink" WHERE "provider"='POLP' ORDER BY "externalId"`,
		);
		expect(links.find(link => link.externalId === "by-alias")?.institutionId).toBe("approved-bank");
		const reservedId = links.find(link => link.externalId === "unknown")!.institutionId;
		// Same normalized name, one reservation; plain-http logos are never stored.
		expect(links.find(link => link.externalId === "unknown-twin")?.institutionId).toBe(reservedId);
		expect(links.find(link => link.externalId === "unknown")?.logoUrl).toBeNull();
		const [reserved] = await sql.queryRaw(`SELECT * FROM "FinancialInstitution" WHERE "id"=$1`, [
			reservedId,
		]);
		expect(reserved).toMatchObject({
			accountTypes: null,
			creditInstallmentRemainderOnFirst: null,
			creditStatementClosingInclusive: null,
			currency: null,
			incomplete: true,
			operatingCountryCodes: null,
			status: "RESERVED",
			userId: null,
		});
		const { listInstitutionCatalog } =
			await import("~/modules/accounts/application/consolidate-legacy-institution");
		expect((await listInstitutionCatalog("owner", true)).map(row => row.id)).not.toContain(reservedId);
		// Publishing needs an explicit `incomplete: false` and the whole configuration.
		await expect(
			proposeInstitution("owner", reservedId, "INSTITUTION_UPDATE", { incomplete: false }),
		).rejects.toThrow("Informe países");
		await proposeInstitution("catalog-admin", reservedId, "INSTITUTION_UPDATE", {
			name: "Credi Teste S.A.",
		});
		const [renamed] = await sql.queryRaw(
			`SELECT "status","incomplete","accountTypes" FROM "FinancialInstitution" WHERE "id"=$1`,
			[reservedId],
		);
		expect(renamed).toMatchObject({ accountTypes: null, incomplete: true, status: "RESERVED" });
		// Merging turns the reservation into an alias of the approved institution and moves its links.
		await proposeInstitution("catalog-admin", reservedId, "MERGE", { targetId: "approved-bank" });
		const [target] = await sql.queryRaw<{ aliases: string[] }>(
			`SELECT "aliases" FROM "FinancialInstitution" WHERE "id"='approved-bank'`,
		);
		expect(target?.aliases).toEqual(expect.arrayContaining(["Aprovado S.A.", "Credi Teste S.A."]));
		expect(
			await sql.queryRaw(`SELECT 1 FROM "FinancialInstitutionProviderLink" WHERE "institutionId"=$1`, [
				reservedId,
			]),
		).toHaveLength(0);
		const [merged] = await sql.queryRaw(`SELECT "status" FROM "FinancialInstitution" WHERE "id"=$1`, [
			reservedId,
		]);
		expect(merged).toMatchObject({ status: "MERGED" });
	});
	test("webhook hints resolve the owner locally, drop unknown ids and queue one scoped run per window", async () => {
		// Webhooks are routed by the remote accounts the connection exposes.
		await sql.executeRaw(
			`UPDATE "BankSyncConnection" SET "remoteAccounts"='[{"id":"remote","kind":"BANK"}]' WHERE "id"='connection'`,
		);
		const { acceptWebhook } = await import("../application/signals");
		const { handleBankSyncSignal } = await import("../application/signals");
		const { handleBankSyncSync, syncStatus } = await import("../application/sync");
		const { findProvider } = await import("../infra/providers");
		const provider = findProvider("POLP")!;
		const hint = (resourceId: string) => ({
			event: "accounts.transactions",
			query_parameters: "fromUpdatedAt=2026-06-01T00:00:00Z",
			resource: "accounts",
			resource_id: resourceId,
		});
		expect(await acceptWebhook(provider, hint("unknown-account"))).toBe(false);
		expect(await acceptWebhook(provider, { event: "nope" })).toBe(false);
		expect(await acceptWebhook(provider, hint("remote"))).toBe(true);
		const signal = provider.parseWebhook(hint("remote"))!;
		const signalEvent = createSignalEvent(signal);
		await handleBankSyncSignal(signalEvent);
		await handleBankSyncSignal(signalEvent);
		const scoped = await sql.queryRaw<{
			id: string;
			scope: { remoteAccountId: string; window: unknown };
		}>(`SELECT "id","scope" FROM "BankSyncRun" WHERE "scope" IS NOT NULL AND "status"='QUEUED'`);
		expect(scoped).toHaveLength(1);
		expect(scoped[0].scope).toEqual({
			remoteAccountId: "remote",
			window: { fromUpdatedAt: "2026-06-01T00:00:00Z" },
		});
		// A manual full run owns the user's slot, so the signal run waits instead of racing it.
		await sql.executeRaw(
			`INSERT INTO "BankSyncRun" ("id","userId","status","lockedUntil","workerToken") VALUES ('active-run','owner','RUNNING',now()+interval '2 minutes','other-worker')`,
		);
		await expect(handleBankSyncSync(syncEvent(scoped[0].id))).rejects.toThrow("Busca já em execução");
		await sql.executeRaw(
			`UPDATE "BankSyncRun" SET "status"='COMPLETED', "lockedUntil"=NULL WHERE "id"='active-run'`,
		);
		const previousFetch = globalThis.fetch;
		const queries: string[] = [];
		// The last complete read predates the hint: the webhook run must also cover the gap before it.
		await sql.executeRaw(
			`UPDATE "BankSyncBinding" SET "syncedThrough"='2026-05-10T12:00:00Z' WHERE "id"='binding'`,
		);
		globalThis.fetch = polpMock(request => {
			if (!/^\/accounts\/remote\/transactions$/.test(request.path)) return null;
			queries.push(request.search);
			return Response.json({ data: [accountTransaction("scoped-tx", "9.00")], meta: {} });
		});
		try {
			await handleBankSyncSync(syncEvent(scoped[0].id));
			expect((await syncStatus("owner", scoped[0].id)).run?.status).toBe("COMPLETED");
			expect(queries).toHaveLength(1);
			expect(queries[0]).toContain("fromUpdatedAt=2026-05-09T12%3A00%3A00.000Z");
		} finally {
			globalThis.fetch = previousFetch;
		}
	}, 120000);
	test("identical bank records fetched together stay distinct transactions, with or without times", async () => {
		const description = "Pagamento com Pix HOSTGATOR";
		const first = remote("twin-a", { amount: -98.99, date: "2026-04-08", description });
		const second = remote("twin-b", { amount: -98.99, date: "2026-04-08", description });
		const claimed = new Set<string>();
		expect(await processRemote(first, binding, "owner", { claimed, twins: [second.identity] })).toBe(
			"imported",
		);
		expect(await processRemote(second, binding, "owner", { claimed, twins: [first.identity] })).toBe(
			"imported",
		);
		const count = async () =>
			(
				await sql.queryRaw<{ count: number }>(
					`SELECT count(*)::integer AS "count" FROM "Transaction" WHERE "description"=$1`,
					[description],
				)
			)[0].count;
		expect(await count()).toBe(2);
		expect(
			await processRemote(first, binding, "owner", { claimed: new Set(), twins: [second.identity] }),
		).toBe("unchanged");
		expect(await count()).toBe(2);
		// Another fetch where the first twin is only known from the database must not take over its entry.
		const third = remote("twin-c", { amount: -98.99, date: "2026-04-08", description });
		expect(
			await processRemote(third, binding, "owner", {
				claimed: new Set(),
				twins: [first.identity, second.identity],
			}),
		).toBe("imported");
		expect(await count()).toBe(3);
	});
	test("a record fetched later never takes over an entry already bound to another record", async () => {
		const description = "Débito de Cashback para Fatura do Cartão";
		const first = remote("cashback-a", { amount: -0.82, date: "2025-12-19", description });
		const second = remote("cashback-b", { amount: -0.82, date: "2025-12-19", description });
		// Separate fetches: neither knows the other as a twin and the first claim is gone from memory.
		expect(await processRemote(first, binding, "owner", { claimed: new Set(), twins: [] })).toBe(
			"imported",
		);
		expect(await processRemote(second, binding, "owner", { claimed: new Set(), twins: [] })).toBe(
			"imported",
		);
		const bound = await sql.queryRaw<{ count: number }>(
			`SELECT count(*)::integer AS "count" FROM "BankSyncRecord" WHERE "identity" = ANY($1::text[]) AND "state"='APPLIED' GROUP BY "localId"`,
			[[first.identity, second.identity]],
		);
		expect(bound.map(row => row.count)).toEqual([1, 1]);
	});
	test("a single same-day, same-value entry links on its own; a clearly different time does not", async () => {
		await sql.executeRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","time","description","type","originFinancialAccountId") VALUES ('manual-a','owner',10,'2026-04-01','19:52:00','2 espetinhos','EXPENSE','account'),('manual-b','owner',11,'2026-04-02','19:30:00','Espetinho','EXPENSE','account'),('manual-c','owner',12,'2026-04-03','19:30:00','Lanche','INCOME','account')`,
		);
		expect(
			await processRemote(
				remote("unambiguous", {
					amount: -10,
					date: "2026-04-01",
					description: "Pagamento com Pix Fabio",
				}),
			),
		).toBe("linked");
		const [linked] = await sql.queryRaw<{ localId: string; state: string }>(
			`SELECT "localId","state" FROM "BankSyncRecord" WHERE "identity"='polp:unambiguous'`,
		);
		expect(linked).toMatchObject({ localId: "manual-a", state: "APPLIED" });
		expect(
			await processRemote(
				remote("other-time", {
					amount: -11,
					date: "2026-04-02",
					description: "Pagamento com Pix Alan",
					purchaseTime: "08:00:00",
				}),
			),
		).toBe("imported");
		expect(
			await processRemote(
				remote("close-time", {
					amount: -11,
					date: "2026-04-02",
					description: "Pagamento com Pix Alan",
					purchaseTime: "19:35:00",
				}),
			),
		).toBe("linked");
		// An income of the same value is not the expense, whatever the description says.
		expect(
			await processRemote(
				remote("opposite", { amount: 12, date: "2026-04-03", description: "Lanche" }),
			),
		).toBe("linked");
		expect(
			await processRemote(
				remote("opposite-sign", { amount: -12, date: "2026-04-03", description: "Lanche" }),
			),
		).toBe("imported");
	});
	test("a transfer links on its own to the bank record of the same side of the account, and keeps its type", async () => {
		await sql.executeRaw(
			`WITH inserted AS (INSERT INTO "FinancialAccount" ("id","userId","type") VALUES ('owner-second-account','owner','CHECKING') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") SELECT "id",'BRL',0 FROM inserted`,
		);
		await sql.executeRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","time","type","originFinancialAccountId","destinationFinancialAccountId") VALUES ('transfer-out','owner',20,'2026-04-10','23:56:00','TRANSFER','account','owner-second-account'),('transfer-in','owner',30,'2026-04-11','10:00:00','TRANSFER','owner-second-account','account')`,
		);
		expect(
			await processRemote(
				remote("transfer-out", {
					amount: -20,
					date: "2026-04-10",
					description: "Pix enviado - Fulano",
					purchaseTime: "23:56:00",
				}),
			),
		).toBe("linked");
		expect(
			await processRemote(
				remote("transfer-in", {
					amount: 30,
					date: "2026-04-11",
					description: "Pix recebido - Fulano",
					purchaseTime: "10:00:00",
				}),
			),
		).toBe("linked");
		const linked = await sql.queryRaw<{ identity: string; localId: string; state: string }>(
			`SELECT "identity","localId","state" FROM "BankSyncRecord" WHERE "identity" IN ('polp:transfer-out','polp:transfer-in') ORDER BY "identity" DESC`,
		);
		expect(linked).toMatchObject([
			{ localId: "transfer-out", state: "APPLIED" },
			{ localId: "transfer-in", state: "APPLIED" },
		]);
		const types = await sql.queryRaw<{ type: string }>(
			`SELECT "type" FROM "Transaction" WHERE "id" IN ('transfer-out','transfer-in')`,
		);
		expect(types.every(row => row.type === "TRANSFER")).toBe(true);
		// The other side of an outgoing transfer is not this account's movement.
		await sql.executeRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","time","type","originFinancialAccountId","destinationFinancialAccountId") VALUES ('transfer-wrong-side','owner',40,'2026-04-12','09:00:00','TRANSFER','account','owner-second-account')`,
		);
		expect(
			await processRemote(
				remote("income-wrong-side", {
					amount: 40,
					date: "2026-04-12",
					description: "Pix recebido - Ciclano",
					purchaseTime: "09:00:00",
				}),
			),
		).not.toBe("linked");
	});
	test("a recurrence entry the bank confirms takes the bank's value and keeps its name", async () => {
		await sql.executeRaw(
			`INSERT INTO "Recurrence" ("id","userId","name","amount","movement","unit","interval","dayOfMonth","startDate","materializedThrough","originFinancialAccountId") VALUES ('rec-net','owner','Netflix',55.9,'EXPENSE','MONTH',1,10,'2026-04-01','2026-04-30','account');
   INSERT INTO "Transaction" ("id","userId","amount","date","description","type","originFinancialAccountId","recurrenceId","recurrenceOccurrenceDate") VALUES ('rec-net-tx','owner',55.9,'2026-04-10','Netflix','EXPENSE','account','rec-net','2026-04-10');
   INSERT INTO "RecurrenceOccurrence" ("recurrenceId","date","transactionId") VALUES ('rec-net','2026-04-10','rec-net-tx');`,
		);
		expect(
			await processRemote(
				remote("netflix", {
					amount: -59.9,
					date: "2026-04-10",
					description: "Pagamento com Pix NETFLIX COM",
				}),
			),
		).toBe("linked");
		const [saved] = await sql.queryRaw<{ amount: string; description: string; recurrenceId: string }>(
			`SELECT "amount"::text AS "amount","description","recurrenceId" FROM "Transaction" WHERE "id"='rec-net-tx'`,
		);
		expect(saved).toMatchObject({ description: "Netflix", recurrenceId: "rec-net" });
		expect(Number(saved.amount)).toBe(59.9);
		expect(
			(
				await sql.queryRaw<{ localId: string }>(
					`SELECT "localId" FROM "BankSyncRecord" WHERE "identity"='polp:netflix' AND "state"='APPLIED'`,
				)
			)[0].localId,
		).toBe("rec-net-tx");
		// The bank repeating the same record changes nothing and a later correction still applies.
		expect(
			await processRemote(
				remote("netflix", {
					amount: -59.9,
					date: "2026-04-10",
					description: "Pagamento com Pix NETFLIX COM",
				}),
			),
		).toBe("unchanged");
		expect(
			await processRemote(
				remote("netflix", {
					amount: -60.9,
					date: "2026-04-10",
					description: "Pagamento com Pix NETFLIX COM",
				}),
			),
		).toBe("imported");
	});
	test("a bank record that arrives before the schedule is adopted instead of duplicated", async () => {
		await sql.executeRaw(
			`INSERT INTO "Recurrence" ("id","userId","name","amount","movement","unit","interval","dayOfMonth","startDate","materializedThrough","originFinancialAccountId") VALUES ('rec-rent','owner','Aluguel',1500,'EXPENSE','MONTH',1,5,'2026-05-01','2026-04-30','account')`,
		);
		expect(
			await processRemote(
				remote("rent", {
					amount: -1500,
					date: "2026-05-04",
					description: "Pix enviado Imobiliaria Centro",
				}),
			),
		).toBe("imported");
		const { materializeRecurrence } = await import("~/modules/recurring/application/recurrences");
		await materializeRecurrence("owner", "rec-rent", "2026-05-31");
		const rows = await sql.queryRaw<{ id: string; description: string; recurrenceId: string | null }>(
			`SELECT "id","description","recurrenceId" FROM "Transaction" WHERE "originFinancialAccountId"='account' AND "date">='2026-05-02' AND "date"<='2026-05-31'`,
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			description: "Pix enviado Imobiliaria Centro",
			recurrenceId: "rec-rent",
		});
		const [occurrence] = await sql.queryRaw<{ transactionId: string }>(
			`SELECT "transactionId" FROM "RecurrenceOccurrence" WHERE "recurrenceId"='rec-rent' AND "date"='2026-05-05'`,
		);
		expect(occurrence.transactionId).toBe(rows[0].id);
		// The adoption is not a local edit: a later bank correction still applies by itself.
		expect(
			await processRemote(
				remote("rent", {
					amount: -1510,
					date: "2026-05-04",
					description: "Pix enviado Imobiliaria Centro",
				}),
			),
		).toBe("imported");
	});
	test("untouched reviews that became unambiguous settle themselves, yields included", async () => {
		await sql.executeRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","description","type","originFinancialAccountId") VALUES ('cafe-a','owner',30,'2026-04-20','Cafe A','EXPENSE','account'),('cafe-b','owner',30,'2026-04-20','Cafe B','EXPENSE','account')`,
		);
		const cafe = remote("settling", { amount: -30, date: "2026-04-20", description: "Padaria" });
		expect(await processRemote(cafe)).toBe("pending");
		const [review] = await sql.queryRaw<{ reviewItemId: string }>(
			`SELECT "reviewItemId" FROM "BankSyncRecord" WHERE "identity"='polp:settling'`,
		);
		expect(await processRemote(cafe)).toBe("unchanged");
		await sql.executeRaw(`DELETE FROM "Transaction" WHERE "id"='cafe-b'`);
		expect(await processRemote(cafe)).toBe("linked");
		expect(
			await sql.queryRaw(`SELECT 1 FROM "TransactionImportItem" WHERE "id"=$1`, [review.reviewItemId]),
		).toHaveLength(0);
		expect(
			(
				await sql.queryRaw<{ localId: string; state: string }>(
					`SELECT "localId","state" FROM "BankSyncRecord" WHERE "identity"='polp:settling'`,
				)
			)[0],
		).toMatchObject({ localId: "cafe-a", state: "APPLIED" });
		await sql.executeRaw(`INSERT INTO "TransactionImport" ("id","userId","financialAccountId","provider","fileName") VALUES ('yield-pdf','owner','account','NUBANK','PDF');
   INSERT INTO "TransactionImportItem" ("id","transactionImportId","amount","date","description","type","destinationFinancialAccountId") VALUES ('yield-pdf-a','yield-pdf',2.5,'2026-04-21','Rendimentos','YIELD','account'),('yield-pdf-b','yield-pdf',2.5,'2026-04-21','Rendimentos','YIELD','account');`);
		const income = {
			...remote("legacy-yield", { amount: 2.5, date: "2026-04-21", description: "Rendimentos" }),
			time: null,
		};
		expect(await processRemote(income)).toBe("pending");
		await sql.executeRaw(`DELETE FROM "TransactionImportItem" WHERE "transactionImportId"='yield-pdf'`);
		expect(await processRemote(income)).toBe("imported");
		expect(
			(
				await sql.queryRaw<{ amount: string; kind: string; origin: string }>(
					`SELECT "amount"::text AS "amount","kind","origin" FROM "FinancialAccountYield" WHERE "financialAccountId"='account' AND "date"='2026-04-21'`,
				)
			)[0],
		).toMatchObject({ kind: "MANUAL", origin: "USER" });
	});
	test("an untouched review left without candidates imports the record as new", async () => {
		await sql.executeRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","description","type","originFinancialAccountId") VALUES ('nm-a','owner',41,'2026-04-22','Nm A','EXPENSE','account'),('nm-b','owner',41,'2026-04-22','Nm B','EXPENSE','account')`,
		);
		const record = remote("no-match", { amount: -41, date: "2026-04-22", description: "Sem par" });
		expect(await processRemote(record)).toBe("pending");
		await sql.executeRaw(`DELETE FROM "Transaction" WHERE "id" IN ('nm-a','nm-b')`);
		expect(await processRemote(record)).toBe("imported");
		expect(
			await sql.queryRaw(`SELECT 1 FROM "TransactionImportItem" WHERE "description"='Sem par'`),
		).toHaveLength(0);
		expect(
			(
				await sql.queryRaw<{ state: string }>(
					`SELECT "state" FROM "BankSyncRecord" WHERE "identity"='polp:no-match'`,
				)
			)[0],
		).toMatchObject({ state: "APPLIED" });
	});
	test("disconnect revokes at the provider, removes connections and bindings, preserves history and aliases", async () => {
		const previousFetch = globalThis.fetch;
		const revoked: string[] = [];
		globalThis.fetch = polpMock(request => {
			if (request.method !== "DELETE") return null;
			revoked.push(request.path);
			return new Response(null, { status: 204 });
		});
		try {
			await disconnect("owner");
		} finally {
			globalThis.fetch = previousFetch;
		}
		expect(revoked).toContain("/consents/item");
		expect(await sql.queryRaw('SELECT * FROM "BankSyncBinding"')).toHaveLength(0);
		expect(
			await sql.queryRaw('SELECT * FROM "BankSyncConnection" WHERE "userId"=$1', ["owner"]),
		).toHaveLength(0);
		expect(
			await sql.queryRaw('SELECT * FROM "BankSyncConnection" WHERE "userId"=$1', ["other"]),
		).toHaveLength(1);
		expect((await sql.queryRaw('SELECT * FROM "Transaction"')).length).toBeGreaterThan(0);
		expect((await sql.queryRaw('SELECT * FROM "BankSyncIdentity"')).length).toBeGreaterThan(0);
	});
});
