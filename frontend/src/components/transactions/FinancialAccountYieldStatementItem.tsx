import { LuPencil, LuTrash2, LuTrendingUp } from "react-icons/lu";
import { ListItemLayout } from "@/components/ui/ListItemLayout";
import { formatLocalTime } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { SyncedIndicator } from "./SyncedIndicator";
import { ItemActions } from "./TransactionListItem/ItemActions";

export function FinancialAccountYieldStatementItem({
	currencyCode = "BRL",
	accountName,
	amount,
	deleting = false,
	isSynced = false,
	time,
	onDelete,
	onEdit,
}: {
	currencyCode?: string;
	accountName?: string;
	amount: number;
	deleting?: boolean;
	isSynced?: boolean;
	time?: string | null;
	onDelete: () => void | Promise<void>;
	onEdit: () => void;
}) {
	const formattedTime = formatLocalTime(time);

	return (
		<ListItemLayout
			actions={
				<ItemActions
					actions={[
						{
							ariaLabel: "Editar rendimento",
							disabled: deleting,
							icon: <LuPencil />,
							onClick: onEdit,
							text: "Editar",
						},
						{
							ariaLabel: "Excluir rendimento",
							color: "destructive",
							confirmation: "Excluir rendimento permanentemente?",
							confirmIcon: <LuTrash2 />,
							disabled: deleting,
							icon: <LuTrash2 />,
							onConfirm: onDelete,
							text: "Excluir",
						},
					]}
					forceCompact
				/>
			}
			amount={
				<p className="font-bold whitespace-nowrap text-emerald-400 tabular-nums">
					{amount > 0 ? "+" : ""}
					{createCurrencyFormatter(currencyCode).format(amount)}
				</p>
			}
			className="py-4 transition-colors hover:bg-white/[.025]"
			icon={
				<div className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-400/10 text-emerald-400">
					<LuTrendingUp aria-hidden="true" className="size-[18px]" />
				</div>
			}
			metadata={
				<div className="min-w-0 space-y-3">
					{formattedTime ? (
						<div>
							<span className="text-muted-foreground text-xs">{formattedTime}</span>
						</div>
					) : null}
					{accountName ? (
						<p className="text-muted-foreground truncate text-xs">{accountName}</p>
					) : null}
				</div>
			}
			title={
				<div className="flex min-w-0 items-center gap-1.5">
					<p className="min-w-0 truncate leading-6 font-semibold">Rendimento</p>
					{isSynced ? <SyncedIndicator /> : null}
				</div>
			}
		/>
	);
}
