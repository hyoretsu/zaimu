import { describe, expect, test } from "bun:test";
import { server } from "~/server";
import { globalCacheWriteFor } from "~/shared/application/cache-invalidation";
import { isBatchAction } from "../../../../../../shared/batch-policy";
import { writeNamespaces } from "../data-consistency";

/**
 * Cached dashboard entries live until an event retires them. This contract walks every mutating route
 * that is registered on the real server and fails when one can change a dashboard entry without
 * retiring the `dashboard` namespace (per user, through the matrix) or the whole cache (global catalog).
 * New routes must either invalidate or be listed below with the reason the dashboard never reads the data.
 */
interface Exception {
	method?: string;
	pattern: RegExp;
	reason: string;
}

const exceptions: Exception[] = [
	{ pattern: /^\/telemetry\/traces$/, reason: "Recebe spans do cliente; não grava dados financeiros." },
	{
		method: "POST",
		pattern: /^\/batch$/,
		reason: "Cada operação do lote é despachada pela mesma cadeia de handlers e é cercada e invalidada individualmente (plugin).",
	},
	{
		pattern: /^\/notifications\/devices(?:\/|$)/,
		reason: "Tokens de push do dispositivo; o dashboard não os lê.",
	},
	{
		pattern: /^\/admin\/users\/[^/]+\/promote$/,
		reason: "Altera o papel administrativo; nenhum cálculo do dashboard depende do papel.",
	},
	{
		pattern: /^\/time-format-preferences$/,
		reason: "Preferência só de apresentação do relógio; o backend nunca a lê (grep em backend/src).",
	},
	{
		pattern: /^\/stores\/$/,
		reason: "Catálogo de lojas: aparece em listas de lançamentos, não no dashboard (nenhuma leitura de Store).",
	},
	{
		pattern: /^\/crypto-networks(?:\/|$)/,
		reason: "Catálogo de redes cripto (nomes e metadados); o dashboard só carrega o id da rede.",
	},
	{
		pattern: /^\/bank-sync\/connections(?:\/|$)|^\/bank-sync\/$/,
		reason: "Conexões e vínculos com o provedor; nenhum dado do dashboard. Os registros importados são gravados pelo worker com cerca (withWorkerCacheWrite).",
	},
	{
		method: "POST",
		pattern: /^\/webhooks\/[^/]+$/,
		reason: "Webhooks de provedores só enfileiram sinais (outbox); a gravação ocorre no worker, cercada e invalidada ao terminar.",
	},
	{
		method: "POST",
		pattern: /^\/bank-sync\/sync$/,
		reason: "Só enfileira uma execução; a gravação ocorre no worker, cercada e invalidada ao terminar.",
	},
	{
		method: "POST",
		pattern: /^\/financial-history\/collections$/,
		reason: "Só registra demanda de coleta (a mesma chamada que o cálculo do dashboard já faz); o progresso e as cotações chegam pelo worker, que gera a invalidação global ao concluir cada unidade.",
	},
	{
		pattern: /^\/ai\//,
		reason: "Consentimento de IA, sugestões e uso do provedor; só lê dados financeiros e o dashboard nunca lê AiUsage, AiSuggestionCache nem o consentimento.",
	},
	{
		pattern: /^\/upgrades\//,
		reason: "Registro de migração de identificadores/arquivo de provas de dívida; não alimenta o dashboard.",
	},
	{
		method: "POST",
		pattern: /^\/loans\/[^/]+\/simulate$/,
		reason: "Prévia de cálculo sem escrita (ver readOnlyWrites).",
	},
];

const sample = (path: string) => path.replace(/:[^/]+/g, "sample-id");
const routes = server.routes
	.filter(route => !["GET", "HEAD", "OPTIONS", "ALL"].includes(route.method))
	.map(route => ({ method: route.method, path: sample(route.path) }));
const exception = (route: { method: string; path: string }) =>
	exceptions.find(
		entry => (!entry.method || entry.method === route.method) && entry.pattern.test(route.path),
	);
const invalidatesDashboard = (route: { method: string; path: string }) =>
	writeNamespaces(route.path).includes("dashboard") ||
	Boolean(globalCacheWriteFor(route.method, route.path));

describe("dashboard cache invalidation contract", () => {
	test("the walk sees the registered mutating routes", () => {
		expect(routes.length).toBeGreaterThan(100);
		expect(routes.some(route => route.path === "/transactions/")).toBe(true);
	});

	test("every mutating route retires the dashboard, retires everything, or is a justified exception", () => {
		const uncovered = routes
			.filter(route => !invalidatesDashboard(route) && !exception(route))
			.map(route => `${route.method} ${route.path}`);
		expect(uncovered).toEqual([]);
	});

	test("negative control: an unregistered write path is reported", () => {
		const route = { method: "POST", path: "/new-feature/items" };
		expect(!invalidatesDashboard(route) && !exception(route)).toBe(true);
	});

	test("the exception list stays minimal and current", () => {
		const registered = routes.map(route => `${route.method} ${route.path}`);
		const stale = exceptions.filter(
			entry =>
				!routes.some(
					route =>
						entry.pattern.test(route.path) && (!entry.method || entry.method === route.method),
				),
		);
		expect(stale.map(entry => entry.pattern.source)).toEqual([]);
		const redundant = routes.filter(route => exception(route) && invalidatesDashboard(route));
		expect(redundant.map(route => `${route.method} ${route.path}`)).toEqual([]);
		expect(registered.length).toBeGreaterThan(0);
	});

	test("global catalog writes retire every cache instead of a single user", () => {
		for (const route of [
			["POST", "/admin/yield-calendar/countries/BR/coverage/2027"],
			["POST", "/admin/yield-calendar/countries/BR/coverage/2027/confirm"],
			["PUT", "/admin/yield-calendar/countries/BR"],
			["PUT", "/admin/yield-calendar/currencies/BRL"],
			["DELETE", "/admin/yield-calendar/countries/BR"],
			["POST", "/admin/yield-calendar/countries/BR/holidays"],
			["PUT", "/admin/yield-calendar/holidays/h1"],
			["DELETE", "/admin/yield-calendar/holidays/h1"],
			["POST", "/admin/taxes"],
			["PUT", "/admin/taxes/t1"],
			["PATCH", "/admin/taxes/t1"],
			["POST", "/financial-institutions/review/proposals/p1"],
			["PATCH", "/financial-institutions/i1"],
		] as const)
			expect(globalCacheWriteFor(route[0], route[1])?.scope).toBe("always");
		for (const path of [
			"/financial-institutions",
			"/financial-institutions/i1/policies",
			"/financial-institutions/i1/profiles",
			"/financial-institutions/i1/update-proposal",
		])
			expect(globalCacheWriteFor("POST", path)?.scope).toBe("admin");
		expect(globalCacheWriteFor("POST", "/financial-institutions/i1/profile-history")).toBeUndefined();
		expect(globalCacheWriteFor("PUT", "/financial-institutions/i1/profile-periods")).toBeUndefined();
	});

	test("personal calendar preferences retire every namespace of the user, shares included", () => {
		for (const path of [
			"/country-preferences",
			"/time-zone-preferences",
			"/invoice-payment-preferences",
		]) {
			const namespaces = writeNamespaces(path);
			expect(namespaces).toContain("dashboard");
			expect(namespaces).toContain("accounts:yields");
			expect(namespaces).toContain("credit-cards:statements");
		}
	});

	test("batch only dispatches actions of routes that the contract covers", () => {
		const batchable = routes.filter(route => isBatchAction(route.method, route.path));
		expect(batchable.length).toBeGreaterThan(5);
		for (const route of batchable)
			expect(
				invalidatesDashboard(route) || exception(route) || route.path.includes("categories"),
			).toBeTruthy();
	});
});
