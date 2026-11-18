import type { ViewContext } from "~/modules/auth/view-context";
import { accessSql, accountScopeSql } from "~/modules/sharing/application/shared-scope";
import { cardRuleValuesSql } from "./institution-card-rules";

const contextSql = (scope: string) => `
WITH account_context AS MATERIALIZED (
 SELECT account.*, CASE WHEN account.type='CREDIT_CARD' THEN ${cardRuleValuesSql("account")} ELSE NULL END AS resolved_card_rules
 FROM "FinancialAccount" account WHERE ${scope}
)
SELECT to_jsonb(account) - 'balance' - 'resolved_card_rules' || jsonb_build_object('ownerId', account."userId", 'access', ${accessSql("account", "FinancialAccount", { actor: "$1" })}) AS account, to_jsonb(institution) - 'createdAt' - 'creditRefundPolicy' - 'normalizedName' - 'updatedAt' - 'userId' AS institution,
 (to_jsonb(card) - 'createdAt' - 'updatedAt') || account.resolved_card_rules AS card, (to_jsonb(rewards) - 'createdAt' - 'updatedAt') AS rewards
FROM account_context account
LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
LEFT JOIN "CreditCard" card ON card."financialAccountId" = account."id"
LEFT JOIN "RewardsAccount" rewards ON rewards."financialAccountId" = account."id"
ORDER BY account."name", account."id"`;

// Resolve expensive rules before outer joins can multiply the planner's row estimate.
/** Own accounts only; binds `$1 = userId`. */
export const financialAccountContextSql = contextSql(`account."userId"=$1`);

/** Accounts visible in the view; binds `$1 = actorId` and `$2 = ownerIds`. */
export const scopedFinancialAccountContextSql = (view: ViewContext) =>
	contextSql(accountScopeSql(view, "account", { actor: "$1", owners: "$2" }));
