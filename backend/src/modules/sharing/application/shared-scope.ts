import type { ViewContext } from "~/modules/auth/view-context";

/**
 * SQL fragments that widen owner-scoped reads to data shared with the viewer.
 * `actor` and `owners` are placeholders (e.g. `$1`, `$2`) bound to `view.actorId` and
 * `view.ownerIds`; both are always referenced so callers bind the same values for every view. For
 * the own view each fragment collapses to the historical `"userId"=actor` predicate (plus a
 * constant check on `owners`), so existing query plans are unchanged.
 * The `zaimu_shared_*` SQL functions (migration 20261118T2010_data_sharing) are the single source
 * of truth for rule evaluation; never reimplement rule matching in TypeScript.
 */
export interface ScopeParams {
	actor: string;
	owners: string;
}

export const scopeValues = (view: ViewContext) => [view.actorId, view.ownerIds] as const;

const own = (alias: string, { actor, owners }: ScopeParams) =>
	`(${alias}."userId"=${actor} AND cardinality(${owners}::varchar[])>0)`;

const sharedIds = (fn: string, column: string, { actor, owners }: ScopeParams) =>
	`SELECT shared."${column}" FROM public.${fn}(${actor}) shared WHERE shared."ownerId"=ANY(${owners}::varchar[])`;

const scoped = (
	view: ViewContext,
	alias: string,
	params: ScopeParams,
	fn: string,
	column: string,
	idColumn = "id",
) =>
	view.includeShared
		? `(${alias}."userId"=${params.actor} OR ${alias}."${idColumn}" IN (${sharedIds(fn, column, params)}))`
		: own(alias, params);

/** FinancialAccount rows (accounts, cards' accounts, rewards). */
export const accountScopeSql = (view: ViewContext, alias: string, params: ScopeParams) =>
	scoped(view, alias, params, "zaimu_shared_accounts", "accountId");

/** Rows without `userId` keyed by a FinancialAccount column, e.g. `card."financialAccountId"`. */
export const accountIdScopeSql = (view: ViewContext, column: string, params: ScopeParams) =>
	`${column} IN (SELECT scope_account."id" FROM "FinancialAccount" scope_account WHERE ${accountScopeSql(view, "scope_account", params)})`;

/** Transactions and purchases tied to CreditCard ids. */
export const cardIdScopeSql = (view: ViewContext, column: string, params: ScopeParams) =>
	`${column} IN (SELECT scope_card."id" FROM "CreditCard" scope_card WHERE ${accountIdScopeSql(view, 'scope_card."financialAccountId"', params)})`;

export const loanScopeSql = (view: ViewContext, alias: string, params: ScopeParams) =>
	scoped(view, alias, params, "zaimu_shared_loans", "loanId");

export const budgetScopeSql = (view: ViewContext, alias: string, params: ScopeParams) =>
	scoped(view, alias, params, "zaimu_shared_budgets", "budgetId");

export const recurrenceScopeSql = (view: ViewContext, alias: string, params: ScopeParams) =>
	scoped(view, alias, params, "zaimu_shared_recurrences", "recurrenceId");

/** Transactions (`entityType` TRANSACTION) or credit purchases (CREDIT_PURCHASE). */
export const movementScopeSql = (
	view: ViewContext,
	alias: string,
	params: ScopeParams,
	kind: "TRANSACTION" | "CREDIT_PURCHASE" = "TRANSACTION",
) => {
	if (!view.includeShared) return own(alias, params);
	const accounts = sharedIds("zaimu_shared_accounts", "accountId", params);
	const cards = `SELECT card."id" FROM "CreditCard" card WHERE card."financialAccountId" IN (${accounts})`;
	const links =
		kind === "TRANSACTION"
			? [
					`${alias}."originFinancialAccountId" IN (${accounts})`,
					`${alias}."destinationFinancialAccountId" IN (${accounts})`,
					`${alias}."paymentCreditCardId" IN (${cards})`,
				]
			: [`${alias}."creditCardId" IN (${cards})`];
	return `(${alias}."userId"=${params.actor} OR (${alias}."userId"=ANY(${params.owners}::varchar[]) AND (${[
		...links,
		`${alias}."recurrenceId" IN (${sharedIds("zaimu_shared_recurrences", "recurrenceId", params)})`,
		`EXISTS (SELECT 1 FROM "TagAssignment" assignment WHERE assignment."entityType"='${kind}' AND assignment."entityId"=${alias}."id" AND (assignment."userId",assignment."tag") IN (SELECT tags."ownerId",tags."tag" FROM public.zaimu_shared_tags(${params.actor}) tags WHERE tags."ownerId"=ANY(${params.owners}::varchar[])))`,
	].join(" OR ")})))`;
};

/**
 * A transfer between two people is two linked rows kept in sync. When both are in the viewer's scope only one is
 * listed: the other person's row (the owner of the shared data), never the viewer's own copy; between two other
 * people, the one with the lower id. Returns an `AND ...` fragment (empty when the view has no shared data).
 */
export const linkedTwinHiddenSql = (view: ViewContext, alias: string, params: ScopeParams) =>
	view.includeShared
		? ` AND NOT EXISTS (SELECT 1 FROM "Transaction" twin WHERE twin."id"=${alias}."counterpartTransactionId" AND ${movementScopeSql(view, "twin", params)} AND (${alias}."userId"=${params.actor} OR (twin."userId"<>${params.actor} AND twin."id"<${alias}."id")))`
		: "";

/**
 * `'OWNER' | 'EDIT' | 'VIEW'` for a selected row. `entity` is the physical table name passed to
 * `zaimu_shared_access`; rows owned by the viewer short-circuit without calling it.
 */
export const accessSql = (alias: string, entity: string, params: Pick<ScopeParams, "actor">) =>
	`CASE WHEN ${alias}."userId"=${params.actor} THEN 'OWNER' WHEN public.zaimu_shared_access(${params.actor},'${entity}',to_jsonb(${alias})) THEN 'EDIT' ELSE 'VIEW' END`;

/** Cache parameters must include the view so shared and own reads never share entries. */
export const viewCacheParameters = <T extends object>(view: ViewContext, parameters: T) =>
	// A dedicated key: many callers already version their cache entries under `view`.
	view.includeShared ? { ...parameters, sharedView: view.key } : parameters;
