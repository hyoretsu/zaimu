import { t } from "elysia";
import { FinancialFeeDTO } from "~/modules/currencies/application/financial-money";
import { DebtSplitReturnDTO } from "~/modules/debts/infra/elysia/DebtSplitsDTO";
import { DataAccess } from "~/modules/sharing/infra/DataSharesDTO";

export const CreditPurchaseEditReturn = t.Object({
	access: DataAccess,
	currency: t.Optional(t.String()),
	debtSplit: t.Union([DebtSplitReturnDTO, t.Null()]),
	exchangeRate: t.Optional(t.Nullable(t.Number())),
	externalId: t.Union([t.String(), t.Null()]),
	feeAmount: t.Union([t.Number(), t.Null()]),
	fees: t.Optional(t.Array(FinancialFeeDTO)),
	id: t.String(),
	installmentImportedNumbers: t.Array(t.Integer()),
	originalAmount: t.Optional(t.Nullable(t.Number())),
	ownerId: t.String(),
	purchaseDate: t.String(),
	refinancedFromPurchaseId: t.Nullable(t.String()),
	refinancingPurchaseIds: t.Array(t.String()),
	statementDate: t.Optional(t.Nullable(t.String())),
	time: t.Nullable(t.String()),
	totalAmountCents: t.Integer(),
});
export type CreditPurchaseEditReturn = typeof CreditPurchaseEditReturn.static;
