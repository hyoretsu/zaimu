import { formatLocalDate, formatLocalTime } from "@/lib/date";

export function ImportItemDateTime({
	currentInstallment,
	date,
	installments = 1,
	originalPurchase = false,
	time,
}: {
	currentInstallment?: number;
	date?: string;
	installments?: number;
	originalPurchase?: boolean;
	time?: string | null;
}) {
	const formattedTime = formatLocalTime(time);
	const installmentLabel =
		installments > 1 && currentInstallment ? `Parcela ${currentInstallment}/${installments}` : null;
	if (!date && !formattedTime && !installmentLabel) return null;

	return (
		<span className="text-muted-foreground text-xs">
			{installmentLabel}
			{installmentLabel && (date || formattedTime) ? " · " : null}
			{originalPurchase ? <span>Compra original: </span> : null}
			{date ? formatLocalDate(date) : null}
			{date && formattedTime ? " · " : null}
			{formattedTime}
		</span>
	);
}
