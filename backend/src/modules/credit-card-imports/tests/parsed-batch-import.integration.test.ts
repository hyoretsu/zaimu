import { afterAll, beforeAll, expect, test } from "bun:test";
import type { ParsedCreditCardStatement } from "@zaimu/finance/statement-parsing/credit-card-statement-parser";
import { Client } from "pg";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const testUrl = requireFixtureUrl("NORMALIZED_PURCHASE_TEST_URL");
const user = "pbi-user";
let client: Client;
let importer: typeof import("../application/upload");

const purchase = (
	description: string,
	purchaseDate: string,
	installmentAmount: number,
	installments = 1,
	currentInstallment = 1,
) => ({
	currentInstallment,
	description,
	installmentAmount,
	installments,
	purchaseDate,
	totalAmount: installmentAmount * installments,
});
const statement = (
	dates: { dueDate?: string; nextStatementDate?: string; statementDate?: string },
	purchases: ReturnType<typeof purchase>[],
): ParsedCreditCardStatement => ({ ...dates, provider: "INTER", purchases });

/** Months in order: later files depend on the cycles, pending items and sync flags of the earlier ones. */
const files = [
	{
		fileName: "marco.pdf",
		statement: statement(
			{ dueDate: "2026-03-20", nextStatementDate: "2026-04-10", statementDate: "2026-03-10" },
			[purchase("Loja A", "2026-02-20", 100), purchase("Loja B", "2026-02-25", 30, 3, 1)],
		),
	},
	{
		fileName: "abril.pdf",
		statement: statement({ dueDate: "2026-04-20", statementDate: "2026-04-10" }, [
			purchase("Loja B", "2026-02-25", 30, 3, 2),
			purchase("Loja C", "2026-03-15", 50),
			purchase("Loja A", "2026-02-20", 100),
		]),
	},
	{
		fileName: "maio-vazia.pdf",
		statement: statement({ dueDate: "2026-05-20", statementDate: "2026-05-10" }, []),
	},
	{ fileName: "sem-datas.pdf", statement: statement({}, [purchase("Loja X", "2026-05-01", 10)]) },
	{
		fileName: "junho.pdf",
		// Only the closing date: it adopts the cycle the calendar gives it.
		statement: statement({ statementDate: "2026-06-10" }, [
			purchase("Loja B", "2026-02-25", 30, 3, 3),
			purchase("Loja D", "2026-05-30", 70),
		]),
	},
];

beforeAll(async () => {
	process.env.DATABASE_URL = testUrl;
	process.env.REDIS_URL = requireFixtureUrl("CACHE_TEST_REDIS_URL");
	process.env.BETTER_AUTH_SECRET = "local-parsed-batch-secret-123456789";
	process.env.BETTER_AUTH_URL = "http://localhost:3333";
	importer = await import("../application/upload");
	client = new Client({ connectionString: testUrl });
	await client.connect();
	await client.query(`INSERT INTO "user" ("id","email","name") VALUES ($1,'pbi@example.test','Teste')`, [
		user,
	]);
	for (const card of ["pbi-seq", "pbi-batch"]) {
		await client.query(
			`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ($1,$2,$1,'CREDIT_CARD')`,
			[`${card}-account`, user],
		);
		await client.query(
			`INSERT INTO "CreditCard" ("id","financialAccountId","creditLimit","statementDay","dueDay") VALUES ($1,$2,5000,10,20)`,
			[card, `${card}-account`],
		);
	}
});
afterAll(async () => {
	await client?.query(`DELETE FROM "user" WHERE "id"=$1`, [user]);
	await client?.end();
	await (await import("~/shared/infra/sql")).closeDatabase();
});

/** Everything an import leaves behind, with the card id masked so two cards compare equal. */
async function snapshot(card: string) {
	const mask = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll(card, "CARD"));
	const imports = (
		await client.query(
			`SELECT "id","fileName","statementDate"::text AS "statementDate","dueDate"::text AS "dueDate","status","reportedPreviousBalance"::text AS "reportedPreviousBalance" FROM "CreditCardImport" WHERE "creditCardId"=$1 ORDER BY "fileName"`,
			[card],
		)
	).rows;
	const items = (
		await client.query(
			`SELECT b."fileName", i."description", i."externalId", i."purchaseDate"::text AS "purchaseDate", i."totalAmount"::text AS "totalAmount", i."installmentAmount"::text AS "installmentAmount", i."currentInstallment", i."installments", i."isStatementCharge", i."reconciledCreditPurchaseId" FROM "CreditCardImportItem" i JOIN "CreditCardImport" b ON b."id"=i."creditCardImportId" WHERE b."creditCardId"=$1 ORDER BY b."fileName", i."description", i."currentInstallment"`,
			[card],
		)
	).rows;
	const statements = (
		await client.query(
			`SELECT "statementDate"::text AS "statementDate","dueDate"::text AS "dueDate","isFullySynced","manualTotalAmount"::text AS "manualTotalAmount" FROM "CreditCardStatement" WHERE "creditCardId"=$1 ORDER BY "statementDate"`,
			[card],
		)
	).rows;
	// External ids hash the card id, so equal items get equal ranks instead of equal hashes.
	const ranks = new Map<string, number>();
	const rank = (id: string) => ranks.get(id) ?? ranks.set(id, ranks.size).get(id)!;
	return mask({
		imports: imports.map(({ id: _id, ...row }) => row),
		items: items.map(item => ({
			...item,
			externalId: rank(item.externalId),
			reconciledCreditPurchaseId: item.reconciledCreditPurchaseId === null ? null : "RECONCILED",
		})),
		statements,
	});
}

test("importing the statements of a card as one batch equals importing them one by one", async () => {
	const sequential = [];
	for (const file of files) {
		try {
			const result = await importer.createParsedCreditCardImport(user, {
				creditCardId: "pbi-seq",
				fileName: file.fileName,
				statement: file.statement,
			});
			sequential.push({
				error: null,
				ignoredCount: result.ignoredCount,
				imported: result.creditCardImport !== null,
			});
		} catch (error) {
			sequential.push({
				error: error instanceof Error ? error.message : String(error),
				ignoredCount: 0,
				imported: false,
			});
		}
	}

	const reported: Awaited<ReturnType<typeof importer.createParsedCreditCardImports>>["results"] = [];
	const batch = await importer.createParsedCreditCardImports(
		user,
		{ creditCardId: "pbi-batch", files },
		async file => {
			reported.push(file);
		},
	);
	// Each file is reported as soon as it is processed, with the result the batch returns at the end.
	expect(reported).toEqual(batch.results);

	expect(
		batch.results.map(result => ({
			error: result.error,
			ignoredCount: result.ignoredCount,
			imported: result.importId !== null,
		})),
	).toEqual(sequential);
	expect(batch.results.map(result => result.fileName)).toEqual(files.map(file => file.fileName));
	expect(await snapshot("pbi-batch")).toEqual(await snapshot("pbi-seq"));
	// The failing file must leave nothing behind and must not stop the ones after it.
	expect(batch.results[3]).toMatchObject({ importId: null, status: "FAILED", success: false });
	expect(batch.results[4]).toMatchObject({ status: "SUCCEEDED", success: true });
	expect((await snapshot("pbi-batch")).imports.map((row: { fileName: string }) => row.fileName)).toEqual([
		"abril.pdf",
		"junho.pdf",
		"marco.pdf",
	]);
});

test("an unknown card rejects the whole batch without writing", async () => {
	await expect(
		importer.createParsedCreditCardImports(user, { creditCardId: "pbi-missing", files }),
	).rejects.toThrow("Cartão não encontrado");
});
