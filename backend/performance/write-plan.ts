import { writeProbes } from "./write-probes";

/**
 * Every inventoried route is either measured by a named scenario or stays pending with an explicit
 * reason. Nothing is skipped silently and nothing turns green without an executed, complete result.
 */
export interface RouteRef {
	method: string;
	path: string;
}
export type Disposition =
	| { kind: "acceptance"; scenario: string }
	| { kind: "probe"; probe: string }
	| { kind: "pending"; reason: string };

/** Routes exercised by the acceptance mutation scenarios (`mutations.ts`, `invoice-approval.ts`). */
export const acceptanceRoutes: Record<string, string[]> = {
	account: ["POST /financial-accounts/", "PATCH /financial-accounts/:id", "DELETE /financial-accounts/:id"],
	authSession: ["POST /api/auth/sign-in/email", "POST /api/auth/sign-out", "GET /api/auth/get-session"],
	balanceAdjustment: ["POST /balance-adjustments/", "DELETE /balance-adjustments/:id"],
	cardPayment: ["POST /credit-cards/:id/payments"],
	currencyPreference: ["PATCH /currency-preferences/"],
	debtEvent: ["POST /debts/events", "DELETE /debts/events/:eventId"],
	debtPerson: ["POST /debts/people", "PATCH /debts/people/:id", "DELETE /debts/people/:id"],
	invoiceImport: ["POST /credit-card-imports/", "DELETE /credit-card-imports/:id"],
	invoiceImportApproval: ["POST /credit-card-imports/:id/approve"],
	invoiceImportReconciliation: ["POST /credit-card-imports/:id/items/:itemId/reconcile"],
	loan: ["POST /loans/"],
	loanAdvance: ["POST /loans/:id/advance"],
	loanPayment: ["POST /loans/:id/payments/:installmentNumber/pay"],
	purchase: [
		"POST /credit-cards/:id/purchases",
		"PATCH /credit-cards/:id/purchases/:purchaseId",
		"DELETE /credit-cards/:id/purchases/:purchaseId",
	],
	purchaseRefinance: ["POST /credit-cards/:id/purchases/:purchaseId/refinance"],
	purchaseRefund: [
		"POST /credit-cards/:id/purchases/:purchaseId/refunds",
		"PATCH /credit-cards/:id/purchases/:purchaseId/refunds/:refundId",
		"DELETE /credit-cards/:id/purchases/:purchaseId/refunds/:refundId",
	],
	recurrence: ["POST /recurring/", "PATCH /recurring/:id", "DELETE /recurring/:id"],
	recurrenceAdvance: ["POST /recurring/:id/advance"],
	recurrenceReplay: ["POST /recurring/:id/replay"],
	statementImport: ["POST /transaction-imports/", "DELETE /transaction-imports/:id"],
	sync: ["POST /sync/"],
	transaction: ["POST /transactions/", "PATCH /transactions/:id", "DELETE /transactions/:id"],
	transferSuggestion: ["POST /transactions/:id/transfer-suggestions/:counterpartId/reject"],
};

const adminReason =
	"administrative: needs an administrator identity and global catalog state, not a per-user fixture";
const externalReason = "external provider: not simulated by the performance fetch guard";
const rules: { match: RegExp; reason: string }[] = [
	{ match: /^(\w+) \/admin\//, reason: adminReason },
	{ match: /^(\w+) \/financial-history\/admin\//, reason: adminReason },
	{ match: /^(\w+) \/open-finance\//, reason: externalReason },
	{
		match: /^POST \/api\/auth\/(sign-up\/email|delete-user|request-password-reset|reset-password)$/,
		reason: "identity lifecycle: creates or destroys identities or sends email (external service)",
	},
	{
		match: /^POST \/api\/auth\/revoke-sessions?$/,
		reason: "would revoke the sessions of the fixture identities used by the run",
	},
	{
		match: /^\w+ \/financial-institutions\//,
		reason: "shared institution catalog: global state outside the per-user fixture; review routes need an administrator",
	},
	{
		match: /^POST \/debts\/(people\/:id\/invite|invitations\/)/,
		reason: "needs a second identity and a pending invitation (email/invite flow) in the fixture",
	},
	{ match: /^\w+ \/(upgrades)\//, reason: "one-shot data upgrade: would rewrite base fixture rows" },
	{
		match: /^PUT \/financial-accounts\/primary$/,
		reason: "changes the user's primary account (base fixture state); no safe restore without extra reads",
	},
	{
		match: /^POST \/stores\/$/,
		reason: "no delete endpoint: cleanup would require direct database writes",
	},
	{
		match: /^POST \/batch$/,
		reason: "composite request: belongs to the sync/outbox journey, not a single-route scenario",
	},
	{
		match: /^\w+ \/(transaction-imports|credit-card-imports)\//,
		reason: "import review/approval variants: need a parsed import per iteration; only parse/approve/reconcile journeys have scenarios",
	},
	{
		match: /^\w+ \/loans\//,
		reason: "loan contract/restructure/receipt/reverse: need a contract fixture per iteration and have no delete endpoint (cleanup via database only for plain loans)",
	},
	{
		match: /^\w+ \/financial-history\//,
		reason: "history collection: needs external rate sources not simulated for this route",
	},
	{
		match: /^\w+ \/(credit-cards|financial-account-yield-holidays|financial-accounts|recurring|account-transfers|transactions|debts|monthly-budgets|currency-preferences|invoice-payment-preferences|time-format-preferences|time-zone-preferences|country-preferences|notifications)\b/,
		reason: "no deterministic setup/cleanup scenario implemented yet for this variant",
	},
];
const fallbackReason = "no scenario implemented yet";

export const routeKey = (route: RouteRef) => `${route.method} ${route.path}`;

export function dispose(route: RouteRef): Disposition {
	const key = routeKey(route);
	for (const [scenario, routes] of Object.entries(acceptanceRoutes))
		if (routes.includes(key)) return { kind: "acceptance", scenario };
	for (const probe of writeProbes)
		if (probe.routes.includes(key)) return { kind: "probe", probe: probe.name };
	if (route.method === "GET")
		return {
			kind: "pending",
			reason:
				rules.slice(0, 3).find(rule => rule.match.test(key))?.reason ??
				"read route: measured only diagnostically by sweep.ts; official read budgets cover a fixed subset, so no passed result is recorded",
		};
	return { kind: "pending", reason: rules.find(rule => rule.match.test(key))?.reason ?? fallbackReason };
}

const screenReason =
	"screen: measured only by the browser performance specs (frontend/tests/performance); never by the HTTP harness";
const journeyReasons: Record<string, string> = {
	"Android startup": "native mobile platform not available on this host",
	"deep links/background": "native shell behavior not available to the HTTP harness",
	"desktop startup": "Tauri shell not available on this host",
	"invoice import 1000":
		"journey measured only through acceptance scenarios (invoiceImport); not recorded as passed here",
	"iOS startup": "native mobile platform not available on this host",
	"statement import 1000":
		"journey measured only through acceptance scenarios (statementImport); not recorded as passed here",
};
const journeyFallback =
	"browser/worker journey: needs the matrix or browser runner; no completed official result";

export const reasonFor = {
	journey: (name: string) => journeyReasons[name] ?? journeyFallback,
	route: (route: RouteRef) => {
		const disposition = dispose(route);
		return disposition.kind === "pending"
			? disposition.reason
			: `scenario ${disposition.kind === "probe" ? disposition.probe : disposition.scenario}: official non-diagnostic run required`;
	},
	screen: () => screenReason,
};

/** Adds an explicit reason to everything that is not passed; passed items keep none. */
export function annotateReasons<
	C extends {
		routes: (RouteRef & { result: string; reason?: string })[];
		screens: { result: string; reason?: string }[];
		journeys: { name: string; result: string; reason?: string }[];
	},
>(coverage: C): C {
	return {
		...coverage,
		journeys: coverage.journeys.map(item =>
			item.result === "passed" ? item : { ...item, reason: reasonFor.journey(item.name) },
		),
		routes: coverage.routes.map(item =>
			item.result === "passed" ? item : { ...item, reason: reasonFor.route(item) },
		),
		screens: coverage.screens.map(item =>
			item.result === "passed" ? item : { ...item, reason: reasonFor.screen() },
		),
	};
}
