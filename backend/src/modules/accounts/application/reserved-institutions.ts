import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";
import type { ReservedInstitutionResult } from "../infra/dto/institution-catalog";
import type { RawQuery } from "./institution-card-rules";
import { normalizeInstitutionAliases } from "./institution-update-payload";

/**
 * Reserved institutions are discovered automatically (bank sync providers) and only reserve a name and logo.
 * They stay out of every selector, keep their configuration null (nothing is inferred), and leave that state
 * only explicitly: a proposal with `incomplete: false` publishes them, a merge turns them into an alias.
 */
export const RESERVED = "RESERVED";
export const MERGED = "MERGED";

/** Configuration a published institution must state; reserved ones keep these null. */
const REQUIRED_CONFIGURATION = ["operatingCountryCodes", "accountTypes"] as const;
/** Invoice rules matter only when credit cards are offered (an empty type list means every type). */
const CARD_CONFIGURATION = ["creditStatementClosingInclusive", "creditInstallmentRemainderOnFirst"] as const;

export function assertPublishable(institution: Record<string, unknown>, payload: Record<string, unknown>) {
	const value = (field: string) => (payload[field] === undefined ? institution[field] : payload[field]);
	const types = value("accountTypes") as string[] | null;
	const cards = Boolean(types && (!types.length || types.includes("CREDIT_CARD")));
	const missing = [...REQUIRED_CONFIGURATION, ...(cards ? CARD_CONFIGURATION : [])].filter(
		field => value(field) == null,
	);
	if (missing.length)
		throw new HttpException(
			"Informe países, tipos de conta e regras de fatura antes de concluir a instituição",
			400,
		);
}

export function listReservedInstitutions() {
	return queryRaw<ReservedInstitutionResult>(
		`SELECT i."id",i."name",i."aliases",i."logoUrl",i."incomplete",i."status",i."version",i."currency",i."operatingCountryCodes",i."accountTypes",i."creditStatementClosingInclusive",i."creditInstallmentRemainderOnFirst",COALESCE((SELECT json_agg(DISTINCT l."name") FROM "FinancialInstitutionProviderLink" l WHERE l."institutionId"=i."id"),'[]'::json) AS "providerNames" FROM "FinancialInstitution" i WHERE i."status"='RESERVED' ORDER BY i."name",i."id"`,
	);
}

/** Folds a reserved institution into an approved one: its names become aliases (unless `asAlias` is false) and its provider links move. */
export async function mergeReservedInstitution(
	query: RawQuery,
	reserved: Record<string, unknown>,
	targetId: unknown,
	proposalId: string,
	asAlias = true,
) {
	if (typeof targetId !== "string" || !targetId || targetId === reserved.id)
		throw new HttpException("Informe a instituição de destino", 400);
	const [target] = await query<{ id: string; normalizedName: string; aliases: string[] | null }>(
		`SELECT "id","normalizedName","aliases" FROM "FinancialInstitution" WHERE "id"=$1 AND "status"='APPROVED' FOR UPDATE`,
		[targetId],
	);
	if (!target) throw new HttpException("Instituição aprovada não encontrada", 404);
	const aliases = normalizeInstitutionAliases(
		asAlias
			? [
					...(target.aliases ?? []),
					String(reserved.name),
					...((reserved.aliases as string[] | null) ?? []),
				]
			: (target.aliases ?? []),
		target.normalizedName,
	);
	await query(
		`UPDATE "FinancialInstitution" SET "aliases"=$2::varchar[],"logoUrl"=COALESCE("logoUrl",$3),"version"="version"+1,"updatedAt"=NOW() WHERE "id"=$1`,
		[target.id, aliases, reserved.logoUrl],
	);
	await query(
		`UPDATE "FinancialInstitutionProviderLink" SET "institutionId"=$2,"updatedAt"=NOW() WHERE "institutionId"=$1`,
		[reserved.id, target.id],
	);
	await query(
		`UPDATE "FinancialInstitutionProposal" SET "status"='SUPERSEDED',"reason"='Instituição reservada mesclada a registro aprovado',"updatedAt"=NOW() WHERE "institutionId"=$1 AND "status"='PENDING' AND "id"<>$2`,
		[reserved.id, proposalId],
	);
	// Kept (not deleted) so proposals and audits that reference it stay readable.
	await query(
		`UPDATE "FinancialInstitution" SET "status"='MERGED',"version"="version"+1,"updatedAt"=NOW() WHERE "id"=$1`,
		[reserved.id],
	);
	return target.id;
}
