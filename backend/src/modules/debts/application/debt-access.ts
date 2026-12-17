import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";

export type DebtAccessLevel = "EDIT" | "VIEW";

/**
 * Debts are not a shareable resource type: another person's ledger is reachable only through an accepted
 * share carrying an "everything" rule, and it can be changed only when that rule allows editing.
 */
export async function hasDebtShare(ownerId: string, recipientId: string, level: DebtAccessLevel) {
	if (ownerId === recipientId) return true;
	const rows = await queryRaw(
		`SELECT 1 FROM "DataShare" share JOIN "DataShareRule" rule ON rule."shareId"=share."id"
		WHERE share."ownerId"=$1 AND share."recipientId"=$2 AND share."status"='ACCEPTED' AND rule."scope"='ALL'
		AND ($3 = 'VIEW' OR rule."permission"='EDIT') LIMIT 1`,
		[ownerId, recipientId, level],
	);
	return rows.length > 0;
}

/** Resolves whose ledger the actor works on: their own, or the owner's when an everything rule allows `level`. */
export async function requireDebtLedgerOwner(
	actorId: string,
	ownerId: string | undefined,
	level: DebtAccessLevel,
) {
	if (!ownerId || ownerId === actorId) return actorId;
	if (await hasDebtShare(ownerId, actorId, level)) return ownerId;
	if (level === "EDIT" && (await hasDebtShare(ownerId, actorId, "VIEW")))
		throw new HttpException("Sem permissão para alterar as dívidas desta conta", 403);
	throw new HttpException("Compartilhamento não encontrado", 404);
}

/** Creators (other than the viewer) whose manual debts the viewer may change through an everything/edit share. */
export async function listEditableDebtCreators(viewerId: string, creatorIds: readonly string[]) {
	const others = [...new Set(creatorIds)].filter(id => id !== viewerId);
	if (!others.length) return new Set<string>();
	const rows = await queryRaw<{ ownerId: string }>(
		`SELECT DISTINCT share."ownerId" FROM "DataShare" share JOIN "DataShareRule" rule ON rule."shareId"=share."id"
		WHERE share."recipientId"=$1 AND share."ownerId"=ANY($2::varchar[]) AND share."status"='ACCEPTED'
		AND rule."scope"='ALL' AND rule."permission"='EDIT'`,
		[viewerId, others],
	);
	return new Set(rows.map(row => row.ownerId));
}

/** A manual debt may be changed by its creator, or by whoever its creator lets edit everything. */
export async function canEditDebtEvent(viewerId: string, event: { createdByUserId: string; kind: string }) {
	if (event.kind !== "ORIGIN") return false;
	if (event.createdByUserId === viewerId) return true;
	return (await listEditableDebtCreators(viewerId, [event.createdByUserId])).has(event.createdByUserId);
}
