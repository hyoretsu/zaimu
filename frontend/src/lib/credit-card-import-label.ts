const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

const BANK_SYNC_FILE_NAME_PREFIX = "Sincronização bancária";

/** Whether a pending card import was created by bank sync (as opposed to an uploaded statement file). */
export function isBankSyncCreditCardImport(summary: { fileName: string }) {
	return summary.fileName.startsWith(BANK_SYNC_FILE_NAME_PREFIX);
}

/** Bank sync batches are named after their statement; uploaded files keep the file name. */
export function creditCardImportLabel(summary: { dueDate: string; fileName: string }) {
	if (!isBankSyncCreditCardImport(summary)) return summary.fileName;
	if (summary.fileName.includes("sem calendário")) return "Compras sem fatura definida";
	const [year, month] = summary.dueDate.slice(0, 10).split("-").map(Number);
	return month && year ? `${months[month - 1]}/${String(year).slice(-2)}` : summary.fileName;
}
