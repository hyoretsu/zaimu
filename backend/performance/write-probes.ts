import { idOf, type ProbeContext, record, type WriteProbe } from "./write-sweep-core";

/**
 * Catalog of write probes. Each one creates what it needs, measures only the named actions and
 * restores every value it touches in `defer`red cleanup, so the base fixture is never changed.
 */

/** Preference probes: read the current value (unmeasured), write a different one, restore it. */
const preference = (
	name: string,
	route: string,
	field: string,
	next: (current: unknown) => unknown,
): WriteProbe => ({
	actions: ["edit"],
	name,
	routes: [`PATCH ${route}`],
	run: async ({ call, defer }: ProbeContext) => {
		const before = record(await call("setup", route, "GET", undefined, false))[field];
		if (before === null || before === undefined)
			throw new Error(`${field} has no restorable value on the fixture`);
		defer("restore", () => call("restore", route, "PATCH", { [field]: before }, false));
		const after = record(await call("edit", route, "PATCH", { [field]: next(before) }));
		if (after[field] !== next(before)) throw new Error(`${field} was not persisted`);
	},
});

const withAccount = async ({ call, defer, label }: ProbeContext) => {
	const accountId = idOf(
		await call(
			"setup",
			"/financial-accounts/",
			"POST",
			{ countryCode: "BR", currency: "BRL", name: `${label} account`, type: "CHECKING" },
			false,
		),
	);
	defer("cleanupAccount", () =>
		call("cleanupAccount", `/financial-accounts/${accountId}`, "DELETE", undefined, false),
	);
	return accountId;
};

/** Delete exactly once: measured on the happy path, silent in cleanup after a failure. */
const deleteOnce = (context: ProbeContext, name: string, route: string) => {
	let deleted = false;
	context.defer(`cleanup${name}`, async () => {
		if (!deleted) await context.call(`cleanup${name}`, route, "DELETE", undefined, false);
	});
	return async () => {
		await context.call("delete", route, "DELETE");
		deleted = true;
	};
};

const budgetBody = (label: string, amount: number) => ({
	amount,
	currency: "BRL",
	name: label,
	source: "CUSTOM",
	startMonth: "2026-10",
});

export const writeProbes: WriteProbe[] = [
	{
		actions: ["create", "edit", "delete"],
		name: "monthlyBudget",
		routes: ["POST /monthly-budgets/", "PUT /monthly-budgets/:id", "DELETE /monthly-budgets/:id"],
		run: async context => {
			const { call, label } = context;
			const id = idOf(await call("create", "/monthly-budgets/", "POST", budgetBody(label, 100)));
			const remove = deleteOnce(context, "Budget", `/monthly-budgets/${id}`);
			const updated = record(
				await call("edit", `/monthly-budgets/${id}`, "PUT", budgetBody(label, 200)),
			);
			if (Number(updated.amount) !== 200) throw new Error("Stale budget edit response");
			await remove();
		},
	},
	{
		actions: ["create", "delete"],
		name: "loanScenario",
		routes: ["POST /loans/scenarios", "DELETE /loans/scenarios/:id"],
		run: async context => {
			const id = crypto.randomUUID();
			const created = idOf(
				await context.call("create", "/loans/scenarios", "POST", {
					id,
					name: context.label,
					parameters: {},
					summary: {},
				}),
			);
			await deleteOnce(context, "Scenario", `/loans/scenarios/${created}`)();
		},
	},
	{
		actions: ["create", "delete"],
		name: "notificationDevice",
		routes: ["POST /notifications/devices", "DELETE /notifications/devices/:id"],
		run: async context => {
			const id = idOf(
				await context.call("create", "/notifications/devices", "POST", {
					address: `https://performance.invalid/${crypto.randomUUID()}`,
					credentials: { auth: "performance", p256dh: "performance" },
					platform: "WEB",
				}),
			);
			await deleteOnce(context, "Device", `/notifications/devices/${id}`)();
		},
	},
	preference("timeFormatPreference", "/time-format-preferences", "timeFormat", current =>
		current === "24h" ? "12h" : "24h",
	),
	preference("timeZonePreference", "/time-zone-preferences", "preferredTimeZone", current =>
		current === "UTC" ? "America/Sao_Paulo" : "UTC",
	),
	preference("countryPreference", "/country-preferences", "preferredCountry", current =>
		current === "BR" ? "US" : "BR",
	),
	preference("invoicePaymentPreference", "/invoice-payment-preferences", "invoicePaymentTiming", current =>
		current === "DUE_DATE" ? "CLOSING_DATE" : "DUE_DATE",
	),
	{
		actions: ["edit", "delete"],
		name: "debtEventEdit",
		routes: ["PATCH /debts/events/:eventId", "DELETE /debts/events/:eventId"],
		run: async context => {
			const { call, defer, label } = context;
			const personId = idOf(
				await call("setup", "/debts/people", "POST", { name: `${label} person` }, false),
			);
			defer("cleanupPerson", () =>
				call("cleanupPerson", `/debts/people/${personId}`, "DELETE", undefined, false),
			);
			const eventId = idOf(
				await call(
					"setup",
					"/debts/events",
					"POST",
					{
						amount: 12.34,
						currency: "BRL",
						date: "2026-10-04",
						description: label,
						isOwedToMe: true,
						personId,
					},
					false,
				),
			);
			const remove = deleteOnce(context, "Event", `/debts/events/${eventId}`);
			const updated = record(await call("edit", `/debts/events/${eventId}`, "PATCH", { amount: 20 }));
			if (Number(updated.amount) !== 20) throw new Error("Stale debt event edit");
			await remove();
		},
	},
	{
		actions: ["edit", "delete"],
		name: "balanceAdjustmentEdit",
		routes: ["PATCH /balance-adjustments/:id", "DELETE /balance-adjustments/:id"],
		run: async context => {
			const { call, index } = context;
			const date = `2091-${String((index % 12) + 1).padStart(2, "0")}-${String((Math.floor(index / 12) % 28) + 1).padStart(2, "0")}`;
			const body = { assetCode: "BRL", balance: "1000", date, financialAccountId: "perf-account-main" };
			const id = idOf(await call("setup", "/balance-adjustments/", "POST", body, false));
			const remove = deleteOnce(context, "Adjustment", `/balance-adjustments/${id}`);
			await call("edit", `/balance-adjustments/${id}`, "PATCH", { ...body, balance: "1500" });
			await remove();
		},
	},
	{
		actions: ["create", "edit", "delete"],
		name: "accountYield",
		routes: [
			"POST /financial-account-yields/",
			"PATCH /financial-account-yields/:id",
			"DELETE /financial-account-yields/:id",
		],
		run: async context => {
			const accountId = await withAccount(context);
			const id = idOf(
				await context.call("create", "/financial-account-yields/", "POST", {
					amount: 1.23,
					date: "2026-10-01",
					financialAccountId: accountId,
					kind: "MANUAL",
				}),
			);
			const remove = deleteOnce(context, "Yield", `/financial-account-yields/${id}`);
			await context.call("edit", `/financial-account-yields/${id}`, "PATCH", { amount: 2.34 });
			await remove();
		},
	},
	{
		actions: ["simulate"],
		name: "loanSimulate",
		routes: ["POST /loans/:id/simulate"],
		run: async ({ call }) => {
			const result = record(
				await call("simulate", "/loans/perf-loan-001/simulate", "POST", {
					date: "2026-10-04",
					mode: "PAYOFF",
				}),
			);
			if (!Object.keys(result).length) throw new Error("Empty simulation");
		},
	},
	{
		actions: ["create"],
		amplifiedAction: "create",
		name: "purchaseFanout",
		routes: ["POST /credit-cards/:id/purchases"],
		run: async context => {
			const base = "/credit-cards/perf-card-01";
			const created = await context.call("create", `${base}/purchases`, "POST", {
				currency: "BRL",
				description: context.label,
				installments: context.size,
				purchaseDate: "2026-10-04",
				time: null,
				totalAmount: 120.01,
			});
			const id = String(record(Array.isArray(created) ? created[0] : created).purchaseId);
			context.defer("cleanupPurchase", () =>
				context.call("cleanupPurchase", `${base}/purchases/${id}`, "DELETE", undefined, false),
			);
		},
		sizes: [1, 12],
	},
	{
		actions: ["create"],
		amplifiedAction: "create",
		name: "debtSplitFanout",
		routes: ["POST /debts/events"],
		run: async context => {
			const { call, defer, label, size } = context;
			const people: string[] = [];
			for (let item = 0; item < size; item++) {
				const id = idOf(
					await call("setup", "/debts/people", "POST", { name: `${label} ${item}` }, false),
				);
				people.push(id);
				defer("cleanupPerson", () =>
					call("cleanupPerson", `/debts/people/${id}`, "DELETE", undefined, false),
				);
			}
			const event = idOf(
				await call("create", "/debts/events", "POST", {
					amount: 120,
					currency: "BRL",
					date: "2026-10-04",
					debtSplit: {
						mode: "SHARES",
						ownerShares: 1,
						participants: people.map(debtPersonId => ({ debtPersonId, shares: 1 })),
					},
					description: label,
					isOwedToMe: true,
				}),
			);
			defer("cleanupEvent", () =>
				call("cleanupEvent", `/debts/events/${event}`, "DELETE", undefined, false),
			);
		},
		sizes: [1, 8],
	},
];

export const writeProbeNames = writeProbes.map(probe => probe.name);
