import Elysia, { t } from "elysia";
import { requireUserId } from "~/modules/auth";
import { requireAdmin } from "~/modules/taxes/admin-access";
import { queryRaw } from "~/shared/infra/sql";
import { listNetworkCatalog } from "../../application/list-network-catalog";
import { proposeNetwork, reviewNetworkProposal } from "../../application/network-proposals";
import {
	NetworkId,
	NetworkMergeBody,
	NetworkMutationReturn,
	NetworkNameBody,
	NetworkProposalReturn,
	NetworkReturn,
	NetworkReviewProposalReturn,
} from "../dto/network";

const params = t.Object({ id: NetworkId });

export const NetworksController = new Elysia({ prefix: "/crypto-networks" })
	.get("/", async ({ request }) => listNetworkCatalog(await requireUserId(request)), {
		detail: { operationId: "getCryptoNetworks", tags: ["Networks"] },
		response: t.Array(NetworkReturn),
	})
	.get("/review/catalog", async ({ request }) => listNetworkCatalog(await requireAdmin(request), true), {
		detail: { operationId: "getCryptoNetworksReviewCatalog", tags: ["Networks"] },
		response: t.Array(NetworkReturn),
	})
	.post("/", async ({ request, body }) => proposeNetwork(await requireUserId(request), null, "NEW", body), {
		body: NetworkNameBody,
		detail: { operationId: "postCryptoNetworks", tags: ["Networks"] },
		response: NetworkMutationReturn,
	})
	.patch(
		"/:id",
		async ({ request, params: { id }, body }) =>
			proposeNetwork(await requireAdmin(request), id, "UPDATE", body, { autoApprove: true }),
		{
			body: NetworkNameBody,
			detail: { operationId: "patchCryptoNetworksById", tags: ["Networks"] },
			params,
			response: NetworkMutationReturn,
		},
	)
	.post(
		"/:id/update-proposal",
		async ({ request, params: { id }, body }) =>
			proposeNetwork(await requireUserId(request), id, "UPDATE", body, { autoApprove: false }),
		{
			body: NetworkNameBody,
			detail: { operationId: "postCryptoNetworksByIdUpdateProposal", tags: ["Networks"] },
			params,
			response: NetworkMutationReturn,
		},
	)
	.post(
		"/:id/merge-proposal",
		async ({ request, params: { id }, body }) =>
			proposeNetwork(await requireUserId(request), id, "MERGE", body, { autoApprove: false }),
		{
			body: NetworkMergeBody,
			detail: { operationId: "postCryptoNetworksByIdMergeProposal", tags: ["Networks"] },
			params,
			response: NetworkMutationReturn,
		},
	)
	.get(
		"/proposals",
		async ({ request }) =>
			queryRaw<typeof NetworkProposalReturn.static>(
				`SELECT "id","networkId","authorId","kind","status","baseVersion","payload","reviewerId","reason","reviewedAt","createdAt" FROM "CryptoNetworkProposal" WHERE "authorId"=$1 ORDER BY "createdAt" DESC`,
				[await requireUserId(request)],
			),
		{
			detail: { operationId: "getCryptoNetworksProposals", tags: ["Networks"] },
			response: t.Array(NetworkProposalReturn),
		},
	)
	.get(
		"/review/pending-count",
		async ({ request }) => {
			await requireAdmin(request);
			const [row] = await queryRaw<{ count: number }>(
				`SELECT COUNT(*)::int AS "count" FROM "CryptoNetworkProposal" WHERE "status"='PENDING'`,
			);
			return { count: row?.count ?? 0 };
		},
		{
			detail: { operationId: "getCryptoNetworksReviewPendingCount", tags: ["Networks"] },
			response: t.Object({ count: t.Integer() }),
		},
	)
	.get(
		"/review/proposals",
		async ({ request }) => {
			await requireAdmin(request);
			return queryRaw<typeof NetworkReviewProposalReturn.static>(
				`SELECT p."id",p."networkId",p."authorId",p."kind",p."status",p."baseVersion",p."payload",p."reviewerId",p."reason",p."reviewedAt",p."createdAt",n."name",n."version" FROM "CryptoNetworkProposal" p LEFT JOIN "CryptoNetwork" n ON n."id"=p."networkId" ORDER BY p."createdAt" DESC`,
			);
		},
		{
			detail: { operationId: "getCryptoNetworksReviewProposals", tags: ["Networks"] },
			response: t.Array(NetworkReviewProposalReturn),
		},
	)
	.post(
		"/review/proposals/:id",
		async ({ request, params: { id }, body }) =>
			reviewNetworkProposal(
				await requireAdmin(request),
				id,
				body.action,
				body.reason,
				body.targetId,
				body.confirmedVersion,
			),
		{
			body: t.Object({
				action: t.Union([t.Literal("APPROVE"), t.Literal("REJECT"), t.Literal("ASSOCIATE")]),
				confirmedVersion: t.Optional(t.Integer({ minimum: 1 })),
				reason: t.Optional(t.String({ maxLength: 2000 })),
				targetId: t.Optional(NetworkId),
			}),
			detail: { operationId: "postCryptoNetworksReviewProposalsById", tags: ["Networks"] },
			params,
			response: t.Object({ id: t.String(), status: t.String() }),
		},
	);
