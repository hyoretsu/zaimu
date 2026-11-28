export type CreditCardImportProvider =
	"MERCADO_PAGO" | "BRADESCO" | "INTER" | "NUBANK" | "PICPAY" | "WILL_BANK";

export interface CreditCardStatementPurchase {
	/** Original date token before provider-specific installment date inference. */
	statementPurchaseDate?: string;
	currentInstallment: number;
	description: string;
	/** Index of the purchase offset by this financing, when the statement contains both. */
	financingSourceIndex?: number;
	installmentAmount: number;
	installments: number;
	/** Zero-value original synthesized for a financing whose source purchase is not in the statement. */
	placeholderOriginal?: boolean;
	purchaseDate: string;
	totalAmount: number;
}

export interface CreditCardStatement {
	/** Explicit closing of the next cycle, independent of the current invoice. */
	nextStatementDate?: string;
	dueDate?: string;
	provider: CreditCardImportProvider;
	purchases: CreditCardStatementPurchase[];
	statementDate?: string;
}
