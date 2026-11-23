import { describe, expect, test } from "bun:test";
import type { FinancialAccount, FinancialAccountYield } from "./api";
import {
	calculateFinancialAccountBalances,
	calculateFinancialAccountYieldEntries,
	compareFinancialAccountsByDisplayName,
	compareFinancialAccountsByOptionLabel,
	compareFinancialAccountsByTitle,
	getEffectiveYieldRate,
	getFinancialAccountDisplayName,
	getFinancialAccountOptionLabel,
	getFinancialAccountSummaryName,
	getFinancialAccountTitle,
	getTransactionAccountTypeLabel,
	getTransactionSourceAccounts,
} from "./financial-account";

const baseAccount: FinancialAccount = {
	assets: [{ assetCode: "BRL", balance: "0" }],
	createdAt: "2026-01-01",
	id: "account",
	name: null,
	type: "CASH",
	updatedAt: "2026-01-01",
	userId: "guest",
	yieldCurrency: "BRL",
};

describe("getEffectiveYieldRate", () => {
	test("adds referenced and fixed portions", () => {
		expect(
			getEffectiveYieldRate({
				yieldFixedRate: 0.5,
				yieldReferencePercentage: 105,
				yieldReferenceRate: 10,
			}),
		).toBe(11);
	});
});

describe("getFinancialAccountDisplayName", () => {
	test("uses the account title when present", () => {
		expect(
			getFinancialAccountDisplayName({
				institution: { id: "institution-id", name: "Banco Exemplo" },
				name: "Conta principal",
				type: "CHECKING",
			}),
		).toBe("Conta principal");
	});

	test("uses the institution name when the account has no title", () => {
		expect(
			getFinancialAccountDisplayName({
				institution: { id: "institution-id", name: "Banco Exemplo" },
				name: null,
				type: "CHECKING",
			}),
		).toBe("Banco Exemplo");
	});

	test("uses the institution name when the account title is blank", () => {
		expect(
			getFinancialAccountDisplayName({
				institution: { id: "institution-id", name: "Banco Exemplo" },
				name: "   ",
				type: "CREDIT_CARD",
			}),
		).toBe("Banco Exemplo");
	});

	test("uses the account type when title and institution are absent", () => {
		expect(getFinancialAccountDisplayName({ institution: null, name: null, type: "CHECKING" })).toBe(
			"Conta corrente",
		);
	});
});

describe("getFinancialAccountOptionLabel", () => {
	test("prefixes the account type to distinguish accounts in selectors", () => {
		expect(
			getFinancialAccountOptionLabel({
				institution: { id: "mercado-pago-id", name: "Mercado Pago" },
				name: null,
				type: "SAVINGS",
			}),
		).toBe("Poupança Mercado Pago");
		expect(
			getFinancialAccountOptionLabel({
				institution: { id: "mercado-pago-id", name: "Mercado Pago" },
				name: null,
				type: "CHECKING",
			}),
		).toBe("Conta Mercado Pago");
	});

	test("does not repeat the type when it is the only available account name", () => {
		expect(getFinancialAccountOptionLabel({ institution: null, name: null, type: "SAVINGS" })).toBe(
			"Poupança",
		);
	});
});

describe("getTransactionSourceAccounts", () => {
	test("includes cashback and points but excludes credit-card accounts", () => {
		const accounts = [
			{ id: "cashback", rewardsAccount: { kind: "CASHBACK" }, type: "REWARDS" },
			{ id: "points", rewardsAccount: { kind: "POINTS" }, type: "REWARDS" },
			{ id: "card", type: "CREDIT_CARD" },
			{ id: "checking", type: "CHECKING" },
		] as FinancialAccount[];

		expect(getTransactionSourceAccounts(accounts).map(account => account.id)).toEqual([
			"cashback",
			"points",
			"checking",
		]);
	});
});

describe("getTransactionAccountTypeLabel", () => {
	test("identifies monetary rewards as cashback", () => {
		expect(getTransactionAccountTypeLabel("REWARDS", "CASHBACK")).toBe("Cashback");
		expect(getTransactionAccountTypeLabel("REWARDS", "POINTS")).toBe("Pontos / cashback");
	});
});

describe("getFinancialAccountSummaryName", () => {
	test("keeps the savings prefix with custom names and avoids repeating the fallback label", () => {
		expect(
			getFinancialAccountSummaryName({ institution: null, name: "Psicóloga", type: "SAVINGS" }),
		).toBe("Poupança Psicóloga");
		expect(getFinancialAccountSummaryName({ institution: null, name: "Poupança", type: "SAVINGS" })).toBe(
			"Poupança",
		);
	});

	test("names dashboard cashback accounts with and without an institution", () => {
		expect(
			getFinancialAccountSummaryName({ institution: { name: "Nubank" }, name: null, type: "CASHBACK" }),
		).toBe("Cashback Nubank");
		expect(getFinancialAccountSummaryName({ institution: null, name: null, type: "CASHBACK" })).toBe(
			"Cashback",
		);
		expect(
			getFinancialAccountSummaryName({
				institution: { name: "Nubank" },
				name: "Minhas recompensas",
				type: "CASHBACK",
			}),
		).toBe("Minhas recompensas");
	});

	test("uses the account title or prefixes its type to the institution", () => {
		expect(
			getFinancialAccountSummaryName({
				institution: { name: "Banco Exemplo" },
				name: "Conta do dia a dia",
				type: "CHECKING",
			}),
		).toBe("Conta do dia a dia");
		expect(
			getFinancialAccountSummaryName({
				institution: { name: "Banco Exemplo" },
				name: null,
				type: "SAVINGS",
			}),
		).toBe("Poupança Banco Exemplo");
	});
});

describe("compareFinancialAccountsByDisplayName", () => {
	test("sorts accounts alphabetically by their final display names", () => {
		const accounts = [
			{ institution: { id: "zeta-id", name: "Zeta" }, name: null, type: "CHECKING" as const },
			{ institution: null, name: "Banco Central", type: "CHECKING" as const },
			{ institution: { id: "agil-id", name: "Ágil" }, name: null, type: "CHECKING" as const },
		];

		expect(
			accounts.toSorted(compareFinancialAccountsByDisplayName).map(getFinancialAccountDisplayName),
		).toEqual(["Ágil", "Banco Central", "Zeta"]);
	});
});

describe("compareFinancialAccountsByTitle", () => {
	test("sorts by the title shown on account cards", () => {
		const accounts = [
			{ institution: { id: "bank-id", name: "Banco Exemplo" }, name: null, type: "CHECKING" as const },
			{
				institution: { id: "bank-id", name: "Banco Exemplo" },
				name: null,
				type: "CREDIT_CARD" as const,
			},
			{
				institution: { id: "bank-id", name: "Banco Exemplo" },
				name: "Aplicações",
				type: "INVESTMENT" as const,
			},
		];

		expect(accounts.toSorted(compareFinancialAccountsByTitle).map(getFinancialAccountTitle)).toEqual([
			"Aplicações",
			"Cartão de crédito",
			"Conta corrente",
		]);
	});
});

describe("compareFinancialAccountsByOptionLabel", () => {
	test("sorts accounts alphabetically by their selector labels", () => {
		const accounts = [
			{ institution: { id: "mercado-id", name: "Mercado Pago" }, name: null, type: "SAVINGS" as const },
			{ institution: { id: "nubank-id", name: "Nubank" }, name: null, type: "CHECKING" as const },
			{ institution: { id: "inter-id", name: "Inter" }, name: null, type: "CHECKING" as const },
		];

		expect(
			accounts.toSorted(compareFinancialAccountsByOptionLabel).map(getFinancialAccountOptionLabel),
		).toEqual(["Conta Inter", "Conta Nubank", "Poupança Mercado Pago"]);
	});
});

describe("calculateFinancialAccountBalances", () => {
	test("compounds account yield on weekdays and excludes user holidays", () => {
		const account = {
			assets: [{ assetCode: "BRL", balance: "0" }],
			createdAt: "2026-01-05T12:00:00",
			id: "checking",
			type: "INVESTMENT" as const,
			yieldCurrency: "BRL",
			yieldFixedRate: 10,
			yieldPeriod: "MONTHLY" as const,
		};
		const today = new Date("2026-01-06T12:00:00");
		const transactions = [{ amount: 100, date: "2026-01-04", destinationFinancialAccountId: "checking" }];
		const dailyRate = 1.1 ** (1 / 21) - 1;

		expect(
			Number(
				calculateFinancialAccountBalances([account] as never, transactions, [], [], today)[0]
					?.assets[0]?.balance,
			),
		).toBeCloseTo(100 * (1 + dailyRate) ** 2, 4);
		expect(
			Number(
				calculateFinancialAccountBalances(
					[account] as never,
					transactions,
					[],
					["2026-01-06"],
					today,
				)[0]?.assets[0]?.balance,
			),
		).toBeCloseTo(100 * (1 + dailyRate), 4);
	});

	test("on-redemption tax keeps the balance gross and exposes the net balance", () => {
		const base = {
			assets: [{ assetCode: "BRL", balance: "0" }],
			createdAt: "2026-01-05T12:00:00",
			id: "checking",
			type: "INVESTMENT" as const,
			yieldCurrency: "BRL",
			yieldFixedRate: 10,
			yieldPeriod: "MONTHLY" as const,
			yieldTaxRate: 20,
		};
		const today = new Date("2026-01-06T12:00:00");
		const transactions = [{ amount: 100, date: "2026-01-04", destinationFinancialAccountId: "checking" }];
		const dailyRate = 1.1 ** (1 / 21) - 1;
		const [daily] = calculateFinancialAccountBalances([base] as never, transactions, [], [], today);
		const [deferred] = calculateFinancialAccountBalances(
			[{ ...base, yieldTaxMode: "ON_REDEMPTION" }] as never,
			transactions,
			[],
			[],
			today,
		);
		const gross = 100 * (1 + dailyRate) ** 2;
		expect(daily?.netBalance).toBeNull();
		expect(Number(deferred?.assets[0]?.balance)).toBeCloseTo(gross, 4);
		expect(deferred?.netBalance).toBeCloseTo(gross - (gross - 100) * 0.2, 3);
	});

	test("reduces automatic yields by the configured tax rate", () => {
		const account = {
			assets: [{ assetCode: "BRL", balance: "0" }],
			createdAt: "2026-01-05T12:00:00",
			id: "checking",
			type: "INVESTMENT" as const,
			yieldCurrency: "BRL",
			yieldFixedRate: 10,
			yieldPeriod: "MONTHLY" as const,
			yieldTaxRate: 15,
		};
		const dailyRate = 1.1 ** (1 / 21) - 1;

		expect(
			Number(
				calculateFinancialAccountBalances(
					[account] as never,
					[{ amount: 100, date: "2026-01-04", destinationFinancialAccountId: "checking" }],
					[],
					[],
					new Date("2026-01-05T12:00:00"),
				)[0]?.assets[0]?.balance,
			),
		).toBeCloseTo(100 * (1 + dailyRate * 0.85), 4);
	});

	test("derives balances from account transactions", () => {
		const accounts = calculateFinancialAccountBalances(
			[
				{
					assets: [{ assetCode: "BRL", balance: "999" }],
					id: "checking",
					type: "CHECKING",
					yieldCurrency: "BRL",
				},
				{
					assets: [{ assetCode: "BRL", balance: "999" }],
					id: "savings",
					type: "SAVINGS",
					yieldCurrency: "BRL",
				},
				{
					assets: [{ assetCode: "BRL", balance: "999" }],
					id: "card",
					type: "CREDIT_CARD",
					yieldCurrency: "BRL",
				},
			] as never,
			[
				{ amount: 100, destinationFinancialAccountId: "checking" },
				{ amount: 25, originFinancialAccountId: "checking" },
				{
					amount: 10,
					destinationFinancialAccountId: "savings",
					originFinancialAccountId: "checking",
				},
			],
		);

		expect(accounts[0].assets[0]?.balance).toBe("65");
		expect(accounts[1].assets[0]?.balance).toBe("10");
		expect(accounts[2].assets).toEqual([]);
	});

	test("keeps the prior rate for yields already recorded in the statement", () => {
		const account = {
			assets: [{ assetCode: "BRL", balance: "0" }],
			id: "checking",
			type: "INVESTMENT" as const,
			yieldCurrency: "BRL",
			yieldFixedRate: 20,
			yieldPeriod: "MONTHLY" as const,
			yieldRateHistories: [
				{ effectiveDate: "2026-01-05", yieldFixedRate: 10, yieldPeriod: "MONTHLY" as const },
				{ effectiveDate: "2026-01-06", yieldFixedRate: 20, yieldPeriod: "MONTHLY" as const },
			],
		};
		const transactions = [{ amount: 100, date: "2026-01-04", destinationFinancialAccountId: "checking" }];
		const monthlyTenPercentDailyRate = 1.1 ** (1 / 21) - 1;
		const monthlyTwentyPercentDailyRate = 1.2 ** (1 / 21) - 1;

		const entries = calculateFinancialAccountYieldEntries(
			account as never,
			transactions,
			[],
			new Date("2026-01-06T12:00:00"),
		);

		expect(entries.map(entry => entry.date)).toEqual(["2026-01-05", "2026-01-06"]);
		expect(entries[0]?.amount).toBeCloseTo(100 * monthlyTenPercentDailyRate, 10);
		expect(entries[1]?.amount).toBeCloseTo(
			100 * (1 + monthlyTenPercentDailyRate) * monthlyTwentyPercentDailyRate,
			10,
		);
	});

	test("includes manually created and edited yields in the statement", () => {
		const account = {
			assets: [{ assetCode: "BRL", balance: "0" }],
			id: "checking",
			type: "INVESTMENT" as const,
			yieldCurrency: "BRL",
			yieldFixedRate: 10,
			yieldPeriod: "MONTHLY" as const,
		};
		const entries = calculateFinancialAccountYieldEntries(
			account as never,
			[{ amount: 100, date: "2026-01-04", destinationFinancialAccountId: "checking" }],
			[],
			new Date("2026-01-06T12:00:00"),
			[
				{
					amount: 1,
					date: "2026-01-05",
					financialAccountId: "checking",
					id: "automatic-edit",
					isExcluded: false,
					kind: "AUTOMATIC",
				},
				{
					amount: 2,
					date: "2026-01-06",
					financialAccountId: "checking",
					id: "manual-yield",
					isExcluded: false,
					kind: "MANUAL",
				},
			],
		);

		expect(entries.map(entry => [entry.id, entry.amount])).toEqual([
			["automatic-edit", 1],
			["manual-yield", 2],
		]);
	});

	test("preserves visibility of edited automatic yields", () => {
		const entries = calculateFinancialAccountYieldEntries(
			{ id: "checking", type: "CHECKING", yieldFixedRate: 10, yieldPeriod: "MONTHLY" } as never,
			[{ amount: 100, date: "2026-01-04", destinationFinancialAccountId: "checking" }],
			[],
			new Date("2026-01-05T12:00:00"),
			[
				{
					amount: 1,
					date: "2026-01-05",
					financialAccountId: "checking",
					id: "hidden-yield",
					isExcluded: false,
					isHidden: true,
					kind: "AUTOMATIC",
				},
			],
		);

		expect(entries[0]?.isHidden).toBe(true);
	});

	test("keeps rewards in native units and compounds cashback", () => {
		const today = new Date("2026-01-05T12:00:00");
		const accounts = calculateFinancialAccountBalances(
			[
				{
					assets: [{ assetCode: "BRL", balance: "0" }],
					id: "rewards",
					rewardsAccount: { initialBalance: 100, kind: "POINTS" },
					type: "REWARDS",
					yieldCurrency: "BRL",
				},
			] as never,
			[],
			[
				{
					cashbackAccountId: "rewards",
					cashbackAmount: 10,
					cashbackYieldPeriod: "MONTHLY",
					cashbackYieldReferencePercentage: 50,
					cashbackYieldReferenceRate: 10,
					purchaseDate: "2026-01-05",
				},
			],
			[],
			today,
		);

		const dailyRate = 1.05 ** (1 / 21) - 1;
		expect(accounts[0]?.pointsBalance).toBeCloseTo(100 + 10 * (1 + dailyRate), 4);
	});

	test("uses institution brackets for checking accounts without a specific rule", () => {
		const accounts = calculateFinancialAccountBalances(
			[
				{
					assets: [{ assetCode: "BRL", balance: "0" }],
					id: "checking",
					institution: {
						id: "bank",
						name: "Banco",
						yieldPolicies: [
							{
								effectiveDate: "2026-01-05",
								rules: [
									{ upToBalance: 10_000, yieldFixedRate: 10 },
									{ upToBalance: null, yieldFixedRate: 20 },
								],
								yieldPeriod: "YEARLY",
							},
						],
					},
					type: "CHECKING",
					yieldCurrency: "BRL",
				},
			] as never,
			[{ amount: 15_000, date: "2026-01-04", destinationFinancialAccountId: "checking" }],
			[],
			[],
			new Date("2026-01-05T12:00:00"),
		);
		const expected = 15_000 + 10_000 * (1.1 ** (1 / 252) - 1) + 5_000 * (1.2 ** (1 / 252) - 1);
		expect(Number(accounts[0]?.assets[0]?.balance)).toBeCloseTo(expected, 2);
	});
});

test("cross-currency transfers credit actual destination value instead of debit amount", () => {
	const accounts = [
		{
			...baseAccount,
			assets: [{ assetCode: "USD", balance: "0" }],
			id: "usd",
			type: "CHECKING",
			yieldCurrency: "USD",
		},
		{
			...baseAccount,
			assets: [{ assetCode: "JPY", balance: "0" }],
			id: "jpy",
			type: "CHECKING",
			yieldCurrency: "JPY",
		},
	] as FinancialAccount[];
	const balances = calculateFinancialAccountBalances(
		accounts,
		[
			{
				amount: 100,
				destinationAmount: 14912,
				destinationFinancialAccountId: "jpy",
				originFinancialAccountId: "usd",
			},
		],
		[],
		[],
	);
	expect(balances.find(account => account.id === "usd")?.assets[0]?.balance).toBe("-100");
	expect(balances.find(account => account.id === "jpy")?.assets[0]?.balance).toBe("14912");
});

test("offline balances and yield entries preserve frozen history and require current calendar coverage", () => {
	const account: FinancialAccount = {
		assets: [{ assetCode: "BRL", balance: "0" }],
		countryCode: null,
		createdAt: "2026-01-05",
		id: "legacy",
		legacyYieldCalendar: { holidays: ["2026-01-06"], throughDate: "2026-01-07" },
		name: "Legada",
		type: "INVESTMENT",
		updatedAt: "2026-01-05",
		userId: "owner",
		yieldCurrency: "BRL",
		yieldFixedRate: 10,
		yieldPeriod: "MONTHLY",
	};
	const movements = [{ amount: 1000, date: "2026-01-04", destinationFinancialAccountId: "legacy" }];
	const calendar = { countries: [], coverage: [], currencyCountries: [], holidays: [] };
	const today = new Date("2026-01-08T12:00:00");
	expect(
		Number(
			calculateFinancialAccountBalances([account], movements, [], calendar, today)[0].assets[0]
				?.balance,
		),
	).toBeCloseTo(1000 * 1.1 ** (1 / 21), 4);
	expect(
		calculateFinancialAccountYieldEntries(account, movements, calendar, today).map(entry => entry.date),
	).toEqual(["2026-01-05"]);
});

describe("guest balance checkpoints", () => {
	test("applies each closing checkpoint after movements and reports underlying balance", () => {
		const account: FinancialAccount = {
			...baseAccount,
			balanceAdjustments: [
				{
					assetCode: "BRL",
					balance: "100",
					calculatedBalance: "100",
					createdAt: "2026-01-01",
					date: "2026-01-02",
					financialAccountId: "account",
					id: "a",
					name: null,
				},
				{
					assetCode: "BRL",
					balance: "150",
					calculatedBalance: "125",
					createdAt: "2026-01-01",
					date: "2026-01-04",
					financialAccountId: "account",
					id: "b",
					name: null,
				},
			],
			createdAt: "2026-01-01",
			id: "account",
			type: "CASH",
			yieldCurrency: "BRL",
		};
		const movements = [
			{ amount: 100, date: "2026-01-01", destinationFinancialAccountId: "account", id: "t" },
			{ amount: 25, date: "2026-01-03", destinationFinancialAccountId: "account", id: "u" },
		];
		const computed: unknown[] = [];
		const result = calculateFinancialAccountBalances(
			[account],
			movements,
			[],
			[],
			new Date("2026-01-05T12:00:00"),
			[],
			(id, calculated, complete) => computed.push([id, calculated, complete]),
		);
		expect(result[0].assets[0]?.balance).toBe("150");
		expect(computed).toEqual([
			["a", 100, true],
			["b", 125, true],
		]);
		expect(
			calculateFinancialAccountBalances(
				[account],
				movements,
				[],
				[],
				new Date("2026-01-03T12:00:00"),
			)[0].assets[0]?.balance,
		).toBe("125");
	});
});

test("same-day transfer starts earning on the next eligible day", () => {
	const account: FinancialAccount = {
		...baseAccount,
		assets: [{ assetCode: "BRL", balance: "0" }],
		createdAt: "2026-09-26",
		id: "savings",
		type: "SAVINGS",
		yieldCurrency: "BRL",
		yieldFixedRate: 10,
		yieldPeriod: "MONTHLY",
	};
	const transactions = [
		{
			amount: 580,
			date: "2026-09-30",
			destinationFinancialAccountId: "savings",
			originFinancialAccountId: "other",
		},
	];
	expect(
		calculateFinancialAccountBalances([account], transactions, [], [], new Date("2026-09-30T12:00:00"))[0]
			.assets[0]?.balance,
	).toBe("580");
	expect(
		calculateFinancialAccountYieldEntries(account, transactions, [], new Date("2026-09-30T12:00:00")),
	).toEqual([]);
	expect(
		calculateFinancialAccountYieldEntries(account, transactions, [], new Date("2026-10-01T12:00:00")),
	).toHaveLength(1);
});

for (const day of ["2026-01-05", "2026-01-10"]) {
	test(`guest reported yield replaces automatic yield on ${day}`, () => {
		const account: FinancialAccount = {
			...baseAccount,
			id: "account",
			type: "CHECKING",
			yieldFixedRate: 10,
			yieldPeriod: "MONTHLY",
		};
		const entries = calculateFinancialAccountYieldEntries(
			account,
			[{ amount: 100, date: day, destinationFinancialAccountId: "account" }],
			[],
			new Date(`${day}T12:00:00`),
			[
				{
					amount: 1,
					date: day,
					financialAccountId: "account",
					id: "calculated",
					isExcluded: false,
					kind: "AUTOMATIC",
				},
				{
					amount: 2,
					date: day,
					financialAccountId: "account",
					id: "reported",
					isExcluded: false,
					kind: "MANUAL",
				},
			],
		);
		expect(entries.map(entry => [entry.id, entry.amount])).toEqual([["reported", 2]]);
	});
}

for (const size of [10, 10000, 100000]) {
	test(`visitor yield replay reads dates linearly with ${size} stored entries`, () => {
		let reads = 0;
		const yields: FinancialAccountYield[] = Array.from({ length: size }, (_, index) => ({
			amount: 0,
			get date() {
				if (++reads > size * 4) throw new Error("Visitor yield history was rescanned for each day");
				return `2026-01-${String(1 + (index % 28)).padStart(2, "0")}`;
			},
			financialAccountId: "indexed",
			id: String(index),
			isExcluded: false,
			kind: "AUTOMATIC",
			origin: "USER",
		}));
		const account: FinancialAccount = {
			assets: [{ assetCode: "BRL", balance: "0" }],
			createdAt: "2026-01-01T12:00:00Z",
			id: "indexed",
			name: "Indexed",
			type: "CHECKING",
			updatedAt: "2026-01-01T12:00:00Z",
			userId: "visitor",
			yieldCurrency: "BRL",
		};
		const balance = calculateFinancialAccountBalances(
			[account],
			[{ amount: 1000, date: "2026-01-01", destinationFinancialAccountId: "indexed" }],
			[],
			[],
			new Date("2026-10-04T12:00:00Z"),
			yields,
		)[0]?.assets[0]?.balance;
		expect(balance).toBe("1000");
		expect(reads).toBeLessThanOrEqual(size * 4);
	});
}

describe("crypto accounts", () => {
	const wallet: FinancialAccount = {
		...baseAccount,
		assets: [],
		balanceAdjustments: [
			{
				assetCode: "USDC",
				balance: "50",
				calculatedBalance: "0",
				date: "2026-01-02",
				financialAccountId: "account",
				id: "adj",
				networkId: "eth",
			},
		],
		id: "account",
		type: "CRYPTO",
		yieldCurrency: null,
	};
	test("balances are replayed per network and never earn yield", () => {
		const [account] = calculateFinancialAccountBalances(
			[wallet],
			[
				{
					amount: "20",
					bookingCurrency: "USDC",
					date: "2026-01-05",
					destinationFinancialAccountId: "account",
					destinationNetworkId: "sol",
					id: "move",
					originFinancialAccountId: "account",
					originNetworkId: "eth",
				},
			],
			[],
			[],
			new Date("2026-02-01T12:00:00"),
		);
		expect(account?.assets).toEqual([
			{ assetCode: "USDC", balance: "30.000000", networkId: "eth" },
			{ assetCode: "USDC", balance: "20.000000", networkId: "sol" },
		]);
	});
	test("is labelled Cripto", () => {
		expect(getFinancialAccountDisplayName(wallet)).toBe("Cripto");
	});
});
