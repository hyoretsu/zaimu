import { groupAnticipatedInstallments } from "./anticipated-installments";
import type { CreditCardStatement, CreditCardStatementPurchase } from "./credit-card-statement";
import { inferCreditsFromTotal } from "./infer-credits-from-total";
import { normalizeMercadoPagoText } from "./mercado-pago-text";
import { statementMoney } from "./statement-money";

const moneyToNumber = statementMoney;
// Older layouts print "Compra em <loja>"; later ones print only the store, and installments are matched by description.
const purchasePrefix = /^Compra em\s+/iu;
// Interest, fines, taxes and fees are charges even when listed among the movements.
const chargeLabel = /^(?:juros|multas?|iof|tarifas?|anuidade|encargos?|seguro)\b/iu;
// Credits are labelled; they must stay credits even when the printed total also discounts a partial payment,
// which makes the signed sum disagree with the total and disables the inference below.
export const isMercadoPagoCreditLabel = (description: string) =>
	/^(?:cr[eé]dito(?:\s+(?:concedido|devolvido))?|revers[aã]o|estorno|devolu[cç][aã]o)\b/iu.test(
		description.trim(),
	);
const dateKey = (day: number, month: number, year: number) =>
	`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

function parseFullDate(value: string) {
	const [day, month, year] = value.split("/").map(Number);
	if (!day || !month || !year) throw new Error("Data inválida");
	return new Date(year, month - 1, day);
}

function inferPurchaseDate(day: number, month: number, statementDate: Date, currentInstallment: number) {
	const statementMonth = statementDate.getFullYear() * 12 + statementDate.getMonth();
	const candidates = [0, 1, 2, 3, 4].map(yearsAgo => {
		const year = statementDate.getFullYear() - yearsAgo;
		const date = new Date(year, month - 1, day);
		const monthDistance = statementMonth - (year * 12 + month - 1);
		const expectedDistance = currentInstallment - 1;
		const statementDistance = Math.min(
			Math.abs(monthDistance - expectedDistance),
			Math.abs(monthDistance - currentInstallment),
		);
		return { date, score: statementDistance * 10 + Math.abs(monthDistance) };
	});
	const valid = candidates.filter(candidate => candidate.date <= statementDate);
	const selected = valid.toSorted((left, right) => left.score - right.score)[0];
	if (!selected) throw new Error("Data da compra inválida");
	return dateKey(selected.date.getDate(), selected.date.getMonth() + 1, selected.date.getFullYear());
}

export function parseMercadoPagoCreditCardStatementText(text: string): CreditCardStatement {
	text = normalizeMercadoPagoText(text);
	// Newer layouts put "Fechou em" and "Vence em" side by side, with both dates on the next line.
	const columns = text.match(
		/Fechou em[^\n]*Vence em[^\n]*\n[^\n]*?(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})/iu,
	);
	const dueDateMatch =
		(columns && [columns[0], columns[2]]) ??
		text.match(/Vence em\s*(\d{2}\/\d{2}\/\d{4})/iu) ??
		text.match(/Vencimento:\s*(\d{2}\/\d{2}\/\d{4})/iu);
	const statementDateMatch =
		(columns && [columns[0], columns[1]]) ??
		text.match(/Fechamento da fatura\s*(\d{2}\/\d{2}\/\d{4})/iu) ??
		text.match(/Fechou em\s*(\d{2}\/\d{2}\/\d{4})/iu);
	if (!dueDateMatch && !statementDateMatch)
		throw new Error("Não foi possível identificar vencimento e fechamento da fatura");
	const dueDate = dueDateMatch ? parseFullDate(dueDateMatch[1]!) : undefined;
	const statementDate = statementDateMatch ? parseFullDate(statementDateMatch[1]!) : undefined;
	const referenceDate = (statementDate ?? dueDate)!;
	const cardSectionStart = text.search(/Cartão\s+(?:Visa|Mastercard)/iu);
	if (cardSectionStart < 0) throw new Error("Não foi possível encontrar as compras da fatura");
	const cardSectionEnd = text.search(/Parcele a fatura/iu);
	// Refund movements precede card purchases and carry positive bank magnitudes.
	const movementsStart = text.search(/Movimentações na fatura/iu);
	const sectionStart =
		movementsStart >= 0 && movementsStart < cardSectionStart ? movementsStart : cardSectionStart;
	const cardSection = text.slice(sectionStart, cardSectionEnd < 0 ? undefined : cardSectionEnd);
	const purchasePattern =
		/^(\d{2})\/(\d{2})\s+(.+?)(?:\s+Parcela\s+(\d+)\s+de\s+(\d+))?\s+([−-]?[\t ]*R\$[\t ]*[−-]?[\t ]*[\d.]+,\d{2}[\t ]*[−-]?)[\t ]*$/gimu;
	const cardsOffset = cardSectionStart - sectionStart;
	const totalMatch = text.match(/^Total\s+R\$\s*([\d.]+,\d{2})\s*$/imu);
	const totalCents = totalMatch ? Math.round(moneyToNumber(totalMatch[1]!) * 100) : Number.NaN;
	const purchases: CreditCardStatementPurchase[] = [];
	for (const match of cardSection.matchAll(purchasePattern)) {
		if (/^pagamento\b/iu.test(match[3]!.trim())) continue;
		// Every non-payment, non-charge movement listed before the card purchases is a credit.
		const isMovementCredit = match.index < cardsOffset && !chargeLabel.test(match[3]!.trim());
		const installmentAmount =
			isMovementCredit || isMercadoPagoCreditLabel(match[3]!)
				? -Math.abs(moneyToNumber(match[6]!))
				: moneyToNumber(match[6]!);
		const currentInstallment = Number(match[4] ?? 1);
		const installments = Number(match[5] ?? 1);
		if (currentInstallment < 1 || installments < currentInstallment || installments > 48) continue;
		purchases.push({
			currentInstallment,
			description: match[3]!.trim().replace(purchasePrefix, ""),
			installmentAmount,
			installments,
			purchaseDate: inferPurchaseDate(
				Number(match[1]),
				Number(match[2]),
				referenceDate,
				currentInstallment,
			),
			statementPurchaseDate: `${match[1]}/${match[2]}`,
			totalAmount: Math.round(installmentAmount * installments * 100) / 100,
		});
	}
	if (!purchases.length) throw new Error("Nenhuma compra foi encontrada na fatura");
	return {
		dueDate: dueDate
			? dateKey(dueDate.getDate(), dueDate.getMonth() + 1, dueDate.getFullYear())
			: undefined,
		provider: "MERCADO_PAGO",
		purchases: groupAnticipatedInstallments(inferCreditsFromTotal(purchases, totalCents)),
		statementDate: statementDate
			? dateKey(statementDate.getDate(), statementDate.getMonth() + 1, statementDate.getFullYear())
			: undefined,
	};
}
