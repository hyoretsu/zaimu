import { createEventEnvelope } from "~/shared/application/events";
import { HttpException } from "~/shared/errors";
import { PostgresOutbox } from "~/shared/infra/outbox";
import { queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { type NormalizedShareRule, normalizeShareRules } from "../domain/share-rules";
import type {
	CreateDataShareDTO,
	DataShareColorDTO,
	DataShareReturn,
	DataShareRuleDTO,
	DataShareRuleReturn,
} from "../infra/DataSharesDTO";

const outbox = new PostgresOutbox();
const timestamp = (column: string) => `to_char(${column},'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

type ShareRow = Omit<DataShareReturn, "rules">;

export async function listDataShares(userId: string): Promise<DataShareReturn[]> {
	const shares = await queryRaw<ShareRow>(
		`SELECT share."id",share."ownerId",share."recipientId",share."status",
			owner."name" AS "ownerName",owner."email" AS "ownerEmail",
			recipient."name" AS "recipientName",share."recipientColor",recipient."email" AS "recipientEmail",
			${timestamp('share."createdAt"')} AS "createdAt",${timestamp('share."respondedAt"')} AS "respondedAt",${timestamp('share."revokedAt"')} AS "revokedAt"
		FROM "DataShare" share JOIN "user" owner ON owner."id"=share."ownerId" JOIN "user" recipient ON recipient."id"=share."recipientId"
		WHERE share."ownerId"=$1 OR share."recipientId"=$1
		ORDER BY CASE share."status" WHEN 'PENDING' THEN 0 WHEN 'ACCEPTED' THEN 1 ELSE 2 END,share."createdAt" DESC,share."id"`,
		[userId],
	);
	if (!shares.length) return [];
	const rules = await queryRaw<DataShareRuleReturn & { shareId: string }>(
		`SELECT rule."id",rule."shareId",rule."scope",rule."resourceType",rule."institutionId",rule."entityType",rule."entityId",rule."tag",rule."permission",
			COALESCE(institution."name",account."name",card_institution."name",loan."lender",budget."name",recurrence."name",rule."tag") AS "label"
		FROM "DataShareRule" rule
		LEFT JOIN "FinancialInstitution" institution ON institution."id"=rule."institutionId"
		LEFT JOIN "FinancialAccount" account ON rule."entityType"='FINANCIAL_ACCOUNT' AND account."id"=rule."entityId"
		LEFT JOIN "FinancialInstitution" card_institution ON account."name" IS NULL AND card_institution."id"=account."institutionId"
		LEFT JOIN "Loan" loan ON rule."entityType"='LOAN' AND loan."id"=rule."entityId"
		LEFT JOIN "MonthlyBudget" budget ON rule."entityType"='BUDGET' AND budget."id"=rule."entityId"
		LEFT JOIN "Recurrence" recurrence ON rule."entityType"='RECURRENCE' AND recurrence."id"=rule."entityId"
		WHERE rule."shareId"=ANY($1::varchar[])
		ORDER BY CASE rule."scope" WHEN 'ALL' THEN 0 WHEN 'RESOURCE_TYPE' THEN 1 WHEN 'INSTITUTION' THEN 2 WHEN 'ENTITY' THEN 3 ELSE 4 END,rule."resourceType","label",rule."id"`,
		[shares.map(share => share.id)],
	);
	return shares.map(share => ({
		...share,
		rules: rules.filter(rule => rule.shareId === share.id).map(({ shareId: _, ...rule }) => rule),
	}));
}

async function findShare(userId: string, id: string) {
	const share = (await listDataShares(userId)).find(row => row.id === id);
	if (!share) throw new HttpException("Compartilhamento não encontrado", 404);
	return share;
}

const ruleTargetTables = {
	FINANCIAL_ACCOUNT: ["FinancialAccount", "Conta financeira não encontrada"],
	LOAN: ["Loan", "Empréstimo não encontrado"],
	RECURRENCE: ["Recurrence", "Recorrência não encontrada"],
} as const;

/** Rules may only point at rows the sharer owns; shared EDIT access to someone else's data does not count. */
async function assertRuleTargets(ownerId: string, rules: readonly NormalizedShareRule[]) {
	const assertOwned = async (table: string, id: string, message: string, extra = "") => {
		const rows = await queryRaw(`SELECT 1 FROM "${table}" WHERE "id"=$1 AND "userId"=$2${extra}`, [
			id,
			ownerId,
		]);
		if (!rows.length) throw new HttpException(message, 404);
	};
	for (const rule of rules) {
		if (rule.institutionId) {
			const rows = await queryRaw(
				`SELECT 1 FROM "FinancialInstitution" WHERE "id"=$1 AND ("userId" IS NULL OR "userId"=$2)`,
				[rule.institutionId, ownerId],
			);
			if (!rows.length) throw new HttpException("Instituição não encontrada", 404);
		}
		if (rule.entityType === "BUDGET")
			await assertOwned(
				"MonthlyBudget",
				rule.entityId!,
				"Orçamento não encontrado",
				' AND "deletedAt" IS NULL',
			);
		else if (rule.entityType) {
			const [table, message] = ruleTargetTables[rule.entityType];
			await assertOwned(table, rule.entityId!, message);
		}
	}
}

async function insertRules(shareId: string, rules: readonly NormalizedShareRule[]) {
	for (const rule of rules)
		await queryRaw(
			`INSERT INTO "DataShareRule" ("id","shareId","scope","resourceType","institutionId","entityType","entityId","tag","permission") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			[
				crypto.randomUUID(),
				shareId,
				rule.scope,
				rule.resourceType,
				rule.institutionId,
				rule.entityType,
				rule.entityId,
				rule.tag,
				rule.permission,
			],
		);
}

type ShareEvent = "PENDING" | "ACCEPTED" | "DECLINED" | "REVOKED" | "RULES_CHANGED";

async function notify(share: DataShareReturn, event: ShareEvent, actorId: string) {
	const userId = actorId === share.ownerId ? share.recipientId : share.ownerId;
	await queryRaw(
		`INSERT INTO "AppNotification" ("id","userId","type","payload") VALUES ($1,$2,'DATA_SHARE',$3::json)`,
		[crypto.randomUUID(), userId, JSON.stringify({ event, shareId: share.id })],
	);
	await outbox.append(
		createEventEnvelope({
			aggregateId: share.id,
			aggregateType: "dataShare",
			correlationId: share.id,
			eventType: event.toLowerCase(),
			payload: {},
			userIds: [share.ownerId, share.recipientId],
		}),
	);
}

const lockPair = async (ownerId: string, recipientId: string) => {
	for (const id of [ownerId, recipientId].sort())
		await queryRaw(`SELECT pg_advisory_xact_lock(hashtextextended('data-share:'||$1,0))`, [id]);
};

export async function createDataShare(ownerId: string, body: CreateDataShareDTO) {
	return withRawTransaction(async () => {
		const recipients = await queryRaw<{ id: string }>(
			`SELECT "id" FROM "user" WHERE lower("email")=lower($1) AND "emailVerified"=true`,
			[body.recipientEmail.trim()],
		);
		const recipientId = recipients[0]?.id;
		if (!recipientId)
			throw new HttpException("Informe o e-mail verificado de uma conta Zaimu existente.", 400);
		if (recipientId === ownerId)
			throw new HttpException("Escolha outra conta Zaimu para compartilhar.", 400);
		const rules = normalizeShareRules(body.rules);
		await assertRuleTargets(ownerId, rules);
		await lockPair(ownerId, recipientId);
		const active = await queryRaw(
			`SELECT 1 FROM "DataShare" WHERE "ownerId"=$1 AND "recipientId"=$2 AND "status" IN ('PENDING','ACCEPTED')`,
			[ownerId, recipientId],
		);
		if (active.length)
			throw new HttpException(
				"Você já compartilha dados com esta pessoa. Edite as regras do compartilhamento existente.",
				409,
			);
		const id = crypto.randomUUID();
		await queryRaw(`INSERT INTO "DataShare" ("id","ownerId","recipientId") VALUES ($1,$2,$3)`, [
			id,
			ownerId,
			recipientId,
		]);
		await insertRules(id, rules);
		const share = await findShare(ownerId, id);
		await notify(share, "PENDING", ownerId);
		return share;
	});
}

export async function respondDataShare(userId: string, id: string, action: "ACCEPTED" | "DECLINED") {
	return withRawTransaction(async () => {
		const initial = await findShare(userId, id);
		if (initial.recipientId !== userId) throw new HttpException("Compartilhamento não encontrado", 404);
		await lockPair(initial.ownerId, initial.recipientId);
		const share = await findShare(userId, id);
		if (share.status === action) return share;
		if (share.status !== "PENDING")
			throw new HttpException("Este convite já foi respondido ou encerrado.", 409);
		// Declining leaves no trace: the invitation disappears from both people's lists.
		if (action === "DECLINED") {
			const declined = { ...share, status: action } as DataShareReturn;
			await notify(declined, action, userId);
			await queryRaw(`DELETE FROM "DataShareRule" WHERE "shareId"=$1`, [id]);
			await queryRaw(`DELETE FROM "DataShare" WHERE "id"=$1`, [id]);
			return declined;
		}
		await queryRaw(
			`UPDATE "DataShare" SET "status"=$1,"respondedAt"=now(),"updatedAt"=now() WHERE "id"=$2`,
			[action, id],
		);
		const result = await findShare(userId, id);
		await notify(result, action, userId);
		return result;
	});
}

/** Either side ends a pending or accepted share; access stops on the next request. */
export async function revokeDataShare(userId: string, id: string) {
	return withRawTransaction(async () => {
		const initial = await findShare(userId, id);
		await lockPair(initial.ownerId, initial.recipientId);
		const share = await findShare(userId, id);
		if (share.status === "REVOKED" || share.status === "DECLINED") return share;
		await queryRaw(
			`UPDATE "DataShare" SET "status"='REVOKED',"revokedAt"=now(),"revokedById"=$2,"updatedAt"=now() WHERE "id"=$1`,
			[id, userId],
		);
		const result = await findShare(userId, id);
		await notify(result, "REVOKED", userId);
		return result;
	});
}

/** The colour is the recipient's personal label for the sharer, so only the recipient may change it. */
export async function setDataShareColor(userId: string, id: string, color: DataShareColorDTO["color"]) {
	return withRawTransaction(async () => {
		const share = await findShare(userId, id);
		if (share.recipientId !== userId) throw new HttpException("Compartilhamento não encontrado", 404);
		await queryRaw(`UPDATE "DataShare" SET "recipientColor"=$2 WHERE "id"=$1`, [
			id,
			color?.toLowerCase() ?? null,
		]);
		return findShare(userId, id);
	});
}

async function findOwnedActiveShare(ownerId: string, id: string) {
	const share = await findShare(ownerId, id);
	if (share.ownerId !== ownerId) throw new HttpException("Compartilhamento não encontrado", 404);
	if (share.status !== "PENDING" && share.status !== "ACCEPTED")
		throw new HttpException("Este compartilhamento já foi encerrado.", 409);
	return share;
}

export async function replaceDataShareRules(ownerId: string, id: string, input: readonly DataShareRuleDTO[]) {
	return withRawTransaction(async () => {
		const initial = await findOwnedActiveShare(ownerId, id);
		await lockPair(initial.ownerId, initial.recipientId);
		const rules = normalizeShareRules(input);
		await assertRuleTargets(ownerId, rules);
		await queryRaw(`DELETE FROM "DataShareRule" WHERE "shareId"=$1`, [id]);
		await insertRules(id, rules);
		await queryRaw(`UPDATE "DataShare" SET "updatedAt"=now() WHERE "id"=$1`, [id]);
		const share = await findShare(ownerId, id);
		await notify(share, "RULES_CHANGED", ownerId);
		return share;
	});
}

/** Removing the last rule ends the share, since an empty share grants nothing. */
export async function removeDataShareRule(ownerId: string, id: string, ruleId: string) {
	return withRawTransaction(async () => {
		const initial = await findOwnedActiveShare(ownerId, id);
		await lockPair(initial.ownerId, initial.recipientId);
		if (!initial.rules.some(rule => rule.id === ruleId))
			throw new HttpException("Regra não encontrada", 404);
		if (initial.rules.length === 1) return revokeDataShare(ownerId, id);
		await queryRaw(`DELETE FROM "DataShareRule" WHERE "id"=$1 AND "shareId"=$2`, [ruleId, id]);
		await queryRaw(`UPDATE "DataShare" SET "updatedAt"=now() WHERE "id"=$1`, [id]);
		const share = await findShare(ownerId, id);
		await notify(share, "RULES_CHANGED", ownerId);
		return share;
	});
}

/** Users whose cached views include data of `userId`, or whose data `userId` can see. */
export async function shareAffectedUserIds(userId: string) {
	const rows = await queryRaw<{ userId: string }>(
		`WITH owners AS (
			SELECT "ownerId" AS id FROM "DataShare" WHERE "recipientId"=$1 AND "status"='ACCEPTED'
			UNION SELECT $1::varchar
		)
		SELECT share."recipientId" AS "userId" FROM "DataShare" share WHERE share."status"='ACCEPTED' AND share."ownerId" IN (SELECT id FROM owners)
		UNION SELECT id FROM owners`,
		[userId],
	);
	return rows.map(row => row.userId).filter(id => id !== userId);
}

/** Recipients whose cached views include data written by any of `ownerIds` (accepted shares only). */
export async function shareRecipientIds(ownerIds: readonly string[]) {
	if (ownerIds.length === 0) return [];
	const rows = await queryRaw<{ userId: string }>(
		`SELECT DISTINCT "recipientId" AS "userId" FROM "DataShare" WHERE "status"='ACCEPTED' AND "ownerId"=ANY($1::varchar[])`,
		[[...new Set(ownerIds)]],
	);
	return rows.map(row => row.userId);
}
