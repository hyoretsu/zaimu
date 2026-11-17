import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { accessSql, accountIdScopeSql, scopeValues } from "~/modules/sharing/application/shared-scope";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";

export type CardAccess = "EDIT" | "OWNER" | "VIEW";

/**
 * Owner of a card the view can read. The own view keeps the historical owner-scoped loaders (they
 * raise 404 for foreign cards), so it costs no extra query; shared views resolve the owner and the
 * viewer's access through the sharing rules and hide cards outside them.
 */
export async function resolveCardOwner(view: ViewContext, cardId: string) {
	if (!view.includeShared) return view.actorId;
	return (await resolveVisibleCard(view, cardId)).ownerId;
}

export async function resolveVisibleCard(view: ViewContext, cardId: string) {
	const params = { actor: "$1", owners: "$2" };
	const [card] = await queryRaw<{ access: CardAccess; ownerId: string }>(
		`SELECT account."userId" AS "ownerId", ${accessSql("account", "FinancialAccount", params)} AS "access"
FROM "CreditCard" card JOIN "FinancialAccount" account ON account."id"=card."financialAccountId"
WHERE card."id"=$3 AND ${accountIdScopeSql(view, 'card."financialAccountId"', params)}`,
		[...scopeValues(view), cardId],
	);
	if (!card) throw new HttpException("Cartão não encontrado", 404);
	return card;
}

export const defaultView = (userId: string, view?: ViewContext) => view ?? ownView(userId);
