import { queryRaw } from "~/shared/infra/sql";
import { getAiProvider } from "../infra/provider-registry";

export interface AiSettings {
	available: boolean;
	consentAt: string | null;
	enabled: boolean;
}

export const isAiEnabled = async (userId: string) => {
	const rows = await queryRaw<{ aiEnabled: boolean }>(`SELECT "aiEnabled" FROM "user" WHERE "id"=$1`, [
		userId,
	]);
	return rows[0]?.aiEnabled === true;
};

export const getAiSettings = async (userId: string): Promise<AiSettings> => {
	const rows = await queryRaw<{ aiConsentAt: Date | null; aiEnabled: boolean }>(
		`SELECT "aiEnabled","aiConsentAt" FROM "user" WHERE "id"=$1`,
		[userId],
	);
	const row = rows[0];
	return {
		available: getAiProvider() !== undefined,
		consentAt: row?.aiEnabled && row.aiConsentAt ? row.aiConsentAt.toISOString() : null,
		enabled: row?.aiEnabled === true,
	};
};

/** Enabling records the consent instant (kept if already enabled); disabling withdraws it. */
export const updateAiSettings = async (userId: string, enabled: boolean): Promise<AiSettings> => {
	await queryRaw(
		`UPDATE "user" SET "aiEnabled"=$2::boolean, "aiConsentAt"=CASE WHEN $2::boolean THEN coalesce("aiConsentAt", now()) ELSE NULL END WHERE "id"=$1`,
		[userId, enabled],
	);
	return getAiSettings(userId);
};
