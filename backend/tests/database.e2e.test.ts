import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { decimalToUnits, unitsToDecimal } from "@zaimu/finance/asset-amount";
import { requireFixtureUrl } from "../../scripts/testing/fixture";

const databaseTestUrl = requireFixtureUrl("DATABASE_TEST_URL");
const suite = describe;

interface Server {
	handle(request: Request): Response | Promise<Response>;
}

let server: Server;
let db: (typeof import("sql"))["db"];
let closeDatabase: () => Promise<void>;
let executeStatement: (typeof import("sql"))["executeStatement"];
let queryRows: (typeof import("sql"))["queryRows"];
const userIds: string[] = [];

// NUMERIC(38,18) may retain storage scale; compare exact values without coercing to number.
const nativeDecimal = (value: string) => {
	if (typeof value !== "string") throw new TypeError("Expected decimal string");
	return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
};
// Fiat holdings carry a null network; only network-keyed holdings keep theirs.
const nativeHoldings = (assets: Array<{ assetCode: string; balance: string; networkId?: string | null }>) =>
	assets.map(({ networkId, ...asset }) => ({
		...asset,
		balance: nativeDecimal(asset.balance),
		...(networkId ? { networkId } : {}),
	}));

const jsonRequest = (path: string, method: string, body?: unknown, cookie?: string) =>
	server.handle(
		new Request(`http://localhost${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: {
				...(cookie ? { cookie } : {}),
				"content-type": "application/json",
				origin: "http://localhost:5173",
				"x-forwarded-for": `127.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`,
			},
			method,
		}),
	);

interface TestLedger {
	people: Array<{
		balances: Array<{ amount: number; currency: string }>;
		id: string;
		balance: number;
		events: Array<Record<string, unknown> & { amount: number; effect: number; id: string }>;
	}>;
}
async function loadLedger(response: Response, cookie: string): Promise<TestLedger> {
	if (response.status !== 200) throw new Error(`Ledger failed: ${response.status}`);
	const ledger = (await response.json()) as TestLedger;
	for (const person of ledger.people) {
		if (Object.hasOwn(person, "events")) throw new Error("Debt summary must not embed events");
		person.events = [];
		let cursor: string | null = null;
		do {
			const pageResponse = await jsonRequest(
				`/debts/people/${person.id}/events?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
				"GET",
				undefined,
				cookie,
			);
			if (pageResponse.status !== 200) throw new Error(`Debt page failed: ${pageResponse.status}`);
			const page = (await pageResponse.json()) as {
				items: typeof person.events;
				nextCursor: string | null;
			};
			person.events.push(...page.items);
			cursor = page.nextCursor;
		} while (cursor);
	}
	return ledger;
}

const createSession = async (label: string, preferredCurrency?: string) => {
	const email = `prisma8-${label}-${crypto.randomUUID()}@example.com`;
	const password = "Prisma8-test-password";
	const signup = await jsonRequest("/api/auth/sign-up/email", "POST", {
		email,
		name: `Prisma 8 ${label}`,
		password,
	});
	if (signup.status !== 200) throw new Error(`Signup failed with ${signup.status}: ${await signup.text()}`);

	const user = await db.orm.public.User.where(fields => fields.email.eq(email as never)).update({
		emailVerified: true,
		preferredCountry: "BR" as never,
		...(preferredCurrency ? { preferredCurrency: preferredCurrency as never } : {}),
	});
	const userId = user?.id;
	if (!userId) throw new Error("Signup user was not persisted");
	userIds.push(userId!);

	const signin = await jsonRequest("/api/auth/sign-in/email", "POST", { email, password });
	if (signin.status !== 200) throw new Error(`Signin failed with ${signin.status}`);
	const cookie = signin.headers.get("set-cookie")?.split(";")[0];
	if (!cookie) throw new Error("Signin did not return a session cookie");
	return { cookie: cookie!, email, userId: userId! };
};

suite("Prisma 8 SQL query builder", () => {
	beforeAll(async () => {
		process.env.DATABASE_URL = databaseTestUrl!;
		process.env.NODE_ENV = "test";
		process.env.BETTER_AUTH_SECRET ??= "zaimu-e2e-secret-with-at-least-32-characters";
		({ server } = await import("../src/server"));
		({ closeDatabase, db, executeStatement, queryRows } = await import("sql"));
	});

	afterAll(async () => {
		if (userIds.length > 0) {
			// Profiles and proposals reference users/institutions with RESTRICT, so remove owned ones first.
			const ownedInstitutions = await queryRows(
				db.sql.public.FinancialInstitution.select("id")
					.where((fields, functions) => functions.in(fields.userId, userIds))
					.build(),
			);
			const ownedInstitutionIds = ownedInstitutions.map(row => row.id);
			if (ownedInstitutionIds.length > 0) {
				const ownedProfiles = await queryRows(
					db.sql.public.FinancialInstitutionProfile.select("id")
						.where((fields, functions) => functions.in(fields.institutionId, ownedInstitutionIds))
						.build(),
				);
				const ownedProfileIds = ownedProfiles.map(row => row.id);
				if (ownedProfileIds.length > 0) {
					await executeStatement(
						db.sql.public.UserInstitutionProfileChange.delete()
							.where((fields, functions) => functions.in(fields.profileId, ownedProfileIds))
							.build(),
					);
					await executeStatement(
						db.sql.public.FinancialInstitutionYieldPolicy.delete()
							.where((fields, functions) => functions.in(fields.profileId, ownedProfileIds))
							.build(),
					);
					await executeStatement(
						db.sql.public.FinancialInstitutionProfile.delete()
							.where((fields, functions) => functions.in(fields.id, ownedProfileIds))
							.build(),
					);
				}
			}
			await executeStatement(
				db.sql.public.FinancialInstitutionProposal.delete()
					.where((fields, functions) => functions.in(fields.authorId, userIds))
					.build(),
			);
		}
		if (userIds.length > 0)
			await db.orm.public.User.where(fields => fields.id.in(userIds as never)).deleteAndCount();
		await closeDatabase();
	});

	test("auth, ownership, CRUD, arithmetic, aggregates, and empty sync", async () => {
		// Arithmetic fixture uses one explicit native currency, independent of signup defaults.
		const owner = await createSession("owner", "BRL");
		const outsider = await createSession("outsider");
		const accountName = `Conta ${crypto.randomUUID()}`;

		const accountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "BRL", balance: "0" }],
				institutionName: "Mercado Pago",
				name: accountName,
				type: "CHECKING",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		expect(accountResponse.status, await accountResponse.clone().text()).toBe(200);
		const account = (await accountResponse.json()) as {
			assets: Array<{ assetCode: string; balance: string }>;
			balance: null;
			id: string;
			institution: { id: string; name: string };
		};
		expect(account.balance).toBeNull();
		expect(nativeHoldings(account.assets)).toEqual([{ assetCode: "BRL", balance: "0" }]);
		expect(typeof account.assets[0]!.balance).toBe("string");
		expect(account.institution.name).toBe("Mercado Pago");
		const cashAccountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "BRL", balance: "0" }],
				name: `Dinheiro ${crypto.randomUUID()}`,
				type: "CASH",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		expect(cashAccountResponse.status).toBe(200);
		const cashAccount = (await cashAccountResponse.json()) as { id: string };

		const unnamedAccountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "BRL", balance: "0" }],
				institutionName: "Mercado Pago",
				type: "SAVINGS",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		expect(unnamedAccountResponse.status).toBe(200);
		const unnamedAccount = (await unnamedAccountResponse.json()) as { id: string; name: string | null };
		expect(unnamedAccount.name).toBeNull();

		const creditCardResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [],
				creditCard: {
					creditLimit: 1500,
					dueDay: 17,
					securityDeposit: 500,
					statementDay: 10,
				},
				institutionName: " mercado   PAGO ",
				name: accountName,
				type: "CREDIT_CARD",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		expect(creditCardResponse.status).toBe(200);
		const creditCardAccount = (await creditCardResponse.json()) as {
			balance: number | null;
			creditCard: { id: string; securityDeposit: number | null };
			id: string;
			institution: { id: string };
		};
		expect(creditCardAccount.balance).toBeNull();
		expect(creditCardAccount.creditCard.securityDeposit).toBe(500);
		expect(creditCardAccount.institution.id).toBe(account.institution.id);

		const accountsResponse = await jsonRequest("/financial-accounts/", "GET", undefined, owner.cookie);
		expect(accountsResponse.status).toBe(200);
		const accounts = (await accountsResponse.json()) as Array<{
			id: string;
			creditCard?: {
				creditLimit: number;
				dueDay: number;
				securityDeposit: number | null;
				statementDay: number;
				workingDueDate: boolean;
			} | null;
		}>;
		expect(accounts.find(item => item.id === creditCardAccount.id)?.creditCard).toMatchObject({
			creditLimit: 1500,
			dueDay: 17,
			securityDeposit: 500,
			statementDay: 10,
			workingDueDate: false,
		});

		const duplicateAccount = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "BRL", balance: "0" }],
				institutionName: "Mercado Pago",
				name: accountName,
				type: "CHECKING",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		expect(duplicateAccount.status).toBe(409);
		expect(await duplicateAccount.json()).toEqual({
			error: "Já existe uma conta desse tipo com este nome",
		});

		const clearNameResponse = await jsonRequest(
			`/financial-accounts/${account.id}`,
			"PATCH",
			{ name: null },
			owner.cookie,
		);
		expect(clearNameResponse.status).toBe(200);
		expect(((await clearNameResponse.json()) as { name: string | null }).name).toBeNull();

		const creditCardTransaction = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "10",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2026-08-23",
				originFinancialAccountId: creditCardAccount.id,
				type: "EXPENSE",
			},
			owner.cookie,
		);
		expect(creditCardTransaction.status).toBe(400);
		expect(await creditCardTransaction.json()).toEqual({
			error: "Cartão de crédito não possui saldo próprio",
		});

		const forbidden = await jsonRequest(
			`/financial-accounts/${account.id}`,
			"GET",
			undefined,
			outsider.cookie,
		);
		expect(forbidden.status).toBe(404);

		const category = { id: `Tag ${crypto.randomUUID()}` };
		const secondCategory = { id: `Tag ${crypto.randomUUID()}` };

		const recurringResponse = await jsonRequest(
			"/recurring/",
			"POST",
			{
				amount: 80,
				dayOfMonth: 10,
				interval: 1,
				movement: "EXPENSE",
				name: "Recorrência com tags",
				originFinancialAccountId: cashAccount.id,
				startDate: "2026-08-01",
				storeName: "Academia do bairro",
				tags: [category.id, secondCategory.id],
				unit: "MONTH",
			},
			owner.cookie,
		);
		expect(recurringResponse.status).toBe(200);
		const recurring = (await recurringResponse.json()) as {
			id: string;
			storeName: string;
			tags: string[];
		};
		expect(recurring.tags).toEqual(expect.arrayContaining([category.id, secondCategory.id]));
		expect(recurring.storeName).toBe("Academia do bairro");

		const recurrenceList = await jsonRequest("/recurring", "GET", undefined, owner.cookie);
		expect(recurrenceList.status).toBe(200);
		const recurrenceSummaries = (await recurrenceList.json()) as Record<string, unknown>[];
		expect(recurrenceSummaries.find(row => row.id === recurring.id)).not.toHaveProperty("debtSplit");
		const recurrenceDetail = await jsonRequest(
			`/recurring/${recurring.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(await recurrenceDetail.json()).toHaveProperty("debtSplit");

		const recurringWithoutWeekdayResponse = await jsonRequest(
			"/recurring/",
			"POST",
			{
				amount: 80,
				dayOfMonth: 10,
				dayOfWeek: null,
				interval: 1,
				movement: "EXPENSE",
				name: "Recorrência mensal sem dia da semana",
				originFinancialAccountId: account.id,
				startDate: "2026-08-01",
				unit: "MONTH",
			},
			owner.cookie,
		);
		expect(recurringWithoutWeekdayResponse.status).toBe(200);

		const recurringTransactionResponse = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "80",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2026-08-10",
				recurrenceId: recurring.id,
				type: "EXPENSE",
			},
			owner.cookie,
		);
		expect(recurringTransactionResponse.status).toBe(200);
		const recurringTransaction = (await recurringTransactionResponse.json()) as {
			id: string;
			storeName: string;
			tags: string[];
		};
		expect(recurringTransaction.tags).toEqual(expect.arrayContaining([category.id, secondCategory.id]));
		expect(recurringTransaction.storeName).toBe("Academia do bairro");
		const hideTransactionResponse = await jsonRequest(
			`/transactions/${recurringTransaction.id}`,
			"PATCH",
			{ isHidden: true },
			owner.cookie,
		);
		expect(hideTransactionResponse.status).toBe(200);
		expect((await hideTransactionResponse.json()) as { isHidden: boolean }).toMatchObject({
			isHidden: true,
		});
		expect(
			(
				await jsonRequest(
					`/transactions/${recurringTransaction.id}`,
					"PATCH",
					{ date: "2026-08-28" },
					owner.cookie,
				)
			).status,
		).toBe(200);
		const repeatedRecurringTransactionResponse = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "80",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2026-08-10",
				recurrenceId: recurring.id,
				recurrenceOccurrenceDate: "2026-08-10",
				type: "EXPENSE",
			},
			owner.cookie,
		);
		expect(repeatedRecurringTransactionResponse.status).toBe(200);
		expect(await repeatedRecurringTransactionResponse.json()).toMatchObject({
			date: "2026-08-28T00:00:00.000Z",
			id: recurringTransaction.id,
		});

		const updatedRecurringResponse = await jsonRequest(
			`/recurring/${recurring.id}`,
			"PATCH",
			{ tags: [secondCategory.id] },
			owner.cookie,
		);
		expect(updatedRecurringResponse.status).toBe(200);
		const updatedRecurringTransactionResponse = await jsonRequest(
			`/transactions/${recurringTransaction.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(updatedRecurringTransactionResponse.status).toBe(200);
		expect(
			((await updatedRecurringTransactionResponse.json()) as { tags: string[] }).tags.toSorted(),
		).toEqual([category.id, secondCategory.id].toSorted());
		const editedRecurrence = await jsonRequest(
			`/recurring/${recurring.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect((await editedRecurrence.json()) as { tags: string[] }).toMatchObject({
			tags: [secondCategory.id],
		});

		const historyEdit = await jsonRequest(
			`/recurring/${recurring.id}`,
			"PATCH",
			{ amount: 175, name: "Academia atualizada" },
			owner.cookie,
		);
		expect(historyEdit.status).toBe(200);
		const historyResponse = await jsonRequest(
			`/recurring/${recurring.id}/history?limit=1`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(historyResponse.status).toBe(200);
		const historyPage = (await historyResponse.json()) as {
			items: Array<{ id: string }>;
			nextCursor: string;
			hasMore: boolean;
		};
		expect(historyPage.items).toHaveLength(1);
		expect(historyPage.hasMore).toBe(true);
		const historyNext = await jsonRequest(
			`/recurring/${recurring.id}/history?limit=1&cursor=${encodeURIComponent(historyPage.nextCursor)}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(historyNext.status).toBe(200);
		expect(((await historyNext.json()) as { items: Array<{ id: string }> }).items[0]!.id).not.toBe(
			historyPage.items[0]!.id,
		);
		const otherHistory = await jsonRequest(
			`/recurring/${recurring.id}/history?cursor=${encodeURIComponent(historyPage.nextCursor)}`,
			"GET",
			undefined,
			outsider.cookie,
		);
		expect(otherHistory.status).toBe(400);
		const invalidHistory = await jsonRequest(
			`/recurring/${recurring.id}/history?cursor=invalid`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(invalidHistory.status).toBe(400);

		const salaryResponse = await jsonRequest(
			"/recurring/",
			"POST",
			{
				amount: 5000,
				dayOfMonth: 10,
				destinationFinancialAccountId: account.id,
				interval: 1,
				movement: "INCOME",
				name: "Salário com tags",
				startDate: "2026-08-01",
				tags: [category.id],
				unit: "MONTH",
			},
			owner.cookie,
		);
		expect(salaryResponse.status).toBe(200);
		const salary = (await salaryResponse.json()) as { id: string; tags: string[] };
		expect(salary.tags).toEqual([category.id]);
		const salaryToCashResponse = await jsonRequest(
			"/recurring/",
			"POST",
			{
				amount: 5000,
				dayOfMonth: 10,
				destinationFinancialAccountId: cashAccount.id,
				interval: 1,
				movement: "INCOME",
				name: "Salário em dinheiro",
				startDate: "2026-08-01",
				unit: "MONTH",
			},
			owner.cookie,
		);
		expect(salaryToCashResponse.status).toBe(200);
		const salaryToSavingsResponse = await jsonRequest(
			"/recurring/",
			"POST",
			{
				amount: 5000,
				dayOfMonth: 10,
				destinationFinancialAccountId: unnamedAccount.id,
				interval: 1,
				movement: "INCOME",
				name: "Salário em poupança",
				startDate: "2026-08-01",
				unit: "MONTH",
			},
			owner.cookie,
		);
		expect(salaryToSavingsResponse.status).toBe(200);

		// Income occurrences are materialized as standalone records, so the date is already settled.
		const salaryTransactionResponse = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "5000",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2026-08-10",
				recurrenceId: salary.id,
				type: "INCOME",
			},
			owner.cookie,
		);
		expect(salaryTransactionResponse.status).toBe(409);

		const subscriptionResponse = await jsonRequest(
			"/recurring/",
			"POST",
			{
				amount: 30,
				creditCardId: creditCardAccount.creditCard.id,
				dayOfMonth: 10,
				interval: 1,
				movement: "CARD_PURCHASE",
				name: "Assinatura com tags",
				startDate: "2026-08-01",
				storeName: "Streaming Brasil",
				tags: [secondCategory.id],
				unit: "MONTH",
			},
			owner.cookie,
		);
		expect(subscriptionResponse.status).toBe(200);
		const subscription = (await subscriptionResponse.json()) as {
			id: string;
			storeName: string;
			tags: string[];
		};
		expect(subscription.tags).toEqual([secondCategory.id]);
		expect(subscription.storeName).toBe("Streaming Brasil");
		const initialSubscriptionPurchaseResponse = await jsonRequest(
			`/credit-cards/${creditCardAccount.creditCard.id}/purchases`,
			"POST",
			{
				description: "Assinatura com tags",
				purchaseDate: "2026-08-10",
				recurrenceId: subscription.id,
				recurrenceOccurrenceDate: "2026-08-10",
				storeName: "Streaming Brasil",
				totalAmount: 30,
			},
			owner.cookie,
		);
		expect(initialSubscriptionPurchaseResponse.status).toBe(200);
		const [initialSubscriptionPurchase] = (await initialSubscriptionPurchaseResponse.json()) as Array<{
			id: string;
		}>;
		const subscriptionStatementsResponse = await jsonRequest(
			`/credit-cards/${creditCardAccount.creditCard.id}/statements`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(subscriptionStatementsResponse.status).toBe(200);
		const linkedSubscriptionPurchases = await queryRows(
			db.sql.public.CreditPurchaseRecord.select("id", "recurrenceOccurrenceDate")
				.where((fields, functions) => functions.eq(fields.recurrenceId, subscription.id))
				.build(),
		);
		expect(linkedSubscriptionPurchases).toHaveLength(1);
		expect(linkedSubscriptionPurchases[0]?.id).toBe(initialSubscriptionPurchase?.id);
		const repeatedLinkedPurchaseResponse = await jsonRequest(
			`/credit-cards/${creditCardAccount.creditCard.id}/purchases`,
			"POST",
			{
				description: "Assinatura com tags",
				purchaseDate: "2026-08-10",
				recurrenceId: subscription.id,
				recurrenceOccurrenceDate: "2026-08-10",
				storeName: "Streaming Brasil",
				totalAmount: 30,
			},
			owner.cookie,
		);
		expect(repeatedLinkedPurchaseResponse.status).toBe(200);
		expect(((await repeatedLinkedPurchaseResponse.json()) as Array<{ id: string }>)[0]?.id).toBe(
			initialSubscriptionPurchase?.id,
		);
		// The statement listing never shows statements that exist only because of recurring forecasts,
		// so open the forecast statements of the next cycles directly by their deterministic ids.
		// Only "found" (200) or "not a projected statement" (404) are acceptable; anything else fails.
		const forecastPurchases: Array<{ id: string; storeName: string }> = [];
		const horizon = new Date();
		for (let offset = 0; offset <= 3; offset++) {
			const statementDate = new Date(
				Date.UTC(horizon.getUTCFullYear(), horizon.getUTCMonth() + offset, 10),
			)
				.toISOString()
				.slice(0, 10);
			const forecastResponse = await jsonRequest(
				`/credit-cards/${creditCardAccount.creditCard.id}/statements/forecast-${creditCardAccount.creditCard.id}-${statementDate}`,
				"GET",
				undefined,
				owner.cookie,
			);
			expect([200, 404]).toContain(forecastResponse.status);
			if (forecastResponse.status !== 200) continue;
			forecastPurchases.push(
				...(
					(await forecastResponse.json()) as { purchases: Array<{ id: string; storeName: string }> }
				).purchases,
			);
		}
		expect(forecastPurchases).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					isForecast: true,
					recurrenceId: subscription.id,
					storeName: "Streaming Brasil",
				}),
			]),
		);

		const updateSubscriptionResponse = await jsonRequest(
			`/recurring/${subscription.id}`,
			"PATCH",
			{
				amount: 45,
				dayOfMonth: 15,
				name: "Assinatura atualizada",
				tags: [category.id],
			},
			owner.cookie,
		);
		expect(updateSubscriptionResponse.status).toBe(200);
		await jsonRequest(
			`/credit-cards/${creditCardAccount.creditCard.id}/statements`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(
			await queryRows(
				db.sql.public.CreditPurchaseRecord.select("id")
					.where((fields, functions) => functions.eq(fields.recurrenceId, subscription.id))
					.build(),
			),
		).toHaveLength(1);
		// The app resolves "today" in the user's financial time zone (Brazil here), which differs from the UTC date
		// for three hours every evening; deriving it the same way keeps this scenario independent of the clock.
		const { financialDate } = await import("../src/shared/application/financial-date");
		const today = financialDate(new Date(), "BR", null);
		const dueTodaySubscriptionResponse = await jsonRequest(
			"/recurring/",
			"POST",
			{
				amount: 12.5,
				creditCardId: creditCardAccount.creditCard.id,
				dayOfMonth: Number(today.slice(8, 10)),
				interval: 1,
				movement: "CARD_PURCHASE",
				name: "Assinatura vencendo hoje",
				startDate: today,
				storeName: "Loja da ocorrência atual",
				unit: "MONTH",
			},
			owner.cookie,
		);
		expect(dueTodaySubscriptionResponse.status).toBe(200);
		const dueTodaySubscription = (await dueTodaySubscriptionResponse.json()) as { id: string };
		const { materializeRecurrence } = await import("../src/modules/recurring/application/recurrences");
		await Promise.all([
			materializeRecurrence(owner.userId, dueTodaySubscription.id, today),
			materializeRecurrence(owner.userId, dueTodaySubscription.id, today),
		]);
		await Promise.all([
			jsonRequest(
				`/credit-cards/${creditCardAccount.creditCard.id}/statements`,
				"GET",
				undefined,
				owner.cookie,
			),
			jsonRequest(
				`/credit-cards/${creditCardAccount.creditCard.id}/statements`,
				"GET",
				undefined,
				owner.cookie,
			),
		]);
		const dueTodayPurchases = await queryRows(
			db.sql.public.CreditPurchaseRecord.select("storeName", "recurrenceOccurrenceDate")
				.where((fields, functions) => functions.eq(fields.recurrenceId, dueTodaySubscription.id))
				.build(),
		);
		expect(dueTodayPurchases).toHaveLength(1);
		expect(dueTodayPurchases[0]).toMatchObject({ storeName: "Loja da ocorrência atual" });
		expect(dueTodayPurchases[0]?.recurrenceOccurrenceDate?.slice(0, 10)).toBe(today);

		const incomeResponse = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "19.75",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2026-08-23",
				destinationFinancialAccountId: account.id,
				tags: [category.id],
				time: "08:15",
				type: "INCOME",
			},
			owner.cookie,
		);
		expect(incomeResponse.status).toBe(200);
		const income = (await incomeResponse.json()) as { amount: string; id: string; time: string };
		expect(nativeDecimal(income.amount)).toBe("19.75");
		expect(income.time).toStartWith("08:15");

		const transactionsResponse = await jsonRequest("/transactions/", "GET", undefined, owner.cookie);
		expect(transactionsResponse.status).toBe(200);
		const transactionPage = (await transactionsResponse.json()) as {
			days: Array<{
				transactions: Array<{
					id: string;
					destinationName: string | null;
					sourceName: string | null;
				}>;
			}>;
		};
		const transactions = transactionPage.days.flatMap(day => day.transactions);
		expect(transactions.find(transaction => transaction.id === income.id)).toMatchObject({
			destinationName: "Mercado Pago",
			sourceName: "Mercado Pago",
		});

		const updatedAccount = await jsonRequest(
			`/financial-accounts/${account.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(
			nativeHoldings(
				((await updatedAccount.json()) as { assets: Array<{ assetCode: string; balance: string }> })
					.assets,
			),
		).toEqual([{ assetCode: "BRL", balance: "19.75" }]);

		const destinationResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "BRL", balance: "0" }],
				name: `Destino ${crypto.randomUUID()}`,
				type: "SAVINGS",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		const destination = (await destinationResponse.json()) as { id: string };
		expect(destinationResponse.status).toBe(200);

		const expenseResponse = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "10",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2026-08-23",
				originFinancialAccountId: account.id,
				storeName: "Mercado do bairro",
				type: "EXPENSE",
			},
			owner.cookie,
		);
		const expense = (await expenseResponse.json()) as { id: string; storeName: string };
		expect(expenseResponse.status).toBe(200);
		expect(expense.storeName).toBe("Mercado do bairro");

		const transferResponse = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "20",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2026-08-23",
				destinationFinancialAccountId: destination.id,
				originFinancialAccountId: account.id,
				type: "TRANSFER",
			},
			owner.cookie,
		);
		const transfer = (await transferResponse.json()) as { id: string };
		expect(transferResponse.status).toBe(200);

		const transferredOrigin = await jsonRequest(
			`/financial-accounts/${account.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		const transferredDestination = await jsonRequest(
			`/financial-accounts/${destination.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(
			nativeHoldings(
				(
					(await transferredOrigin.json()) as {
						assets: Array<{ assetCode: string; balance: string }>;
					}
				).assets,
			),
		).toEqual([{ assetCode: "BRL", balance: "-10.25" }]);
		expect(
			nativeHoldings(
				(
					(await transferredDestination.json()) as {
						assets: Array<{ assetCode: string; balance: string }>;
					}
				).assets,
			),
		).toEqual([{ assetCode: "BRL", balance: "20" }]);

		expect(
			(await jsonRequest(`/transactions/${transfer.id}`, "DELETE", undefined, owner.cookie)).status,
		).toBe(200);
		expect(
			(await jsonRequest(`/transactions/${expense.id}`, "DELETE", undefined, owner.cookie)).status,
		).toBe(200);

		const cardAccountName = `Cartão ${crypto.randomUUID()}`;
		const cardAccountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [],
				creditCard: { creditLimit: 1500, dueDay: 10, statementDay: 3 },
				name: cardAccountName,
				type: "CREDIT_CARD",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		const cardAccount = (await cardAccountResponse.json()) as { creditCard: { id: string } };
		expect(cardAccountResponse.status).toBe(200);
		const emptyStatementsResponse = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/statements`,
			"GET",
			undefined,
			owner.cookie,
		);
		const emptyStatements = (
			(await emptyStatementsResponse.json()) as { items: Array<{ totalAmount: number }> }
		).items;
		expect(emptyStatementsResponse.status).toBe(200);
		expect(emptyStatements).toBeArray();

		const purchaseResponse = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/purchases`,
			"POST",
			{
				description: "Compra sem categoria",
				installments: 2,
				purchaseDate: "2026-08-02",
				storeName: "Livraria Central",
				time: "14:30",
				totalAmount: 99.9,
			},
			owner.cookie,
		);
		const purchases = (await purchaseResponse.json()) as Array<{
			tags: string[];
			id: string;
			installmentAmount: number;
			statementId: string;
			storeName: string;
			time: string;
			totalAmount: number;
		}>;
		expect(purchaseResponse.status).toBe(200);
		expect(purchases).toHaveLength(2);
		expect(new Set(purchases.map(purchase => purchase.statementId)).size).toBe(2);
		expect(purchases[0]?.tags).toEqual([]);
		expect(purchases[0]?.installmentAmount).toBe(49.95);
		expect(purchases[0]?.storeName).toBe("Livraria Central");
		expect(purchases[0]?.time).toStartWith("14:30");

		const purchaseTransactionsResponse = await jsonRequest(
			"/transactions/",
			"GET",
			undefined,
			owner.cookie,
		);
		const purchaseTransactions = (
			(await purchaseTransactionsResponse.json()) as {
				days: Array<{
					transactions: Array<{
						id: string;
						storeName: string | null;
						time: string | null;
					}>;
				}>;
			}
		).days.flatMap(day => day.transactions);
		expect(purchaseTransactionsResponse.status).toBe(200);
		expect(purchaseTransactions.find(transaction => transaction.id === purchases[0]?.id)?.storeName).toBe(
			"Livraria Central",
		);
		expect(
			purchaseTransactions.find(transaction => transaction.id === purchases[0]?.id)?.time,
		).toStartWith("14:30");
		expect(typeof purchases[0]?.totalAmount).toBe("number");
		const statementsAfterInstallmentPurchase = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/statements`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(statementsAfterInstallmentPurchase.status).toBe(200);
		expect(
			await queryRows(
				db.sql.public.CreditInstallmentRecord.select("id")
					.where((fields, functions) => functions.eq(fields.purchaseId, purchases[0]!.id))
					.build(),
			),
		).toHaveLength(2);

		const statementsResponse = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/statements`,
			"GET",
			undefined,
			owner.cookie,
		);
		const statement = (
			(await statementsResponse.json()) as {
				items: Array<{
					id: string;
					statementDate: string;
					totalAmount: number;
				}>;
			}
		).items;
		expect(statementsResponse.status).toBe(200);
		expect(statement.map(item => item.id)).toEqual(
			expect.arrayContaining(purchases.map(purchase => purchase.statementId)),
		);
		const statementToPay = statement
			.filter(item => item.totalAmount > 0)
			.toSorted((left, right) => left.statementDate.localeCompare(right.statementDate))[0]!;
		expect(statementToPay.totalAmount).toBe(49.95);
		const statementPaymentResponse = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/payments`,
			"POST",
			{
				amount: 60,
				date: "2026-08-23",
				financialAccountId: account.id,
				time: "18:45",
			},
			owner.cookie,
		);
		expect(statementPaymentResponse.status).toBe(200);
		const statementPayment = (await statementPaymentResponse.json()) as {
			transaction: {
				amount: string;
				paymentCreditCardId: string;
				description: string | null;
				id: string;
				time: string;
				type: string;
			};
		};
		expect({
			...statementPayment.transaction,
			amount: nativeDecimal(statementPayment.transaction.amount),
		}).toMatchObject({
			amount: "60",
			description: null,
			paymentCreditCardId: cardAccount.creditCard.id,
			time: expect.stringMatching(/^18:45/),
			type: "EXPENSE",
		});
		const transactionsAfterStatementPayment = (
			(await (await jsonRequest("/transactions/", "GET", undefined, owner.cookie)).json()) as {
				days: Array<{
					transactions: Array<{
						creditCardName: string | null;
						creditCardStatementDate: string | null;
						id: string;
					}>;
				}>;
			}
		).days.flatMap(day => day.transactions);
		expect(
			transactionsAfterStatementPayment.find(
				transaction => transaction.id === statementPayment.transaction.id,
			),
		).toMatchObject({
			creditCardName: cardAccountName,
		});
		const paidStatementDetailResponse = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/statements/${statementToPay.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		const paidStatementDetail = (await paidStatementDetailResponse.json()) as {
			payments: Array<{ amount: number; id: string }>;
		};
		expect(paidStatementDetailResponse.status).toBe(200);
		expect(paidStatementDetail.payments).toEqual([]);
		const paymentCycle = (
			(await (
				await jsonRequest(
					`/credit-cards/${cardAccount.creditCard.id}/statements`,
					"GET",
					undefined,
					owner.cookie,
				)
			).json()) as { items: Array<{ id: string; statementDate: string }> }
		).items.find(item => item.statementDate.startsWith("2026-09"));
		const paymentCycleDetail = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/statements/${paymentCycle!.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(((await paymentCycleDetail.json()) as { payments: Array<{ id: string }> }).payments).toEqual(
			expect.arrayContaining([expect.objectContaining({ id: statementPayment.transaction.id })]),
		);
		const openStatementsResponse = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/statements?isPaid=false`,
			"GET",
			undefined,
			owner.cookie,
		);
		const openStatements = (
			(await openStatementsResponse.json()) as {
				items: Array<{
					balanceAmount: number;
				}>;
			}
		).items;
		expect(openStatementsResponse.status).toBe(200);
		expect(openStatements.some(item => item.balanceAmount === 39.9)).toBeTrue();

		const editedStatementPaymentResponse = await jsonRequest(
			`/transactions/${statementPayment.transaction.id}`,
			"PATCH",
			{
				amount: "40",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2026-08-24",
				originFinancialAccountId: account.id,
				paymentCreditCardId: cardAccount.creditCard.id,
				time: "20:15",
			},
			owner.cookie,
		);
		expect(editedStatementPaymentResponse.status).toBe(200);
		expect(
			((payment: { amount: string; time: string }) => ({
				...payment,
				amount: nativeDecimal(payment.amount),
			}))((await editedStatementPaymentResponse.json()) as { amount: string; time: string }),
		).toMatchObject({
			amount: "40",
			time: expect.stringMatching(/^20:15/),
		});
		const statementAfterPaymentEdit = (await (
			await jsonRequest(
				`/credit-cards/${cardAccount.creditCard.id}/statements/${statementToPay.id}`,
				"GET",
				undefined,
				owner.cookie,
			)
		).json()) as {
			isPaid: boolean;
			paidAmount: number;
			payments: Array<{ amount: number; date: string; id: string; time: string }>;
		};
		expect(statementAfterPaymentEdit).toMatchObject({ isPaid: false, paidAmount: 0, payments: [] });
		const concurrentPayments = await Promise.all(
			[10, 20].map(amount =>
				jsonRequest(
					"/transactions/",
					"POST",
					{
						amount: String(amount),
						bookingCurrency: "BRL",
						currency: "BRL",
						date: "2026-08-25",
						originFinancialAccountId: account.id,
						paymentCreditCardId: cardAccount.creditCard.id,
						type: "EXPENSE",
					},
					owner.cookie,
				),
			),
		);
		expect(concurrentPayments.map(response => response.status)).toEqual([200, 200]);
		const statementAfterConcurrentPayments = (await (
			await jsonRequest(
				`/credit-cards/${cardAccount.creditCard.id}/statements/${statementToPay.id}`,
				"GET",
				undefined,
				owner.cookie,
			)
		).json()) as { paidAmount: number };
		expect(statementAfterConcurrentPayments.paidAmount).toBe(0);

		const lifecycleCases = [
			{
				create: {
					amount: 45,
					dayOfMonth: 5,
					interval: 1,
					movement: "EXPENSE",
					name: "Recorrência",
					originFinancialAccountId: account.id,
					startDate: "2026-08-01",
					unit: "MONTH",
				},
				numericField: "amount",
				path: "/recurring",
				update: { amount: 48, dayOfMonth: 7, endDate: null, tags: [] },
			},
			{
				create: {
					amount: 4200,
					dayOfMonth: 5,
					destinationFinancialAccountId: account.id,
					interval: 1,
					movement: "INCOME",
					name: "Empresa",
					startDate: "2026-08-01",
					unit: "MONTH",
				},
				numericField: "amount",
				path: "/recurring",
				update: { amount: 5100, endDate: null, isActive: false },
			},
			{
				create: {
					amount: 29.9,
					dayOfMonth: 12,
					interval: 1,
					movement: "EXPENSE",
					name: "Serviço",
					originFinancialAccountId: account.id,
					startDate: "2026-08-01",
					unit: "MONTH",
				},
				numericField: "amount",
				path: "/recurring",
				update: { amount: 32.5, endDate: null, isActive: false },
			},
		] as const;

		for (const lifecycle of lifecycleCases) {
			const createdResponse = await jsonRequest(
				`${lifecycle.path}/`,
				"POST",
				lifecycle.create,
				owner.cookie,
			);
			const created = (await createdResponse.json()) as Record<string, unknown> & { id: string };
			expect(createdResponse.status).toBe(200);
			expect(typeof created[lifecycle.numericField]).toBe("number");

			const updateResponse = await jsonRequest(
				`${lifecycle.path}/${created.id}`,
				"PATCH",
				lifecycle.update,
				owner.cookie,
			);
			expect(updateResponse.status).toBe(200);
			const updated = (await updateResponse.json()) as { endDate?: null };
			if ("endDate" in lifecycle.update) expect(updated.endDate).toBeNull();

			const historyResponse = await jsonRequest(
				`${lifecycle.path}/${created.id}/history`,
				"GET",
				undefined,
				owner.cookie,
			);
			expect(historyResponse.status).toBe(200);
			const history = (await historyResponse.json()) as { items: unknown[] };
			expect(history.items.length).toBeGreaterThan(0);
		}

		const dashboard = await jsonRequest("/dashboard/", "GET", undefined, owner.cookie);
		expect(dashboard.status).toBe(200);
		expect(
			(await dashboard.json()) as {
				accounts: Array<{ balance: number; currency: string; id: string }>;
			},
		).toMatchObject({
			accounts: expect.arrayContaining([
				expect.objectContaining({ balance: expect.any(Number), currency: "BRL", id: account.id }),
			]),
		});
		const beforeIncomeDeletion = await jsonRequest(
			`/financial-accounts/${account.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		const beforeIncomeDeletionBalance = (
			(await beforeIncomeDeletion.json()) as { assets: Array<{ assetCode: string; balance: string }> }
		).assets.find(asset => asset.assetCode === "BRL")!.balance;

		const deletion = await jsonRequest(`/transactions/${income.id}`, "DELETE", undefined, owner.cookie);
		expect(deletion.status).toBe(200);
		const reversed = await jsonRequest(
			`/financial-accounts/${account.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(
			nativeHoldings(
				((await reversed.json()) as { assets: Array<{ assetCode: string; balance: string }> }).assets,
			),
		).toEqual([
			{
				assetCode: "BRL",
				balance: nativeDecimal(
					unitsToDecimal(
						decimalToUnits(beforeIncomeDeletionBalance, "BRL") -
							decimalToUnits(income.amount, "BRL"),
						"BRL",
					),
				),
			},
		]);

		const outsiderAccountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "BRL", balance: "0" }],
				name: `Externa ${crypto.randomUUID()}`,
				type: "CHECKING",
				yieldCurrency: "BRL",
			},
			outsider.cookie,
		);
		const outsiderAccount = (await outsiderAccountResponse.json()) as { id: string };
		// The sync transport requires complete account payloads (see SyncAccount in SyncDTO).
		const syncAccount = (overrides: {
			id: string;
			name: string;
			type: "CASH" | "CHECKING" | "SAVINGS";
		}) => ({
			assets: [{ assetCode: "BRL", balance: "0", networkId: null }],
			balance: null,
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
			userId: owner.userId,
			yieldCurrency: "BRL",
			...overrides,
		});
		const conflictSync = await jsonRequest(
			"/sync/",
			"POST",
			{
				financialAccounts: [
					syncAccount({ id: outsiderAccount.id, name: "Tentativa indevida", type: "CHECKING" }),
				],
			},
			owner.cookie,
		);
		const conflictText = await conflictSync.text();
		expect(conflictSync.status, conflictText).toBe(200);
		const conflictResult = JSON.parse(conflictText) as {
			syncResults: { financialAccounts: { errors: string[]; synced: number } };
		};
		expect(conflictResult.syncResults.financialAccounts.synced).toBe(0);
		expect(conflictResult.syncResults.financialAccounts.errors).toHaveLength(1);

		const bulkSync = await jsonRequest(
			"/sync/",
			"POST",
			{
				financialAccounts: [
					syncAccount({
						id: crypto.randomUUID(),
						name: `Offline A ${crypto.randomUUID()}`,
						type: "CASH",
					}),
					syncAccount({
						id: crypto.randomUUID(),
						name: `Offline B ${crypto.randomUUID()}`,
						type: "SAVINGS",
					}),
				],
			},
			owner.cookie,
		);
		const bulkResult = (await bulkSync.json()) as {
			syncResults: { financialAccounts: { errors: string[]; synced: number } };
		};
		expect(bulkSync.status).toBe(200);
		expect(bulkResult.syncResults.financialAccounts.synced).toBe(2);
		expect(bulkResult.syncResults.financialAccounts.errors).toHaveLength(0);

		const sync = await jsonRequest("/sync/", "POST", {}, owner.cookie);
		expect(sync.status).toBe(200);
		const syncBody = (await sync.json()) as { syncResults: Record<string, { synced: number }> };
		expect(Object.values(syncBody.syncResults).every(result => result.synced === 0)).toBe(true);
	});

	test("known crypto holdings bootstrap their catalog and reject unknown assets", async () => {
		const owner = await createSession("native-crypto-catalog", "USD");
		const networkId = crypto.randomUUID();
		await executeStatement(
			db.sql.public.CryptoNetwork.insert([
				{
					id: networkId,
					name: "Ethereum",
					normalizedName: `ethereum-${networkId}`,
					status: "APPROVED",
				},
			]).build(),
		);
		const response = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "ETH", balance: "0.000000000000000001", networkId }],
				countryCode: "US",
				name: "First native crypto holding",
				type: "CRYPTO",
				yieldCurrency: null,
			},
			owner.cookie,
		);
		expect(response.status, await response.clone().text()).toBe(200);
		const cryptoAccount = (await response.json()) as {
			assets: Array<{ assetCode: string; balance: string }>;
			balance: null;
			yieldCurrency: string | null;
		};
		expect({ ...cryptoAccount, assets: nativeHoldings(cryptoAccount.assets) }).toMatchObject({
			assets: [{ assetCode: "ETH", balance: "0.000000000000000001", networkId }],
			balance: null,
			yieldCurrency: "USD",
		});
		const catalog = await queryRows(
			db.sql.public.Asset.select("code", "kind", "decimals", "quoteProvider")
				.where((fields, functions) => functions.eq(fields.code, "ETH"))
				.build(),
		);
		expect(catalog).toEqual([
			expect.objectContaining({
				code: "ETH",
				decimals: 18,
				kind: "CRYPTO",
				quoteProvider: "coinbase:ETH",
			}),
		]);
		const unsupported = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "ZZZZZ", balance: "0", networkId }],
				countryCode: "US",
				name: "Unsupported native holding",
				type: "CRYPTO",
				yieldCurrency: null,
			},
			owner.cookie,
		);
		expect(unsupported.status).toBe(400);
		expect(await unsupported.json()).toEqual({ error: "Ativo inválido" });
		expect(
			await queryRows(
				db.sql.public.Asset.select("code")
					.where((fields, functions) => functions.eq(fields.code, "ZZZZZ"))
					.build(),
			),
		).toEqual([]);
	});

	test("card payments preserve native source and settlement denominations", async () => {
		const owner = await createSession("native-card-payment", "USD");
		const date = "2026-09-02";
		// Both dated sides are stored explicitly; this regression must never fetch external rates.
		await executeStatement(
			db.sql.public.CurrencyRateSnapshot.insert([
				{ baseCurrency: "USD", date, rates: { EUR: 0.8, USD: 1 } },
				{ baseCurrency: "EUR", date, rates: { EUR: 1, USD: 1.25 } },
			]).build(),
		);
		const sourceResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "USD", balance: "0" }],
				countryCode: "US",
				name: "Native payment source",
				type: "CHECKING",
				yieldCurrency: "USD",
			},
			owner.cookie,
		);
		expect(sourceResponse.status, await sourceResponse.clone().text()).toBe(200);
		const source = (await sourceResponse.json()) as { id: string };
		const fundingResponse = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "100",
				bookingCurrency: "USD",
				currency: "USD",
				date,
				destinationFinancialAccountId: source.id,
				type: "INCOME",
			},
			owner.cookie,
		);
		expect(fundingResponse.status, await fundingResponse.clone().text()).toBe(200);
		for (const currency of ["USD", "EUR"]) {
			const cardResponse = await jsonRequest(
				"/financial-accounts/",
				"POST",
				{
					assets: [],
					countryCode: "US",
					creditCard: { creditLimit: 1000, dueDay: 20, statementDay: 10 },
					currency,
					name: `Native ${currency} card`,
					type: "CREDIT_CARD",
					yieldCurrency: currency,
				},
				owner.cookie,
			);
			expect(cardResponse.status, await cardResponse.clone().text()).toBe(200);
			const card = (await cardResponse.json()) as { creditCard: { id: string } };
			const paymentResponse = await jsonRequest(
				`/credit-cards/${card.creditCard.id}/payments`,
				"POST",
				{
					amount: 25,
					currency: "USD",
					date,
					financialAccountId: source.id,
				},
				owner.cookie,
			);
			expect(paymentResponse.status, await paymentResponse.clone().text()).toBe(200);
			const payment = (await paymentResponse.json()) as { transaction: { id: string } };
			const persisted = await queryRows(
				db.sql.public.Transaction.select(
					"amount",
					"bookingCurrency",
					"currency",
					"paymentAmount",
					"paymentCurrency",
				)
					.where((fields, functions) => functions.eq(fields.id, payment.transaction.id))
					.build(),
			);
			expect(
				persisted.map(row => ({
					...row,
					amount: nativeDecimal(row.amount),
					paymentAmount: row.paymentAmount === null ? null : nativeDecimal(row.paymentAmount),
				})),
			).toEqual([
				expect.objectContaining({
					amount: "25",
					bookingCurrency: "USD",
					currency: "USD",
					paymentAmount: currency === "USD" ? "25" : "20",
					paymentCurrency: currency,
				}),
			]);
		}
		const balanceResponse = await jsonRequest(
			`/financial-accounts/${source.id}`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(balanceResponse.status).toBe(200);
		const balance = (await balanceResponse.json()) as {
			assets: Array<{ assetCode: string; balance: string }>;
			balance: null;
		};
		expect({ ...balance, assets: nativeHoldings(balance.assets) }).toMatchObject({
			assets: [{ assetCode: "USD", balance: "50" }],
			balance: null,
		});
	});

	test("shared debt ledger keeps one bilateral balance and sanitizes remote history", async () => {
		const owner = await createSession("debt-owner");
		const peer = await createSession("debt_peer");
		const declinedPeer = await createSession("debt-declined");
		const date = "2026-09-01";
		const createPerson = await jsonRequest(
			"/debts/people",
			"POST",
			{ name: "Pessoa compartilhada" },
			owner.cookie,
		);
		expect(createPerson.status).toBe(200);
		const ownerPerson = (await createPerson.json()) as { id: string };

		for (const amount of [100, 50]) {
			const origin = await jsonRequest(
				"/debts/events",
				"POST",
				{ amount, date, description: `Origem ${amount}`, isOwedToMe: true, personId: ownerPerson.id },
				owner.cookie,
			);
			expect(origin.status).toBe(200);
		}

		const wildcardEmail = peer.email.replace(/-[0-9a-f]/, "-_");
		const wildcardLookup = await jsonRequest(
			`/debts/people/${ownerPerson.id}/invite`,
			"POST",
			{ email: wildcardEmail },
			owner.cookie,
		);
		expect(wildcardLookup.status).toBe(404);

		const invitationResponse = await jsonRequest(
			`/debts/people/${ownerPerson.id}/invite`,
			"POST",
			{ email: peer.email },
			owner.cookie,
		);
		expect(invitationResponse.status).toBe(200);
		const invitation = (await invitationResponse.json()) as { id: string };
		const invitationsResponse = await jsonRequest("/debts/invitations", "GET", undefined, peer.cookie);
		const invitations = (await invitationsResponse.json()) as Record<string, unknown>[];
		expect(invitationsResponse.status).toBe(200);
		expect(invitations[0]).toMatchObject({ direction: "RECEIVED", status: "PENDING" });
		expect(invitations[0]).not.toHaveProperty("balance");
		const invitationPreview = await jsonRequest(
			`/debts/invitations/${invitation.id}/preview?limit=1`,
			"GET",
			undefined,
			peer.cookie,
		);
		expect(invitationPreview.status).toBe(200);
		const invitationPage = (await invitationPreview.json()) as {
			balance: number;
			balances: Array<{ amount: number; currency: string }>;
			eventCount: number;
			items: Array<{ id: string }>;
			hasMore: boolean;
			nextCursor: string;
		};
		expect(invitationPage).toMatchObject({
			balance: 0,
			balances: [{ amount: -150, currency: "USD" }],
			eventCount: 2,
			hasMore: true,
		});
		expect(invitationPage.items).toHaveLength(1);
		const invitationNext = await jsonRequest(
			`/debts/invitations/${invitation.id}/preview?limit=1&cursor=${encodeURIComponent(invitationPage.nextCursor)}`,
			"GET",
			undefined,
			peer.cookie,
		);
		expect(invitationNext.status).toBe(200);
		const invitationNextPage = (await invitationNext.json()) as {
			items: Array<{ id: string }>;
			hasMore: boolean;
		};
		expect(invitationNextPage.hasMore).toBe(false);
		expect(invitationNextPage.items[0]!.id).not.toBe(invitationPage.items[0]!.id);
		const forbiddenPreview = await jsonRequest(
			`/debts/invitations/${invitation.id}/preview`,
			"GET",
			undefined,
			owner.cookie,
		);
		expect(forbiddenPreview.status).toBe(404);
		expect(invitations[0]).not.toHaveProperty("requesterEmail");

		const cachedPreview = await jsonRequest(
			`/debts/invitations/${invitation.id}/preview?limit=1`,
			"GET",
			undefined,
			peer.cookie,
		);
		expect(cachedPreview.status).toBe(200);
		if (process.env.REDIS_URL) expect(cachedPreview.headers.get("x-cache")).toBe("HIT");

		const previewAccountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "USD", balance: "0" }],
				name: "Conta do preview pendente",
				type: "CHECKING",
				yieldCurrency: "USD",
			},
			owner.cookie,
		);
		expect(previewAccountResponse.status).toBe(200);
		const previewAccount = (await previewAccountResponse.json()) as { id: string };
		const previewTransactionResponse = await jsonRequest(
			"/transactions",
			"POST",
			{
				amount: "20",
				bookingCurrency: "USD",
				currency: "USD",
				date,
				debtSplit: {
					mode: "SHARES",
					ownerShares: null,
					participants: [{ debtPersonId: ownerPerson.id, shares: 1 }],
				},
				description: "Despesa antes do aceite",
				originFinancialAccountId: previewAccount.id,
				type: "EXPENSE",
			},
			owner.cookie,
		);
		expect(previewTransactionResponse.status).toBe(200);
		const previewTransaction = (await previewTransactionResponse.json()) as { id: string };
		const refreshedPreview = await jsonRequest(
			`/debts/invitations/${invitation.id}/preview?limit=1`,
			"GET",
			undefined,
			peer.cookie,
		);
		expect(refreshedPreview.status).toBe(200);
		expect(await refreshedPreview.json()).toMatchObject({
			balance: 0,
			balances: [{ amount: -170, currency: "USD" }],
			eventCount: 3,
		});
		expect(
			(await jsonRequest(`/transactions/${previewTransaction.id}`, "DELETE", undefined, owner.cookie))
				.status,
		).toBe(200);
		const restoredPreview = await jsonRequest(
			`/debts/invitations/${invitation.id}/preview?limit=1`,
			"GET",
			undefined,
			peer.cookie,
		);
		expect(restoredPreview.status).toBe(200);
		expect(await restoredPreview.json()).toMatchObject({
			balance: 0,
			balances: [{ amount: -150, currency: "USD" }],
			eventCount: 2,
		});

		const privateLedger = await jsonRequest("/debts", "GET", undefined, peer.cookie);
		expect((await privateLedger.json()) as { people: unknown[] }).toMatchObject({ people: [] });
		const accept = await jsonRequest(
			`/debts/invitations/${invitation.id}/accept`,
			"POST",
			{},
			peer.cookie,
		);
		expect(accept.status).toBe(200);

		interface Ledger {
			people: Array<{
				balance: number;
				balances: Array<{ amount: number; currency: string }>;
				events: Array<Record<string, unknown> & { amount: number; effect: number; id: string }>;
				id: string;
			}>;
		}
		const ownerLedgerResponse = await jsonRequest("/debts", "GET", undefined, owner.cookie);
		const ownerLedger = await loadLedger(ownerLedgerResponse, owner.cookie);
		const peerLedgerResponse = await jsonRequest("/debts", "GET", undefined, peer.cookie);
		const peerLedger = await loadLedger(peerLedgerResponse, peer.cookie);
		expect(ownerLedger.people[0]?.balances.find(balance => balance.currency === "USD")?.amount).toBe(150);
		expect(peerLedger.people[0]?.balances.find(balance => balance.currency === "USD")?.amount).toBe(-150);
		expect(peerLedger.people[0]?.events).toHaveLength(2);

		const peerAccountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "USD", balance: "0" }],
				name: `Conta dívida ${crypto.randomUUID()}`,
				type: "CHECKING",
				yieldCurrency: "USD",
			},
			peer.cookie,
		);
		const peerAccount = (await peerAccountResponse.json()) as { id: string };
		const paymentResponse = await jsonRequest(
			"/transactions",
			"POST",
			{
				amount: "50",
				bookingCurrency: "USD",
				currency: "USD",
				date,
				debtSplit: {
					mode: "SHARES",
					ownerShares: null,
					participants: [{ debtPersonId: peerLedger.people[0]!.id, shares: 1 }],
				},
				description: "Pagamento privado",
				originFinancialAccountId: peerAccount.id,
				storeName: "Metadado privado",
				type: "EXPENSE",
			},
			peer.cookie,
		);
		expect(paymentResponse.status).toBe(200);
		const payment = (await paymentResponse.json()) as { id: string };

		const ledgerAfterPayment = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, owner.cookie),
			owner.cookie,
		);
		expect(
			ledgerAfterPayment.people[0]?.balances.find(balance => balance.currency === "USD")?.amount,
		).toBe(100);
		const sharedPayment = ledgerAfterPayment.people[0]?.events.find(
			event => event.amount === 50 && event.effect === -50,
		);
		expect(sharedPayment).not.toHaveProperty("storeName");
		expect(sharedPayment).not.toHaveProperty("originFinancialAccountId");

		const ownerAccountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "USD", balance: "0" }],
				name: `Conta pareada ${crypto.randomUUID()}`,
				type: "CHECKING",
				yieldCurrency: "USD",
			},
			owner.cookie,
		);
		const ownerAccount = (await ownerAccountResponse.json()) as { id: string };
		const pairResponse = await jsonRequest(
			"/transactions",
			"POST",
			{
				amount: "50",
				bookingCurrency: "USD",
				currency: "USD",
				date,
				destinationFinancialAccountId: ownerAccount.id,
				matchDebtEventId: sharedPayment!.id,
				type: "INCOME",
			},
			owner.cookie,
		);
		expect(pairResponse.status).toBe(200);
		const ledgerAfterPair = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, owner.cookie),
			owner.cookie,
		);
		expect(ledgerAfterPair.people[0]?.balances.find(balance => balance.currency === "USD")?.amount).toBe(
			100,
		);
		expect(ledgerAfterPair.people[0]?.events).toHaveLength(3);

		const overpayment = await jsonRequest(
			"/transactions",
			"POST",
			{
				amount: "150",
				bookingCurrency: "USD",
				currency: "USD",
				date,
				debtSplit: {
					mode: "SHARES",
					ownerShares: null,
					participants: [{ debtPersonId: peerLedger.people[0]!.id, shares: 1 }],
				},
				originFinancialAccountId: peerAccount.id,
				type: "EXPENSE",
			},
			peer.cookie,
		);
		expect(overpayment.status).toBe(200);
		const crossedOwnerLedger = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, owner.cookie),
			owner.cookie,
		);
		const crossedPeerLedger = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, peer.cookie),
			peer.cookie,
		);
		expect(
			crossedOwnerLedger.people[0]?.balances.find(balance => balance.currency === "USD")?.amount,
		).toBe(-50);
		expect(
			crossedPeerLedger.people[0]?.balances.find(balance => balance.currency === "USD")?.amount,
		).toBe(50);

		const cardAccountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [],
				countryCode: "US",
				creditCard: { creditLimit: 1000, dueDay: 20, statementDay: 10 },
				currency: "USD",
				name: `Cartão dívida ${crypto.randomUUID()}`,
				type: "CREDIT_CARD",
				yieldCurrency: "USD",
			},
			owner.cookie,
		);
		const cardAccount = (await cardAccountResponse.json()) as { creditCard: { id: string } };
		const purchaseResponse = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/purchases`,
			"POST",
			{
				debtSplit: {
					mode: "SHARES",
					ownerShares: null,
					participants: [{ debtPersonId: ownerPerson.id, shares: 1 }],
				},
				installments: 3,
				purchaseDate: date,
				storeName: "Mercado da esquina",
				totalAmount: 90,
			},
			owner.cookie,
		);
		expect(purchaseResponse.status).toBe(200);
		const purchases = (await purchaseResponse.json()) as Array<{
			currentInstallment: number;
			id: string;
		}>;
		expect(purchases.map(purchase => purchase.currentInstallment).toSorted()).toEqual([1, 2, 3]);
		const afterInstallments = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, owner.cookie),
			owner.cookie,
		);
		expect(
			afterInstallments.people[0]?.balances.find(balance => balance.currency === "USD")?.amount,
		).toBe(40);
		expect(
			afterInstallments.people[0]?.events.filter(event => event.amount === 90 && event.effect === 90),
		).toEqual([expect.objectContaining({ description: "Mercado da esquina" })]);
		await executeStatement(
			db.sql.public.DebtEvent.update({ description: "Compra", updatedAt: new Date() })
				.where((fields, functions) =>
					functions.and(
						functions.eq(fields.debtPersonId, ownerPerson.id),
						functions.eq(fields.kind, "PURCHASE"),
					),
				)
				.build(),
		);
		const ledgerWithLegacyPurchaseEvent = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, owner.cookie),
			owner.cookie,
		);
		expect(
			ledgerWithLegacyPurchaseEvent.people[0]?.events.filter(
				event => event.amount === 90 && event.effect === 90,
			),
		).toEqual([expect.objectContaining({ description: "Mercado da esquina" })]);
		const rootPurchase = purchases.find(purchase => purchase.currentInstallment === 1)!;
		const refundResponse = await jsonRequest(
			`/credit-cards/${cardAccount.creditCard.id}/purchases/${rootPurchase.id}/refunds`,
			"POST",
			{ policy: "KEEP_INSTALLMENTS", purchaseDate: "2026-09-20" },
			owner.cookie,
		);
		expect(refundResponse.status).toBe(200);
		const refund = (await refundResponse.json()) as {
			id: string;
			isRefund: boolean;
			statementId: string;
		};
		expect(refund.isRefund).toBe(true);
		expect((await jsonRequest("/transactions/", "GET", undefined, owner.cookie)).status).toBe(200);
		const emptySyncResponse = await jsonRequest("/sync/", "POST", {}, owner.cookie);
		expect(emptySyncResponse.status, await emptySyncResponse.clone().text()).toBe(200);
		expect(
			(
				await jsonRequest(
					`/credit-cards/${cardAccount.creditCard.id}/statements/${refund.statementId}`,
					"GET",
					undefined,
					owner.cookie,
				)
			).status,
		).toBe(200);
		expect(
			(
				await jsonRequest(
					`/credit-cards/${cardAccount.creditCard.id}/purchases/${refund.id}/refunds`,
					"POST",
					{ policy: "KEEP_INSTALLMENTS", purchaseDate: "2026-09-20" },
					owner.cookie,
				)
			).status,
		).toBe(400);
		expect(
			(
				await loadLedger(await jsonRequest("/debts", "GET", undefined, owner.cookie), owner.cookie)
			).people[0]?.balances.find(balance => balance.currency === "USD")?.amount,
		).toBe(-50);
		expect(
			(
				await jsonRequest(
					`/credit-cards/${cardAccount.creditCard.id}/purchases/${refund.id}`,
					"DELETE",
					undefined,
					owner.cookie,
				)
			).status,
		).toBe(200);
		expect(
			await queryRows(
				db.sql.public.DebtPurchaseLink.select("id")
					.where((fields, functions) => functions.eq(fields.creditPurchaseId, refund.id))
					.build(),
			),
		).toEqual([]);
		expect(
			await queryRows(
				db.sql.public.DebtSplit.select("id")
					.where((fields, functions) => functions.eq(fields.creditPurchaseId, refund.id))
					.build(),
			),
		).toEqual([]);
		expect(
			(
				await loadLedger(await jsonRequest("/debts", "GET", undefined, owner.cookie), owner.cookie)
			).people[0]?.balances.find(balance => balance.currency === "USD")?.amount,
		).toBe(40);
		expect(
			(
				await jsonRequest(
					`/credit-cards/${cardAccount.creditCard.id}/purchases/${rootPurchase.id}`,
					"DELETE",
					undefined,
					owner.cookie,
				)
			).status,
		).toBe(200);
		expect(
			(
				await loadLedger(await jsonRequest("/debts", "GET", undefined, owner.cookie), owner.cookie)
			).people[0]?.balances.find(balance => balance.currency === "USD")?.amount,
		).toBe(-50);

		const declinedPersonResponse = await jsonRequest(
			"/debts/people",
			"POST",
			{ name: "Convite recusado" },
			owner.cookie,
		);
		const declinedPerson = (await declinedPersonResponse.json()) as { id: string };
		const declinedInvitationResponse = await jsonRequest(
			`/debts/people/${declinedPerson.id}/invite`,
			"POST",
			{ email: declinedPeer.email },
			owner.cookie,
		);
		const declinedInvitation = (await declinedInvitationResponse.json()) as { id: string };
		expect(
			(
				await jsonRequest(
					`/debts/invitations/${declinedInvitation.id}/decline`,
					"POST",
					undefined,
					declinedPeer.cookie,
				)
			).status,
		).toBe(200);
		expect(
			(
				await loadLedger(
					await jsonRequest("/debts", "GET", undefined, declinedPeer.cookie),
					declinedPeer.cookie,
				)
			).people,
		).toHaveLength(0);

		expect(
			(await jsonRequest(`/transactions/${payment.id}`, "DELETE", undefined, peer.cookie)).status,
		).toBe(200);
		const afterCreatorDeletion = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, owner.cookie),
			owner.cookie,
		);
		// A deleted refund keeps its neutralized debt event as shared history.
		expect(afterCreatorDeletion.people.find(person => person.id === ownerPerson.id)?.events).toHaveLength(
			4,
		);
		expect(
			(await jsonRequest(`/debts/people/${ownerPerson.id}`, "DELETE", undefined, owner.cookie)).status,
		).toBe(200);
		const peerAfterOwnerHide = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, peer.cookie),
			peer.cookie,
		);
		expect(peerAfterOwnerHide.people[0]?.events.length).toBe(4);
	});
	test("manual debt sync is idempotent, rejects unproved compensation and preserves tombstones", async () => {
		const owner = await createSession("manual-debt-sync");
		const outsider = await createSession("manual-debt-outsider");
		const personResponse = await jsonRequest(
			"/debts/people",
			"POST",
			{ name: "Pessoa offline" },
			owner.cookie,
		);
		expect(personResponse.status).toBe(200);
		const person = (await personResponse.json()) as { id: string };
		const event = {
			amount: 25,
			createdAt: new Date().toISOString(),
			date: "2026-10-01",
			debtPersonId: person.id,
			effect: -25,
			id: crypto.randomUUID(),
			kind: "ORIGIN",
			updatedAt: new Date().toISOString(),
		};
		for (let attempt = 0; attempt < 2; attempt++) {
			const response = await jsonRequest("/sync", "POST", { debtEvents: [event] }, owner.cookie);
			expect(response.status).toBe(200);
			expect(
				((await response.json()) as { syncResults: { debtEvents: { errors: string[] } } }).syncResults
					.debtEvents.errors,
			).toEqual([]);
		}
		const denied = await jsonRequest("/sync", "POST", { debtEvents: [event] }, outsider.cookie);
		expect(denied.status).toBe(200);
		expect(
			((await denied.json()) as { syncResults: { debtEvents: { errors: string[] } } }).syncResults
				.debtEvents.errors.length,
		).toBe(1);
		const unproved = await jsonRequest(
			"/sync",
			"POST",
			{ debtEvents: [{ ...event, effect: 25, id: crypto.randomUUID(), kind: "MIGRATED_SETTLEMENT" }] },
			owner.cookie,
		);
		expect(unproved.status).toBe(200);
		expect(
			((await unproved.json()) as { syncResults: { debtEvents: { errors: string[] } } }).syncResults
				.debtEvents.errors.length,
		).toBe(1);
		const deletion = await jsonRequest(`/debts/events/${event.id}`, "DELETE", undefined, owner.cookie);
		expect(deletion.status).toBe(200);
		const retry = await jsonRequest("/sync", "POST", { debtEvents: [event] }, owner.cookie);
		expect(retry.status).toBe(200);
		expect(
			(
				(await retry.json()) as {
					serverData: { debtEvents: Array<{ id: string; deletedAt: string | null }> };
				}
			).serverData.debtEvents.find(row => row.id === event.id)!.deletedAt,
		).toBeTruthy();
		const ledger = await loadLedger(
			await jsonRequest("/debts", "GET", undefined, owner.cookie),
			owner.cookie,
		);
		expect(ledger.people[0]!.balance).toBe(0);
		expect(ledger.people[0]!.events).toHaveLength(0);
		expect((await jsonRequest("/sync", "POST", { debts: [] }, owner.cookie)).status).toBe(422);
	});
	test("current refund review preserves originals, ownership and one financial approval", async () => {
		const owner = await createSession("refund-owner");
		const outsider = await createSession("refund-outsider");
		const accountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [],
				creditCard: { creditLimit: 1000, dueDay: 20, statementDay: 10 },
				name: "Review card",
				type: "CREDIT_CARD",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		expect(accountResponse.status).toBe(200);
		const account = (await accountResponse.json()) as { creditCard: { id: string } };
		const cardId = account.creditCard.id;
		const id = crypto.randomUUID();
		const original = {
			description: "Original refund",
			externalId: "review-refund",
			purchaseDate: "2026-09-01",
			time: "12:00",
			totalAmount: -5,
		};
		await executeStatement(
			db.sql.public.CreditEntryReference.insert([{ id, requiresRefundReview: true }]).build(),
		);
		await executeStatement(
			db.sql.public.CreditRefundReview.insert([
				{ creditCardId: cardId, id, original, userId: owner.userId },
			]).build(),
		);
		const path = `/credit-cards/${cardId}/refund-reviews`;
		expect(await (await jsonRequest(path, "GET", undefined, owner.cookie)).json()).toEqual([
			{ id, original },
		]);
		expect(await (await jsonRequest(path, "GET", undefined, outsider.cookie)).json()).toEqual([]);
		const body = {
			purchase: {
				description: "Recovered purchase",
				installments: 1,
				purchaseDate: "2026-08-01",
				tags: [],
				totalAmount: 10,
			},
		};
		expect((await jsonRequest(`${path}/${id}/approve`, "POST", body, outsider.cookie)).status).toBe(404);
		const approved = await jsonRequest(`${path}/${id}/approve`, "POST", body, owner.cookie);
		expect(approved.status).toBe(200);
		expect((await jsonRequest(`${path}/${id}/approve`, "POST", body, owner.cookie)).status).toBe(404);
		expect(await (await jsonRequest(path, "GET", undefined, owner.cookie)).json()).toEqual([]);
		const refunds = await queryRows(
			db.sql.public.CreditRefundRecord.select("id", "amount")
				.where((fields, functions) => functions.eq(fields.id, id))
				.build(),
		);
		expect(refunds).toHaveLength(1);
		expect(refunds[0]?.amount).toBe(5);
		expect(
			(
				await jsonRequest(
					"/transactions/",
					"POST",
					{
						amount: "10",
						bookingCurrency: "BRL",
						categoryId: "old",
						currency: "BRL",
						date: "2026-10-01",
						type: "EXPENSE",
					},
					owner.cookie,
				)
			).status,
		).toBe(422);
		expect(
			(
				await jsonRequest(
					"/financial-accounts/",
					"POST",
					{
						assets: [{ assetCode: "BRL", balance: "0" }],
						name: "Old",
						type: "CASH",
						yieldCurrency: "BRL",
						yieldRate: 2,
					},
					owner.cookie,
				)
			).status,
		).toBe(422);
		expect(
			(await jsonRequest("/sync/", "POST", { transactions: [{ categoryId: "old" }] }, owner.cookie))
				.status,
		).toBe(422);
	});

	test("guest sync keeps a payment covering several periods idempotent", async () => {
		const owner = await createSession("cover-owner", "BRL");
		const guest = await createSession("cover-guest", "BRL");
		const accountResponse = await jsonRequest(
			"/financial-accounts/",
			"POST",
			{
				assets: [{ assetCode: "BRL", balance: "0" }],
				name: `Cover ${crypto.randomUUID()}`,
				type: "CASH",
				yieldCurrency: "BRL",
			},
			owner.cookie,
		);
		const account = (await accountResponse.json()) as { id: string };
		const recurrenceResponse = await jsonRequest(
			"/recurring/",
			"POST",
			{
				amount: 80,
				dayOfMonth: 10,
				interval: 1,
				movement: "EXPENSE",
				name: "Cobertura anual",
				originFinancialAccountId: account.id,
				startDate: "2027-01-01",
				unit: "MONTH",
			},
			owner.cookie,
		);
		const recurrence = (await recurrenceResponse.json()) as { id: string };
		const paymentResponse = await jsonRequest(
			"/transactions/",
			"POST",
			{
				amount: "960",
				bookingCurrency: "BRL",
				currency: "BRL",
				date: "2027-01-10",
				originFinancialAccountId: account.id,
				type: "EXPENSE",
			},
			owner.cookie,
		);
		const payment = (await paymentResponse.json()) as { id: string };
		const associated = await jsonRequest(
			`/recurring/${recurrence.id}/associate`,
			"POST",
			{ coverUnit: "YEAR", date: "2027-01-10", kind: "TRANSACTION", recordId: payment.id },
			owner.cookie,
		);
		expect(associated.status, await associated.clone().text()).toBe(200);

		const exported = (await (await jsonRequest("/sync/", "POST", {}, owner.cookie)).json()) as {
			serverData: {
				financialAccounts: Record<string, unknown>[];
				recurrenceOccurrences: Record<string, unknown>[];
				recurrences: Record<string, unknown>[];
				transactions: Record<string, unknown>[];
			};
		};
		const occurrences = exported.serverData.recurrenceOccurrences.filter(
			row => row.recurrenceId === recurrence.id,
		);
		expect(occurrences.length).toBeGreaterThan(1);
		const suffix = crypto.randomUUID().slice(0, 8);
		const ids = (id: unknown) => `${String(id).slice(0, 27)}-${suffix}`;
		const payload = {
			financialAccounts: exported.serverData.financialAccounts
				.filter(row => row.id === account.id)
				.map(row => ({ ...row, id: ids(row.id), userId: guest.userId })),
			recurrenceOccurrences: occurrences.map(row => ({
				...row,
				id: ids(row.id),
				recurrenceId: ids(row.recurrenceId),
				transactionId: ids(row.transactionId),
			})),
			recurrences: exported.serverData.recurrences
				.filter(row => row.id === recurrence.id)
				.map(row => ({
					...row,
					id: ids(row.id),
					originFinancialAccountId: ids(row.originFinancialAccountId),
					userId: guest.userId,
				})),
			transactions: exported.serverData.transactions
				.filter(row => row.id === payment.id)
				.map(row => ({
					...row,
					id: ids(row.id),
					originFinancialAccountId: ids(row.originFinancialAccountId),
					recurrenceId: ids(row.recurrenceId),
					userId: guest.userId,
				})),
		};
		for (let attempt = 0; attempt < 2; attempt++) {
			const response = await jsonRequest("/sync/", "POST", payload, guest.cookie);
			expect(response.status, await response.clone().text()).toBe(200);
			const result = (await response.json()) as {
				syncResults: Record<string, { errors: string[] }>;
			};
			expect(Object.values(result.syncResults).flatMap(group => group.errors)).toEqual([]);
		}
		const guestRecurrenceId = ids(recurrence.id);
		const synced = await queryRows(
			db.sql.public.RecurrenceOccurrence.select("date", "transactionId")
				.where((fields, functions) => functions.eq(fields.recurrenceId, guestRecurrenceId))
				.build(),
		);
		expect(synced).toHaveLength(occurrences.length);
		expect(new Set(synced.map(row => row.transactionId))).toEqual(new Set([ids(payment.id)]));
		expect(
			await queryRows(
				db.sql.public.Transaction.select("id")
					.where((fields, functions) => functions.eq(fields.recurrenceId, guestRecurrenceId))
					.build(),
			),
		).toHaveLength(1);
	});
});
