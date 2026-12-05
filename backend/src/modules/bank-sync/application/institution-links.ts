import { normalizeFinancialInstitutionName } from "~/modules/accounts/domain/normalize-financial-institution-name";
import { queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { publicStorageEnabled, uploadPublicFile } from "~/shared/infra/storage/public-files";
import type { BankSyncProvider } from "../domain/provider";
import type { Institution } from "../domain/remote";

/**
 * Maps every institution a provider lists to a Zaimu `FinancialInstitution`. Names (and aliases) of the global
 * catalog are matched first; anything unknown is reserved: a hidden, incomplete institution holding only name
 * and logo, with every configuration column null until someone completes it or an admin merges it as an alias.
 */
export interface InstitutionLink extends Record<string, unknown> {
	externalId: string;
	institutionId: string;
	logoUrl: string | null;
	logoSourceUrl: string | null;
	name: string;
}

const SYNC_INTERVAL_MS = 10 * 60_000;
const MAX_LOGO_BYTES = 512 * 1024;
const LOGO_TYPES: Record<string, string> = {
	"image/gif": "gif",
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
};
const lastSync = new Map<string, number>();
const running = new Map<string, Promise<void>>();

export function providerInstitutionLinks(provider: string) {
	return queryRaw<InstitutionLink>(
		`SELECT l."externalId", l."institutionId", COALESCE(l."logoUrl", i."logoUrl") AS "logoUrl", l."logoSourceUrl", l."name" FROM "FinancialInstitutionProviderLink" l JOIN "FinancialInstitution" i ON i."id"=l."institutionId" WHERE l."provider"=$1`,
		[provider],
	);
}

/** Runs at most once per interval and process; concurrent processes skip while another one holds the lock. */
export function scheduleInstitutionSync(provider: BankSyncProvider, institutions: Institution[]) {
	const now = Date.now();
	if (running.has(provider.id) || now - (lastSync.get(provider.id) ?? 0) < SYNC_INTERVAL_MS)
		return running.get(provider.id) ?? Promise.resolve();
	lastSync.set(provider.id, now);
	const task = syncProviderInstitutions(provider.id, institutions)
		.catch(error => {
			lastSync.delete(provider.id);
			console.warn(
				"Bank sync institution discovery failed",
				error instanceof Error ? error.message : error,
			);
		})
		.finally(() => running.delete(provider.id));
	running.set(provider.id, task);
	return task;
}

export async function syncProviderInstitutions(provider: string, institutions: Institution[]) {
	const links = await linkInstitutions(provider, institutions);
	if (!links) return;
	const remote = new Map(institutions.map(institution => [institution.id, institution]));
	const storage = publicStorageEnabled();
	const pending = links.filter(link => {
		const source = remote.get(link.externalId)?.logoUrl ?? null;
		// Also retries logos kept at the provider because storage was disabled or the copy failed.
		return (
			source !== link.logoSourceUrl ||
			(source !== null && (link.logoUrl === null || (storage && link.logoUrl === source)))
		);
	});
	// A few downloads at a time: the catalog has hundreds of logos and none of them is urgent.
	for (let index = 0; index < pending.length; index += 4)
		await Promise.all(
			pending
				.slice(index, index + 4)
				.map(link => refreshLogo(provider, link, remote.get(link.externalId)?.logoUrl ?? null)),
		);
}

/** Creates missing links (and reservations) in one transaction. Returns null when another process holds it. */
async function linkInstitutions(provider: string, institutions: Institution[]) {
	return withRawTransaction(async query => {
		const [lock] = await query<{ locked: boolean }>(
			`SELECT pg_try_advisory_xact_lock(hashtext('bank-sync-institutions:' || $1)) AS "locked"`,
			[provider],
		);
		if (!lock?.locked) return null;
		const existing = await query<InstitutionLink>(
			`SELECT "externalId","institutionId","logoUrl","logoSourceUrl","name" FROM "FinancialInstitutionProviderLink" WHERE "provider"=$1`,
			[provider],
		);
		const byExternal = new Map(existing.map(link => [link.externalId, link]));
		const catalog = await query<{
			id: string;
			normalizedName: string;
			aliases: string[];
			status: string;
		}>(
			`SELECT "id","normalizedName","aliases","status" FROM "FinancialInstitution" WHERE "status" IN ('APPROVED','RESERVED') ORDER BY ("status"='APPROVED') DESC,"createdAt","id"`,
		);
		const byName = new Map<string, string>();
		for (const row of catalog)
			for (const name of [
				row.normalizedName,
				...(row.aliases ?? []).map(alias => normalizeFinancialInstitutionName(alias).normalizedName),
			])
				if (!byName.has(name)) byName.set(name, row.id);
		for (const institution of institutions) {
			const known = byExternal.get(institution.id);
			const name = normalizeFinancialInstitutionName(institution.name);
			if (known) {
				if (known.name !== name.name) {
					await query(
						`UPDATE "FinancialInstitutionProviderLink" SET "name"=$3,"updatedAt"=NOW() WHERE "provider"=$1 AND "externalId"=$2`,
						[provider, institution.id, name.name],
					);
					known.name = name.name;
				}
				continue;
			}
			if (!name.name) continue;
			let institutionId = byName.get(name.normalizedName);
			if (!institutionId) {
				institutionId = crypto.randomUUID();
				// Reserved: nothing is inferred from the provider, so every configuration column stays null.
				await query(
					`INSERT INTO "FinancialInstitution" ("id","userId","name","normalizedName","status","incomplete","operatingCountryCodes","accountTypes","creditStatementClosingInclusive","creditInstallmentRemainderOnFirst","currency","updatedAt") VALUES ($1,NULL,$2,$3,'RESERVED',true,NULL,NULL,NULL,NULL,NULL,NOW())`,
					[institutionId, name.name.slice(0, 100), name.normalizedName.slice(0, 100)],
				);
				await query(
					`INSERT INTO "FinancialInstitutionProfile" ("id","institutionId","name","isDefault","updatedAt") VALUES ($1,$2,'Padrão',true,NOW())`,
					[crypto.randomUUID(), institutionId],
				);
				byName.set(name.normalizedName, institutionId);
			}
			await query(
				`INSERT INTO "FinancialInstitutionProviderLink" ("id","provider","externalId","institutionId","name","updatedAt") VALUES ($1,$2,$3,$4,$5,NOW()) ON CONFLICT ("provider","externalId") DO NOTHING`,
				[crypto.randomUUID(), provider, institution.id, institutionId, name.name.slice(0, 200)],
			);
			byExternal.set(institution.id, {
				externalId: institution.id,
				institutionId,
				logoSourceUrl: null,
				logoUrl: null,
				name: name.name,
			});
		}
		return [...byExternal.values()];
	});
}

async function refreshLogo(provider: string, link: InstitutionLink, source: string | null) {
	const stored = source ? await storeLogo(source) : null;
	await withRawTransaction(async query => {
		await query(
			`UPDATE "FinancialInstitutionProviderLink" SET "logoSourceUrl"=$3,"logoUrl"=$4,"updatedAt"=NOW() WHERE "provider"=$1 AND "externalId"=$2`,
			[provider, link.externalId, source, stored],
		);
		// Fills an empty logo or follows this link's previous one; a logo set any other way is kept.
		await query(
			`UPDATE "FinancialInstitution" SET "logoUrl"=$2,"updatedAt"=NOW() WHERE "id"=$1 AND ("logoUrl" IS NULL OR "logoUrl"=$3) AND "logoUrl" IS DISTINCT FROM $2`,
			[link.institutionId, stored, link.logoUrl],
		);
	});
}

/** Copies the logo to public storage when configured; otherwise (or on failure) keeps the provider URL. */
async function storeLogo(source: string) {
	let url: URL;
	try {
		url = new URL(source);
	} catch {
		return null;
	}
	if (url.protocol !== "https:") return null;
	if (!publicStorageEnabled()) return url.toString();
	try {
		const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15_000) });
		const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
		const extension = LOGO_TYPES[type];
		if (!response.ok || !extension) return url.toString();
		const body = new Uint8Array(await response.arrayBuffer());
		if (!body.byteLength || body.byteLength > MAX_LOGO_BYTES) return url.toString();
		const hash = new Bun.CryptoHasher("sha256").update(body).digest("hex");
		return (
			(await uploadPublicFile(`institution-logos/${hash}.${extension}`, body, type)) ?? url.toString()
		);
	} catch {
		return url.toString();
	}
}
