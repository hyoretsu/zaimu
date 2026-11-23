import type { DataShare, DataShareResourceType, DataShareRule } from "@/lib/api/data-shares";

export type CreatableKind = "BUDGET" | "FINANCIAL_ACCOUNT" | "LOAN" | "RECURRENCE";
export type CreatableAccountType =
	"CASH" | "CHECKING" | "CREDIT_CARD" | "CRYPTO" | "INVESTMENT" | "REWARDS" | "SAVINGS";

/**
 * What is already known about the record being created. `undefined` means "not chosen yet" and is treated
 * optimistically; `null` institution means the record explicitly has none.
 */
export interface CreateForDetail {
	accountType?: CreatableAccountType;
	institutionId?: null | string;
}

/** Crypto accounts have no resource-type share: only whole-account, institution and entity rules cover them. */
const accountResourceTypes: Record<CreatableAccountType, DataShareResourceType | null> = {
	CASH: "CHECKING_ACCOUNTS",
	CHECKING: "CHECKING_ACCOUNTS",
	CREDIT_CARD: "CREDIT_CARDS",
	CRYPTO: null,
	INVESTMENT: "INVESTMENTS",
	REWARDS: "REWARDS",
	SAVINGS: "SAVINGS",
};
const kindResourceTypes: Record<Exclude<CreatableKind, "FINANCIAL_ACCOUNT">, DataShareResourceType> = {
	BUDGET: "BUDGETS",
	LOAN: "LOANS",
	RECURRENCE: "RECURRING",
};

type Rule = Pick<DataShareRule, "institutionId" | "permission" | "resourceType" | "scope">;

function coversResourceType(rule: Rule, kind: CreatableKind, detail: CreateForDetail) {
	if (kind !== "FINANCIAL_ACCOUNT") return rule.resourceType === kindResourceTypes[kind];
	if (detail.accountType) return rule.resourceType === accountResourceTypes[detail.accountType];
	return (Object.values(accountResourceTypes) as (DataShareResourceType | null)[]).includes(
		rule.resourceType ?? null,
	);
}

function coversInstitution(rule: Rule, kind: CreatableKind, detail: CreateForDetail) {
	if (kind !== "FINANCIAL_ACCOUNT" || detail.accountType === "REWARDS") return false;
	if (detail.institutionId === undefined) return true;
	return detail.institutionId !== null && rule.institutionId === detail.institutionId;
}

function ruleCovers(rule: Rule, kind: CreatableKind, detail: CreateForDetail) {
	if (rule.permission !== "EDIT") return false;
	switch (rule.scope) {
		case "ALL":
			return true;
		case "RESOURCE_TYPE":
			return coversResourceType(rule, kind, detail);
		case "INSTITUTION":
			return coversInstitution(rule, kind, detail);
		// Entity and tag rules let the recipient edit existing records, never create new root entities.
		default:
			return false;
	}
}

/**
 * Mirrors the database rules deciding whether a recipient may create a new root record for the share's owner.
 * Unknown detail fields are optimistic so the owner stays selectable while the form is being filled.
 */
export function canCreateFor(
	share: Pick<DataShare, "rules">,
	kind: CreatableKind,
	detail: CreateForDetail = {},
): boolean {
	return share.rules.some(rule => ruleCovers(rule, kind, detail));
}
