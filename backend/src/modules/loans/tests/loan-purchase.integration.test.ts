import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { LoanContractTerms } from "@zaimu/finance/loan-contract";
import { Client } from "pg";
import { closeDatabase, db, executeStatement, queryRaw, withRawTransaction } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { insertLoanBook, loadLoanBook } from "../application/loan-contracts";
import { setLoanDebtPerson } from "../application/loan-debt";

const url = requireFixtureUrl("DATABASE_TEST_URL");
// SParcelado: 1x R$ 34,90, no interest modelled (the contract has only a final value).
const terms: LoanContractTerms = {
	amortization: "PRICE",
	charges: [],
	currency: "BRL",
	discount: "PRESENT_VALUE",
	firstDueDate: "2026-02-01",
	graceInterest: "PAY",
	graceMonths: 0,
	lateFinePercent: 0,
	lateMonthlyPercent: 0,
	principalAmount: 34.9,
	rate: { fixedRate: 0 },
	startDate: "2026-01-01",
	totalInstallments: 1,
};
const load = (owner: string, id: string) => loadLoanBook(owner, id);

describe("loans with purchase attributes", () => {
	beforeAll(async () => {
		const client = new Client({ connectionString: url });
		await client.connect();
		try {
			await installContractFixture(client, contract);
		} finally {
			await client.end();
		}
		await executeStatement(
			db.sql.public.user
				.insert([{ email: "loan-purchase@test.invalid", id: "owner", name: "Owner", role: "USER" }])
				.build(),
		);
		await executeStatement(
			db.sql.public.FinancialInstitution.insert([
				{
					currency: "BRL",
					id: "shop",
					name: "Shop",
					normalizedName: "shop",
					operatingCountryCodes: ["BR"],
					status: "APPROVED",
					updatedAt: new Date(),
				},
			]).build(),
		);
		await executeStatement(
			db.sql.public.DebtPerson.insert([
				{ id: "friend", name: "Friend", normalizedName: "friend", userId: "owner" },
			]).build(),
		);
		await queryRaw(
			`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2) ON CONFLICT DO NOTHING`,
		);
		await queryRaw(
			`INSERT INTO "FinancialAccount" (id,"userId",type,"updatedAt") VALUES ('rewards','owner','REWARDS',NOW())`,
		);
		await queryRaw(
			`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode",balance) VALUES ('rewards','BRL',0)`,
		);
		await queryRaw(
			`INSERT INTO "RewardsAccount" (id,"financialAccountId",kind,"initialBalance","conversionCurrency","assetCode","updatedAt") VALUES ('rw','rewards','CASHBACK',0,'BRL','BRL',NOW())`,
		);
	});
	afterAll(() => closeDatabase());

	test("stores purchase attributes, tags and a reward snapshot over the original total", async () => {
		const book = await withRawTransaction(() =>
			insertLoanBook("owner", "shop", terms, "Fone", undefined, {
				cashbackAccountId: "rewards",
				cashbackRate: 6,
				storeName: "Shopee",
				tags: ["eletrônicos"],
				time: "14:30",
			}),
		);
		const [loan] = await queryRaw<Record<string, string>>(
			`SELECT "storeName","time"::text AS "time","cashbackAccountId","cashbackAmount"::float8 AS "cashbackAmount","cashbackSourceAmount"::float8 AS "cashbackSourceAmount" FROM "Loan" WHERE id=$1`,
			[book.loanId],
		);
		expect(loan?.storeName).toBe("Shopee");
		expect(loan?.time).toContain("14:30");
		expect(loan?.cashbackAccountId).toBe("rewards");
		expect(Number(loan?.cashbackAmount)).toBe(2.09); // 6% of 34,90 at the reward asset precision
		expect(Number(loan?.cashbackSourceAmount)).toBe(2.09);
		const tags = await queryRaw<{ tag: string }>(
			`SELECT tag FROM "TagAssignment" WHERE "entityType"='LOAN' AND "entityId"=$1`,
			[book.loanId],
		);
		expect(tags.map(row => row.tag)).toEqual(["eletrônicos"]);
	});

	test("the debt is the contract cost minus the cashback", async () => {
		const book = await withRawTransaction(() =>
			insertLoanBook("owner", "shop", terms, undefined, undefined, {
				cashbackAccountId: "rewards",
				cashbackRate: 6,
			}),
		);
		await withRawTransaction(async () =>
			setLoanDebtPerson("owner", await loadLoanBook("owner", book.loanId, true), "friend", load),
		);
		const [event] = await queryRaw<{ amount: string }>(
			`SELECT e."amount" FROM "Loan" l JOIN "DebtEvent" e ON e."id"=l."debtEventId" WHERE l."id"=$1`,
			[book.loanId],
		);
		expect(Number(event?.amount)).toBeCloseTo(34.9 - 2.09, 2);
	});

	test("a reward needs both an account and a rate", async () => {
		await expect(
			withRawTransaction(() =>
				insertLoanBook("owner", "shop", terms, undefined, undefined, { cashbackRate: 6 }),
			),
		).rejects.toThrow("Informe conta e taxa");
	});

	test("a store credit line has no institution: the store is the creditor", async () => {
		const book = await withRawTransaction(() =>
			insertLoanBook("owner", null, terms, undefined, undefined, { storeName: "Shopee" }),
		);
		expect(book.institutionId).toBeNull();
		const [row] = await queryRaw<{ institutionId: string | null; lender: string }>(
			`SELECT "institutionId","lender" FROM "Loan" WHERE "id"=$1`,
			[book.loanId],
		);
		expect(row).toEqual({ institutionId: null, lender: "Shopee" });
		await expect(withRawTransaction(() => insertLoanBook("owner", null, terms))).rejects.toThrow(
			"Informe a instituição ou a loja",
		);
	});

	test("loans without purchase attributes are unchanged", async () => {
		const book = await withRawTransaction(() => insertLoanBook("owner", "shop", terms));
		const [loan] = await queryRaw<{ cashbackAmount: string | null; storeName: string | null }>(
			`SELECT "storeName","cashbackAmount" FROM "Loan" WHERE id=$1`,
			[book.loanId],
		);
		expect(loan?.storeName).toBeNull();
		expect(loan?.cashbackAmount).toBeNull();
	});
});
