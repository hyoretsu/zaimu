import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { Client } from "pg";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import type { CreditBookViewDTO } from "../infra/elysia/CreditBookDTO";

const testUrl = requireFixtureUrl("NORMALIZED_PURCHASE_TEST_URL");
// SQL shapes only; parameters and financial values never enter failure diagnostics.
let activeQueries: Map<string, number> | undefined;
const originalQuery = Client.prototype.query;
Client.prototype.query = function (this: Client, ...args: unknown[]) {
	if (activeQueries) {
		const value = args[0];
		const text =
			typeof value === "string"
				? value
				: value && typeof value === "object" && "text" in value
					? String(value.text)
					: "unknown";
		const shape = text.replace(/\s+/g, " ").replace(/\$\d+/g, "?").slice(0, 180);
		activeQueries.set(shape, (activeQueries.get(shape) ?? 0) + 1);
	}
	return Reflect.apply(originalQuery, this, args);
} as typeof Client.prototype.query;

/** Requires the migrated schema in a fresh, explicitly named local disposable database. */
describe("normalized refund transactions", () => {
	let client: Client;
	let refunds: typeof import("../application/normalized-refunds");
	const context = {
		cardId: "normalized-test-card",
		purchaseId: "normalized-test-purchase",
		userId: "normalized-test-user",
	};
	const secondContext = { ...context, purchaseId: "normalized-test-second" };
	beforeAll(async () => {
		process.env.DATABASE_URL = testUrl;
		process.env.BETTER_AUTH_SECRET = "local-normalized-credit-tests-secret-123456789";
		process.env.REDIS_URL = requireFixtureUrl("CACHE_TEST_REDIS_URL");
		process.env.BETTER_AUTH_URL = "http://localhost:3333";
		refunds = await import("../application/normalized-refunds");
		client = new Client({ connectionString: testUrl });
		await client.connect();
		await client.query(`
 BEGIN;
		 INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2),('USD','FIAT','US dollar',2),('EUR','FIAT','Euro',2) ON CONFLICT DO NOTHING;
		 INSERT INTO "user" ("id", "email", "name") VALUES ('normalized-test-user', 'normalized@example.test', 'Teste');
		 INSERT INTO "FinancialInstitution" ("id", "userId", "name", "normalizedName")
		 VALUES ('normalized-test-bank', 'normalized-test-user', 'Banco', 'banco');
		 WITH inserted_accounts AS (INSERT INTO "FinancialAccount" ("id", "userId", "name", "type", "institutionId")
		 VALUES ('normalized-test-account', 'normalized-test-user', 'Cartão', 'CREDIT_CARD', 'normalized-test-bank') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('normalized-test-account','BRL',0);
		 INSERT INTO "CreditCard" ("id", "financialAccountId", "creditLimit", "statementDay", "dueDay")
		 VALUES ('normalized-test-card', 'normalized-test-account', 5000, 31, 5);
		 INSERT INTO "CreditPurchaseRecord" ("id", "userId", "creditCardId", "description", "purchaseDate", "totalAmount")
		 VALUES ('normalized-test-purchase', 'normalized-test-user', 'normalized-test-card', 'Compra', '2024-08-10', 300),
		 ('normalized-test-second', 'normalized-test-user', 'normalized-test-card', 'Outra compra', '2024-08-10', 100),
		 ('normalized-test-sync', 'normalized-test-user', 'normalized-test-card', 'Compra offline', '2024-08-10', 100);
		 INSERT INTO "CreditInstallmentPlan" ("purchaseId", "number", "amount")
		 VALUES ('normalized-test-purchase', 1, 100), ('normalized-test-purchase', 2, 100), ('normalized-test-purchase', 3, 100),
		 ('normalized-test-second', 1, 100), ('normalized-test-sync', 1, 100);
 COMMIT;
		`);
	});

	afterAll(async () => {
		Client.prototype.query = originalQuery;
		await client?.query(`DELETE FROM "user" WHERE "id" = 'normalized-test-user'`);
		await client?.end();
		const sql = await import("~/shared/infra/sql");
		await sql.closeDatabase();
	});

	test("full refund posts difference without saving an institution default; edit keeps ID", async () => {
		const refund = await refunds.createNormalizedRefund(context, {
			creditDate: "2024-08-20",
			policy: "CANCEL_FUTURE_INSTALLMENTS",
		});
		expect(refund.amountCents).toBe(30000);
		expect(refund.cancellationEligible).toBe(true);
		// First purchase cancels future R$ 200 and its R$ 100 credit pays the statement. The statement keeps the
		// R$ 300 of its three charges and lists the credit as paid, so R$ 200 (the other two purchases) remain due.
		const statement = (
			await client.query(
				`SELECT "totalAmount","paidAmount" FROM "CreditCardStatement" WHERE "id" = $1`,
				[refund.creditStatementId],
			)
		).rows[0];
		expect(Number(statement.totalAmount)).toBe(300);
		expect(Number(statement.paidAmount)).toBe(100);
		// A refund choice never becomes an institution default.
		expect(
			(
				await client.query(
					`SELECT "creditRefundSameStatementPolicy", "creditRefundLaterStatementPolicy" FROM "FinancialInstitution" WHERE "id" = 'normalized-test-bank'`,
				)
			).rows[0],
		).toEqual({ creditRefundLaterStatementPolicy: null, creditRefundSameStatementPolicy: null });
		const edited = await refunds.editNormalizedRefund(context, refund.id, {
			amount: 100,
			creditDate: "2024-09-20",
		});
		expect(edited.id).toBe(refund.id);
		expect(edited.amountCents).toBe(10000);
		expect(edited.cancellationEligible).toBe(false);
		const rows = await client.query(`SELECT "id" FROM "CreditRefundRecord" WHERE "purchaseId" = $1`, [
			context.purchaseId,
		]);
		expect(rows.rows).toEqual([{ id: refund.id }]);
		await refunds.deleteNormalizedRefund(context, refund.id);
		expect(
			(await client.query(`SELECT "id" FROM "CreditRefundRecord" WHERE "id" = $1`, [refund.id])).rows,
		).toHaveLength(0);
		expect(
			(await client.query(`SELECT "id" FROM "CreditEntryReference" WHERE "refundId"=$1`, [refund.id]))
				.rows,
		).toHaveLength(0);
		const { readCreditBook } = await import("../application/normalized-credit-book");
		const { syncCreditBook } = await import("../application/sync-credit-book");
		const stale = await readCreditBook(context.userId, context.cardId);
		stale.refunds.push(refund);
		await expect(syncCreditBook(context.userId, stale)).rejects.toThrow("excluído");
	});

	test("concurrent refunds preserve both credits above the purchase total", async () => {
		const results = await Promise.allSettled([
			refunds.createNormalizedRefund(secondContext, { amount: 70, creditDate: "2024-08-20" }),
			refunds.createNormalizedRefund(secondContext, { amount: 70, creditDate: "2024-08-20" }),
		]);
		expect(results.filter(result => result.status === "fulfilled")).toHaveLength(2);
		expect(results.filter(result => result.status === "rejected")).toHaveLength(0);
		expect(
			Number(
				(
					await client.query(
						`SELECT sum("amount") FROM "CreditRefundRecord" WHERE "purchaseId" = $1 AND "deletedAt" IS NULL`,
						[secondContext.purchaseId],
					)
				).rows[0].sum,
			),
		).toBe(140);
	});

	test("failure during replay rolls back refund and institutional state", async () => {
		const snapshot = async () => ({
			policy: (
				await client.query(
					`SELECT "creditRefundSameStatementPolicy", "creditRefundLaterStatementPolicy" FROM "FinancialInstitution" WHERE "id"='normalized-test-bank'`,
				)
			).rows,
			refunds: (
				await client.query(`SELECT * FROM "CreditRefundRecord" WHERE "purchaseId"=$1 ORDER BY "id"`, [
					secondContext.purchaseId,
				])
			).rows,
		});
		const before = await snapshot();
		await client.query(
			`CREATE FUNCTION fail_normalized_replay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Injected replay failure'; END $$; CREATE TRIGGER fail_normalized_replay BEFORE UPDATE ON "CreditCardStatement" FOR EACH ROW EXECUTE FUNCTION fail_normalized_replay();`,
		);
		try {
			await expect(
				refunds.createNormalizedRefund(secondContext, { amount: 10, creditDate: "2024-08-20" }),
			).rejects.toThrow("Injected replay failure");
			expect(await snapshot()).toEqual(before);
		} finally {
			await client.query(
				`DROP TRIGGER fail_normalized_replay ON "CreditCardStatement"; DROP FUNCTION fail_normalized_replay();`,
			);
		}
	});

	test("sync tombstone removes a deleted purchase without resurrecting it", async () => {
		const { readCreditBook } = await import("../application/normalized-credit-book");
		const { syncCreditBook } = await import("../application/sync-credit-book");
		const book = await readCreditBook(context.userId, context.cardId);
		const stale = structuredClone(book);
		book.deletedPurchaseIds = ["normalized-test-sync"];
		book.purchases = book.purchases.filter(purchase => purchase.id !== "normalized-test-sync");
		book.installments = book.installments.filter(
			installment => installment.purchaseId !== "normalized-test-sync",
		);
		await syncCreditBook(context.userId, book);
		expect(
			(
				await client.query(
					`SELECT "id" FROM "CreditPurchaseRecord" WHERE "id" = 'normalized-test-sync'`,
				)
			).rows,
		).toHaveLength(0);
		await expect(syncCreditBook(context.userId, stale)).rejects.toThrow("Compra excluída");
	});

	test("fixed debt split and refund event identities survive edits and deletion", async () => {
		const { mutateCreditBook, newBookPurchase } = await import("../application/normalized-credit-book");
		await client.query(
			`INSERT INTO "DebtPerson" ("id","userId","name","normalizedName") VALUES ('normalized-test-person',$1,'Pessoa','pessoa')`,
			[context.userId],
		);
		const purchaseId = await mutateCreditBook(
			context.userId,
			context.cardId,
			book =>
				newBookPurchase(book, {
					debtSplitRule: {
						mode: "FIXED",
						ownerIncluded: true,
						participants: [{ debtPersonId: "normalized-test-person", fixedAmount: 33.33 }],
					},
					description: "Rateada",
					installments: 1,
					purchaseDate: "2024-08-10",
					totalAmount: 100,
				}).id,
		);
		const split = await client.query(
			`SELECT s."id",p."id" AS "participantId" FROM "DebtSplit" s JOIN "DebtSplitParticipant" p ON p."debtSplitId"=s."id" WHERE s."creditPurchaseId"=$1`,
			[purchaseId],
		);
		const target = { ...context, purchaseId };
		const refund = await refunds.createNormalizedRefund(target, { amount: 30, creditDate: "2024-08-20" });
		const event = await client.query(
			`SELECT e."id",e."effect" FROM "DebtPurchaseLink" l JOIN "DebtEvent" e ON e."id"=l."eventId" WHERE l."creditPurchaseId"=$1`,
			[refund.id],
		);
		expect(Number(event.rows[0].effect)).toBe(-9.99);
		await refunds.editNormalizedRefund(target, refund.id, { amount: 60 });
		const edited = await client.query(`SELECT "id","effect" FROM "DebtEvent" WHERE "id"=$1`, [
			event.rows[0].id,
		]);
		expect(Number(edited.rows[0].effect)).toBe(-19.99);
		await mutateCreditBook(context.userId, context.cardId, book => {
			const p = book.purchases.find(p => p.id === purchaseId)!;
			p.debtSplitRule = {
				mode: "FIXED",
				ownerIncluded: true,
				participants: [{ debtPersonId: "normalized-test-person", fixedAmount: 40 }],
			};
		});
		expect(
			(
				await client.query(
					`SELECT s."id",p."id" AS "participantId" FROM "DebtSplit" s JOIN "DebtSplitParticipant" p ON p."debtSplitId"=s."id" WHERE s."creditPurchaseId"=$1`,
					[purchaseId],
				)
			).rows,
		).toEqual(split.rows);
		await refunds.deleteNormalizedRefund(target, refund.id);
		expect(
			Number(
				(await client.query(`SELECT "effect" FROM "DebtEvent" WHERE "id"=$1`, [event.rows[0].id]))
					.rows[0].effect,
			),
		).toBe(0);
		const before = Number(
			(
				await client.query(`SELECT count(*) AS n FROM "DebtEvent" WHERE "createdByUserId"=$1`, [
					context.userId,
				])
			).rows[0].n,
		);
		await client.query(
			`CREATE FUNCTION fail_debt_replay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Injected debt replay failure'; END $$; CREATE TRIGGER fail_debt_replay BEFORE UPDATE ON "CreditCardStatement" FOR EACH ROW EXECUTE FUNCTION fail_debt_replay();`,
		);
		try {
			await expect(
				refunds.createNormalizedRefund(target, { amount: 10, creditDate: "2024-08-20" }),
			).rejects.toThrow();
			expect(
				Number(
					(
						await client.query(
							`SELECT count(*) AS n FROM "DebtEvent" WHERE "createdByUserId"=$1`,
							[context.userId],
						)
					).rows[0].n,
				),
			).toBe(before);
		} finally {
			await client.query(
				`DROP TRIGGER fail_debt_replay ON "CreditCardStatement"; DROP FUNCTION fail_debt_replay();`,
			);
		}
	});
	test("a refund split credits only the people it names; refunds without one stay proportional", async () => {
		const { mutateCreditBook, newBookPurchase } = await import("../application/normalized-credit-book");
		await client.query(
			`INSERT INTO "DebtPerson" ("id","userId","name","normalizedName") VALUES ('refund-split-a',$1,'Ana','ana'),('refund-split-b',$1,'Bia','bia')`,
			[context.userId],
		);
		const purchaseId = await mutateCreditBook(
			context.userId,
			context.cardId,
			book =>
				newBookPurchase(book, {
					debtSplitRule: {
						mode: "FIXED",
						ownerIncluded: true,
						participants: [
							{ debtPersonId: "refund-split-a", fixedAmount: 50 },
							{ debtPersonId: "refund-split-b", fixedAmount: 30 },
						],
					},
					description: "Rachada em três",
					installments: 1,
					purchaseDate: "2024-08-10",
					totalAmount: 100,
				}).id,
		);
		const target = { ...context, purchaseId };
		const effects = async (refundId: string) =>
			Object.fromEntries(
				(
					await client.query(
						`SELECT e."debtPersonId",e."effect" FROM "DebtPurchaseLink" l JOIN "DebtEvent" e ON e."id"=l."eventId" WHERE l."creditPurchaseId"=$1 ORDER BY e."debtPersonId"`,
						[refundId],
					)
				).rows.map(row => [row.debtPersonId, Number(row.effect)]),
			);
		const whole = await refunds.createNormalizedRefund(target, {
			amount: 30,
			creditDate: "2024-08-20",
			debtSplitRule: {
				mode: "FIXED",
				ownerIncluded: false,
				participants: [{ debtPersonId: "refund-split-b", fixedAmount: 30 }],
			},
		});
		expect(await effects(whole.id)).toEqual({ "refund-split-b": -30 });
		const mixed = await refunds.createNormalizedRefund(target, {
			amount: 20,
			creditDate: "2024-08-21",
			debtSplitRule: {
				mode: "FIXED",
				ownerIncluded: true,
				participants: [
					{ debtPersonId: "refund-split-a", fixedAmount: 5 },
					{ debtPersonId: "refund-split-b", fixedAmount: 5 },
				],
			},
		});
		expect(await effects(mixed.id)).toEqual({ "refund-split-a": -5, "refund-split-b": -5 });
		const proportional = await refunds.createNormalizedRefund(target, {
			amount: 10,
			creditDate: "2024-08-22",
		});
		expect(await effects(proportional.id)).toEqual({ "refund-split-a": -5, "refund-split-b": -3 });
		await refunds.editNormalizedRefund(target, whole.id, {
			debtSplitRule: {
				mode: "FIXED",
				ownerIncluded: false,
				participants: [{ debtPersonId: "refund-split-a", fixedAmount: 30 }],
			},
		});
		expect(await effects(whole.id)).toEqual({ "refund-split-a": -30, "refund-split-b": 0 });
		await expect(
			refunds.editNormalizedRefund(target, whole.id, {
				debtSplitRule: {
					mode: "FIXED",
					ownerIncluded: false,
					participants: [{ debtPersonId: "refund-split-a", fixedAmount: 31 }],
				},
			}),
		).rejects.toThrow();
	});

	test("authenticated HTTP contracts, import review, owner isolation and atomic reconstruction", async () => {
		const { default: Elysia } = await import("elysia");
		const { CreditCardsController } = await import("../infra/elysia/CreditCardsController");
		const { CreditCardImportsController } =
			await import("../../credit-card-imports/infra/elysia/CreditCardImportsController");
		const { HttpException } = await import("~/shared/errors");
		const app = new Elysia()
			.error({ HttpException })
			.onError(({ error, set }) => {
				if (error instanceof HttpException) {
					set.status = error.statusCode;
					return { error: error.message };
				}
			})
			.use(CreditCardsController)
			.use(CreditCardImportsController);
		const token = "normalized-test-session";
		await client.query(
			`INSERT INTO "session" ("id","token","userId","expiresAt") VALUES ('normalized-test-session',$1,$2,now()+interval '7 days')`,
			[token, context.userId],
		);
		const { auth } = await import("~/modules/auth/auth");
		const authContext = await auth.$context;
		const session = await authContext.internalAdapter.findSession(token);
		expect(session).not.toBeNull();
		expect(session!.session.expiresAt.getTime()).toBeGreaterThan(Date.now());
		const cookie = `${authContext.authCookies.sessionToken.name}=${encodeURIComponent(`${token}.${createHmac("sha256", authContext.secret).update(token).digest("base64")}`)}`;
		const request = (path: string, method = "GET", body?: unknown, authenticated = true) =>
			app.handle(
				new Request(`http://localhost${path}`, {
					headers: { "content-type": "application/json", ...(authenticated ? { cookie } : {}) },
					method,
					...(body ? { body: JSON.stringify(body) } : {}),
				}),
			);
		expect((await request(`/credit-cards/${context.cardId}/book`, "GET", undefined, false)).status).toBe(
			401,
		);
		expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull();
		const initial = await request(`/credit-cards/${context.cardId}/book`);
		expect(initial.status).toBe(200);
		const initialBook = (await initial.json()) as CreditBookViewDTO;
		expect(initialBook.purchases.length).toBeGreaterThan(0);
		const created = await request(`/credit-cards/${context.cardId}/purchases`, "POST", {
			description: "HTTP compra",
			installments: 2,
			purchaseDate: "2024-08-10",
			storeName: "Loja",
			totalAmount: 120,
		});
		expect(created.status).toBe(200);
		const book = (await (
			await request(`/credit-cards/${context.cardId}/book`)
		).json()) as CreditBookViewDTO;
		const purchase = book.purchases.find((p: { description: string }) => p.description === "HTTP compra");
		expect(purchase!.totalAmountCents).toBe(12000);
		const originalInstallments = book.installments.filter(i => i.purchaseId === purchase!.id);
		expect(originalInstallments).toHaveLength(2);
		const converted = await request(
			`/credit-cards/${context.cardId}/purchases/${purchase!.id}`,
			"PATCH",
			{
				installments: 1,
			},
		);
		expect(converted.status).toBe(200);
		const convertedBook = (await (
			await request(`/credit-cards/${context.cardId}/book`)
		).json()) as CreditBookViewDTO;
		const remainingInstallments = convertedBook.installments.filter(i => i.purchaseId === purchase!.id);
		expect(remainingInstallments).toHaveLength(1);
		expect(remainingInstallments[0]!.id).toBe(originalInstallments.find(i => i.number === 1)!.id);
		expect(remainingInstallments[0]!.amountCents).toBe(12000);
		expect(convertedBook.purchases.find(p => p.id === purchase!.id)!.installmentAmountsCents).toEqual([
			12000,
		]);
		expect(
			(
				await client.query(
					`SELECT "number","amount" FROM "CreditInstallmentRecord" WHERE "purchaseId"=$1`,
					[purchase!.id],
				)
			).rows.map(row => ({ amount: Number(row.amount), number: row.number })),
		).toEqual([{ amount: 120, number: 1 }]);
		const first = await request(
			`/credit-cards/${context.cardId}/purchases/${purchase!.id}/refunds`,
			"POST",
			{
				amount: 20,
				purchaseDate: "2024-09-10",
			},
		);
		expect(first.status).toBe(200);
		const refund = (await first.json()) as { id: string };
		const edited = await request(
			`/credit-cards/${context.cardId}/purchases/${purchase!.id}/refunds/${refund.id}`,
			"PATCH",
			{ amount: 30, purchaseDate: "2024-09-11" },
		);
		expect(edited.status).toBe(200);
		expect(((await edited.json()) as { id: string }).id).toBe(refund.id);
		expect(
			(
				await request(`/credit-cards/${context.cardId}/purchases/${purchase!.id}/refunds`, "POST", {
					amount: 100,
					purchaseDate: "2024-09-12",
				})
			).status,
		).toBe(200);
		await client.query(
			`INSERT INTO "user" ("id","email","name") VALUES ('normalized-test-outsider','normalized-outsider@example.test','Outro'); WITH inserted_accounts AS (INSERT INTO "FinancialAccount" ("id","userId","type") VALUES ('normalized-test-foreign','normalized-test-outsider','CHECKING') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('normalized-test-foreign','BRL',0);`,
		);
		try {
			const { mutateCreditBook, newBookPurchase } =
				await import("../application/normalized-credit-book");
			await expect(
				mutateCreditBook(context.userId, context.cardId, b =>
					newBookPurchase(b, {
						cashbackAccountId: "normalized-test-foreign",
						description: "Inválida",
						installments: 1,
						purchaseDate: "2024-08-10",
						totalAmount: 10,
					}),
				),
			).rejects.toThrow("Vínculo pertence a outro usuário");
		} finally {
			await client.query(`DELETE FROM "user" WHERE "id"='normalized-test-outsider'`);
		}
		await client.query(
			`INSERT INTO "CreditCardImport" ("id","userId","creditCardId","provider","fileName","statementDate","dueDate") VALUES ('normalized-test-import',$1,$2,'INTER','refund.pdf','2024-09-30','2024-10-05')`,
			[context.userId, context.cardId],
		);
		await client.query(
			`INSERT INTO "CreditCardImportItem" ("id","creditCardImportId","externalId","purchaseDate","time","description","totalAmount","installmentAmount") VALUES ('normalized-test-import-item','normalized-test-import','bank-refund-id','2024-09-12','14:30','Crédito',-15,-15)`,
		);
		const path =
			"/credit-card-imports/normalized-test-import/items/normalized-test-import-item/approve-refund";
		expect((await request(path, "POST", {})).status).toBe(400);
		const before = Number(
			(
				await client.query(
					`SELECT count(*) AS n FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1`,
					[context.cardId],
				)
			).rows[0].n,
		);
		expect(
			(
				await request(path, "POST", {
					purchase: {
						description: "Inválida",
						installments: 1,
						purchaseDate: "2024-09-13",
						totalAmount: 10,
					},
				})
			).status,
		).toBe(400);
		expect(
			Number(
				(
					await client.query(
						`SELECT count(*) AS n FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1`,
						[context.cardId],
					)
				).rows[0].n,
			),
		).toBe(before);
		const approvals = await Promise.all([
			request(path, "POST", { purchaseId: purchase!.id }),
			request(path, "POST", { purchaseId: purchase!.id }),
		]);
		expect(approvals.filter(r => r.status === 200)).toHaveLength(1);
		expect(approvals.filter(r => r.status >= 400)).toHaveLength(1);
		const imported = (
			await client.query(
				`SELECT "externalId","time","amount" FROM "CreditRefundRecord" WHERE "externalId"='bank-refund-id'`,
			)
		).rows;
		expect(imported).toHaveLength(1);
		expect(Number(imported[0].amount)).toBe(15);
		expect(imported[0].time).toStartWith("14:30");
		expect(
			(
				await client.query(
					`SELECT "status" FROM "CreditCardImport" WHERE "id"='normalized-test-import'`,
				)
			).rows[0].status,
		).toBe("APPROVED");
		expect(
			(
				await request(
					`/credit-cards/${context.cardId}/purchases/${purchase!.id}/refunds/${refund.id}`,
					"DELETE",
				)
			).status,
		).toBe(200);
		// A legacy pending batch collapses before pagination; refund evidence preserves installments.
		const { withImportedAnticipation } = await import("@zaimu/finance/imported-anticipation");
		const { creditBookEntries } = await import("@zaimu/finance/credit-book");
		const { mutateCreditBook, newBookPurchase, readCreditBook } =
			await import("../application/normalized-credit-book");
		const canceledPurchase = await mutateCreditBook(context.userId, context.cardId, b =>
			newBookPurchase(b, {
				description: "AMAZON BR SAO PAULO",
				installments: 3,
				purchaseDate: "2024-08-10",
				totalAmount: 150,
			}),
		);
		await client.query(
			`INSERT INTO "CreditCardImport" ("id","userId","creditCardId","provider","fileName","statementDate","dueDate") VALUES ('normalized-offset-import',$1,$2,'BRADESCO','offset.pdf','2024-09-30','2024-10-05')`,
			[context.userId, context.cardId],
		);
		await client.query(
			`INSERT INTO "CreditCardImportItem" ("id","creditCardImportId","externalId","purchaseDate","description","totalAmount","installmentAmount","installments","reconciledCreditPurchaseId") VALUES
			('normalized-offset-anticipation','normalized-offset-import','offset-anticipation','2024-08-10',$1,150,50,3,$2),
			('normalized-offset-credit','normalized-offset-import','offset-credit','2024-08-10','AMAZON BR SAO PAULO',-100,-100,1,NULL)`,
			[
				withImportedAnticipation("AMAZON BR SAO PAULO", [
					{ amountCents: 5000, number: 2 },
					{ amountCents: 5000, number: 3 },
				]),
				canceledPurchase.id,
			],
		);
		const reviewed = await request("/credit-card-imports/normalized-offset-import");
		expect(reviewed.status).toBe(200);
		const review = (await reviewed.json()) as {
			items: { id: string; installmentAmount: number; reconciledCreditPurchaseId: string }[];
			pendingItemCount: number;
		};
		expect(review.pendingItemCount).toBe(1);
		expect(review.items).toHaveLength(1);
		expect(review.items[0]).toMatchObject({
			id: "normalized-offset-credit",
			installmentAmount: -100,
			reconciledCreditPurchaseId: canceledPurchase.id,
		});
		const approval = await request(
			"/credit-card-imports/normalized-offset-import/items/normalized-offset-credit/approve-refund",
			"POST",
			{ purchaseId: canceledPurchase.id },
		);
		expect(approval.status).toBe(200);
		const afterOffset = await readCreditBook(context.userId, context.cardId);
		const offsetRefund = afterOffset.refunds.find(r => r.externalId === "offset-credit")!;
		expect(offsetRefund.canceledInstallmentNumbers).toBeUndefined();
		expect(offsetRefund.amountCents).toBe(10000);
		const offsetRows = creditBookEntries(afterOffset).filter(
			row => row.purchaseId === canceledPurchase.id,
		);
		expect(offsetRows.filter(row => row.isReimbursed)).toEqual([]);
		expect(offsetRows.find(row => row.id === offsetRefund.id)?.installmentAmount).toBe(-100);

		const statements = await request(`/credit-cards/${context.cardId}/statements`);
		expect(statements.status).toBe(200);
		expect(((await statements.json()) as { items: unknown[] }).items.length).toBeGreaterThan(0);
	}, 30000);

	test("future split persistence, matched debts, normalized dashboard forecasts and cumulative rewards", async () => {
		const { mutateCreditBook, newBookPurchase, readCreditBook } =
			await import("../application/normalized-credit-book");
		const { withStatementPayments } = await import("../application/statement-payments");
		const { createDebtEvent, linkPurchaseToDebt } = await import("~/modules/debts/application");
		await client.query(
			`WITH inserted_accounts AS (INSERT INTO "FinancialAccount" ("id","userId","type") VALUES ('normalized-test-rewards',$1,'REWARDS') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('normalized-test-rewards','BRL',0)`,
			[context.userId],
		);
		await client.query(
			`INSERT INTO "RewardsAccount" ("financialAccountId","kind","initialBalance","assetCode") VALUES ('normalized-test-rewards','CASHBACK',0,'BRL')`,
		);
		const futureId = await mutateCreditBook(
			context.userId,
			context.cardId,
			b =>
				newBookPurchase(b, {
					debtSplitRule: {
						mode: "FIXED",
						ownerIncluded: true,
						participants: [{ debtPersonId: "normalized-test-person", fixedAmount: 40 }],
					},
					description: "Futura",
					installments: 2,
					purchaseDate: "2099-01-10",
					totalAmount: 100,
				}).id,
		);
		const loaded = await readCreditBook(context.userId, context.cardId);
		expect(loaded.purchases.find(p => p.id === futureId)?.debtSplitRule?.mode).toBe("FIXED");
		expect(loaded.installments.filter(i => i.purchaseId === futureId)).toHaveLength(0);
		const projected = await withStatementPayments(
			loaded.statements.map(s => ({
				...s,
				dueDate: new Date(s.dueDate),
				statementDate: new Date(s.statementDate),
			})),
		);
		expect(projected.some(s => s.isForecast && s.statementDate.getUTCFullYear() === 2099)).toBe(true);
		const rewardId = await mutateCreditBook(
			context.userId,
			context.cardId,
			b =>
				newBookPurchase(b, {
					cashbackAccountId: "normalized-test-rewards",
					cashbackAmount: "1",
					cashbackCurrency: "BRL",
					description: "Recompensa",
					installments: 1,
					purchaseDate: "2024-08-10",
					totalAmount: 3,
				}).id,
		);
		for (let i = 0; i < 3; i++)
			await refunds.createNormalizedRefund(
				{ ...context, purchaseId: rewardId },
				{ amount: 1, creditDate: `2024-08-${20 + i}` },
			);
		const { getFinancialAccountBalances } =
			await import("~/modules/accounts/application/get-financial-account-balances");
		expect(
			(await getFinancialAccountBalances(["normalized-test-rewards"])).get("normalized-test-rewards"),
		).toBe(0);
		const matchedId = await mutateCreditBook(
			context.userId,
			context.cardId,
			b =>
				newBookPurchase(b, {
					description: "Conciliada",
					installments: 1,
					purchaseDate: "2024-08-10",
					totalAmount: 100,
				}).id,
		);
		const event = await createDebtEvent({
			amount: 100,
			createdByUserId: context.userId,
			date: "2024-08-10",
			debtPersonId: "normalized-test-person",
			effect: 100,
			kind: "PURCHASE",
		});
		await linkPurchaseToDebt({
			creditPurchaseId: matchedId,
			date: "2024-08-10",
			matchEventId: event.id,
			totalAmount: 100,
			userId: context.userId,
		});
		const refund = await refunds.createNormalizedRefund(
			{ ...context, purchaseId: matchedId },
			{ amount: 20, creditDate: "2024-08-20" },
		);
		expect(
			Number(
				(
					await client.query(
						`SELECT e."effect" FROM "DebtPurchaseLink" l JOIN "DebtEvent" e ON e."id"=l."eventId" WHERE l."creditPurchaseId"=$1`,
						[refund.id],
					)
				).rows[0].effect,
			),
		).toBe(-20);
	}, 30000);

	describe("bulk approval recovery", () => {
		// Functional rollback/retry checks, not wall-clock benchmarks. A 1,000-row
		// import can exceed 30 seconds on shared local CPUs; timing out leaves Bun
		// running the transaction while the following test starts.
		const bulkTimeoutMs = 120_000;
		const importId = "normalized-test-large-import";
		beforeAll(async () => {
			await client.query(
				`INSERT INTO "CreditCardImport" ("id","userId","creditCardId","provider","fileName","statementDate","dueDate") VALUES ($1,$2,$3,'INTER','large.pdf','2024-12-31','2025-01-05')`,
				[importId, context.userId, context.cardId],
			);
			await client.query(
				`INSERT INTO "CreditCardImportItem" ("id","creditCardImportId","externalId","purchaseDate","description","totalAmount","installmentAmount") SELECT 'large-item-' || i, $1, 'large-external-' || i, '2024-12-10'::date, 'Compra grande ' || i, 10, 10 FROM generate_series(1,1000) i`,
				[importId],
			);
		});

		const withBulkDiagnostics = async <T>(scenario: string, run: () => Promise<T>) => {
			const { getQueryMetrics, withQueryMetrics } = await import("sql");
			return withQueryMetrics(async () => {
				const shapes = new Map<string, number>();
				activeQueries = shapes;
				// Bun does not cancel the test body on timeout, so report before it fires and again when it settles.
				const report = (phase: string) => {
					const metrics = getQueryMetrics();
					if (!metrics) return;
					console.info(
						JSON.stringify({
							connectionWaitMs: metrics.connectionWaitMs,
							elapsedMs: Math.round(performance.now() - metrics.startedAt),
							phase,
							queries: metrics.queryCount,
							scenario,
							spans: metrics.spans.length,
							sqlDurationMs: metrics.sqlDurationMs,
							sqlShapes: [...shapes].sort((a, b) => b[1] - a[1]).slice(0, 8),
						}),
					);
				};
				const timer = setTimeout(() => report("before-timeout"), bulkTimeoutMs - 5_000);
				try {
					return await run();
				} finally {
					clearTimeout(timer);
					activeQueries = undefined;
					report("settled");
				}
			});
		};

		test(
			"final write failure rolls back all 1000 purchases and leaves a retryable import",
			async () => {
				const { approveItems } = await import("../../credit-card-imports/application/import-service");
				// Fail only at final approval, after purchases and review effects have been written.
				await client.query(
					`CREATE FUNCTION reject_large_import() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."id" = 'normalized-test-large-import' AND NEW."status" = 'APPROVED' THEN RAISE EXCEPTION 'forced bulk approval failure'; END IF; RETURN NEW; END $$`,
				);
				await client.query(
					`CREATE TRIGGER reject_large_import BEFORE UPDATE ON "CreditCardImport" FOR EACH ROW EXECUTE FUNCTION reject_large_import()`,
				);
				try {
					await withBulkDiagnostics("rollback1000", async () => {
						await expect(approveItems(context.userId, importId)).rejects.toThrow(
							"forced bulk approval failure",
						);
						expect(
							(
								await client.query(
									`SELECT "id" FROM "CreditPurchaseRecord" WHERE "externalId" LIKE 'large-external-%'`,
								)
							).rows,
						).toHaveLength(0);
						expect(
							(
								await client.query(
									`SELECT "id" FROM "CreditCardImportItem" WHERE "creditCardImportId"=$1`,
									[importId],
								)
							).rows,
						).toHaveLength(1000);
					});
				} finally {
					await client.query(`DROP TRIGGER reject_large_import ON "CreditCardImport"`);
					await client.query("DROP FUNCTION reject_large_import()");
				}
			},
			bulkTimeoutMs,
		);

		test(
			"retry persists the same 1000 purchases in one batch",
			async () => {
				const { approveItems } = await import("../../credit-card-imports/application/import-service");
				const { getQueryMetrics } = await import("sql");
				await withBulkDiagnostics("approve1000", async () => {
					expect(await approveItems(context.userId, importId)).toMatchObject({ created: 1000 });
					const metrics = getQueryMetrics()!;
					const spans = metrics.spans;
					expect(metrics.queryCount).toBeLessThan(200);
					// Batch persistence, fully-synced marker and statement payment reconciliation.
					expect(
						spans.filter(span => span.name === "credit-book:persist").length,
					).toBeLessThanOrEqual(3);
				});
				expect(
					(
						await client.query(
							`SELECT "id" FROM "CreditPurchaseRecord" WHERE "externalId" LIKE 'large-external-%'`,
						)
					).rows,
				).toHaveLength(1000);
				expect(
					(
						await client.query(
							`SELECT "id" FROM "CreditCardImportItem" WHERE "creditCardImportId"=$1`,
							[importId],
						)
					).rows,
				).toHaveLength(0);
				expect(
					(await client.query(`SELECT "status" FROM "CreditCardImport" WHERE "id"=$1`, [importId]))
						.rows[0].status,
				).toBe("APPROVED");
			},
			bulkTimeoutMs,
		);
	});

	test("payment recalculation preserves unchanged statement rows", async () => {
		const { recalculateStatementPayments } = await import("../application/statement-payments");
		const { withTransaction } = await import("~/shared/infra/sql");
		const snapshot = async () =>
			(
				await client.query(
					`SELECT id,xmin::text AS version FROM "CreditCardStatement" WHERE "creditCardId"=$1 ORDER BY id`,
					[context.cardId],
				)
			).rows;
		const before = await snapshot();
		await withTransaction(transaction => recalculateStatementPayments(transaction, [context.cardId]));
		expect(await snapshot()).toEqual(before);
	});

	test("month-end import assigns the unconfirmed final installment to November and repairs stale links", async () => {
		const { materializeImportedPurchase } =
			await import("../../credit-card-imports/application/materialize-imported-purchase");
		const card = {
			cashbackAccountId: null,
			cashbackRate: null,
			cashbackYieldPeriod: null,
			cashbackYieldReferencePercentage: null,
			cashbackYieldReferenceRate: null,
			dueDay: 5,
			id: context.cardId,
			statementDay: 31,
			userId: context.userId,
		};
		const input = {
			currentInstallment: 11,
			description: "AMAZONMKTPLC*DUOFFICEB",
			dueDate: new Date("2026-10-05"),
			existingRootId: null,
			externalId: "month-end-installment-11",
			installmentAmount: 83.65,
			installments: 12,
			purchaseDate: new Date("2025-10-31"),
			statementDate: new Date("2026-09-30"),
			storeName: null,
			tags: [],
			time: null,
			totalAmount: 1003.8,
		};
		const id = await materializeImportedPurchase(card, input);
		const rows = async () =>
			(
				await client.query(
					`SELECT i."id", i."number", i."hasImportedAmount", s."dueDate"::text AS "dueDate"
			 FROM "CreditInstallmentRecord" i JOIN "CreditCardStatement" s ON s."id"=i."statementId"
			 WHERE i."purchaseId"=$1 AND i."number">=11 ORDER BY i."number"`,
					[id],
				)
			).rows;
		const created = await rows();
		expect(
			created.map(({ number, dueDate, hasImportedAmount }) => ({ dueDate, hasImportedAmount, number })),
		).toEqual([
			{ dueDate: "2026-10-05", hasImportedAmount: true, number: 11 },
			{ dueDate: "2026-11-05", hasImportedAmount: false, number: 12 },
		]);
		// Reproduce a legacy occurrence left on October despite its November plan.
		await client.query(
			`UPDATE "CreditInstallmentRecord" SET "statementId"=(
			SELECT "statementId" FROM "CreditInstallmentRecord" WHERE "purchaseId"=$1 AND "number"=11
		) WHERE "purchaseId"=$1 AND "number"=12`,
			[id],
		);
		expect(await materializeImportedPurchase(card, input)).toBe(id);
		expect(await rows()).toEqual(created);
		await client.query(`DELETE FROM "CreditPurchaseRecord" WHERE "id"=$1`, [id]);
	}, 30_000);

	test("reconciled imports persist every external identity and reuse the same purchase", async () => {
		const { materializeImportedPurchase } =
			await import("../../credit-card-imports/application/materialize-imported-purchase");
		const { rememberImportIdentity } =
			await import("../../credit-card-imports/application/import-identities");
		const { queryRaw, withRawTransaction } = await import("~/shared/infra/sql");
		const card = {
			cashbackAccountId: null,
			cashbackRate: null,
			cashbackYieldPeriod: null,
			cashbackYieldReferencePercentage: null,
			cashbackYieldReferenceRate: null,
			dueDay: 5,
			id: "normalized-test-card",
			statementDay: 31,
			userId: "normalized-test-user",
		};
		const first = {
			currentInstallment: 1,
			description: "Lâminas de barbear Gillette x16",
			dueDate: new Date("2026-02-25"),
			existingRootId: null,
			externalId: "pdf-first-identity",
			installmentAmount: 18.77,
			installments: 5,
			purchaseDate: new Date("2026-01-27"),
			statementDate: new Date("2026-02-12"),
			storeName: null,
			tags: [],
			time: null,
			totalAmount: 93.77,
		};
		const id = await materializeImportedPurchase(card, first);
		const second = {
			...first,
			currentInstallment: 2,
			dueDate: new Date("2026-03-25"),
			existingRootId: id,
			externalId: "pdf-second-identity",
			installmentAmount: 18.75,
			statementDate: new Date("2026-03-12"),
		};
		expect(await materializeImportedPurchase(card, second)).toBe(id);
		expect(await materializeImportedPurchase(card, { ...second, existingRootId: null })).toBe(id);
		expect(await materializeImportedPurchase(card, first)).toBe(id);
		expect(
			await queryRaw(
				`SELECT "externalId" FROM "CreditPurchaseImportIdentity" WHERE "purchaseId"=$1 ORDER BY "externalId"`,
				[id],
			),
		).toEqual([{ externalId: first.externalId }, { externalId: second.externalId }]);
		expect(
			(
				await queryRaw<{ externalId: string }>(
					`SELECT "externalId" FROM "CreditPurchaseRecord" WHERE "id"=$1`,
					[id],
				)
			)[0]?.externalId,
		).toBe(first.externalId);

		const corrected = {
			...first,
			existingRootId: id,
			externalId: "corrected-first-identity",
			installmentAmount: 18.82,
			totalAmount: 94.1,
		};
		await expect(materializeImportedPurchase(card, corrected)).rejects.toThrow(
			"Valor importado já registrado para esta parcela",
		);
		expect(await materializeImportedPurchase(card, { ...corrected, allowBankCorrection: true })).toBe(id);
		expect(
			await queryRaw(
				`SELECT "number", "amount", "hasImportedAmount" FROM "CreditInstallmentRecord" WHERE "purchaseId"=$1 AND "number"<=2 ORDER BY "number"`,
				[id],
			),
		).toEqual([
			{ amount: 18.82, hasImportedAmount: true, number: 1 },
			{ amount: 18.75, hasImportedAmount: true, number: 2 },
		]);
		await expect(
			withRawTransaction(query =>
				rememberImportIdentity(query, first.externalId, "normalized-test-second"),
			),
		).rejects.toThrow("Identificador importado já vinculado a outra compra");
		await expect(
			withRawTransaction(async query => {
				await rememberImportIdentity(query, "rolled-back-identity", id);
				throw new Error("rollback identity");
			}),
		).rejects.toThrow("rollback identity");
		expect(
			await queryRaw(
				`SELECT 1 FROM "CreditPurchaseImportIdentity" WHERE "externalId"='rolled-back-identity'`,
			),
		).toEqual([]);
		await withRawTransaction(query => query(`DELETE FROM "CreditPurchaseRecord" WHERE "id"=$1`, [id]));
		expect(
			await queryRaw(`SELECT 1 FROM "CreditPurchaseImportIdentity" WHERE "purchaseId"=$1`, [id]),
		).toEqual([]);
	});
	describe("saved import refund reviews", () => {
		async function fixture(query: typeof import("~/shared/infra/sql").queryRaw) {
			const id = crypto.randomUUID().slice(0, 8);
			const cardId = `review-card-${id}`;
			const accountId = `review-account-${id}`;
			const importId = `review-import-${id}`;
			const itemId = `review-refund-${id}`;
			const purchaseId = `review-purchase-${id}`;
			await query(
				`WITH inserted_accounts AS (INSERT INTO "FinancialAccount" ("id", "userId", "name", "type") VALUES ($1,$2,'Review','CREDIT_CARD') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ($1,'BRL',0)`,
				[accountId, context.userId],
			);
			await query(
				`INSERT INTO "CreditCard" ("id", "financialAccountId", "creditLimit", "statementDay", "dueDay") VALUES ($1,$2,5000,15,25)`,
				[cardId, accountId],
			);
			await query(
				`INSERT INTO "CreditCardImport" ("id", "userId", "creditCardId", "provider", "fileName", "statementDate", "dueDate") VALUES ($1,$2,$3,'NUBANK','review.pdf','2024-09-15','2024-09-25')`,
				[importId, context.userId, cardId],
			);
			await query(
				`INSERT INTO "CreditCardImportItem" ("id", "creditCardImportId", "externalId", "purchaseDate", "description", "totalAmount", "installmentAmount") VALUES ($1,$2,$1,'2024-09-04','Refund',-50,-50)`,
				[itemId, importId],
			);
			await query(
				`INSERT INTO "CreditPurchaseRecord" ("id", "userId", "creditCardId", "description", "purchaseDate", "totalAmount") VALUES ($1,$2,$3,'Original','2024-08-01',300)`,
				[purchaseId, context.userId, cardId],
			);
			await query(
				`INSERT INTO "CreditInstallmentPlan" ("purchaseId", "number", "amount") VALUES ($1,1,100),($1,2,100),($1,3,100)`,
				[purchaseId],
			);
			return { accountId, cardId, importId, itemId, purchaseId };
		}

		test("anticipation choices exclude original purchases after the operation date", async () => {
			const { queryRaw, withRawTransaction } = await import("~/shared/infra/sql");
			const { getPotentialDuplicates } =
				await import("../../credit-card-imports/application/import-service");
			await expect(
				withRawTransaction(async () => {
					const f = await fixture(queryRaw);
					const { mutateCreditBook } = await import("../application/normalized-credit-book");
					await mutateCreditBook(context.userId, f.cardId, () => undefined, "2024-12-01");
					const sourceId = `source-${f.itemId}`;
					await queryRaw(
						`INSERT INTO "CreditCardImportItem" ("id", "creditCardImportId", "externalId", "purchaseDate", "description", "totalAmount", "installmentAmount", "installments") VALUES ($1,$2,$1,'2024-08-01','Pending original',300,100,3)`,
						[sourceId, f.importId],
					);
					const item = {
						currentInstallment: 2,
						description: "Anticipation [[anticipated:2:10000;3:10000]]",
						id: f.itemId,
						installmentAmount: 100,
						installments: 3,
						purchaseDate: "2024-07-31",
						reconciledCreditPurchaseId: null,
						storeName: null,
						totalAmount: 300,
					};
					expect((await getPotentialDuplicates(f.cardId, [item], f.importId)).has(item.id)).toBe(
						false,
					);
					const matches = await getPotentialDuplicates(
						f.cardId,
						[{ ...item, purchaseDate: "2024-08-01" }],
						f.importId,
					);
					expect(
						matches
							.get(item.id)
							?.map(source => source.id)
							.sort(),
					).toEqual([f.purchaseId, `pending:${sourceId}`].sort());
					throw new Error("rollback chronology test");
				}),
			).rejects.toThrow("rollback chronology test");
		});

		for (const mode of ["link", "reconstruct", "pending"] as const) {
			test(`saving ${mode} keeps financial state unchanged; explicit approval applies once`, async () => {
				const { withRawTransaction, queryRaw } = await import("~/shared/infra/sql");
				const { saveRefundReview } =
					await import("../../credit-card-imports/application/refund-review");
				const { approveItems, getImportReturn } =
					await import("../../credit-card-imports/application/import-service");
				await expect(
					withRawTransaction(async () => {
						const f = await fixture(queryRaw);
						const sourceId = `source-${f.itemId}`;
						if (mode === "pending")
							await queryRaw(
								`INSERT INTO "CreditCardImportItem" ("id", "creditCardImportId", "externalId", "purchaseDate", "description", "totalAmount", "installmentAmount") VALUES ($1,$2,$1,'2024-08-05','Pending source',100,100)`,
								[sourceId, f.importId],
							);
						const draft =
							mode === "reconstruct"
								? {
										purchase: {
											description: "Reconstructed",
											installments: 1,
											purchaseDate: "2024-08-10",
											totalAmount: 100,
										},
									}
								: { purchaseId: mode === "pending" ? `pending:${sourceId}` : f.purchaseId };
						const snapshot = await queryRaw(
							`SELECT "id", "totalAmount" FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1`,
							[f.cardId],
						);
						await queryRaw(
							`UPDATE "CreditCardImportItem" SET "purchaseDate"='2024-07-31' WHERE "id"=$1`,
							[f.itemId],
						);
						await expect(
							saveRefundReview(context.userId, f.importId, f.itemId, draft),
						).rejects.toThrow("posterior ao reembolso");
						await queryRaw(
							`UPDATE "CreditCardImportItem" SET "purchaseDate"='2024-09-04' WHERE "id"=$1`,
							[f.itemId],
						);
						await saveRefundReview(context.userId, f.importId, f.itemId, draft);
						expect(
							await queryRaw(
								`SELECT "id", "totalAmount" FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1`,
								[f.cardId],
							),
						).toEqual(snapshot);
						expect(
							await queryRaw(
								`SELECT * FROM "CreditRefundRecord" WHERE "purchaseId" IN (SELECT "id" FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1)`,
								[f.cardId],
							),
						).toEqual([]);
						expect(
							(await getImportReturn(context.userId, f.importId)).items.find(
								item => item.id === f.itemId,
							)?.refundReview,
						).toMatchObject(draft);
						expect(
							(
								await queryRaw<{ status: string }>(
									`SELECT "status" FROM "CreditCardImport" WHERE "id"=$1`,
									[f.importId],
								)
							)[0].status,
						).toBe("PENDING");
						if (mode === "pending")
							expect(await approveItems(context.userId, f.importId, sourceId)).toMatchObject({
								removedItemIds: [sourceId],
							});
						const approval = await approveItems(context.userId, f.importId, f.itemId);
						const [{ count }] = await queryRaw<{ count: number }>(
							`SELECT count(*)::int AS "count" FROM "CreditCardImportItem" WHERE "creditCardImportId"=$1`,
							[f.importId],
						);
						expect(approval).toEqual({
							created: 1,
							finished: count === 0,
							pendingItemCount: count,
							removedItemIds: [f.itemId],
						});
						expect(
							await queryRaw(
								`SELECT * FROM "CreditRefundRecord" WHERE "purchaseId" IN (SELECT "id" FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1)`,
								[f.cardId],
							),
						).toHaveLength(1);
						await expect(approveItems(context.userId, f.importId, f.itemId)).rejects.toThrow();
						throw new Error("rollback review test");
					}),
				).rejects.toThrow("rollback review test");
			});
		}

		test("bulk approval keeps blocked and unreviewed refunds while approving valid items", async () => {
			const { queryRaw, withRawTransaction } = await import("~/shared/infra/sql");
			const { saveRefundReview } = await import("../../credit-card-imports/application/refund-review");
			const { approveItems } = await import("../../credit-card-imports/application/import-service");
			await expect(
				withRawTransaction(async () => {
					const f = await fixture(queryRaw);
					await saveRefundReview(context.userId, f.importId, f.itemId, {
						purchaseId: f.purchaseId,
					});
					await queryRaw(`DELETE FROM "CreditPurchaseRecord" WHERE "id"=$1`, [f.purchaseId]);
					const validId = `valid-${f.itemId}`;
					const unreviewedId = `unreviewed-${f.itemId}`;
					await queryRaw(
						`INSERT INTO "CreditCardImportItem" ("id", "creditCardImportId", "externalId", "purchaseDate", "description", "totalAmount", "installmentAmount") VALUES ($1,$3,$1,'2024-09-03','Valid refund',-50,-50),($2,$3,$2,'2024-09-02','Unreviewed refund',-50,-50)`,
						[validId, unreviewedId, f.importId],
					);
					await saveRefundReview(context.userId, f.importId, validId, {
						purchase: {
							description: "Valid original",
							installments: 1,
							purchaseDate: "2024-08-01",
							totalAmount: 50,
						},
					});
					expect(await approveItems(context.userId, f.importId)).toMatchObject({ created: 1 });
					expect(
						(
							await queryRaw<{ id: string }>(
								`SELECT "id" FROM "CreditCardImportItem" WHERE "creditCardImportId"=$1 ORDER BY "id"`,
								[f.importId],
							)
						)
							.map(row => row.id)
							.sort(),
					).toEqual([f.itemId, unreviewedId].sort());
					throw new Error("rollback bulk test");
				}),
			).rejects.toThrow("rollback bulk test");
		});

		test("invalid review and non-refund source preserve pending data", async () => {
			const { queryRaw, withRawTransaction } = await import("~/shared/infra/sql");
			const { saveRefundReview } = await import("../../credit-card-imports/application/refund-review");
			const { approveItems } = await import("../../credit-card-imports/application/import-service");
			await expect(
				withRawTransaction(async () => {
					const f = await fixture(queryRaw);
					await expect(saveRefundReview(context.userId, f.importId, f.itemId, {})).rejects.toThrow(
						"Vincule",
					);
					await expect(approveItems(context.userId, f.importId, f.itemId)).rejects.toThrow("Salve");
					await saveRefundReview(context.userId, f.importId, f.itemId, {
						purchaseId: f.purchaseId,
					});
					await queryRaw(`UPDATE "CreditCardImportItem" SET "installmentAmount"=0 WHERE "id"=$1`, [
						f.itemId,
					]);
					await expect(approveItems(context.userId, f.importId, f.itemId)).rejects.toThrow();
					expect(
						await queryRaw(`SELECT "id" FROM "CreditCardImportItem" WHERE "id"=$1`, [f.itemId]),
					).toHaveLength(1);
					expect(
						await queryRaw(
							`SELECT "id" FROM "CreditRefundRecord" WHERE "purchaseId" IN (SELECT "id" FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1)`,
							[f.cardId],
						),
					).toHaveLength(0);
					throw new Error("rollback invalid test");
				}),
			).rejects.toThrow("rollback invalid test");
		});
		test("future-installment policy is required and saving it does not define institution policy", async () => {
			const { queryRaw, withRawTransaction } = await import("~/shared/infra/sql");
			const { saveRefundReview } = await import("../../credit-card-imports/application/refund-review");
			await expect(
				withRawTransaction(async () => {
					const f = await fixture(queryRaw);
					const purchase = {
						description: "Full refund",
						installments: 3,
						purchaseDate: "2024-08-01",
						totalAmount: 50,
					};
					await expect(
						saveRefundReview(context.userId, f.importId, f.itemId, { purchase }),
					).rejects.toThrow();
					await saveRefundReview(context.userId, f.importId, f.itemId, {
						policy: "KEEP_INSTALLMENTS",
						purchase,
					});
					expect(
						await queryRaw(
							`SELECT "id" FROM "CreditRefundRecord" WHERE "purchaseId" IN (SELECT "id" FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1)`,
							[f.cardId],
						),
					).toHaveLength(0);
					throw new Error("rollback policy test");
				}),
			).rejects.toThrow("rollback policy test");
		});

		test("concurrent approvals create only one refund", async () => {
			const { queryRaw, withRawTransaction } = await import("~/shared/infra/sql");
			const { saveRefundReview } = await import("../../credit-card-imports/application/refund-review");
			const { approveItems } = await import("../../credit-card-imports/application/import-service");
			const f = await withRawTransaction(() => fixture(queryRaw));
			try {
				await saveRefundReview(context.userId, f.importId, f.itemId, { purchaseId: f.purchaseId });
				const results = await Promise.allSettled([
					approveItems(context.userId, f.importId, f.itemId),
					approveItems(context.userId, f.importId, f.itemId),
				]);
				expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
				expect(
					await queryRaw(
						`SELECT "id" FROM "CreditRefundRecord" WHERE "purchaseId" IN (SELECT "id" FROM "CreditPurchaseRecord" WHERE "creditCardId"=$1)`,
						[f.cardId],
					),
				).toHaveLength(1);
			} finally {
				await queryRaw(`DELETE FROM "CreditCardImport" WHERE "id"=$1`, [f.importId]);
				await queryRaw(`DELETE FROM "CreditCard" WHERE "id"=$1`, [f.cardId]);
				await queryRaw(`DELETE FROM "FinancialAccount" WHERE "id"=$1`, [f.accountId]);
			}
		});
	});
});
