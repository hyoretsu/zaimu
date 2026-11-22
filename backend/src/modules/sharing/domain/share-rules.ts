import { normalizeTagText } from "~/modules/tags/application/tag-text";
import { HttpException } from "~/shared/errors";
import type { DataShareRuleDTO } from "../infra/DataSharesDTO";

export interface NormalizedShareRule {
	entityId: string | null;
	entityType: NonNullable<DataShareRuleDTO["entityType"]> | null;
	institutionId: string | null;
	permission: DataShareRuleDTO["permission"];
	resourceType: NonNullable<DataShareRuleDTO["resourceType"]> | null;
	scope: DataShareRuleDTO["scope"];
	tag: string | null;
}

const invalid = () => new HttpException("Regra de compartilhamento inválida.", 400);

/** Keeps only the target field of each scope and merges duplicates, EDIT winning over VIEW. */
export function normalizeShareRules(rules: readonly DataShareRuleDTO[]): NormalizedShareRule[] {
	const merged = new Map<string, NormalizedShareRule>();
	for (const rule of rules) {
		const normalized: NormalizedShareRule = {
			entityId: null,
			entityType: null,
			institutionId: null,
			permission: rule.permission,
			resourceType: null,
			scope: rule.scope,
			tag: null,
		};
		if (rule.scope === "RESOURCE_TYPE") {
			if (!rule.resourceType) throw invalid();
			normalized.resourceType = rule.resourceType;
		} else if (rule.scope === "INSTITUTION") {
			if (!rule.institutionId) throw invalid();
			normalized.institutionId = rule.institutionId;
		} else if (rule.scope === "ENTITY") {
			if (!rule.entityType || !rule.entityId) throw invalid();
			normalized.entityType = rule.entityType;
			normalized.entityId = rule.entityId;
		} else if (rule.scope === "TAG") {
			const tag = rule.tag ? normalizeTagText(rule.tag) : "";
			if (!tag) throw invalid();
			normalized.tag = tag;
		}
		const key = [
			normalized.scope,
			normalized.resourceType,
			normalized.institutionId,
			normalized.entityType,
			normalized.entityId,
			normalized.tag,
		].join(":");
		const existing = merged.get(key);
		if (!existing || normalized.permission === "EDIT") merged.set(key, normalized);
	}
	return [...merged.values()];
}
