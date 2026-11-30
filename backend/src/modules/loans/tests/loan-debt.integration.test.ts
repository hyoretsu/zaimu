import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
	applyLoanSimulation,
	loanContractCost,
	type LoanContractTerms,
	recordLoanPayment,
	reverseLoanReceipt,
	simulateLoanOperation,
} from "@zaimu/finance/loan-contract";
import { Client } from "pg";
import { closeDatabase, db, executeStatement, queryRaw, withRawTransaction } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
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
const debtEvent = async (loanId: string) => {
	const [row] = await queryRaw<{ amount: string; effect: string; kind: string }>(
		`SELECT e."amount", e."effect", e."kind" FROM "Loan" l JOIN "DebtEvent" e ON e."id" = l."debtEventId" WHERE l."id" = $1`,
		[loanId],
	);
	return row;
};
const link = (loanId: string) =>
	withRawTransaction(async () =>
		setLoanDebtPerson("owner", await loadLoanBook("owner", loanId, true), "friend", load),
	);

describe("loans linked to a debt person", () => {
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
				.insert([{ email: "loan-debt@test.invalid", id: "owner", name: "Owner", role: "USER" }])
				.build(),
		);
		await executeStatement(
			db.sql.public.FinancialInstitution.insert([
				{
					currency: "BRL",
					id: "bank",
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
				{ id: "friend", name: "Friend", normalizedName: "friend", userId: "owner" },
			]).build(),
		);
	});
	afterAll(() => closeDatabase());

	test("the debt follows the contract cost through payments, advances and reversals", async () => {
		const created = await withRawTransaction(() => insertLoanBook("owner", "bank", terms));
		const loanId = created.loanId;
		await link(loanId);
		const initial = loanContractCost(created);
		expect(Number((await debtEvent(loanId))?.amount)).toBe(initial);
		expect((await debtEvent(loanId))?.kind).toBe("LOAN");

		// An on-time installment moves value from "due" to "paid": the cost is unchanged.
		const first = created.versions[0]!.schedule[0]!;
		await withRawTransaction(async () =>
			saveLoanBook(
				"owner",
				recordLoanPayment(await loadLoanBook("owner", loanId, true), {
					accountAmount: null,
					accountCurrency: null,
					accountId: null,
					amount: first.principal + first.interest + first.charges,
					date: "2026-02-01",
					expectedRevision: 1,
					id: "pay-1",
				}),
			),
		);
		expect(Number((await debtEvent(loanId))?.amount)).toBeCloseTo(initial, 2);

		// A discounted advance lowers the total, and the event follows without manual edits.
		await withRawTransaction(async () => {
			const book = await loadLoanBook("owner", loanId, true);
			await saveLoanBook(
				"owner",
				applyLoanSimulation(
					book,
					simulateLoanOperation(book, { count: 3, date: "2026-02-02", mode: "BACK" }),
					{ accountAmount: null, accountCurrency: null, accountId: null, id: "advance-1" },
				),
			);
		});
		const afterAdvance = Number((await debtEvent(loanId))?.amount);
		expect(afterAdvance).toBeLessThan(initial);
		expect(Number((await debtEvent(loanId))?.effect)).toBe(afterAdvance);

		// Reversing the advance restores the earlier total.
		await withRawTransaction(async () => {
			const book = await loadLoanBook("owner", loanId, true);
			await saveLoanBook(
				"owner",
				reverseLoanReceipt(book, "advance-1", "reverse-1", "2026-02-03", book.revision),
			);
		});
		expect(Number((await debtEvent(loanId))?.amount)).toBeCloseTo(initial, 2);
	});

	test("unlinking removes the managed event and relinking is idempotent", async () => {
		const loanId = (await withRawTransaction(() => insertLoanBook("owner", "bank", terms))).loanId;
		await link(loanId);
		await link(loanId);
		const [{ count }] = await queryRaw<{ count: string }>(
			`SELECT COUNT(*) AS "count" FROM "DebtEvent" WHERE "kind" = 'LOAN' AND "description" LIKE 'Empréstimo Bank%' AND "id" = (SELECT "debtEventId" FROM "Loan" WHERE "id" = $1)`,
			[loanId],
		);
		expect(Number(count)).toBe(1);
		await withRawTransaction(async () =>
			setLoanDebtPerson("owner", await loadLoanBook("owner", loanId, true), null, load),
		);
		expect(await debtEvent(loanId)).toBeUndefined();
	});
});
