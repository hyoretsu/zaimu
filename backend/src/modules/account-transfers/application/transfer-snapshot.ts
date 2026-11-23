import { replayCreditBook } from "@zaimu/finance/credit-book";
import { getFinancialAccountBalances } from "~/modules/accounts/application/get-financial-account-balances";
import { monetaryBalancesSql } from "~/modules/accounts/application/monetary-balances-sql";
import { loadCreditBook } from "~/modules/creditCards/application/normalized-credit-book";
import { userFinancialDate } from "~/shared/application/financial-date";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";
import { availableTransferName, recurrenceMoves, transferVersion } from "../domain/transfer-policy";

// Same ownership graph powers preview fingerprints and database write guards.
export const transferTables = [
	"TransactionTransferSuggestionRejection",
	"TransactionImportTransferSuggestionRejection",
	"FinancialAccount",
	"CreditCard",
	"RewardsAccount",
	"Transaction",
	"TransactionHistory",
	"TransactionExternalReference",
	"BalanceAdjustment",
	"FinancialAccountYield",
	"FinancialAccountYieldRateHistory",
	"DetachedRewardCredit",
	"CreditCardStatement",
	"CreditCardHistory",
	"CreditPurchaseRecord",
	"CreditInstallmentPlan",
	"CreditInstallmentRecord",
	"CreditRefundRecord",
	"CreditStatementCharge",
	"CreditRefundReview",
	"CreditEntryReference",
	"CreditPurchaseHistory",
	"CreditPurchaseImportIdentity",
	"CreditBookTombstone",
	"Recurrence",
	"RecurrenceHistory",
	"RecurrenceOccurrence",
	"TransactionImport",
	"TransactionImportItem",
	"CreditCardImport",
	"CreditCardImportItem",
	"DebtSplit",
	"DebtSplitParticipant",
	"DebtTransactionLink",
	"DebtPurchaseLink",
	"LoanPayment",
	"UserFinancialInstitution",
	"UserInstitutionProfileChange",
	"Category",
	"TagAssignment",
	"OpenFinanceBinding",
	"OpenFinanceRecord",
	"OpenFinanceIdentity",
	"DetachedFinancialRecord",
] as const;
export type TransferRow = Record<string, unknown> & { id?: string };
export type Snapshot = Record<string, TransferRow[]>;

// Override native NUMERIC values before PostgreSQL JSON decoding can round them to numbers.
// Keep fiat amounts/rates in the remaining tables unchanged; SQL casts preserve nulls.
const nativeSnapshotColumns: Partial<Record<(typeof transferTables)[number], readonly string[]>> = {
	BalanceAdjustment: ["balance"],
	CreditPurchaseRecord: ["cashbackAmount"],
	DetachedRewardCredit: ["amount"],
	FinancialAccountYield: ["amount"],
	RewardsAccount: ["initialBalance"],
	Transaction: ["amount", "destinationAmount", "paymentAmount", "originalAmount", "exchangeRate"],
};

export async function loadTransferSnapshot(senderId: string, recipientId: string) {
	const snapshot: Snapshot = {};
	for (const table of transferTables) {
		const nativeColumns = nativeSnapshotColumns[table];
		const data = nativeColumns
			? `to_jsonb(row) || jsonb_build_object(${nativeColumns.map(column => `'${column}', row."${column}"::text`).join(", ")})`
			: "to_jsonb(row)";
		snapshot[table] = await queryRaw(
			`SELECT ${data} AS data FROM "${table}" row WHERE zaimu_record_owner($1,to_jsonb(row))=ANY($2::text[]) ORDER BY to_jsonb(row)::text`,
			[table, [senderId, recipientId]],
		).then(rows => rows.map(row => row.data as TransferRow));
	}
	// Holdings have no userId: scope them through their owning containers explicitly.
	snapshot.accountAssets = await queryRaw(
		`SELECT to_jsonb(holding) || jsonb_build_object('balance', holding."balance"::text) AS data FROM "FinancialAccountAsset" holding
		 JOIN "FinancialAccount" account ON account."id"=holding."financialAccountId"
		 WHERE account."userId"=ANY($1::text[]) ORDER BY holding."financialAccountId",holding."assetCode"`,
		[[senderId, recipientId]],
	).then(rows => rows.map(row => row.data as TransferRow));
	snapshot.cryptoHoldings = await queryRaw(
		`SELECT to_jsonb(holding) AS data FROM "CryptoAccountHolding" holding
		 JOIN "FinancialAccount" account ON account."id"=holding."financialAccountId"
		 WHERE account."userId"=ANY($1::text[]) ORDER BY holding."financialAccountId",holding."assetCode",holding."networkId"`,
		[[senderId, recipientId]],
	).then(rows => rows.map(row => row.data as TransferRow));
	snapshot.institutionPolicies = await queryRaw(
		`SELECT to_jsonb(row) AS data FROM "FinancialInstitutionYieldPolicy" row ORDER BY "id" FOR SHARE`,
	).then(rows => rows.map(row => row.data as TransferRow));
	snapshot.institutionRules = await queryRaw(
		`SELECT to_jsonb(row) AS data FROM "FinancialInstitutionProfile" row ORDER BY "id" FOR SHARE`,
	).then(rows => rows.map(row => row.data as TransferRow));
	snapshot.institutions = await queryRaw(
		`SELECT to_jsonb(row) AS data FROM "FinancialInstitution" row WHERE "id"=ANY($1::text[]) ORDER BY "id" FOR SHARE`,
		[
			snapshot.FinancialAccount.flatMap(account =>
				account.institutionId ? [String(account.institutionId)] : [],
			),
		],
	).then(rows => rows.map(row => row.data as TransferRow));
	return snapshot;
}

export async function describeTransfer(
	senderId: string,
	recipientId: string,
	accountIds: string[],
	snapshot: Snapshot,
) {
	const accounts = snapshot.FinancialAccount.filter(
		row => accountIds.includes(String(row.id)) && row.userId === senderId,
	);
	if (accounts.length !== accountIds.length)
		throw new HttpException(
			"Uma conta do convite foi removida ou mudou de titular. Cancele o convite e crie outro.",
			409,
		);
	const selected = new Set(accountIds);
	const cards = snapshot.CreditCard.filter(row => selected.has(String(row.financialAccountId)));
	const cardIds = new Set(cards.map(row => String(row.id)));
	const recurrences = snapshot.Recurrence.filter(
		row =>
			row.userId === senderId &&
			(selected.has(String(row.originFinancialAccountId)) ||
				selected.has(String(row.destinationFinancialAccountId)) ||
				cardIds.has(String(row.creditCardId))),
	);
	const moves = (row: TransferRow) =>
		recurrenceMoves(
			[
				row.originFinancialAccountId as string | null,
				row.destinationFinancialAccountId as string | null,
				row.creditCardId
					? (snapshot.CreditCard.find(card => card.id === row.creditCardId)
							?.financialAccountId as string)
					: null,
			],
			selected,
		);

	const institutions = await queryRaw<{ id: string; name: string }>(
		`SELECT "id","name" FROM "FinancialInstitution" WHERE "id"=ANY($1::text[])`,
		[accounts.map(a => a.institutionId).filter(Boolean)],
	);
	const names = new Map<string, Set<string>>();
	for (const account of snapshot.FinancialAccount.filter(row => row.userId === recipientId)) {
		const key = `${account.institutionId}:${account.type}`;
		const used = names.get(key) ?? new Set<string>();
		used.add(String(account.name ?? ""));
		names.set(key, used);
	}
	const asOf = await userFinancialDate(senderId);
	const balances = await queryRaw<{
		accountId: string;
		assetCode: string;
		networkId: string | null;
		balance: string;
	}>(monetaryBalancesSql, [senderId, [asOf]]);
	const pointsAccountIds = accounts
		.filter(account =>
			snapshot.RewardsAccount.some(
				reward => reward.financialAccountId === account.id && reward.kind === "POINTS",
			),
		)
		.map(account => String(account.id));
	const pointsBalances = await getFinancialAccountBalances(pointsAccountIds, new Date(`${asOf}T12:00:00Z`));
	const presented = await Promise.all(
		accounts.map(async account => {
			const key = `${account.institutionId}:${account.type}`;
			const used = names.get(key) ?? new Set<string>();
			names.set(key, used);
			const destinationName = availableTransferName(account.name as string | null, used);
			const card = cards.find(card => card.financialAccountId === account.id);

			const statements = card
				? replayCreditBook(
						await loadCreditBook(queryRaw, senderId, String(card.id), false, false),
						asOf,
					)
						.statements.filter(statement => !statement.isForecast)
						.map(statement => ({
							amountDue: statement.amountDue,
							currency: String(card.currency),
							dueDate: statement.dueDate,
							id: statement.id,
							totalAmount: statement.totalAmount,
						}))
				: [];
			return {
				assets: balances
					.filter(row => row.accountId === account.id)
					.map(row => ({
						assetCode: row.assetCode,
						balance: row.balance,
						networkId: row.networkId ?? null,
					})),
				destinationName,
				id: String(account.id),
				institutionName: institutions.find(i => i.id === account.institutionId)?.name ?? null,
				isHidden: Boolean(account.isHidden),
				name: account.name as string | null,
				pointsBalance: pointsAccountIds.includes(String(account.id))
					? (pointsBalances.get(String(account.id)) ?? 0)
					: null,
				rewardsKind: (snapshot.RewardsAccount.find(row => row.financialAccountId === account.id)
					?.kind ?? null) as "POINTS" | "CASHBACK" | null,
				statements,
				type: String(account.type),
				yieldCurrency: account.yieldCurrency == null ? null : String(account.yieldCurrency),
			};
		}),
	);
	const transactions = snapshot.Transaction.filter(
		row =>
			row.userId === senderId &&
			(selected.has(String(row.originFinancialAccountId)) ||
				selected.has(String(row.destinationFinancialAccountId)) ||
				cardIds.has(String(row.paymentCreditCardId))),
	);
	const separated = transactions.filter(row =>
		[
			row.originFinancialAccountId,
			row.destinationFinancialAccountId,
			row.paymentCreditCardId
				? snapshot.CreditCard.find(card => card.id === row.paymentCreditCardId)?.financialAccountId
				: null,
		]
			.filter(Boolean)
			.some(id => !selected.has(String(id))),
	);
	const counts = {
		imports:
			snapshot.TransactionImport.filter(row => selected.has(String(row.financialAccountId))).length +
			snapshot.CreditCardImport.filter(row => cardIds.has(String(row.creditCardId))).length,
		pausedRecurrences: recurrences.filter(row => !moves(row)).length,
		purchases: snapshot.CreditPurchaseRecord.filter(row => cardIds.has(String(row.creditCardId))).length,
		recurrences: recurrences.filter(moves).length,
		separatedMovements:
			separated.length +
			snapshot.CreditPurchaseRecord.filter(
				row =>
					row.cashbackAccountId &&
					selected.has(String(row.cashbackAccountId)) !== cardIds.has(String(row.creditCardId)),
			).length +
			snapshot.LoanPayment.filter(row => selected.has(String(row.financialAccountId))).length,
		statements: snapshot.CreditCardStatement.filter(row => cardIds.has(String(row.creditCardId))).length,
		transactions: transactions.length,
	};
	return {
		accounts: presented,
		counts,
		version: transferVersion({ accountIds, accounts: presented, asOf, snapshot }),
		warnings: [],
	};
}
