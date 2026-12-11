const months = [
	"janeiro",
	"fevereiro",
	"março",
	"abril",
	"maio",
	"junho",
	"julho",
	"agosto",
	"setembro",
	"outubro",
	"novembro",
	"dezembro",
];

/** Bank sync batches are named after their statement; uploaded files keep the file name. */
export function creditCardImportLabel(summary: { dueDate: string; fileName: string }) {
	if (!summary.fileName.startsWith("Sincronização bancária")) return summary.fileName;
	if (summary.fileName.includes("sem calendário")) return "Compras sem fatura definida";
	const [year, month] = summary.dueDate.slice(0, 10).split("-").map(Number);
	return month && year ? `Fatura de ${months[month - 1]} de ${year}` : summary.fileName;
}
