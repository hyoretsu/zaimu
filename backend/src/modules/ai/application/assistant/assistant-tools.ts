import { type TSchema, Type } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import type { LlmTool } from "../../domain/llm-provider";
import { fitRows, MAX_TOOL_ROWS, pickFields, sanitize } from "./tool-output";

/**
 * Reads an existing read-only route in-process, with the caller's own credentials and sharing view (the dispatcher
 * forwards the session and `X-Zaimu-View` of the original request), so scoping and caching stay those of the app.
 */
export type AssistantDispatch = (path: string) => Promise<unknown>;

/** Frontend screen the user can open to see the same data, per tool (used for citations). */
export const assistantToolRoutes: Record<string, string> = {
	get_card_statements: "/credit-cards",
	get_dashboard_summary: "/",
	get_debt_balances: "/debts",
	get_forecast: "/",
	get_period_comparison: "/",
	list_transactions: "/transactions",
};

const IsoDate = Type.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" });

const query = (params: Record<string, string | number | boolean | undefined>) => {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params))
		if (value !== undefined) search.set(key, String(value));
	const text = search.toString();
	return text ? `?${text}` : "";
};

/** Optional arguments arrive as null under strict tool schemas. */
const withoutNulls = (args: unknown) =>
	args && typeof args === "object"
		? Object.fromEntries(Object.entries(args).filter(([, value]) => value !== null))
		: {};

const defineTool = <S extends TSchema>(
	name: keyof typeof assistantToolRoutes,
	description: string,
	parameters: S,
	run: (args: S["static"]) => Promise<unknown>,
): LlmTool => ({
	description,
	handler: async raw => {
		const args = withoutNulls(raw);
		if (!Value.Check(parameters, args)) return { error: "invalid_arguments" };
		try {
			return await run(args as S["static"]);
		} catch {
			// Never leak route errors or content to the model.
			return { error: "unavailable" };
		}
	},
	name,
	parameters,
});

const money = (row: unknown, keys: string[]) => pickFields(row, keys);

const dashboardSummary = (dashboard: Record<string, unknown>) => ({
	accounts: fitRows(
		((dashboard.accounts as unknown[]) ?? []).map(account =>
			money(account, ["name", "type", "currency", "balance", "institutionName"]),
		),
	),
	balanceBreakdown: dashboard.balanceBreakdown ?? null,
	creditCards: fitRows(
		((dashboard.creditCards as unknown[]) ?? []).map(card =>
			money(card, ["name", "currency", "availableLimit"]),
		),
	),
	currency: dashboard.currency,
	debts: dashboard.debts ? pickFields(dashboard.debts, ["iOwe", "owedToMe", "net"]) : null,
	period: dashboard.period ?? null,
	projectedCashFlowUntilMonthEnd: dashboard.projectedCashFlowUntilMonthEnd ?? null,
	totalAvailableCredit: dashboard.totalAvailableCredit ?? null,
});

export const createAssistantTools = (dispatch: AssistantDispatch): LlmTool[] => [
	defineTool(
		"get_dashboard_summary",
		"Resumo do painel no período: saldos, receitas, despesas, saldo final, limite disponível dos cartões e dívidas. Sem datas usa o período padrão do painel.",
		Type.Object({ endDate: Type.Optional(IsoDate), startDate: Type.Optional(IsoDate) }),
		async args =>
			sanitize(
				dashboardSummary(
					(await dispatch(
						`/dashboard${query({ endDate: args.endDate, startDate: args.startDate })}`,
					)) as Record<string, unknown>,
				),
			),
	),
	defineTool(
		"get_period_comparison",
		"Compara períodos consecutivos (receitas, despesas, saldo inicial e final). O período base vem de startDate/endDate; periodsBefore/periodsAfter pedem períodos vizinhos.",
		Type.Object({
			endDate: Type.Optional(IsoDate),
			periodsAfter: Type.Optional(Type.Integer({ maximum: 3, minimum: 0 })),
			periodsBefore: Type.Optional(Type.Integer({ maximum: 12, minimum: 0 })),
			startDate: Type.Optional(IsoDate),
		}),
		async args =>
			fitRows(
				(
					(await dispatch(
						`/dashboard/comparison${query({
							endDate: args.endDate,
							periodsAfter: args.periodsAfter,
							periodsBefore: args.periodsBefore,
							startDate: args.startDate,
						})}`,
					)) as unknown[]
				).map(period =>
					money(period, [
						"startDate",
						"endDate",
						"income",
						"expenses",
						"net",
						"initialBalance",
						"endingBalance",
						"cardExpenses",
						"recurringIncome",
						"recurringExpenses",
					]),
				),
			),
	),
	defineTool(
		"list_transactions",
		`Lista movimentações (conta e cartão) com filtros; no máximo ${MAX_TOOL_ROWS} linhas, das mais recentes para as mais antigas. Use datas ISO.`,
		Type.Object({
			endDate: Type.Optional(IsoDate),
			limit: Type.Optional(Type.Integer({ maximum: MAX_TOOL_ROWS, minimum: 1 })),
			search: Type.Optional(Type.String({ maxLength: 100 })),
			source: Type.Optional(
				Type.Union([Type.Literal("CREDIT_CARD"), Type.Literal("FINANCIAL_ACCOUNT")]),
			),
			startDate: Type.Optional(IsoDate),
			tag: Type.Optional(Type.String({ maxLength: 50 })),
			type: Type.Optional(
				Type.Union([
					Type.Literal("EXPENSE"),
					Type.Literal("INCOME"),
					Type.Literal("REFUND"),
					Type.Literal("TRANSFER"),
				]),
			),
		}),
		async args => {
			const limit = args.limit ?? MAX_TOOL_ROWS;
			const page = (await dispatch(
				`/transactions${query({
					endDate: args.endDate,
					limit,
					search: args.search,
					source: args.source,
					startDate: args.startDate,
					tag: args.tag,
					type: args.type,
				})}`,
			)) as { days?: { date: string; transactions?: unknown[] }[]; hasMore?: boolean };
			const rows = (page.days ?? []).flatMap(day =>
				(day.transactions ?? []).map(transaction => ({
					date: day.date,
					...pickFields(transaction, [
						"description",
						"amount",
						"currency",
						"type",
						"storeName",
						"sourceName",
						"creditCardName",
						"currentInstallment",
						"installments",
						"tags",
					]),
				})),
			);
			return fitRows(rows, { hasMoreOnServer: Boolean(page.hasMore) });
		},
	),
	defineTool(
		"get_card_statements",
		"Faturas dos cartões de crédito (data de fechamento, vencimento, total, pago, em aberto, status). Sem cardName retorna os primeiros cartões; cardName filtra pelo nome.",
		Type.Object({
			cardName: Type.Optional(Type.String({ maxLength: 100 })),
			isPaid: Type.Optional(Type.Boolean()),
			limit: Type.Optional(Type.Integer({ maximum: 12, minimum: 1 })),
		}),
		async args => {
			const cards = (await dispatch("/credit-cards")) as Record<string, unknown>[];
			const wanted = args.cardName?.trim().toLocaleLowerCase();
			const selected = cards
				.filter(card =>
					wanted
						? String(card.accountName ?? "")
								.toLocaleLowerCase()
								.includes(wanted)
						: true,
				)
				.slice(0, 5);
			const rows = await Promise.all(
				selected.map(async card => {
					const page = (await dispatch(
						`/credit-cards/${encodeURIComponent(String(card.id))}/statements${query({
							isPaid: args.isPaid,
							limit: args.limit ?? 6,
						})}`,
					)) as { items?: unknown[] };
					return {
						card: pickFields(card, [
							"accountName",
							"currency",
							"creditLimit",
							"dueDay",
							"statementDay",
						]),
						limit: pickFields(card.limit, ["availableLimit", "usedLimit", "effectiveLimit"]),
						statements: (page.items ?? [])
							.slice(0, 12)
							.map(statement =>
								pickFields(statement, [
									"statementDate",
									"dueDate",
									"totalAmount",
									"paidAmount",
									"amountDue",
									"status",
									"isPaid",
									"isForecast",
								]),
							),
					};
				}),
			);
			return fitRows(rows);
		},
	),
	defineTool(
		"get_forecast",
		"Previsão de lançamentos futuros (recorrências, parcelas de empréstimo, faturas de cartão, movimentações futuras) até untilDate, e o fluxo de caixa projetado até o fim do mês.",
		Type.Object({ untilDate: Type.Optional(IsoDate) }),
		async args => {
			const dashboard = (await dispatch("/dashboard")) as {
				forecasts?: { date: string }[];
				projectedCashFlowUntilMonthEnd?: unknown;
			};
			const forecasts = (dashboard.forecasts ?? [])
				.filter(item => !args.untilDate || item.date <= args.untilDate)
				.map(item => pickFields(item, ["date", "name", "direction", "amount", "type"]));
			return fitRows(forecasts, {
				projectedCashFlowUntilMonthEnd: dashboard.projectedCashFlowUntilMonthEnd ?? null,
			});
		},
	),
	defineTool(
		"get_debt_balances",
		"Saldos de dívidas por pessoa (positivo: a pessoa deve ao usuário; negativo: o usuário deve) e totais por moeda.",
		Type.Object({}),
		async () => {
			const ledger = (await dispatch("/debts")) as {
				people?: unknown[];
				totalsByCurrency?: unknown[];
			};
			return fitRows(
				(ledger.people ?? []).map(person => pickFields(person, ["name", "balance", "balances"])),
				{
					totalsByCurrency: (ledger.totalsByCurrency ?? []).map(total =>
						pickFields(total, ["currency", "owedToMe", "iOwe", "net"]),
					),
				},
			);
		},
	),
];
