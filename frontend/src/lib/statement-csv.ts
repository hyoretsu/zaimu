import type { NetworkName } from "./account-assets";
import { networkName } from "./account-assets";
import type { Transaction } from "./api";

const header = [
	"Data",
	"Horário",
	"Descrição",
	"Loja",
	"Tipo",
	"Valor",
	"Moeda",
	"Valor original",
	"Moeda original",
	"Câmbio",
	"Origem da conversão",
	"Valor no destino",
	"Moeda do destino",
	"Origem",
	"Destino",
	"Rede de origem",
	"Rede de destino",
	"Cartão",
	"Parcela",
	"Tags",
	"Taxas",
];
const conversionLabels: Record<string, string> = { DAILY: "Diária", MANUAL: "Manual", POINTS: "Pontos" };
const typeLabels: Record<string, string> = {
	EXPENSE: "Despesa",
	INCOME: "Receita",
	TRANSFER: "Transferência",
};

// Evita que planilhas interpretem texto livre como fórmula.
function textCell(value: string | null | undefined) {
	const text = value ?? "";
	return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function valueCell(value: string | number | null | undefined) {
	return value === null || value === undefined ? "" : String(value);
}

function feesCell(fees: Transaction["fees"], networks?: readonly NetworkName[]) {
	return (fees ?? [])
		.map(fee => {
			const network = networkName(networks, fee.networkId);
			return `${fee.name}: ${fee.amount}${fee.type === "PERCENTAGE" ? "%" : fee.assetCode ? ` ${fee.assetCode}${network ? ` (${network})` : ""}` : ""}`;
		})
		.join("; ");
}

function escapeCell(value: string) {
	return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function signedAmount(transaction: Transaction, perspectiveAccountId: string) {
	const amount = String(transaction.amount);
	if (Number(amount) === 0) return amount;
	const outgoing =
		transaction.type === "TRANSFER"
			? transaction.originFinancialAccountId === perspectiveAccountId &&
				transaction.destinationFinancialAccountId !== perspectiveAccountId
			: transaction.type === "EXPENSE";
	return outgoing ? `-${amount.replace(/^-/, "")}` : amount;
}

export function buildStatementCsv(
	transactions: Transaction[],
	perspectiveAccountId: string,
	networks?: readonly NetworkName[],
) {
	const rows = transactions.map(transaction => {
		const converted = transaction.originalAmount !== null && transaction.originalAmount !== undefined;
		return [
			transaction.date.slice(0, 10),
			valueCell(transaction.time),
			textCell(transaction.description),
			textCell(transaction.storeName),
			typeLabels[transaction.type] ?? transaction.type,
			signedAmount(transaction, perspectiveAccountId),
			transaction.bookingCurrency ?? "BRL",
			valueCell(transaction.originalAmount),
			converted ? valueCell(transaction.currency) : "",
			valueCell(transaction.exchangeRate),
			conversionLabels[transaction.conversionSource ?? ""] ?? "",
			valueCell(transaction.destinationAmount),
			valueCell(transaction.destinationCurrency),
			textCell(transaction.originName || transaction.sourceName),
			textCell(transaction.destinationName),
			textCell(networkName(networks, transaction.originNetworkId)),
			textCell(networkName(networks, transaction.destinationNetworkId)),
			textCell(transaction.creditCardName),
			transaction.installments
				? `${transaction.currentInstallment ?? 1}/${transaction.installments}`
				: "",
			textCell((transaction.tags ?? []).map(tag => tag.name).join("; ")),
			textCell(feesCell(transaction.fees, networks)),
		].map(escapeCell);
	});
	return `\uFEFF${[header, ...rows].map(row => row.join(",")).join("\r\n")}\r\n`;
}

export function downloadCsv(filename: string, content: string) {
	const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	link.click();
	URL.revokeObjectURL(url);
}
