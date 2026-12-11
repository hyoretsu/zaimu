import { LuArrowDownLeft, LuArrowUpRight, LuLandmark } from "react-icons/lu";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { useAccountNicknames } from "@/hooks/use-account-nicknames";
import type { Transaction } from "@/lib/api";
import { formatLocalDate, formatLocalTime } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";

export const suggestionSideTitle = (transaction: Transaction) =>
	transaction.description || (transaction.type === "INCOME" ? "Entrada" : "Saída");

/** One side of the pair under decision: direction tile, description, day and time, type, account and signed amount. */
export function SuggestionSideCard({ transaction }: { transaction: Transaction }) {
	const nicknames = useAccountNicknames();
	const income = transaction.type === "INCOME";
	const accountId = income
		? transaction.destinationFinancialAccountId
		: transaction.originFinancialAccountId;
	const account =
		(accountId ? nicknames.get(accountId) : undefined) ||
		(income ? transaction.destinationName : transaction.originName) ||
		transaction.sourceName ||
		"—";
	const time = formatLocalTime(transaction.time);
	const amount = createCurrencyFormatter(transaction.bookingCurrency ?? "BRL", undefined, {
		exact: true,
	}).format(Number(transaction.amount));
	const Icon = income ? LuArrowDownLeft : LuArrowUpRight;
	return (
		<div className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[18px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.02))] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,.06)]">
			<AuroraTile size={40}>
				<Icon className="size-[18px]" />
			</AuroraTile>
			<div className="flex min-w-0 flex-col gap-1.5">
				<p className="m-0 text-[14.5px] leading-[1.35] font-semibold text-pretty [overflow-wrap:anywhere] text-[#f4f4f8]">
					{suggestionSideTitle(transaction)}
				</p>
				<div className="flex flex-wrap items-center gap-[5px]">
					<span className="mr-0.5 text-xs text-[#8b8b9e] tabular-nums">
						{formatLocalDate(transaction.date)}
						{time ? ` · ${time}` : ""}
					</span>
					<span className="inline-flex h-[22px] items-center gap-[5px] rounded-[7px] border border-white/7 bg-white/[.035] px-2 text-[11.5px] text-[#e4e4ee]">
						<span
							aria-hidden="true"
							className="size-1.5 rounded-full"
							style={{ background: income ? "#34d399" : "#fb7185" }}
						/>
						{income ? "Entrada" : "Saída"}
					</span>
					<span className="inline-flex h-[22px] min-w-0 items-center gap-1 rounded-[7px] border border-white/7 bg-white/[.035] px-2 text-[11.5px] text-[#e4e4ee]">
						<LuLandmark aria-hidden="true" className="size-[11px] shrink-0" />
						<span className="text-[#8b8b9e]">Conta</span>
						<span className="truncate">{account}</span>
					</span>
				</div>
			</div>
			<p
				className="m-0 text-[15px] font-bold whitespace-nowrap tabular-nums"
				style={{ color: income ? "#34d399" : "#fb7185" }}
			>
				{Number(transaction.amount) === 0 ? "" : income ? "+" : "−"}
				{amount}
			</p>
		</div>
	);
}
