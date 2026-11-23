import Elysia, { t } from "elysia";
import { fiatHoldingCodes, resolveAccountAsset } from "~/modules/accounts/application/account-assets";
import { getAccountBalancesAtDates } from "~/modules/accounts/application/get-monetary-balances-at-dates";
import { requireUserId } from "~/modules/auth";
import { requireEditableOwner } from "~/modules/auth/ownership";
import { requireViewContext, type ViewContext } from "~/modules/auth/view-context";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import {
	accessSql,
	accountScopeSql,
	scopeValues,
	viewCacheParameters,
} from "~/modules/sharing/application/shared-scope";
import { DataAccess } from "~/modules/sharing/infra/DataSharesDTO";
import {
	decodePaginationCursor,
	encodePaginationCursor,
	paginationFilterHash,
} from "~/shared/application/pagination-cursor";
import { HttpException } from "~/shared/errors";
import { distributedCache } from "~/shared/infra/cache";
import { db, executeStatement, nullableNumeric, queryFirst, queryRaw } from "~/shared/infra/sql";

const Id = t.String({ maxLength: 36, minLength: 1 });
const DateKey = t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" });
const YieldKind = t.Union([t.Literal("AUTOMATIC"), t.Literal("MANUAL")]);
const YieldTime = t.Union([t.String({ pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d$" }), t.Null()]);
const YieldCursorValue = t.Object({ date: t.String(), id: Id, kind: YieldKind });
type YieldCursorValue = typeof YieldCursorValue.static;
export const YieldReturn = t.Object({
	access: t.Optional(DataAccess),
	accountName: t.Optional(t.String()),
	amount: t.Nullable(t.Number()),
	assetCode: t.String(),
	date: t.String({ format: "date-time" }),
	endingBalance: t.Optional(t.Number()),
	financialAccountId: Id,
	id: Id,
	isExcluded: t.Boolean(),
	isHidden: t.Boolean(),
	isSynced: t.Optional(t.Boolean()),
	kind: YieldKind,
	origin: t.Union([t.Literal("SYSTEM"), t.Literal("USER")]),
	ownerId: t.Optional(t.String()),
	time: YieldTime,
});
const YieldPageReturn = t.Object({
	// Account names travel once per account instead of on every row.
	accountNames: t.Record(t.String(), t.String()),
	hasMore: t.Boolean(),
	items: t.Array(t.Omit(YieldReturn, ["accountName"])),
	nextCursor: t.Nullable(t.String()),
});

const isYieldCursorValue = (value: unknown): value is YieldCursorValue => {
	if (!value || typeof value !== "object") return false;
	const candidate = value as Record<string, unknown>;
	return (
		typeof candidate.date === "string" &&
		typeof candidate.id === "string" &&
		(candidate.kind === "AUTOMATIC" || candidate.kind === "MANUAL")
	);
};

function parseDate(date: string) {
	const value = new Date(`${date}T12:00:00`);
	if (Number.isNaN(value.valueOf())) throw new HttpException("Informe uma data válida", 400);
	return value;
}

async function assertYieldAccount(accountId: string, userId: string) {
	const account = await queryFirst(
		db.sql.public.FinancialAccount.select("id", "type", "yieldCurrency")
			.where((fields, functions) =>
				functions.and(functions.eq(fields.id, accountId), functions.eq(fields.userId, userId)),
			)
			.limit(1)
			.build(),
	);
	if (!account) throw new HttpException("Conta não encontrada", 404);
	if (account.type === "CREDIT_CARD")
		throw new HttpException("Cartão de crédito não possui rendimento", 400);
	if (account.type === "CRYPTO") throw new HttpException("Contas cripto não possuem rendimento", 400);
	return account;
}

/** Read-side account check honouring the view; mutations keep `assertYieldAccount`. */
async function assertVisibleYieldAccount(accountId: string, view: ViewContext) {
	if (!view.includeShared) return assertYieldAccount(accountId, view.actorId);
	const params = { actor: "$1", owners: "$2" };
	const [account] = await queryRaw<{ id: string; type: string }>(
		`SELECT a."id",a."type" FROM "FinancialAccount" a WHERE a."id"=$3 AND ${accountScopeSql(view, "a", params)}`,
		[...scopeValues(view), accountId],
	);
	if (!account) throw new HttpException("Conta não encontrada", 404);
	if (account.type === "CREDIT_CARD")
		throw new HttpException("Cartão de crédito não possui rendimento", 400);
	if (account.type === "CRYPTO") throw new HttpException("Contas cripto não possuem rendimento", 400);
	return account;
}

export function serializeYield(yieldEntry: {
	amount: null | number | string;
	assetCode: string;
	date: Date;
	financialAccountId: string;
	id: string;
	isExcluded: boolean;
	isHidden: boolean;
	kind: string;
	origin: string;
	time: null | string;
}): typeof YieldReturn.static {
	if (yieldEntry.origin !== "SYSTEM" && yieldEntry.origin !== "USER")
		throw new Error(`Invalid yield origin: ${yieldEntry.origin}`);
	if (yieldEntry.kind !== "AUTOMATIC" && yieldEntry.kind !== "MANUAL")
		throw new Error(`Invalid yield kind: ${yieldEntry.kind}`);
	return {
		...yieldEntry,
		amount: yieldEntry.amount === null ? null : Number(yieldEntry.amount),
		date: new Date(yieldEntry.date).toISOString(),
		kind: yieldEntry.kind,
		origin: yieldEntry.origin,
		time: yieldEntry.time?.slice(0, 5) ?? null,
	};
}

export const FinancialAccountYieldsController = new Elysia({ prefix: "/financial-account-yields" })
	.get(
		"/",
		async ({ query, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const limit = Math.min(query.limit ?? 100, 100);
			const filterHash = paginationFilterHash(userId, {
				...(view.includeShared ? { view: view.key } : {}),
				endDate: query.endDate ?? null,
				financialAccountId: query.financialAccountId ?? null,
				positiveOnly: query.positiveOnly ?? false,
				startDate: query.startDate ?? null,
				visibility: query.visibility ?? null,
			});
			const cursor = decodePaginationCursor(query.cursor, filterHash, isYieldCursorValue);
			const cached = await distributedCache.remember(
				userId,
				"accounts:yields",
				viewCacheParameters(view, { ...query, format: 5, limit }),
				async () => {
					if (query.financialAccountId)
						await assertVisibleYieldAccount(query.financialAccountId, view);
					const yields = await queryRaw<{
						accountName: string;
						assetCode: string;
						amount: null | string;
						date: Date;
						financialAccountId: string;
						id: string;
						isExcluded: boolean;
						isHidden: boolean;
						kind: "AUTOMATIC" | "MANUAL";
						origin: string;
						time: null | string;
						ownerId: string;
						access: "OWNER" | "EDIT" | "VIEW";
					}>(
						`SELECT account."userId" AS "ownerId", ${accessSql("account", "FinancialAccount", { actor: "$1" })} AS "access", entry."assetCode", entry."id", entry."financialAccountId", entry."date", entry."amount", entry."kind", entry."isExcluded", entry."isHidden", entry."origin", entry."time", (entry."externalId" IS NOT NULL) AS "isSynced", COALESCE(account."name", account."institutionAlias", institution."name", 'Conta') AS "accountName"
 FROM "FinancialAccountYield" entry JOIN "FinancialAccount" account ON account."id" = entry."financialAccountId"
 LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
 WHERE ${accountScopeSql(view, "account", { actor: "$1", owners: "$11" })} AND ($2::text IS NULL OR entry."financialAccountId" = $2)
 AND ($3::date IS NULL OR entry."date" >= $3) AND ($4::date IS NULL OR entry."date" <= $4)
 AND ($5::text IS NULL OR entry."isHidden" = ($5 = 'hidden'))
 AND (NOT $6::boolean OR (NOT entry."isExcluded" AND entry."amount" > 0))
 AND ($7::date IS NULL OR (entry."date", entry."kind"::text, entry."id") < ($7::date, $8::text, $9::text))
 ORDER BY entry."date" DESC, entry."kind"::text DESC, entry."id" DESC LIMIT $10`,
						[
							userId,
							query.financialAccountId ?? null,
							query.startDate ?? null,
							query.endDate ?? null,
							query.visibility ?? null,
							query.positiveOnly ?? false,
							cursor?.date ?? null,
							cursor?.kind ?? null,
							cursor?.id ?? null,
							limit + 1,
							view.ownerIds,
						],
					);

					const hasMore = yields.length > limit;
					const selected = yields.slice(0, limit);
					const selectedDates = selected.map(row => row.date);
					const balances = (
						await Promise.all(
							[...new Set(selected.map(row => row.ownerId))].map(ownerId =>
								getAccountBalancesAtDates(
									ownerId,
									selectedDates,
									selected
										.filter(row => row.ownerId === ownerId)
										.map(row => row.financialAccountId),
								),
							),
						)
					).flat();
					const balanceByAccountDate = new Map(
						balances.map(row => [
							`${row.accountId}:${row.assetCode}:${row.date}`,
							Number(row.balance),
						]),
					);
					const accountNames: Record<string, string> = {};
					const items = selected.map(({ accountName, ...row }) => {
						accountNames[row.financialAccountId] = accountName;
						const { isSynced, ...serialized } = serializeYield(row);
						return {
							...serialized,
							endingBalance: balanceByAccountDate.get(
								`${row.financialAccountId}:${row.assetCode}:${row.date.toISOString().slice(0, 10)}`,
							),
							// Absent means not synced: the flag is only sent when true.
							...(isSynced ? { isSynced } : {}),
						};
					});
					const last = items.at(-1);
					return {
						accountNames,
						hasMore,
						items,
						nextCursor:
							hasMore && last
								? encodePaginationCursor({
										filterHash,
										value: { date: last.date, id: last.id, kind: last.kind },
									})
								: null,
					};
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getFinancialAccountYields", tags: ["Accounts"] },
			query: t.Object({
				cursor: t.Optional(t.String()),
				endDate: t.Optional(DateKey),
				financialAccountId: t.Optional(Id),
				limit: t.Optional(t.Integer({ maximum: 100, minimum: 1 })),
				positiveOnly: t.Optional(t.Boolean()),
				startDate: t.Optional(DateKey),
				visibility: t.Optional(t.Union([t.Literal("hidden"), t.Literal("visible")])),
			}),
			response: { 200: YieldPageReturn, 304: t.Null() },
		},
	)
	.post(
		"/",
		async ({ body, request }) => {
			const actorId = await requireUserId(request);
			const userId = await requireEditableOwner(
				"FinancialAccount",
				body.financialAccountId,
				actorId,
				"Conta não encontrada",
			);
			const account = await assertYieldAccount(body.financialAccountId, userId);
			const fiatCodes = await fiatHoldingCodes(account.id);
			const defaultCode = fiatCodes.includes(account.yieldCurrency ?? "")
				? account.yieldCurrency
				: fiatCodes[0];
			if (!defaultCode)
				throw new HttpException(
					"Adicione ao menos um ativo fiduciário à conta para registrar rendimentos",
					400,
				);
			const asset = await resolveAccountAsset(account.id, body.assetCode ?? defaultCode, {
				fiatOnly: true,
				userId,
			});
			const date = parseDate(body.date);
			if (body.kind === "MANUAL" && body.amount === undefined)
				throw new HttpException("Informe o valor do rendimento manual", 400);
			if (body.kind === "AUTOMATIC" && !body.isExcluded && body.amount === undefined)
				throw new HttpException("Informe o valor do rendimento", 400);
			if (body.kind === "MANUAL" && body.isExcluded)
				throw new HttpException("Rendimento manual não pode ser excluído na criação", 400);
			const existing = await queryFirst(
				db.sql.public.FinancialAccountYield.select("id")
					.where((fields, functions) =>
						functions.and(
							functions.eq(fields.financialAccountId, body.financialAccountId),
							functions.eq(fields.date, body.date),
							functions.eq(fields.assetCode, asset.assetCode),
						),
					)
					.limit(1)
					.build(),
			);
			const values = {
				amount: body.isExcluded ? null : nullableNumeric<38, 18>(body.amount ?? null),
				assetCode: asset.assetCode,
				date: body.date,
				isExcluded: body.isExcluded ?? false,
				isHidden: body.kind === "MANUAL" ? (body.isHidden ?? false) : false,
				kind: body.kind,
				origin: "USER" as const,
				time: body.time ?? null,
				updatedAt: new Date(),
			};
			if (existing)
				await executeStatement(
					db.sql.public.FinancialAccountYield.update(values)
						.where((fields, functions) => functions.eq(fields.id, existing.id))
						.build(),
				);
			else
				await executeStatement(
					db.sql.public.FinancialAccountYield.insert([
						{ ...values, financialAccountId: body.financialAccountId },
					]).build(),
				);
			const saved = await queryFirst(
				db.sql.public.FinancialAccountYield.select(
					"id",
					"financialAccountId",
					"assetCode",
					"date",
					"amount",
					"kind",
					"isExcluded",
					"isHidden",
					"origin",
					"time",
				)
					.where((fields, functions) =>
						functions.and(
							functions.eq(fields.financialAccountId, body.financialAccountId),
							functions.eq(fields.date, body.date),
							functions.eq(fields.assetCode, asset.assetCode),
						),
					)
					.limit(1)
					.build(),
			);
			if (!saved) throw new HttpException("Rendimento não criado", 500);
			await enqueueAccountYieldRecalculation(
				body.financialAccountId,
				date,
				`yield:${saved.id}:${Date.now()}`,
			);
			return serializeYield({ ...saved, date: new Date(saved.date) });
		},
		{
			body: t.Object({
				amount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
				assetCode: t.Optional(t.String({ pattern: "^[A-Z0-9]{2,12}$" })),
				date: DateKey,
				financialAccountId: Id,
				isExcluded: t.Optional(t.Boolean()),
				isHidden: t.Optional(t.Boolean()),
				kind: YieldKind,
				time: t.Optional(YieldTime),
			}),
			detail: { operationId: "postFinancialAccountYields", tags: ["Accounts"] },
		},
	)
	.patch(
		"/:id",
		async ({ body, params, request }) => {
			const actorId = await requireUserId(request);
			const existing = await queryFirst(
				db.sql.public.FinancialAccountYield.select("id", "financialAccountId", "kind", "date")
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.limit(1)
					.build(),
			);
			if (!existing) throw new HttpException("Rendimento não encontrado", 404);
			const userId = await requireEditableOwner(
				"FinancialAccount",
				existing.financialAccountId,
				actorId,
				"Rendimento não encontrado",
			);
			await assertYieldAccount(existing.financialAccountId, userId);
			if (existing.kind !== "MANUAL")
				throw new HttpException("Use o ajuste automático para este rendimento", 400);
			await executeStatement(
				db.sql.public.FinancialAccountYield.update({
					amount: nullableNumeric<38, 18>(body.amount),
					...(body.date !== undefined && { date: body.date }),
					...(body.isHidden !== undefined && { isHidden: body.isHidden }),
					...(body.time !== undefined && { time: body.time }),
					updatedAt: new Date(),
				})
					.where((fields, functions) => functions.eq(fields.id, existing.id))
					.build(),
			);
			const changed = await queryFirst(
				db.sql.public.FinancialAccountYield.select("date")
					.where((fields, functions) => functions.eq(fields.id, existing.id))
					.limit(1)
					.build(),
			);
			if (changed)
				await enqueueAccountYieldRecalculation(
					existing.financialAccountId,
					new Date(Math.min(new Date(existing.date).getTime(), new Date(changed.date).getTime())),
					`yield:${existing.id}:${Date.now()}`,
				);
			return { success: true };
		},
		{
			body: t.Object({
				amount: t.Number({ exclusiveMinimum: 0 }),
				date: t.Optional(DateKey),
				isHidden: t.Optional(t.Boolean()),
				time: t.Optional(YieldTime),
			}),
			detail: { operationId: "patchFinancialAccountYieldsById", tags: ["Accounts"] },
			params: t.Object({ id: Id }),
		},
	)
	.delete(
		"/:id",
		async ({ params, request }) => {
			const actorId = await requireUserId(request);
			const existing = await queryFirst(
				db.sql.public.FinancialAccountYield.select("id", "financialAccountId", "date")
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.limit(1)
					.build(),
			);
			if (!existing) throw new HttpException("Rendimento não encontrado", 404);
			const userId = await requireEditableOwner(
				"FinancialAccount",
				existing.financialAccountId,
				actorId,
				"Rendimento não encontrado",
			);
			await assertYieldAccount(existing.financialAccountId, userId);
			await executeStatement(
				db.sql.public.FinancialAccountYield.delete()
					.where((fields, functions) => functions.eq(fields.id, existing.id))
					.build(),
			);
			await enqueueAccountYieldRecalculation(
				existing.financialAccountId,
				new Date(existing.date),
				`yield-delete:${existing.id}`,
			);
			return { success: true };
		},
		{
			detail: { operationId: "deleteFinancialAccountYieldsById", tags: ["Accounts"] },
			params: t.Object({ id: Id }),
		},
	);
