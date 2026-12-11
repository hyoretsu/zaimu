import { queryRaw } from "~/shared/infra/sql";
import { normalizeTags } from "./tag-text";

export { normalizeTags } from "./tag-text";

export const tagEntityType = {
	creditPurchase: "CREDIT_PURCHASE",
	loan: "LOAN",
	recurringPayment: "RECURRING_PAYMENT",
	salary: "SALARY",
	subscription: "SUBSCRIPTION",
	transaction: "TRANSACTION",
} as const;

/**
 * Replaces the tags of the given entities. `userId` is the entity owner (never the acting editor), so a
 * shared editor's write keeps the assignment in the owner's tag space.
 */
export async function replaceEntityTags({
	entityIds,
	entityType,
	tags,
	userId,
}: {
	entityIds: readonly string[];
	entityType: string;
	tags: readonly string[];
	userId: string;
}) {
	const normalizedEntityIds = [...new Set(entityIds.filter(Boolean))];
	const normalizedTags = normalizeTags(tags);
	if (normalizedEntityIds.length === 0) return;

	await queryRaw(`DELETE FROM "TagAssignment" WHERE "entityType"=$1 AND "entityId"=ANY($2::varchar[])`, [
		entityType,
		normalizedEntityIds,
	]);
	if (normalizedTags.length === 0) return;

	await queryRaw(
		`INSERT INTO "TagAssignment" ("id","userId","tag","entityType","entityId")
 SELECT public.cuid2(),$1,tag,$2,entity FROM unnest($3::varchar[]) AS tag CROSS JOIN unnest($4::varchar[]) AS entity
 ON CONFLICT DO NOTHING`,
		[userId, entityType, normalizedTags, normalizedEntityIds],
	);
}

/** Tag texts per entity id, alphabetical. Credit entries resolve through their purchase. */
export async function getTagsByEntity(entityType: string, entityIds: readonly string[]) {
	const normalizedEntityIds = [...new Set(entityIds.filter(Boolean))];
	const tagsByEntity = new Map<string, string[]>();
	if (normalizedEntityIds.length === 0) return tagsByEntity;

	const rows =
		entityType === tagEntityType.creditPurchase
			? await queryRaw<{ entityId: string; tag: string }>(
					`SELECT source.id AS "entityId",assignment."tag" FROM unnest($1::varchar[]) AS source(id) LEFT JOIN "CreditEntryReference" reference ON reference."id"=source.id JOIN "TagAssignment" assignment ON assignment."entityId"=COALESCE(reference."purchaseId",source.id) AND assignment."entityType"='CREDIT_PURCHASE' ORDER BY assignment."tag" COLLATE "C"`,
					[normalizedEntityIds],
				)
			: await queryRaw<{ entityId: string; tag: string }>(
					`SELECT assignment."entityId",assignment."tag" FROM "TagAssignment" assignment WHERE assignment."entityType"=$1 AND assignment."entityId"=ANY($2::varchar[]) ORDER BY assignment."tag" COLLATE "C"`,
					[entityType, normalizedEntityIds],
				);
	for (const row of rows)
		tagsByEntity.set(row.entityId, [...(tagsByEntity.get(row.entityId) ?? []), row.tag]);
	return tagsByEntity;
}
