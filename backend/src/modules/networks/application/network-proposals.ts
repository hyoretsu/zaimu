import { assertInstitutionReview } from "~/modules/accounts/domain/assert-institution-review";
import { normalizeFinancialInstitutionName } from "~/modules/accounts/domain/normalize-financial-institution-name";
import { createEventEnvelope } from "~/shared/application/events";
import { HttpException } from "~/shared/errors";
import { PostgresOutbox } from "~/shared/infra/outbox";
import { withRawTransaction } from "~/shared/infra/sql";
import { visibleNetwork } from "./visible-network";

type Query = Parameters<Parameters<typeof withRawTransaction>[0]>[0];
export type NetworkProposalKind = "NEW" | "UPDATE" | "MERGE";
const MAX_PENDING_PROPOSALS_PER_USER = 20;

async function assertPendingProposalLimit(query: Query, userId: string) {
	const [row] = await query<{ total: number }>(
		`SELECT COUNT(*)::int AS total FROM "CryptoNetworkProposal" WHERE "authorId"=$1 AND "status"='PENDING'`,
		[userId],
	);
	if ((row?.total ?? 0) >= MAX_PENDING_PROPOSALS_PER_USER)
		throw new HttpException("Aguarde a revisão das sugestões pendentes antes de enviar novas", 429);
}

async function assertNameAvailable(query: Query, normalizedName: string, exceptId?: string) {
	const [duplicate] = await query(
		`SELECT "id" FROM "CryptoNetwork" WHERE "normalizedName"=$1 AND "status"='APPROVED' AND "id"<>$2 LIMIT 1`,
		[normalizedName, exceptId ?? ""],
	);
	if (duplicate) throw new HttpException("Já existe uma rede aprovada com esse nome", 409);
}

/**
 * Anything an admin proposes is applied directly. A new suggestion becomes a pending network owned by
 * its author so it can be used right away; it is published (or rejected) by review.
 */
export async function proposeNetwork(
	userId: string,
	networkId: string | null,
	kind: NetworkProposalKind,
	payload: { name?: string; targetId?: string },
	options: { autoApprove?: boolean } = {},
): Promise<{ id: string; networkId: string; status: string }> {
	return withRawTransaction(async query => {
		await assertPendingProposalLimit(query, userId);
		let version: number | null = null;
		const proposalPayload: Record<string, unknown> = { ...payload };
		if (kind === "NEW" || kind === "UPDATE") {
			const normalized = normalizeFinancialInstitutionName(payload.name ?? "");
			if (!normalized.name || normalized.name.length > 100)
				throw new HttpException("Informe um nome de rede com até 100 caracteres", 400);
			await assertNameAvailable(query, normalized.normalizedName, networkId ?? undefined);
			proposalPayload.name = normalized.name;
		}
		if (kind === "NEW") {
			networkId = crypto.randomUUID();
			const normalized = normalizeFinancialInstitutionName(payload.name ?? "");
			await query(
				`INSERT INTO "CryptoNetwork" ("id","userId","name","normalizedName","status","updatedAt") VALUES ($1,$2,$3,$4,'PENDING',NOW())`,
				[networkId, userId, normalized.name, normalized.normalizedName],
			);
		} else {
			if (!networkId) throw new HttpException("Rede não informada", 400);
			const network = await visibleNetwork(userId, networkId);
			version = network.version;
			if (kind === "UPDATE" && network.status !== "APPROVED")
				throw new HttpException("Apenas redes aprovadas podem ser renomeadas", 400);
			if (kind === "MERGE") {
				if (network.status === "APPROVED")
					throw new HttpException("Associação exige rede ainda não aprovada", 400);
				if (!payload.targetId || payload.targetId === networkId)
					throw new HttpException("Informe a rede aprovada de destino", 400);
			}
		}
		const id = crypto.randomUUID();
		await query(
			`INSERT INTO "CryptoNetworkProposal" ("id","networkId","authorId","kind","baseVersion","payload","updatedAt") VALUES ($1,$2,$3,$4,$5,$6,NOW())`,
			[id, networkId, userId, kind, version, JSON.stringify(proposalPayload)],
		);
		const [author] = await query<{ role: string }>(`SELECT "role" FROM "user" WHERE "id"=$1`, [userId]);
		if (options.autoApprove ?? author?.role === "ADMIN")
			return {
				...(await reviewNetworkProposal(
					userId,
					id,
					kind === "MERGE" ? "ASSOCIATE" : "APPROVE",
					undefined,
					payload.targetId,
					undefined,
					query,
				)),
				networkId: networkId!,
			};
		const admins = await query<{ id: string }>(
			`SELECT "id" FROM "user" WHERE "role"='ADMIN' AND "id"<>$1`,
			[userId],
		);
		for (const admin of admins)
			await query(
				`INSERT INTO "AppNotification" ("id","userId","type","payload") VALUES ($1,$2,'NETWORK_REVIEW',$3)`,
				[crypto.randomUUID(), admin.id, JSON.stringify({ networkId, proposalId: id })],
			);
		return { id, networkId: networkId!, status: "PENDING" };
	});
}

/** Moves every reference from `sourceId` to `targetId`; both networks end up without duplicated rows. */
async function mergeNetwork(query: Query, sourceId: string, targetId: string) {
	const [clash] = await query(
		`SELECT 1 FROM "BalanceAdjustment" source JOIN "BalanceAdjustment" target
		 ON target."userId"=source."userId" AND target."financialAccountId"=source."financialAccountId" AND target."assetCode"=source."assetCode" AND target."date"=source."date" AND target."networkId"=$2
		 WHERE source."networkId"=$1 LIMIT 1`,
		[sourceId, targetId],
	);
	if (clash)
		throw new HttpException(
			"Há ajustes de saldo no mesmo dia nas duas redes; ajuste antes de associar",
			409,
		);
	await query(
		`INSERT INTO "CryptoAccountHolding" ("financialAccountId","assetCode","networkId") SELECT "financialAccountId","assetCode",$2 FROM "CryptoAccountHolding" WHERE "networkId"=$1 ON CONFLICT DO NOTHING`,
		[sourceId, targetId],
	);
	await query(`DELETE FROM "CryptoAccountHolding" WHERE "networkId"=$1`, [sourceId]);
	await query(`UPDATE "BalanceAdjustment" SET "networkId"=$2,"updatedAt"=NOW() WHERE "networkId"=$1`, [
		sourceId,
		targetId,
	]);
	await query(`UPDATE "Transaction" SET "originNetworkId"=$2 WHERE "originNetworkId"=$1`, [
		sourceId,
		targetId,
	]);
	await query(`UPDATE "Transaction" SET "destinationNetworkId"=$2 WHERE "destinationNetworkId"=$1`, [
		sourceId,
		targetId,
	]);
	await query(
		`UPDATE "Transaction" t SET "fees"=(SELECT jsonb_agg(CASE WHEN fee->>'networkId'=$1 THEN fee || jsonb_build_object('networkId',$2::text) ELSE fee END ORDER BY position) FROM jsonb_array_elements(t."fees"::jsonb) WITH ORDINALITY entry(fee,position))::json WHERE t."fees"::text LIKE '%' || $1 || '%'`,
		[sourceId, targetId],
	);
}

export async function reviewNetworkProposal(
	reviewerId: string,
	id: string,
	action: "APPROVE" | "REJECT" | "ASSOCIATE",
	reason?: string,
	targetId?: string,
	confirmedVersion?: number,
	existing?: Query,
) {
	const run = async (query: Query) => {
		const [proposal] = await query(`SELECT * FROM "CryptoNetworkProposal" WHERE "id"=$1 FOR UPDATE`, [
			id,
		]);
		if (!proposal) throw new HttpException("Proposta não encontrada", 404);
		const [network] = await query(`SELECT * FROM "CryptoNetwork" WHERE "id"=$1 FOR UPDATE`, [
			proposal.networkId,
		]);
		if (!network) throw new HttpException("Rede não encontrada", 404);
		assertInstitutionReview({
			action,
			baseVersion: proposal.baseVersion,
			confirmedVersion,
			currentVersion: network.version,
			reason,
			status: proposal.status,
		});
		const payload = proposal.payload as { name?: string; targetId?: string };
		if (action === "ASSOCIATE") {
			targetId ??= payload.targetId;
			if (
				proposal.kind === "UPDATE" ||
				network.status === "APPROVED" ||
				!targetId ||
				targetId === network.id
			)
				throw new HttpException("Associação inválida", 400);
			const [target] = await query(
				`SELECT "id" FROM "CryptoNetwork" WHERE "id"=$1 AND "status"='APPROVED' FOR UPDATE`,
				[targetId],
			);
			if (!target) throw new HttpException("Rede aprovada não encontrada", 404);
			await mergeNetwork(query, network.id, targetId);
			await query(`UPDATE "CryptoNetwork" SET "status"='MERGED',"updatedAt"=NOW() WHERE "id"=$1`, [
				network.id,
			]);
			await query(
				`UPDATE "CryptoNetworkProposal" SET "status"='SUPERSEDED',"reason"='Rede associada a registro aprovado',"updatedAt"=NOW() WHERE "networkId"=$1 AND "status"='PENDING' AND "id"<>$2`,
				[network.id, id],
			);
		} else if (action === "APPROVE") {
			const name = normalizeFinancialInstitutionName(payload.name ?? network.name);
			await assertNameAvailable(query, name.normalizedName, network.id);
			await query(
				`UPDATE "CryptoNetwork" SET "name"=$2,"normalizedName"=$3,"status"='APPROVED',"userId"=NULL,"version"="version"+1,"updatedAt"=NOW() WHERE "id"=$1`,
				[network.id, name.name, name.normalizedName],
			);
		} else if (proposal.kind === "NEW")
			await query(
				`UPDATE "CryptoNetwork" SET "status"='REJECTED_PRIVATE',"updatedAt"=NOW() WHERE "id"=$1`,
				[network.id],
			);
		const status = action === "REJECT" ? "REJECTED" : action === "ASSOCIATE" ? "ASSOCIATED" : "APPROVED";
		await query(
			`UPDATE "CryptoNetworkProposal" SET "status"=$2,"reviewerId"=$3,"reason"=$4,"reviewedAt"=NOW(),"updatedAt"=NOW() WHERE "id"=$1`,
			[id, status, reviewerId, reason ?? null],
		);
		const [after] = await query(`SELECT * FROM "CryptoNetwork" WHERE "id"=$1`, [network.id]);
		await query(
			`INSERT INTO "CryptoNetworkReviewAudit" ("id","proposalId","reviewerId","action","payload") VALUES ($1,$2,$3,$4,$5)`,
			[
				crypto.randomUUID(),
				id,
				reviewerId,
				action,
				JSON.stringify({
					after,
					before: network,
					confirmedVersion,
					proposal: payload,
					reason,
					targetId,
				}),
			],
		);
		if (proposal.authorId !== reviewerId)
			await query(
				`INSERT INTO "AppNotification" ("id","userId","type","payload") VALUES ($1,$2,'NETWORK_REVIEW_RESULT',$3)`,
				[
					crypto.randomUUID(),
					proposal.authorId,
					JSON.stringify({ networkId: network.id, proposalId: id, reason, status, targetId }),
				],
			);
		await new PostgresOutbox().append(
			createEventEnvelope({
				aggregateId: network.id,
				aggregateType: "account",
				correlationId: id,
				eventType: "account.network.reviewed",
				payload: { proposalId: id, status },
				userIds: [proposal.authorId],
			}),
		);
		return { id, status };
	};
	return existing ? run(existing) : withRawTransaction(run);
}
