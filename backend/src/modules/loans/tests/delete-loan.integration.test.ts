import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { type LoanContractTerms, restructureLoanContract } from "@zaimu/finance/loan-contract";
import { Client } from "pg";
import { closeDatabase, db, executeStatement, queryRaw, withRawTransaction } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { deleteLoan } from "../application/delete-loan";
import { insertLoanBook, loadLoanBook, saveLoanBook } from "../application/loan-contracts";
import { setLoanDebtPerson } from "../application/loan-debt";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const terms: LoanContractTerms = {
	amortization: "SAC",
	charges: [],
	currency: "BRL",
	discount: "PRESENT_VALUE",
	firstDueDate: "2026-02-01",
	graceInterest: "PAY",
	graceMonths: 0,
	lateFinePercent: 0,
	lateMonthlyPercent: 0,
	principalAmount: 1000,
	rate: { fixedRate: 1 },
	startDate: "2026-01-01",
	totalInstallments: 10,
};
const load = (owner: string, id: string) => loadLoanBook(owner, id);
const count = async (table: string, where: string, values: unknown[]) =>
	Number(
		(
			await queryRaw<{ count: string }>(
				`SELECT COUNT(*) AS "count" FROM "${table}" WHERE ${where}`,
				values,
			)
		)[0]!.count,
	);

describe("loan deletion", () => {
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
				.insert([
					{ email: "loan-del@test.invalid", id: "del-owner", name: "Owner", role: "USER" },
					{ email: "loan-del2@test.invalid", id: "del-other", name: "Other", role: "USER" },
				])
				.build(),
		);
		await executeStatement(
			db.sql.public.FinancialInstitution.insert([
				{
					currency: "BRL",
					id: "del-bank",
					name: "Bank",
					normalizedName: "bank",
					operatingCountryCodes: ["BR"],
					status: "APPROVED",
					updatedAt: new Date(),
				},
			]).build(),
		);
		await executeStatement(
			db.sql.public.DebtPerson.insert([
				{ id: "del-friend", name: "Friend", normalizedName: "friend", userId: "del-owner" },
			]).build(),
		);
	});
	afterAll(() => closeDatabase());

	test("removes the contract, its installments and the managed debt event", async () => {
		const book = await withRawTransaction(() => insertLoanBook("del-owner", "del-bank", terms));
		await withRawTransaction(async () =>
			setLoanDebtPerson(
				"del-owner",
				await loadLoanBook("del-owner", book.loanId, true),
				"del-friend",
				load,
			),
		);
		const [{ debtEventId }] = await queryRaw<{ debtEventId: string }>(
			'SELECT "debtEventId" FROM "Loan" WHERE "id"=$1',
			[book.loanId],
		);
		expect(await count("DebtEvent", '"id"=$1', [debtEventId])).toBe(1);
		expect(await count("LoanPayment", '"loanId"=$1', [book.loanId])).toBeGreaterThan(0);

		expect(await withRawTransaction(() => deleteLoan("del-owner", book.loanId))).toEqual({
			deleted: [book.loanId],
		});
		expect(await count("Loan", '"id"=$1', [book.loanId])).toBe(0);
		expect(await count("LoanPayment", '"loanId"=$1', [book.loanId])).toBe(0);
		expect(await count("DebtEvent", '"id"=$1', [debtEventId])).toBe(0);
		expect(await count("DebtPerson", '"id"=$1', ["del-friend"])).toBe(1);
	});

	test("deleting any contract of a renegotiation removes the whole chain", async () => {
		const original = await withRawTransaction(() => insertLoanBook("del-owner", "del-bank", terms));
		const successor = await withRawTransaction(() => insertLoanBook("del-owner", "del-bank", terms));
		const pair = restructureLoanContract(await loadLoanBook("del-owner", original.loanId), {
			expectedRevision: original.revision,
			institutionId: "del-bank",
			kind: "RENEGOTIATE",
			receiptId: crypto.randomUUID(),
			settlementAmount: 1000,
			successorId: successor.loanId,
			terms: { ...terms, firstDueDate: "2026-04-01", startDate: "2026-03-01" },
		});
		await withRawTransaction(async () => {
			await saveLoanBook("del-owner", pair.source);
			await saveLoanBook("del-owner", pair.successor);
		});
		const result = await withRawTransaction(() => deleteLoan("del-owner", successor.loanId));
		expect(result.deleted.sort()).toEqual([original.loanId, successor.loanId].sort());
		expect(await count("Loan", '"id"=ANY($1::text[])', [result.deleted])).toBe(0);
	});

	test("another user cannot delete the loan", async () => {
		const book = await withRawTransaction(() => insertLoanBook("del-owner", "del-bank", terms));
		await expect(withRawTransaction(() => deleteLoan("del-other", book.loanId))).rejects.toThrow();
		expect(await count("Loan", '"id"=$1', [book.loanId])).toBe(1);
	});
});
