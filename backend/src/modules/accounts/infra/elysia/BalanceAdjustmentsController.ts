import { decimalToUnits } from "@zaimu/finance/asset-amount";
import { format } from "date-fns";
import Elysia, { t } from "elysia";
import { requireUserId } from "~/modules/auth";
import { requireEditableOwner } from "~/modules/auth/ownership";
import { requireViewContext, type ViewContext } from "~/modules/auth/view-context";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { accessSql, accountScopeSql, scopeValues } from "~/modules/sharing/application/shared-scope";
import { HttpException } from "~/shared/errors";
import { db, numeric, param, queryFirst, queryRaw, queryRows } from "~/shared/infra/sql";
import { resolveAccountAsset } from "../../application/account-assets";
import { balanceBeforeAdjustment } from "../../application/balance-adjustment-reconciliation";

const DateKey = t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" });
const AdjustmentBody = t.Object({
	assetCode: t.String({ pattern: "^[A-Z0-9]{2,12}$" }),
	balance: t.String({ pattern: "^-?\\d{1,20}(\\.\\d{1,18})?$" }),
	date: DateKey,
	financialAccountId: t.String({ maxLength: 36, minLength: 1 }),
	/** Required for crypto assets (the holding's network); forbidden for fiat. */
	networkId: t.Optional(t.Nullable(t.String({ maxLength: 36, minLength: 1 }))),
});

// SQL DATE columns arrive as YYYY-MM-DD; the previous driver returned local-midnight Dates, so keep the calendar day local.
const localDate = (value: Date | string) =>
	typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00`) : value;

const rowDateKey = (value: Date | string) =>
	typeof value === "string" ? value.slice(0, 10) : format(value, "yyyy-MM-dd");

function parseDate(value: string) {
	const date = new Date(`${value}T12:00:00Z`);
	if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value)
		throw new HttpException("Informe uma data válida", 400);
	return date;
}

async function assertEligibleAccount(userId: string, accountId: string) {
	const account = await queryFirst(
		db.sql.public.FinancialAccount.select("id", "type")
			.where((fields, functions) =>
				functions.and(functions.eq(fields.id, accountId), functions.eq(fields.userId, userId)),
			)
			.limit(1)
			.build(),
	);
	const rewards =
		account?.type === "REWARDS"
			? await queryFirst(
					db.sql.public.RewardsAccount.select("kind")
						.where((fields, functions) => functions.eq(fields.financialAccountId, accountId))
						.limit(1)
						.build(),
				)
			: null;
	if (
		!account ||
		account.type === "CREDIT_CARD" ||
		(account.type === "REWARDS" && rewards?.kind !== "CASHBACK")
	)
		throw new HttpException("Selecione uma conta com saldo válido", 400);
	return account;
}

/** Owner of an account the actor may adjust; an invisible account keeps the eligibility error. */
async function adjustmentOwner(accountId: string, actorId: string) {
	try {
		return await requireEditableOwner("FinancialAccount", accountId, actorId);
	} catch (error) {
		if (error instanceof HttpException && error.statusCode === 404)
			throw new HttpException("Selecione uma conta com saldo válido", 400);
		throw error;
	}
}

/** Accounts the view can read, with the viewer's access level; own view keeps the userId predicate. */
async function visibleAccountAccess(view: ViewContext) {
	const params = { actor: "$1", owners: "$2" };
	const rows = await queryRaw<{ id: string; access: "OWNER" | "EDIT" | "VIEW" }>(
		`SELECT a."id",${accessSql("a", "FinancialAccount", params)} AS "access" FROM "FinancialAccount" a WHERE ${accountScopeSql(view, "a", params)}`,
		[...scopeValues(view)],
	);
	return new Map(rows.map(row => [row.id, row.access]));
}

export const BalanceAdjustmentsController = new Elysia({ prefix: "/balance-adjustments" })
	.get(
		"/",
		async ({ request }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const accessByAccount = view.includeShared ? await visibleAccountAccess(view) : null;
			if (accessByAccount && !accessByAccount.size) return [];
			const rows = await queryRows(
				db.sql.public.BalanceAdjustment.innerJoin(db.sql.public.FinancialAccount, (f, fn) =>
					fn.eq(f.BalanceAdjustment.financialAccountId, f.FinancialAccount.id),
				)
					.outerLeftJoin(db.sql.public.FinancialInstitution, (f, fn) =>
						fn.eq(f.FinancialAccount.institutionId, f.FinancialInstitution.id),
					)
					.select(f => ({
						accountName: f.FinancialAccount.name,
						assetCode: f.BalanceAdjustment.assetCode,
						balance: f.BalanceAdjustment.balance,
						createdAt: f.BalanceAdjustment.createdAt,
						date: f.BalanceAdjustment.date,
						financialAccountId: f.BalanceAdjustment.financialAccountId,
						id: f.BalanceAdjustment.id,
						institutionName: f.FinancialInstitution.name,
						networkId: f.BalanceAdjustment.networkId,
						updatedAt: f.BalanceAdjustment.updatedAt,
						userId: f.BalanceAdjustment.userId,
					}))
					.where((f, fn) =>
						accessByAccount
							? fn.in(f.BalanceAdjustment.financialAccountId, [...accessByAccount.keys()])
							: fn.eq(f.BalanceAdjustment.userId, userId),
					)
					.orderBy(f => f.BalanceAdjustment.date, { direction: "desc" })
					.orderBy(f => f.BalanceAdjustment.createdAt, { direction: "desc" })
					.build(),
			);
			const adjustments = rows.map(({ accountName, institutionName, ...row }) => ({
				...row,
				access: accessByAccount?.get(row.financialAccountId) ?? ("OWNER" as const),
				date: localDate(row.date),
				name: accountName ?? institutionName ?? null,
				ownerId: row.userId,
			}));
			// Each checkpoint needs its own ledger replay (it excludes itself), so bound the concurrency.
			const result: ((typeof adjustments)[number] & { calculatedBalance: string })[] = new Array(
				adjustments.length,
			);
			let next = 0;
			const worker = async () => {
				while (next < adjustments.length) {
					const index = next++;
					const adjustment = adjustments[index]!;
					result[index] = {
						...adjustment,
						calculatedBalance: await balanceBeforeAdjustment(queryRaw, adjustment.userId, {
							...adjustment,
							date: rowDateKey(adjustment.date),
						}),
					};
				}
			};
			await Promise.all(Array.from({ length: Math.min(4, adjustments.length) }, worker));
			return result;
		},
		{ detail: { operationId: "getBalanceAdjustments", tags: ["Accounts"] } },
	)
	.post(
		"/",
		async ({ body, request }) => {
			const actorId = await requireUserId(request);
			const userId = await adjustmentOwner(body.financialAccountId, actorId);
			await assertEligibleAccount(userId, body.financialAccountId);
			const networkId = body.networkId ?? null;
			const asset = await resolveAccountAsset(body.financialAccountId, body.assetCode, {
				create: true,
				networkId,
				userId,
			});
			decimalToUnits(body.balance, asset.assetCode);
			const date = parseDate(body.date);
			const existing = await queryRows(
				db.sql.public.BalanceAdjustment.select("id")
					.where((f, fn) =>
						fn.and(
							fn.eq(f.userId, userId),
							fn.eq(f.financialAccountId, body.financialAccountId),
							fn.eq(f.date, body.date),
							fn.eq(f.assetCode, body.assetCode),
							networkId === null
								? fn.raw`${f.networkId} IS NULL`.returns("pg/bool@1")
								: fn.eq(f.networkId, networkId),
						),
					)
					.build(),
			);
			if (existing.length)
				throw new HttpException("Já existe um ajuste nesta data para esta conta", 409);
			const [adjustment] = await queryRows(
				db.sql.public.BalanceAdjustment.insert([
					{
						assetCode: asset.assetCode,
						balance: numeric<38, 18>(body.balance),
						date: body.date,
						financialAccountId: body.financialAccountId,
						networkId: networkId as never,
						userId,
					},
				])
					.returning("id", "financialAccountId", "date", "balance", "assetCode", "networkId")
					.build(),
			);
			await enqueueAccountYieldRecalculation(
				body.financialAccountId,
				date,
				`balance-adjustment:${adjustment.id}`,
			);
			return { ...adjustment, date: localDate(adjustment.date) };
		},
		{ body: AdjustmentBody, detail: { operationId: "postBalanceAdjustments", tags: ["Accounts"] } },
	)
	.patch(
		"/:id",
		async ({ body, params, request }) => {
			const actorId = await requireUserId(request);
			const userId = await adjustmentOwner(body.financialAccountId, actorId);
			await assertEligibleAccount(userId, body.financialAccountId);
			const networkId = body.networkId ?? null;
			const asset = await resolveAccountAsset(body.financialAccountId, body.assetCode, {
				create: true,
				networkId,
				userId,
			});
			decimalToUnits(body.balance, asset.assetCode);
			const date = parseDate(body.date);
			const [previous] = await queryRows(
				db.sql.public.BalanceAdjustment.select("date", "financialAccountId")
					.where((f, fn) => fn.and(fn.eq(f.id, params.id), fn.eq(f.userId, userId)))
					.build(),
			);
			if (!previous) throw new HttpException("Ajuste não encontrado", 404);
			const conflict = await queryRows(
				db.sql.public.BalanceAdjustment.select("id")
					.where((f, fn) =>
						fn.and(
							fn.eq(f.userId, userId),
							fn.eq(f.financialAccountId, body.financialAccountId),
							fn.eq(f.date, body.date),
							fn.eq(f.assetCode, body.assetCode),
							networkId === null
								? fn.raw`${f.networkId} IS NULL`.returns("pg/bool@1")
								: fn.eq(f.networkId, networkId),
							fn.ne(f.id, params.id),
						),
					)
					.build(),
			);
			if (conflict.length)
				throw new HttpException("Já existe um ajuste nesta data para esta conta", 409);
			const [adjustment] = await queryRows(
				db.sql.public.BalanceAdjustment.update((_f, fn) => {
					const varchar = (value: string) =>
						fn.raw`${param(value, { codecId: "sql/varchar@1" })}`.returns("sql/varchar@1");
					return {
						assetCode: varchar(asset.assetCode),
						balance: fn.raw`${param(body.balance, { codecId: "pg/numeric@1" })}`.returns(
							"pg/numeric@1",
						),
						date: fn.raw`${param(body.date, { codecId: "pg/date-string@1" })}`.returns(
							"pg/date-string@1",
						),
						financialAccountId: varchar(body.financialAccountId),
						networkId:
							networkId === null ? fn.raw`NULL`.returns("sql/varchar@1") : varchar(networkId),
						updatedAt: fn.raw`now()`.returns("pg/timestamp-date@1"),
					};
				})
					.where((f, fn) => fn.and(fn.eq(f.id, params.id), fn.eq(f.userId, userId)))
					.returning("id")
					.build(),
			);
			if (!adjustment) throw new HttpException("Ajuste não encontrado", 404);
			await enqueueAccountYieldRecalculation(
				previous.financialAccountId,
				localDate(previous.date),
				`balance-adjustment-old:${params.id}:${Date.now()}`,
			);
			await enqueueAccountYieldRecalculation(
				body.financialAccountId,
				date,
				`balance-adjustment-new:${params.id}:${Date.now()}`,
			);
			return adjustment;
		},
		{
			body: AdjustmentBody,
			detail: { operationId: "patchBalanceAdjustmentsById", tags: ["Accounts"] },
			params: t.Object({ id: t.String() }),
		},
	)
	.delete(
		"/:id",
		async ({ params, request }) => {
			const actorId = await requireUserId(request);
			const [target] = await queryRows(
				db.sql.public.BalanceAdjustment.select("financialAccountId")
					.where((f, fn) => fn.eq(f.id, params.id))
					.build(),
			);
			if (!target) throw new HttpException("Ajuste não encontrado", 404);
			const userId = await requireEditableOwner(
				"FinancialAccount",
				target.financialAccountId,
				actorId,
				"Ajuste não encontrado",
			);
			const deleted = await queryRows(
				db.sql.public.BalanceAdjustment.delete()
					.where((f, fn) => fn.and(fn.eq(f.id, params.id), fn.eq(f.userId, userId)))
					.returning("id", "date", "financialAccountId")
					.build(),
			);
			if (!deleted.length) throw new HttpException("Ajuste não encontrado", 404);
			await enqueueAccountYieldRecalculation(
				deleted[0]!.financialAccountId,
				localDate(deleted[0]!.date),
				`balance-adjustment-delete:${params.id}`,
			);
			return { success: true };
		},
		{
			detail: { operationId: "deleteBalanceAdjustmentsById", tags: ["Accounts"] },
			params: t.Object({ id: t.String() }),
		},
	);
