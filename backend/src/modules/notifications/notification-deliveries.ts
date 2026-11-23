import { sendEmail } from "~/modules/auth/email";
import { db, executeStatement, queryFirst, queryRaw, queryRows } from "~/shared/infra/sql";
import {
	PushConfigurationMissing,
	PushDestinationExpired,
	type PushTarget,
	sendPush,
} from "./push-providers";

export async function deliverNotifications(adapters = { sendEmail, sendPush }) {
	const deliveries = await queryRaw<{
		id: string;
		userId: string;
		transferId: string;
		event: string;
		channel: string;
		deviceId: string | null;
		attempts: number;
	}>(
		`WITH due AS (SELECT "id" FROM "NotificationDelivery" WHERE "status"='PENDING' AND "nextAttemptAt"<=now() AND ("lockedUntil" IS NULL OR "lockedUntil"<now()) ORDER BY "createdAt" LIMIT 20 FOR UPDATE SKIP LOCKED) UPDATE "NotificationDelivery" delivery SET "lockedUntil"=now()+interval '2 minutes',"attempts"="attempts"+1 FROM due WHERE delivery."id"=due."id" RETURNING delivery.*`,
	);
	for (const delivery of deliveries) {
		try {
			const [context] = await queryRows(
				db.sql.public.AccountTransfer.innerJoin(db.sql.public.user, (f, fn) =>
					fn.eq(f.user.id, delivery.userId),
				)
					.select(f => ({ email: f.user.email, status: f.AccountTransfer.status }))
					.where((f, fn) => fn.eq(f.AccountTransfer.id, delivery.transferId))
					.build(),
			);
			if (!context || context.status !== delivery.event) {
				await complete(delivery.id, "SKIPPED");
				continue;
			}
			const info = await transferEmailInfo(delivery.transferId);
			const url = `${(process.env.PUBLIC_WEB_URL ?? "http://localhost:5173").replace(/\/$/, "")}/?transfer=${encodeURIComponent(delivery.transferId)}`;
			const title =
				delivery.event === "PENDING"
					? "Convite de transferência de contas"
					: delivery.event === "ACCEPTED"
						? "Transferência de contas concluída"
						: "Convite de transferência recusado";
			const body =
				delivery.event === "PENDING"
					? "Você recebeu um convite. Abra o Zaimu para revisar antes de aceitar."
					: "Abra o Zaimu para consultar o resultado do convite.";
			if (delivery.channel === "EMAIL")
				await adapters.sendEmail({
					...transferEmailContent(delivery.event, info),
					subject: title,
					to: context.email,
					...(delivery.event === "PENDING" ? { actionLabel: "Revisar convite", url } : {}),
				});
			else {
				const device = delivery.deviceId
					? await queryFirst(
							db.sql.public.PushDevice.select(
								"userId",
								"enabled",
								"platform",
								"address",
								"credentials",
							)
								.where((f, fn) => fn.eq(f.id, delivery.deviceId!))
								.limit(1)
								.build(),
						)
					: undefined;
				if (!device?.enabled || device.userId !== delivery.userId) {
					await complete(delivery.id, "SKIPPED");
					continue;
				}
				await adapters.sendPush(device as PushTarget, {
					body,
					tag: `transfer:${delivery.transferId}`,
					title,
					url,
				});
			}
			await complete(delivery.id, "SENT");
		} catch (error) {
			if (error instanceof PushDestinationExpired) {
				await executeStatement(
					db.sql.public.PushDevice.update({ enabled: false })
						.where((f, fn) =>
							fn.and(fn.eq(f.id, delivery.deviceId!), fn.eq(f.userId, delivery.userId)),
						)
						.build(),
				);
				await complete(delivery.id, "SKIPPED");
			} else
				// Retry delay uses the database clock; kept raw (interval arithmetic on now()).
				await queryRaw(
					`UPDATE "NotificationDelivery" SET "lockedUntil"=NULL,"nextAttemptAt"=now()+($2*interval '1 second'),"lastError"=$3,"updatedAt"=now() WHERE "id"=$1`,
					[
						delivery.id,
						error instanceof PushConfigurationMissing
							? 3600
							: Math.min(3600, 30 * 2 ** Math.min(delivery.attempts, 7)),
						error instanceof PushConfigurationMissing
							? "Canal não configurado"
							: "Falha no canal de notificação",
					],
				);
		}
	}
}
async function complete(id: string, status: string) {
	await executeStatement(
		db.sql.public.NotificationDelivery.update({
			lastError: null,
			lockedUntil: null,
			status,
			updatedAt: new Date(),
		})
			.where((f, fn) => fn.eq(f.id, id))
			.build(),
	);
}

const accountTypeLabels: Record<string, string> = {
	CASH: "Dinheiro",
	CHECKING: "Conta corrente",
	CREDIT_CARD: "Cartão de crédito",
	CRYPTO: "Cripto",
	INVESTMENT: "Investimento",
	REWARDS: "Recompensas",
	SAVINGS: "Poupança",
};

interface TransferEmailInfo {
	accounts: { institution: string | null; name: string | null; type: string }[];
	recipientName: string;
	senderName: string;
}

async function transferEmailInfo(transferId: string): Promise<TransferEmailInfo> {
	const [names] = await queryRaw<{ recipientName: string; senderName: string }>(
		`SELECT sender."name" AS "senderName",recipient."name" AS "recipientName" FROM "AccountTransfer" invitation JOIN "user" sender ON sender."id"=invitation."senderId" JOIN "user" recipient ON recipient."id"=invitation."recipientId" WHERE invitation."id"=$1`,
		[transferId],
	);
	const accounts = await queryRaw<TransferEmailInfo["accounts"][number]>(
		`SELECT account."name",account."type",institution."name" AS "institution" FROM "AccountTransferItem" item JOIN "FinancialAccount" account ON account."id"=item."accountId" LEFT JOIN "FinancialInstitution" institution ON institution."id"=account."institutionId" WHERE item."transferId"=$1 ORDER BY account."name",account."id"`,
		[transferId],
	);
	return { accounts, recipientName: names?.recipientName ?? "", senderName: names?.senderName ?? "" };
}

function transferEmailContent(event: string, info: TransferEmailInfo) {
	const items = info.accounts.map(account => {
		const type = accountTypeLabels[account.type] ?? account.type;
		return {
			subtitle: account.institution ? `${type} - ${account.institution}` : type,
			title: account.name?.trim() || type,
		};
	});
	if (event === "PENDING")
		return {
			details: { items, itemsHeading: "Contas do convite" },
			preview: `${info.senderName} quer transferir contas para você. Revise antes de aceitar.`,
		};
	return {
		details: {
			items,
			itemsHeading: event === "ACCEPTED" ? "Contas transferidas" : "Contas do convite",
			lines: [
				event === "ACCEPTED"
					? `As contas agora pertencem a ${info.recipientName} e deixaram de aparecer para você.`
					: "Nenhuma conta foi transferida e tudo continua com você.",
			],
		},
		preview:
			event === "ACCEPTED"
				? `${info.recipientName} aceitou o convite de transferência.`
				: `${info.recipientName} recusou o convite de transferência.`,
	};
}
