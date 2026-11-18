import client from "./client-api";

export type DataSharePermission = "EDIT" | "VIEW";
export type DataShareScope = "ALL" | "ENTITY" | "INSTITUTION" | "RESOURCE_TYPE" | "TAG";
export type DataShareResourceType =
	| "BUDGETS"
	| "CHECKING_ACCOUNTS"
	| "CREDIT_CARDS"
	| "INVESTMENTS"
	| "LOANS"
	| "RECURRING"
	| "REWARDS"
	| "SAVINGS";
export type DataShareEntityType = "BUDGET" | "FINANCIAL_ACCOUNT" | "LOAN" | "RECURRENCE";
export type DataShareStatus = "ACCEPTED" | "DECLINED" | "PENDING" | "REVOKED";

export interface DataShareRuleInput {
	categoryId?: null | string;
	entityId?: null | string;
	entityType?: DataShareEntityType | null;
	institutionId?: null | string;
	permission: DataSharePermission;
	resourceType?: DataShareResourceType | null;
	scope: DataShareScope;
}
export interface DataShareRule extends Required<DataShareRuleInput> {
	id: string;
	/** Display name of the institution, entity or tag the rule points at. */
	label: null | string;
}
export interface DataShare {
	createdAt: string;
	id: string;
	ownerEmail: string;
	ownerId: string;
	ownerName: string;
	recipientEmail: string;
	recipientId: string;
	recipientName: string;
	respondedAt: null | string;
	revokedAt: null | string;
	rules: DataShareRule[];
	status: DataShareStatus;
}

const base = "/shares";
const shareUrl = (id: string, suffix = "") => `${base}/${encodeURIComponent(id)}${suffix}`;

export const dataShares = {
	accept: async (id: string) =>
		(await client<DataShare>({ method: "POST", url: shareUrl(id, "/accept") })).data,
	create: async (data: { recipientEmail: string; rules: DataShareRuleInput[] }) =>
		(await client<DataShare>({ data, method: "POST", url: base })).data,
	decline: async (id: string) =>
		(await client<DataShare>({ method: "POST", url: shareUrl(id, "/decline") })).data,
	list: async (signal?: AbortSignal) =>
		(await client<DataShare[]>({ method: "GET", signal, url: base })).data,
	removeRule: async (id: string, ruleId: string) =>
		(
			await client<DataShare>({
				method: "DELETE",
				url: `${shareUrl(id, "/rules")}/${encodeURIComponent(ruleId)}`,
			})
		).data,
	replaceRules: async (id: string, rules: DataShareRuleInput[]) =>
		(await client<DataShare>({ data: { rules }, method: "PUT", url: shareUrl(id, "/rules") })).data,
	revoke: async (id: string) =>
		(await client<DataShare>({ method: "POST", url: shareUrl(id, "/revoke") })).data,
};
