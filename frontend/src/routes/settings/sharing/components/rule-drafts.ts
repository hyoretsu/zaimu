import type {
	DataShareEntityType,
	DataSharePermission,
	DataShareResourceType,
	DataShareRule,
	DataShareRuleInput,
	DataShareScope,
} from "@/lib/api/data-shares";

/** A row of the rules editor: one scope and permission with every target picked for it. */
export interface RuleDraft {
	key: string;
	permission: DataSharePermission;
	scope: DataShareScope;
	/** Resource types, institution ids, `ENTITY_TYPE:id` pairs or tag ids, depending on the scope. */
	targets: string[];
}

export const newDraft = (): RuleDraft => ({
	key: crypto.randomUUID(),
	permission: "VIEW",
	scope: "ALL",
	targets: [],
});

const entityTarget = (type: DataShareEntityType, id: string) => `${type}:${id}`;

export function draftsFromRules(rules: readonly DataShareRule[]): RuleDraft[] {
	const groups = new Map<string, RuleDraft>();
	for (const rule of rules) {
		const id = `${rule.scope}:${rule.permission}`;
		const group = groups.get(id) ?? {
			key: id,
			permission: rule.permission,
			scope: rule.scope,
			targets: [],
		};
		const target =
			rule.scope === "RESOURCE_TYPE"
				? rule.resourceType
				: rule.scope === "INSTITUTION"
					? rule.institutionId
					: rule.scope === "TAG"
						? rule.categoryId
						: rule.scope === "ENTITY" && rule.entityType && rule.entityId
							? entityTarget(rule.entityType, rule.entityId)
							: null;
		if (target) group.targets.push(target);
		groups.set(id, group);
	}
	return [...groups.values()];
}

/** Drafts that cannot become rules yet (no target picked) are reported by `isDraftComplete`. */
export const isDraftComplete = (draft: RuleDraft) => draft.scope === "ALL" || draft.targets.length > 0;

export function rulesFromDrafts(drafts: readonly RuleDraft[]): DataShareRuleInput[] {
	return drafts.flatMap(({ permission, scope, targets }): DataShareRuleInput[] => {
		if (scope === "ALL") return [{ permission, scope }];
		return targets.map(target => {
			if (scope === "RESOURCE_TYPE")
				return { permission, resourceType: target as DataShareResourceType, scope };
			if (scope === "INSTITUTION") return { institutionId: target, permission, scope };
			if (scope === "TAG") return { categoryId: target, permission, scope };
			const [entityType, ...rest] = target.split(":");
			return {
				entityId: rest.join(":"),
				entityType: entityType as DataShareEntityType,
				permission,
				scope,
			};
		});
	});
}
