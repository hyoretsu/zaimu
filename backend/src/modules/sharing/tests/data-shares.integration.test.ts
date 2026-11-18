import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { requireEditableOwner, resolveAccess } from "~/modules/auth/ownership";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import {
	createDataShare,
	listDataShares,
	removeDataShareRule,
	replaceDataShareRules,
	respondDataShare,
	revokeDataShare,
	shareAffectedUserIds,
} from "../application/data-shares";
import { accessSql, accountScopeSql, movementScopeSql, scopeValues } from "../application/shared-scope";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "share-owner",
	recipient = "share-recipient",
	stranger = "share-stranger";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(
		client,
		await Bun.file(
			new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
		).json(),
	);
	await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
	await client.query(
		await sql("../../../../../packages/sql/migrations/app/20261118T2010_data_sharing/sharing.sql"),
	);
	await client.end();
	for (const id of [owner, recipient, stranger])
		await queryRaw(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await queryRaw(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('share-savings',$1,'Reserva','SAVINGS'),('stranger-account',$2,'Alheia','CHECKING')`,
		[owner, stranger],
	);
});
afterAll(() => closeDatabase());

describe("data shares", () => {
	test("invites, accepts, edits rules and revokes from either side", async () => {
		await expect(
			createDataShare(owner, {
				recipientEmail: `${owner}@example.test`,
				rules: [{ permission: "VIEW", scope: "ALL" }],
			}),
		).rejects.toThrow("Escolha outra conta Zaimu");
		await expect(
			createDataShare(owner, {
				recipientEmail: `${recipient}@example.test`,
				rules: [
					{
						entityId: "stranger-account",
						entityType: "FINANCIAL_ACCOUNT",
						permission: "VIEW",
						scope: "ENTITY",
					},
				],
			}),
		).rejects.toThrow("Conta financeira não encontrada");

		const share = await createDataShare(owner, {
			recipientEmail: `${recipient}@example.test`.toUpperCase(),
			rules: [
				{ permission: "VIEW", resourceType: "LOANS", scope: "RESOURCE_TYPE" },
				{
					entityId: "share-savings",
					entityType: "FINANCIAL_ACCOUNT",
					permission: "VIEW",
					scope: "ENTITY",
				},
				{
					entityId: "share-savings",
					entityType: "FINANCIAL_ACCOUNT",
					permission: "EDIT",
					scope: "ENTITY",
				},
			],
		});
		expect(share.status).toBe("PENDING");
		expect(share.rules.map(rule => [rule.scope, rule.permission, rule.label])).toEqual([
			["RESOURCE_TYPE", "VIEW", null],
			["ENTITY", "EDIT", "Reserva"],
		]);
		await expect(
			createDataShare(owner, {
				recipientEmail: `${recipient}@example.test`,
				rules: [{ permission: "VIEW", scope: "ALL" }],
			}),
		).rejects.toThrow("Você já compartilha");
		expect(await listDataShares(stranger)).toEqual([]);
		await expect(respondDataShare(stranger, share.id, "ACCEPTED")).rejects.toThrow("não encontrado");
		await expect(respondDataShare(owner, share.id, "ACCEPTED")).rejects.toThrow("não encontrado");

		const accepted = await respondDataShare(recipient, share.id, "ACCEPTED");
		expect(accepted.status).toBe("ACCEPTED");
		expect((await listDataShares(recipient))[0]?.ownerName).toBe(owner);
		expect(await shareAffectedUserIds(owner)).toEqual([recipient]);
		expect((await shareAffectedUserIds(recipient)).sort()).toEqual([owner]);

		await expect(
			replaceDataShareRules(recipient, share.id, [{ permission: "VIEW", scope: "ALL" }]),
		).rejects.toThrow("não encontrado");
		const replaced = await replaceDataShareRules(owner, share.id, [
			{ permission: "EDIT", scope: "ALL" },
			{ permission: "VIEW", resourceType: "BUDGETS", scope: "RESOURCE_TYPE" },
		]);
		expect(replaced.rules.length).toBe(2);
		const trimmed = await removeDataShareRule(
			owner,
			share.id,
			replaced.rules.find(rule => rule.scope === "RESOURCE_TYPE")!.id,
		);
		expect(trimmed.rules.map(rule => rule.scope)).toEqual(["ALL"]);
		const notifications = await queryRaw<{ userId: string }>(
			`SELECT "userId" FROM "AppNotification" WHERE "type"='DATA_SHARE' ORDER BY "createdAt"`,
		);
		expect(notifications.length).toBe(4);

		const revoked = await revokeDataShare(recipient, share.id);
		expect(revoked.status).toBe("REVOKED");
		expect(revoked.revokedAt).not.toBeNull();
		expect(await shareAffectedUserIds(owner)).toEqual([]);
		await expect(
			replaceDataShareRules(owner, share.id, [{ permission: "VIEW", scope: "ALL" }]),
		).rejects.toThrow("encerrado");

		const again = await createDataShare(owner, {
			recipientEmail: `${recipient}@example.test`,
			rules: [{ permission: "VIEW", scope: "ALL" }],
		});
		expect((await respondDataShare(recipient, again.id, "DECLINED")).status).toBe("DECLINED");
		const last = await createDataShare(owner, {
			recipientEmail: `${recipient}@example.test`,
			rules: [{ permission: "VIEW", scope: "ALL" }],
		});
		expect((await removeDataShareRule(owner, last.id, last.rules[0]!.id)).status).toBe("REVOKED");
	});

	test("scopes reads to the view and resolves access per row", async () => {
		await queryRaw(
			`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('scope-checking',$1,'Corrente','CHECKING'),('scope-own',$2,'Minha','CHECKING')`,
			[owner, recipient],
		);
		await queryRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ('scope-hidden',$1,5,'2026-01-01','EXPENSE','scope-checking'),('scope-visible',$1,5,'2026-01-01','EXPENSE','share-savings')`,
			[owner],
		);
		const share = await createDataShare(owner, {
			recipientEmail: `${recipient}@example.test`,
			rules: [
				{
					entityId: "share-savings",
					entityType: "FINANCIAL_ACCOUNT",
					permission: "EDIT",
					scope: "ENTITY",
				},
			],
		});
		await respondDataShare(recipient, share.id, "ACCEPTED");
		const params = { actor: "$1", owners: "$2" };
		const shared: ViewContext = {
			actorId: recipient,
			includeShared: true,
			key: `view:${owner}`,
			ownerIds: [recipient, owner],
		};
		const accounts = (view: ViewContext) =>
			queryRaw<{ id: string; access: string }>(
				`SELECT account."id",${accessSql("account", "FinancialAccount", params)} AS "access" FROM "FinancialAccount" account WHERE ${accountScopeSql(view, "account", params)} ORDER BY account."id"`,
				[...scopeValues(view)],
			);
		expect(await accounts(ownView(recipient))).toEqual([{ access: "OWNER", id: "scope-own" }]);
		expect(await accounts(shared)).toEqual([
			{ access: "OWNER", id: "scope-own" },
			{ access: "EDIT", id: "share-savings" },
		]);
		const movements = await queryRaw<{ id: string }>(
			`SELECT t."id" FROM "Transaction" t WHERE ${movementScopeSql(shared, "t", params)} ORDER BY t."id"`,
			[...scopeValues(shared)],
		);
		expect(movements.map(row => row.id)).toEqual(["scope-visible"]);
		expect(await resolveAccess("Transaction", "scope-hidden", recipient)).toBeNull();
		expect(await requireEditableOwner("FinancialAccount", "share-savings", recipient)).toBe(owner);
		// EDIT access to someone else's account never lets the editor re-share it.
		await expect(
			createDataShare(recipient, {
				recipientEmail: `${stranger}@example.test`,
				rules: [
					{
						entityId: "share-savings",
						entityType: "FINANCIAL_ACCOUNT",
						permission: "VIEW",
						scope: "ENTITY",
					},
				],
			}),
		).rejects.toThrow("Conta financeira não encontrada");
		await revokeDataShare(owner, share.id);
		expect(await accounts(shared)).toEqual([{ access: "OWNER", id: "scope-own" }]);
		await expect(requireEditableOwner("FinancialAccount", "share-savings", recipient)).rejects.toThrow(
			"Recurso não encontrado",
		);
	});
});
