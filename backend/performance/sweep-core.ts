/**
 * Pure parts of the diagnostic route sweep: classification, path resolution and ranking.
 * Nothing here touches the network; `sweep.ts` owns all I/O.
 */
export interface SweepRoute {
	method: string;
	path: string;
}

export type SweepDecision =
	{ action: "measure"; method: "GET" | "POST"; body?: unknown } | { action: "skip"; reason: string };

/** Fixture ids discovered from list endpoints; each key maps to the `:param` of the same name. */
export type SweepParams = Record<string, string | undefined>;

const skipRules: { match: RegExp; reason: string }[] = [
	{ match: /^\/admin(\/|$)/, reason: "admin-only: needs an administrator identity and extra setup" },
	{
		match: /^\/financial-institutions\/(review\/|:id\/policies$)/,
		reason: "privileged: returns 403 for a regular user (observed against the fixture)",
	},
	{ match: /^\/open-finance(\/|$)/, reason: "external network: Open Finance providers" },
	{
		match: /^\/currencies\/(asset-quote|convert-asset)$/,
		reason: "external network: asset quote providers are not simulated by the performance fetch guard",
	},
	{
		match: /^\/financial-history\/admin(\/|$)/,
		reason: "admin-only: needs an administrator identity and extra setup",
	},
	{ match: /^\/api\/auth\/verify-email$/, reason: "needs an emailed token; email is an external service" },
];

/** Read-only POSTs: they compute and return a result, persisting nothing. */
const safePosts: { match: RegExp; body: unknown }[] = [
	{
		body: { date: "2026-10-04", mode: "PAYOFF" },
		match: /^\/loans\/:id\/simulate$/,
	},
];

export function classifyRoute(route: SweepRoute): SweepDecision {
	const method = route.method.toUpperCase();
	if (method === "GET") {
		const rule = skipRules.find(item => item.match.test(route.path));
		return rule ? { action: "skip", reason: rule.reason } : { action: "measure", method: "GET" };
	}
	if (method === "POST") {
		const safe = safePosts.find(item => item.match.test(route.path));
		if (safe) return { action: "measure", body: safe.body, method: "POST" };
		return { action: "skip", reason: "mutating (or not provably read-only) POST" };
	}
	return { action: "skip", reason: `mutating ${method}` };
}

/** Fixture ids found by listing the user's data; every field may be absent in a sparse fixture. */
export interface SweepFixture {
	account?: string;
	card?: string;
	category?: string;
	collection?: string;
	creditCardImport?: string;
	creditCardImportBatch?: string;
	debtInvitation?: string;
	debtPerson?: string;
	institution?: string;
	loan?: string;
	purchase?: string;
	recurrence?: string;
	statement?: string;
	transaction?: string;
	transactionImport?: string;
	transactionImportBatch?: string;
	transfer?: string;
}

const idRules: [RegExp, Record<string, keyof SweepFixture>][] = [
	[/^\/account-transfers\/rewards\//, { accountId: "account" }],
	[/^\/account-transfers\//, { id: "transfer" }],
	[/^\/credit-card-imports\/batch\//, { batchId: "creditCardImportBatch" }],
	[/^\/credit-card-imports\//, { id: "creditCardImport" }],
	[/^\/transaction-imports\/batch\//, { batchId: "transactionImportBatch" }],
	[/^\/transaction-imports\//, { id: "transactionImport" }],
	[/^\/credit-cards\/statement-owner\//, { statementId: "statement" }],
	[/^\/credit-cards\//, { id: "card", purchaseId: "purchase", statementId: "statement" }],
	[/^\/financial-accounts\//, { id: "account" }],
	[/^\/financial-history\/collections\//, { id: "collection" }],
	[/^\/financial-institutions\//, { id: "institution" }],
	[/^\/transactions\//, { id: "transaction" }],
	[/^\/loans\//, { id: "loan" }],
	[/^\/recurring\//, { id: "recurrence" }],
	[/^\/categories\//, { id: "category" }],
	[/^\/debts\/people\//, { id: "debtPerson" }],
	[/^\/debts\/invitations\//, { id: "debtInvitation" }],
];

/** Maps each `:param` of a route to the matching fixture id (`:id` means different entities). */
export function routeParams(template: string, fixture: SweepFixture): SweepParams {
	const rule = idRules.find(([match]) => match.test(template))?.[1] ?? {};
	return Object.fromEntries(Object.entries(rule).map(([name, key]) => [name, fixture[key]])) as SweepParams;
}

/** Query strings needed for routes that reject an empty query. Others use the bare route. */
export function defaultQuery(path: string, params: SweepParams = {}): string {
	const main = params.accountId ?? params.id ?? "perf-account-main";
	const table: [RegExp, string][] = [
		[/^\/account-transfers\/related-accounts$/, `accountIds=${main}`],
		[/^\/monthly-budgets\/summary$/, "month=2026-10"],
		[/^\/financial-history\/rate$/, "date=2026-10-01&from=USD&to=BRL"],
		[/^\/financial-history\/collections\/:id\/estimate$/, "currency=USD"],
		[/^\/currencies\/rates$/, "date=2026-10-01&from=USD&to=BRL"],
		[/^\/loans\/planner\/context$/, "currency=BRL"],
		[/^\/categories\/lookup$/, `ids=${params.categoryId ?? "perf-category-1"},perf-category-2`],
		[/^\/transactions\/$/, "limit=50"],
		[/^\/financial-account-yields\/$/, `financialAccountId=${main}&limit=100`],
		[/^\/financial-accounts\/options$/, "type=CREDIT_CARD"],
		[/^\/dashboard\/comparison$/, "periodsBefore=1&periodsAfter=0"],
	];
	return table.find(([match]) => match.test(path))?.[1] ?? "";
}

export interface ResolvedPath {
	/** Concrete path with query string, or null when a path parameter has no fixture value. */
	path: string | null;
	missing: string[];
}

export function resolvePath(template: string, params: SweepParams): ResolvedPath {
	const missing: string[] = [];
	const concrete = template.replace(/:([A-Za-z]+)/g, (_match, name: string) => {
		const value = params[name];
		if (!value) {
			missing.push(name);
			return `:${name}`;
		}
		return encodeURIComponent(value);
	});
	if (missing.length) return { missing, path: null };
	const query = defaultQuery(template, params);
	return { missing, path: query ? `${concrete}?${query}` : concrete };
}

/** First element id from a list-shaped response: array, or an array under a common wrapper key. */
export function firstId(body: unknown, key = "id"): string | undefined {
	const list = listOf(body);
	const value = (list[0] as Record<string, unknown> | undefined)?.[key];
	return typeof value === "string" ? value : undefined;
}

export function listOf(body: unknown): unknown[] {
	if (Array.isArray(body)) return body;
	if (body && typeof body === "object") {
		for (const value of Object.values(body)) if (Array.isArray(value)) return value;
	}
	return [];
}

export interface SweepSample {
	durationMs: number;
	status: number;
	bytes: number;
	queries: number | null;
	businessQueries: number | null;
	authQueries: number | null;
	cache: string | null;
	error?: string;
}

const sorted = (values: number[]) => values.toSorted((a, b) => a - b);
export function quantile(values: number[], fraction: number): number | null {
	if (!values.length) return null;
	return sorted(values)[Math.max(0, Math.ceil(values.length * fraction) - 1)]!;
}
const maxOrNull = (values: (number | null)[]) =>
	values.some(value => value === null) || !values.length ? null : Math.max(...(values as number[]));
const round = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

export interface ModeSummary {
	samples: number;
	statuses: number[];
	caches: string[];
	medianMs: number | null;
	p95Ms: number | null;
	maxMs: number | null;
	bytes: number;
	/** Maximum across samples; null when any sample lacked the metric (never treated as zero). */
	queries: number | null;
	businessQueries: number | null;
	authQueries: number | null;
	errors: string[];
}

export function summarizeMode(samples: SweepSample[]): ModeSummary {
	const durations = samples.map(sample => sample.durationMs);
	return {
		authQueries: maxOrNull(samples.map(sample => sample.authQueries)),
		businessQueries: maxOrNull(samples.map(sample => sample.businessQueries)),
		bytes: Math.max(0, ...samples.map(sample => sample.bytes)),
		caches: [...new Set(samples.map(sample => sample.cache ?? "none"))].sort(),
		errors: [...new Set(samples.flatMap(sample => (sample.error ? [sample.error] : [])))],
		maxMs: round(durations.length ? Math.max(...durations) : null),
		medianMs: round(quantile(durations, 0.5)),
		p95Ms: round(quantile(durations, 0.95)),
		queries: maxOrNull(samples.map(sample => sample.queries)),
		samples: samples.length,
		statuses: [...new Set(samples.map(sample => sample.status))].sort((a, b) => a - b),
	};
}

export interface RouteResult {
	method: string;
	template: string;
	path: string;
	cold: ModeSummary;
	hot: ModeSummary | null;
	notModified: ModeSummary | null;
	/** Set when the route did not return 2xx (or the expected 304) for every sample. */
	failure: string | null;
}

/** Why a route cannot be ranked for latency: any non-2xx cold/hot sample or transport error. */
export function failureOf(cold: ModeSummary, hot: ModeSummary | null): string | null {
	for (const [label, summary] of [
		["cold", cold],
		["hot", hot],
	] as const) {
		if (!summary) continue;
		if (summary.errors.length) return `${label}: ${summary.errors.join(",")}`;
		const bad = summary.statuses.filter(status => status < 200 || status >= 300);
		if (bad.length) return `${label}: HTTP ${bad.join(",")}`;
	}
	return null;
}

const ok = (result: RouteResult) => result.failure === null;
const top = <T>(items: T[], limit: number) => items.slice(0, limit);
const desc = (selector: (result: RouteResult) => number | null) => (a: RouteResult, b: RouteResult) =>
	(selector(b) ?? -1) - (selector(a) ?? -1) || a.template.localeCompare(b.template);

export function rankSlowestCold(results: RouteResult[], limit = 20) {
	return top(results.filter(ok).toSorted(desc(result => result.cold.p95Ms)), limit);
}
export function rankMostQueries(results: RouteResult[], limit = 20) {
	return top(
		results
			.filter(ok)
			.filter(result => (result.cold.queries ?? 0) > 0)
			.toSorted(desc(result => result.cold.queries)),
		limit,
	);
}
export function rankLargestPayload(results: RouteResult[], limit = 20) {
	return top(results.filter(ok).toSorted(desc(result => result.cold.bytes)), limit);
}
/** Hot path (cache HIT or 304) that still runs SQL or exceeds the 100 ms hot budget. */
export function hotOffenders(results: RouteResult[], thresholdMs = 100) {
	return results
		.filter(ok)
		.filter(result =>
			[result.hot, result.notModified].some(
				mode => mode && ((mode.queries ?? 0) > 0 || (mode.p95Ms ?? 0) > thresholdMs),
			),
		)
		.toSorted(desc(result => Math.max(result.hot?.p95Ms ?? 0, result.notModified?.p95Ms ?? 0)));
}
export function failures(results: RouteResult[]) {
	return results.filter(result => !ok(result));
}

export const formatRow = (result: RouteResult) =>
	[
		`${result.method} ${result.template}`,
		`cold p95 ${result.cold.p95Ms}ms (med ${result.cold.medianMs})`,
		`q ${result.cold.queries}`,
		`${result.cold.bytes}B`,
		`hot p95 ${result.hot?.p95Ms ?? "-"}ms q ${result.hot?.queries ?? "-"}`,
		`304 p95 ${result.notModified?.p95Ms ?? "-"}ms q ${result.notModified?.queries ?? "-"}`,
	].join(" | ");

const medianOf = (values: (number | null)[]) => {
	const present = values.filter((value): value is number => value !== null);
	return present.length === values.length ? round(quantile(present, 0.5)) : null;
};

function mergeModes(modes: (ModeSummary | null)[]): ModeSummary | null {
	const present = modes.filter((mode): mode is ModeSummary => mode !== null);
	if (!present.length) return null;
	return {
		authQueries: maxOrNull(present.map(mode => mode.authQueries)),
		businessQueries: maxOrNull(present.map(mode => mode.businessQueries)),
		bytes: Math.max(...present.map(mode => mode.bytes)),
		caches: [...new Set(present.flatMap(mode => mode.caches))].sort(),
		errors: [...new Set(present.flatMap(mode => mode.errors))],
		maxMs: round(Math.max(...present.map(mode => mode.maxMs ?? 0))),
		medianMs: medianOf(present.map(mode => mode.medianMs)),
		p95Ms: medianOf(present.map(mode => mode.p95Ms)),
		queries: maxOrNull(present.map(mode => mode.queries)),
		samples: present.reduce((sum, mode) => sum + mode.samples, 0),
		statuses: [...new Set(present.flatMap(mode => mode.statuses))].sort((a, b) => a - b),
	};
}

/** Median across repeated runs of the same route (host load makes single runs noisy). */
export function mergeRuns(runs: RouteResult[][]): (RouteResult & { runs: number })[] {
	const byKey = new Map<string, RouteResult[]>();
	for (const result of runs.flat()) {
		const key = `${result.method} ${result.template}`;
		byKey.set(key, [...(byKey.get(key) ?? []), result]);
	}
	return [...byKey.values()]
		.map(group => {
			const cold = mergeModes(group.map(item => item.cold))!;
			const hot = mergeModes(group.map(item => item.hot));
			return {
				...group[0]!,
				cold,
				failure: group.find(item => item.failure)?.failure ?? failureOf(cold, hot),
				hot,
				notModified: mergeModes(group.map(item => item.notModified)),
				runs: group.length,
			};
		})
		.toSorted((a, b) => a.template.localeCompare(b.template));
}
