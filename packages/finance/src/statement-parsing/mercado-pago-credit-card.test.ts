import { describe, expect, test } from "bun:test";
import { parseMercadoPagoCreditCardStatementText } from "./mercado-pago-credit-card";

const header = `
Vence em
20/08/2026
Cartão Visa [************9965]
Data Movimentações Valor em R$
`;
const footer = `
Total R$ 361,18
Fechamento da fatura 15/08/2026
Parcele a fatura
`;

describe("parseMercadoPagoCreditCardStatementText", () => {
	test("parses purchases and moves installments back to their first installment date", () => {
		const result = parseMercadoPagoCreditCardStatementText(`${header}
27/10 MP*4TRONICS Parcela 10 de 11 R$ 23,03
03/08 MERCADOLIVRE*SMARTTECH R$ 24,19
08/08 MERCADOLIVRE*MERCADOLIVRE Parcela 1 de 8 R$ 31,16
${footer}`);

		expect(result.statementDate).toBe("2026-08-15");
		expect(result.dueDate).toBe("2026-08-20");
		expect(result.purchases).toEqual([
			{
				currentInstallment: 10,
				description: "MP*4TRONICS",
				installmentAmount: 23.03,
				installments: 11,
				purchaseDate: "2025-10-27",
				totalAmount: 253.33,
			},
			{
				currentInstallment: 1,
				description: "MERCADOLIVRE*SMARTTECH",
				installmentAmount: 24.19,
				installments: 1,
				purchaseDate: "2026-08-03",
				totalAmount: 24.19,
			},
			{
				currentInstallment: 1,
				description: "MERCADOLIVRE*MERCADOLIVRE",
				installmentAmount: 31.16,
				installments: 8,
				purchaseDate: "2026-08-08",
				totalAmount: 249.28,
			},
		]);
	});

	test("recognizes several installments posted together as an anticipation", () => {
		const result = parseMercadoPagoCreditCardStatementText(`${header}
26/08 MP*ALIEXPRESS Parcela 1 de 12 R$ 34,50
26/08 MP*ALIEXPRESS Parcela 2 de 12 R$ 34,46
26/08 MP*ALIEXPRESS Parcela 3 de 12 R$ 34,46
26/08 MP*ALIEXPRESS Parcela 1 de 12 R$ 34,71
${footer}`);
		expect(result.purchases).toHaveLength(2);
		expect(result.purchases[0]!.description).toContain("[[anticipated:1:3450;2:3446;3:3446]]");
		expect(result.purchases[1]!.description).toBe("MP*ALIEXPRESS");
	});

	test("does not import the invoice payment", () => {
		const result = parseMercadoPagoCreditCardStatementText(`
Vence em 20/08/2026
19/07 Pagamento da fatura de julho/2026 R$ 389,76
${header}
13/08 MP*MELIMAIS R$ 9,90
${footer}`);
		expect(result.purchases.map(purchase => purchase.description)).toEqual(["MP*MELIMAIS"]);
	});
});

test("preserves refund signs without importing invoice payments", () => {
	const result = parseMercadoPagoCreditCardStatementText(`Vence em 20/08/2026
Fechamento da fatura 15/08/2026
Cartão Visa
01/08 LOJA R$ 100,00
02/08 Estorno LOJA R$ -25,00
03/08 Estorno LOJA -R$ 10,00
04/08 Estorno LOJA R$ −5,00
05/08 Pagamento da fatura R$ 100,00
Parcele a fatura`);
	expect(result.purchases.map(p => p.installmentAmount)).toEqual([100, -25, -10, -5]);
	expect(result.purchases.map(p => p.totalAmount)).toEqual([100, -25, -10, -5]);
});

test("imports unsigned refunds before card purchases without importing invoice payments", () => {
	const statement = parseMercadoPagoCreditCardStatementText(`Vence em 20/10/2026
Movimentações na fatura
20/09 Pagamento da fatura de setembro/2026 R$ 758,52
10/10 Crédito concedido R$ 257,80
Cartão Visa
08/10 ASA*HAPPY TECNOLOGIA E R$ 257,80
12/10 ASA*HAPPY TECNOLOGIA E R$ 257,80
Fechamento da fatura 15/10/2026
Parcele a fatura`);
	expect(statement.purchases).toEqual([
		{
			currentInstallment: 1,
			description: "Crédito concedido",
			installmentAmount: -257.8,
			installments: 1,
			purchaseDate: "2026-10-10",
			totalAmount: -257.8,
		},
		{
			currentInstallment: 1,
			description: "ASA*HAPPY TECNOLOGIA E",
			installmentAmount: 257.8,
			installments: 1,
			purchaseDate: "2026-10-08",
			totalAmount: 257.8,
		},
		{
			currentInstallment: 1,
			description: "ASA*HAPPY TECNOLOGIA E",
			installmentAmount: 257.8,
			installments: 1,
			purchaseDate: "2026-10-12",
			totalAmount: 257.8,
		},
	]);
});

test("treats merchant-labelled movements before card purchases as refunds", () => {
	const statement = parseMercadoPagoCreditCardStatementText(`Vence em 20/10/2026
Movimentações na fatura
12/11 Reembolso UBER *ONE MEMBERSHIP UBER R$ 6,00
Cartão Visa
08/10 ASA*HAPPY TECNOLOGIA E R$ 257,80
Fechamento da fatura 15/10/2026
Parcele a fatura`);
	expect(statement.purchases.map(purchase => purchase.installmentAmount)).toEqual([-6, 257.8]);
});

test("a refund-labelled card line is negative even outside the movements section", () => {
	const statement = parseMercadoPagoCreditCardStatementText(`Vence em 20/10/2026
Cartão Visa
12/10 Reembolso UBER *ONE MEMBERSHIP UBER R$ 6,00
Fechamento da fatura 15/10/2026
Parcele a fatura`);
	expect(statement.purchases[0]?.installmentAmount).toBe(-6);
});

test("infers an abbreviated, unsigned credit from the statement total", () => {
	const statement = parseMercadoPagoCreditCardStatementText(`Vence em 20/10/2026
Cartão Visa
12/10 REEMB UBER ONE R$ 6,00
08/10 LOJA R$ 100,00
Total R$ 94,00
Fechamento da fatura 15/10/2026
Parcele a fatura`);
	expect(statement.purchases.map(purchase => purchase.installmentAmount)).toEqual([-6, 100]);
});

test("keeps interest and fines listed among the movements as charges", () => {
	const statement = parseMercadoPagoCreditCardStatementText(`Vence em 22/07/2024
Movimentações na fatura
22/06 Pagamento da fatura de junho/2024 R$ 781,02
15/07 Juros de mora R$ 0,52
15/07 Multas por atraso R$ 15,34
Cartão Visa [************6467]
15/07 IOF rotativo R$ 3,09
15/07 Juros do rotativo R$ 8,80
Parcele a fatura`);
	expect(statement.purchases.map(purchase => purchase.installmentAmount)).toEqual([0.52, 15.34, 3.09, 8.8]);
});

describe("Mercado Pago side-by-side closing and due columns", () => {
	test("reads 'Fechou em' and 'Vence em' dates from the line below the headings", () => {
		const result = parseMercadoPagoCreditCardStatementText(`Total a pagar
                                   Fechou em                Vence em
R$ 213,09                       05/06/2024               10/06/2024
Cartão Visa [************9965]
Data Movimentações Valor em R$
27/04 LOJA Parcela 2 de 12 R$ 10,00
Total R$ 10,00
Parcele a fatura
`);
		expect(result.statementDate).toBe("2024-06-05");
		expect(result.dueDate).toBe("2024-06-10");
	});
});
