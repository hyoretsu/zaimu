import { t } from "elysia";

export const NetworkId = t.String({ maxLength: 36, minLength: 1 });
export const NetworkNameBody = t.Object({ name: t.String({ maxLength: 100, minLength: 1 }) });
export const NetworkMergeBody = t.Object({ targetId: NetworkId });

export const NetworkReturn = t.Object({
	id: t.String(),
	name: t.String(),
	normalizedName: t.String(),
	status: t.String(),
	userId: t.Nullable(t.String()),
	version: t.Integer(),
});
export const NetworkMutationReturn = t.Object({ id: t.String(), networkId: t.String(), status: t.String() });
export const NetworkProposalReturn = t.Object({
	authorId: t.String(),
	baseVersion: t.Nullable(t.Integer()),
	createdAt: t.Union([t.Date(), t.String()]),
	id: t.String(),
	kind: t.String(),
	networkId: t.String(),
	payload: t.Object({ name: t.Optional(t.String()), targetId: t.Optional(t.String()) }),
	reason: t.Nullable(t.String()),
	reviewedAt: t.Nullable(t.Union([t.Date(), t.String()])),
	reviewerId: t.Nullable(t.String()),
	status: t.String(),
});
export const NetworkReviewProposalReturn = t.Object({
	...NetworkProposalReturn.properties,
	name: t.Nullable(t.String()),
	version: t.Nullable(t.Integer()),
});
