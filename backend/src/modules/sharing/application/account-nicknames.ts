import { resolveAccess } from "~/modules/auth/ownership";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";
import type { AccountNicknameReturn } from "../infra/DataSharesDTO";

/** Private labels the user gave to accounts and cards other people share with them. */
export async function listAccountNicknames(userId: string): Promise<AccountNicknameReturn[]> {
	return queryRaw<AccountNicknameReturn>(
		`SELECT "financialAccountId","nickname" FROM "SharedAccountNickname" WHERE "userId"=$1`,
		[userId],
	);
}

/**
 * The nickname belongs to the recipient alone and never reaches the owner, so it is only
 * accepted for accounts that someone else owns and the user can currently see.
 */
export async function setAccountNickname(
	userId: string,
	financialAccountId: string,
	nickname: null | string,
) {
	const access = await resolveAccess("FinancialAccount", financialAccountId, userId);
	if (!access || access.access === "OWNER") throw new HttpException("Conta não encontrada", 404);
	const value = nickname?.trim() || null;
	if (value) {
		await queryRaw(
			`INSERT INTO "SharedAccountNickname" ("userId","financialAccountId","nickname") VALUES ($1,$2,$3)
			ON CONFLICT ("userId","financialAccountId") DO UPDATE SET "nickname"=EXCLUDED."nickname","updatedAt"=now()`,
			[userId, financialAccountId, value],
		);
	} else {
		await queryRaw(`DELETE FROM "SharedAccountNickname" WHERE "userId"=$1 AND "financialAccountId"=$2`, [
			userId,
			financialAccountId,
		]);
	}
	return { financialAccountId, nickname: value };
}
