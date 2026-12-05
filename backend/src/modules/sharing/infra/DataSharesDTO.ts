import { t } from "elysia";
import { TagText } from "~/modules/tags/infra/elysia/TagsDTO";

export const DataShareStatus = t.Union([
	t.Literal("PENDING"),
	t.Literal("ACCEPTED"),
	t.Literal("DECLINED"),
	t.Literal("REVOKED"),
]);
export const DataShareScope = t.Union([
	t.Literal("ALL"),
	t.Literal("RESOURCE_TYPE"),
	t.Literal("INSTITUTION"),
	t.Literal("ENTITY"),
	t.Literal("TAG"),
]);
export const DataShareResourceType = t.Union([
	t.Literal("CHECKING_ACCOUNTS"),
	t.Literal("SAVINGS"),
	t.Literal("INVESTMENTS"),
	t.Literal("CREDIT_CARDS"),
	t.Literal("REWARDS"),
	t.Literal("LOANS"),
	t.Literal("BUDGETS"),
	t.Literal("RECURRING"),
]);
export const DataShareEntityType = t.Union([
	t.Literal("FINANCIAL_ACCOUNT"),
	t.Literal("LOAN"),
	t.Literal("BUDGET"),
	t.Literal("RECURRENCE"),
]);
export const DataSharePermission = t.Union([t.Literal("VIEW"), t.Literal("EDIT")]);
/** Preset keys the recipient may pick, or a free `#rrggbb` colour from the colour picker. */
export const DataShareColor = t.Union([
	t.Literal("amber"),
	t.Literal("emerald"),
	t.Literal("orange"),
	t.Literal("pink"),
	t.Literal("rose"),
	t.Literal("teal"),
	t.String({ pattern: "^#[0-9a-fA-F]{6}$" }),
]);
export const DataShareColorDTO = t.Object({ color: t.Nullable(DataShareColor) });
export type DataShareColorDTO = typeof DataShareColorDTO.static;
export const DataAccess = t.Union([t.Literal("OWNER"), t.Literal("EDIT"), t.Literal("VIEW")]);

const id = t.String({ maxLength: 36, minLength: 1 });
export const DataShareRuleDTO = t.Object({
	entityId: t.Optional(t.Nullable(id)),
	entityType: t.Optional(t.Nullable(DataShareEntityType)),
	institutionId: t.Optional(t.Nullable(id)),
	permission: DataSharePermission,
	resourceType: t.Optional(t.Nullable(DataShareResourceType)),
	scope: DataShareScope,
	tag: t.Optional(t.Nullable(TagText)),
});
export type DataShareRuleDTO = typeof DataShareRuleDTO.static;
export const DataShareRulesDTO = t.Object({
	rules: t.Array(DataShareRuleDTO, { maxItems: 200, minItems: 1 }),
});
export type DataShareRulesDTO = typeof DataShareRulesDTO.static;
export const CreateDataShareDTO = t.Object({
	...DataShareRulesDTO.properties,
	recipientEmail: t.String({ format: "email", maxLength: 254 }),
});
export type CreateDataShareDTO = typeof CreateDataShareDTO.static;

export const DataShareRuleReturn = t.Object({
	entityId: t.Nullable(t.String()),
	entityType: t.Nullable(DataShareEntityType),
	id: t.String(),
	institutionId: t.Nullable(t.String()),
	/** Display name of the referenced institution, entity or tag; null when the scope has none. */
	label: t.Nullable(t.String()),
	permission: DataSharePermission,
	resourceType: t.Nullable(DataShareResourceType),
	scope: DataShareScope,
	tag: t.Nullable(t.String()),
});
export type DataShareRuleReturn = typeof DataShareRuleReturn.static;
export const DataShareReturn = t.Object({
	createdAt: t.String(),
	id: t.String(),
	ownerEmail: t.String(),
	ownerId: t.String(),
	ownerName: t.String(),
	// Plain string: rows saved before the palette changed may still hold a retired key (indigo, sky, violet).
	recipientColor: t.Nullable(t.String()),
	recipientEmail: t.String(),
	recipientId: t.String(),
	recipientName: t.String(),
	respondedAt: t.Nullable(t.String()),
	revokedAt: t.Nullable(t.String()),
	rules: t.Array(DataShareRuleReturn),
	status: DataShareStatus,
});
export type DataShareReturn = typeof DataShareReturn.static;

export const AccountNicknameDTO = t.Object({ nickname: t.Nullable(t.String({ maxLength: 60 })) });
export type AccountNicknameDTO = typeof AccountNicknameDTO.static;
export const AccountNicknameReturn = t.Object({
	financialAccountId: t.String(),
	nickname: t.Nullable(t.String()),
});
export type AccountNicknameReturn = typeof AccountNicknameReturn.static;
