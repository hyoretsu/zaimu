import { withImportedRefinancing } from "@zaimu/finance/imported-anticipation";
import { groupAnticipatedInstallments } from "./anticipated-installments";
import type { CreditCardStatement, CreditCardStatementPurchase } from "./credit-card-statement";
import { statementMoney } from "./statement-money";

const monthNumbers: Record<string, number> = {
	abr: 4,
	ago: 8,
	dez: 12,
	fev: 2,
	jan: 1,
	jul: 7,
	jun: 6,
	mai: 5,
	mar: 3,
	nov: 11,
	out: 10,
	set: 9,
};

const moneyToNumber = statementMoney;
const dateKey = (date: Date) => date.toISOString().slice(0, 10);

function parseFullDate(value: string) {
	const [day, month, year] = value.split("/").map(Number);
	if (!day || !month || !year) throw new Error("Data inválida");
	return new Date(year, month - 1, day);
}

function parseStatementDate(text: string) {
	const dateMatch = text.match(/DATA\s+DOCUMENTO\s+(\d{2}\/\d{2}\/\d{4})/iu);
	return dateMatch ? parseFullDate(dateMatch[1]!) : undefined;
}

function isPurchase(description: string) {
	// Points redemptions only settle the invoice, like payments; they are not refunds.
	return !/^(?:pagamento|resgate\s+pontos)\b/iu.test(description);
}

/** Amount the bank financed for a plan, recovered from its first installment and that installment's interest. */
function financedBalance(installment: number, installments: number, interest: number) {
	const share = 1 - interest / installment;
	if (!(share > 0 && share < 1)) return undefined;
	const rate = share ** (-1 / installments) - 1;
	return interest / rate;
}

const refinancedPurchaseCredit = /^compra\s+parcelada\b/iu;

/**
 * A bank refinancing cancels the original purchase with a credit and opens a plan for its balance.
 * Credits are paired with plans by financed balance and folded into the plan, never kept as refunds.
 */
function pairRefinancingCredits(
	purchases: CreditCardStatementPurchase[],
	interests: Map<CreditCardStatementPurchase, number>,
) {
	const credits = purchases.filter(
		p =>
			p.installments === 1 &&
			p.installmentAmount < 0 &&
			refinancedPurchaseCredit.test(p.description.trim()),
	);
	const candidates = [...interests]
		.filter(([plan]) => plan.currentInstallment === 1 && plan.installments > 1)
		.flatMap(([plan, interest]) => {
			const balance = financedBalance(plan.installmentAmount, plan.installments, interest);
			if (balance === undefined) return [];
			return credits.flatMap(credit => {
				const difference = Math.abs(balance - Math.abs(credit.installmentAmount));
				return difference <= Math.max(0.1, balance * 0.005) ? [{ credit, difference, plan }] : [];
			});
		})
		.toSorted((a, b) => a.difference - b.difference);
	const usedCredits = new Set<CreditCardStatementPurchase>();
	const planCredits = new Map<CreditCardStatementPurchase, CreditCardStatementPurchase>();
	for (const { credit, plan } of candidates) {
		if (usedCredits.has(credit) || planCredits.has(plan)) continue;
		usedCredits.add(credit);
		planCredits.set(plan, credit);
	}
	return purchases
		.filter(p => !usedCredits.has(p))
		.map(p => {
			const credit = planCredits.get(p);
			return credit
				? {
						...p,
						description: withImportedRefinancing(
							p.description,
							Math.round(Math.abs(credit.installmentAmount) * 100),
						),
					}
				: p;
		});
}

export function parseInterCreditCardStatementText(text: string): CreditCardStatement {
	// Older Inter PDFs map parentheses (and other glyphs) to NUL in their font.
	text = text
		.replace(
			// biome-ignore lint/suspicious/noControlCharactersInRegex: Inter PDF fonts emit actual NUL glyphs around installment labels.
			/\u0000(Parcela\s+\d{1,2}\s+de\s+\d{1,2})\u0000/giu,
			"($1)",
		)
		.replaceAll("\u0000", " ");
	// PDF.js may place the Pix breakdown between its description and amount.
	text = text.replace(/\nPrincipal[^\n]*\n[\t ]*(?=-[\t ]+R\$)/giu, "\t");
	// Refinanced purchases ("PARCELAMENTO DE COMPRA") put the INTER beneficiary after the breakdown;
	// the interest is kept to pair the plan with the credit that cancelled the original purchase.
	text = text.replace(
		/\nPrincipal[^\n]*Juros\s*\(R\$\s*([\d.,]+)\)[^\n]*\n[\t ]*INTER[\t ]+(?=R\$)/giu,
		(_, interest: string) => `\t{{interest:${interest}}}\t`,
	);
	const dueDateMatch = text.match(/(?:Data\s+de\s+)?Vencimento\s+(\d{2}\/\d{2}\/\d{4})/iu);
	const dueDate = dueDateMatch ? parseFullDate(dueDateMatch[1]!) : undefined;
	const statementDate = parseStatementDate(text);
	const expensesStart = text.search(/Despesas\s+da\s+fatura/iu);
	if (expensesStart < 0) throw new Error("Não foi possível encontrar as despesas da fatura");
	const expensesAfterStart = text.slice(expensesStart);
	const nextStatementOffset = expensesAfterStart.search(/Próxima\s+fatura/iu);
	const expenses = expensesAfterStart.slice(0, nextStatementOffset < 0 ? undefined : nextStatementOffset);
	const purchasePattern =
		/^(\d{2})\s+(?:de\s+)?([A-Za-zÀ-ÿ]{3})\.?(?:\s+)(\d{4})\s+(.+?)[\t ]+(?:-[\t ]+)?([+−-]?[\t ]*R\$[\t ]*[+−-]?[\t ]*[\d.]+,\d{2}[\t ]*[+−-]?)[\t ]*$/gimu;
	const purchases: CreditCardStatementPurchase[] = [];
	const refinancingInterest = new Map<CreditCardStatementPurchase, number>();
	for (const match of expenses.matchAll(purchasePattern)) {
		let description = match[4]!.trim();
		const interestToken = description.match(/\s*\{\{interest:([\d.,]+)\}\}$/u);
		if (interestToken) description = description.slice(0, interestToken.index).trim();
		if (!isPurchase(description)) continue;
		const month = monthNumbers[match[2]!.toLocaleLowerCase("pt-BR")];
		if (!month) continue;
		const installment = description.match(/\s*\(Parcela\s+(\d{1,2})\s+de\s+(\d{1,2})\)\s*$/iu);
		const currentInstallment = Number(installment?.[1] ?? 1);
		const installments = Number(installment?.[2] ?? 1);
		const isCredit = match[5]!.includes("+") || /^(?:estorno|crédito)\b/iu.test(description);
		const installmentAmount = Math.abs(moneyToNumber(match[5]!)) * (isCredit ? -1 : 1);
		if (
			currentInstallment < 1 ||
			installments < currentInstallment ||
			installments > 48 ||
			!Number.isFinite(installmentAmount)
		)
			continue;
		const purchase: CreditCardStatementPurchase = {
			currentInstallment,
			description: description.replace(/\s*\(Parcela\s+\d{1,2}\s+de\s+\d{1,2}\)\s*$/iu, ""),
			installmentAmount,
			installments,
			purchaseDate: dateKey(new Date(Number(match[3]), month - 1, Number(match[1]))),
			statementPurchaseDate: `${match[1]}/${match[2]}/${match[3]}`,
			totalAmount: Math.round(installmentAmount * installments * 100) / 100,
		};
		if (interestToken)
			refinancingInterest.set(purchase, Math.abs(moneyToNumber(`R$ ${interestToken[1]}`)));
		purchases.push(purchase);
	}
	if (!purchases.length) throw new Error("Nenhuma compra foi encontrada na fatura");
	return {
		dueDate: dueDate ? dateKey(dueDate) : undefined,
		provider: "INTER",
		purchases: groupAnticipatedInstallments(pairRefinancingCredits(purchases, refinancingInterest)),
		statementDate: statementDate ? dateKey(statementDate) : undefined,
	};
}
