import { t } from "elysia";
import { DebtSplitInputDTO } from "~/modules/debts/infra/elysia/DebtSplitsDTO";
import { TagList } from "~/modules/tags/infra/elysia/TagsDTO";

export const ImportedPurchaseTaxDTO = t.Object({
	amount: t.Number({ exclusiveMinimum: 0 }),
	name: t.String({ maxLength: 100, minLength: 1 }),
});
export const CreditCardImportItemUpdateDTO = t.Object({
	currency: t.Optional(t.String({ maxLength: 3, minLength: 3 })),
	debtSplit: t.Optional(t.Nullable(DebtSplitInputDTO)),
	description: t.Optional(t.String({ maxLength: 500 })),
	dueDate: t.Optional(t.String({ format: "date" })),
	installments: t.Optional(t.Number({ maximum: 48, minimum: 1 })),
	isSelected: t.Optional(t.Boolean()),
	isStatementCharge: t.Optional(t.Boolean()),
	originalAmount: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
	purchaseDate: t.Optional(t.String()),
	statementDate: t.Optional(t.String({ format: "date" })),
	storeName: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
	tags: t.Optional(TagList),
	taxes: t.Optional(t.Array(ImportedPurchaseTaxDTO, { maxItems: 20 })),
	taxPurchaseItemId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
	time: t.Optional(t.Nullable(t.String({ pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?$" }))),
	totalAmount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
});

export const CreditCardImportItemReconcileDTO = t.Object({
	creditPurchaseId: t.String({ maxLength: 44, minLength: 1 }),
	sources: t.Optional(
		t.Partial(
			t.Object({
				debtSplit: t.Union([t.Literal("duplicate"), t.Literal("imported")]),
				description: t.Union([t.Literal("duplicate"), t.Literal("imported")]),
				purchaseDate: t.Union([t.Literal("duplicate"), t.Literal("imported")]),
				storeName: t.Union([t.Literal("duplicate"), t.Literal("imported")]),
				tags: t.Union([t.Literal("duplicate"), t.Literal("imported")]),
				time: t.Union([t.Literal("duplicate"), t.Literal("imported")]),
			}),
		),
	),
});

export const RefundImportReviewDTO = t.Object({
	anticipate: t.Optional(t.Boolean()),
	policy: t.Optional(t.Union([t.Literal("KEEP_INSTALLMENTS"), t.Literal("CANCEL_FUTURE_INSTALLMENTS")])),
	purchase: t.Optional(
		t.Object({
			description: t.String({ maxLength: 500, minLength: 1 }),
			installments: t.Integer({ maximum: 48, minimum: 1 }),
			purchaseDate: t.String({ format: "date" }),
			storeName: t.Optional(t.String({ maxLength: 200 })),
			tags: t.Optional(TagList),
			totalAmount: t.Number({ exclusiveMinimum: 0 }),
		}),
	),
	purchaseId: t.Optional(t.String({ maxLength: 44, minLength: 1 })),
	refundDate: t.Optional(t.String({ format: "date" })),
});
export type RefundImportReviewDTO = typeof RefundImportReviewDTO.static;

/** What a review action left of the import: the client patches its cache with it instead of re-reading. */
export const ImportReviewProgressReturn = t.Object({
	finished: t.Boolean(),
	pendingItemCount: t.Integer(),
	removedItemIds: t.Array(t.String()),
});
export const ImportApprovalReturn = t.Object({
	...ImportReviewProgressReturn.properties,
	created: t.Integer(),
});

export const SavedRefundImportReviewReturn = t.Object({ refundReview: RefundImportReviewDTO });

const statementDate = t.String({ format: "date" });
export const ParsedStatementPurchaseDTO = t.Object({
	currentInstallment: t.Integer({ maximum: 999, minimum: 1 }),
	description: t.String({ maxLength: 500 }),
	financingSourceIndex: t.Optional(t.Integer({ minimum: 0 })),
	installmentAmount: t.Number(),
	installments: t.Integer({ maximum: 999, minimum: 1 }),
	placeholderOriginal: t.Optional(t.Boolean()),
	purchaseDate: t.String({ maxLength: 40, minLength: 1 }),
	statementPurchaseDate: t.Optional(t.String({ maxLength: 40 })),
	totalAmount: t.Number(),
});
const ParsedCreditCardStatementDTO = t.Object({
	dueDate: t.Optional(statementDate),
	nextStatementDate: t.Optional(statementDate),
	provider: t.Union([
		t.Literal("MERCADO_PAGO"),
		t.Literal("BRADESCO"),
		t.Literal("INTER"),
		t.Literal("NUBANK"),
		t.Literal("PICPAY"),
		t.Literal("WILL_BANK"),
	]),
	purchases: t.Array(ParsedStatementPurchaseDTO, { maxItems: 5000 }),
	reportedPreviousBalance: t.Optional(t.Number()),
	statementDate: t.Optional(statementDate),
});
export const CreateParsedCreditCardImportBody = t.Object({
	creditCardId: t.String({ maxLength: 36, minLength: 1 }),
	fileName: t.String({ maxLength: 255, minLength: 1 }),
	statement: ParsedCreditCardStatementDTO,
	statementId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
});
/** Statements of one card, in the order they must be applied. */
export const CreateParsedCreditCardImportsBody = t.Object({
	creditCardId: t.String({ maxLength: 36, minLength: 1 }),
	files: t.Array(
		t.Object({
			fileName: t.String({ maxLength: 255, minLength: 1 }),
			statement: ParsedCreditCardStatementDTO,
		}),
		{ maxItems: 100, minItems: 1 },
	),
	statementId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
});
