import { LuLandmark, LuPencil, LuTrash2, LuTrendingUp } from "react-icons/lu";
import { formatLocalDate, formatLocalTime } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { statementChip, StatementRow, StatementRowActions, StatementTime } from "./StatementRow";
import { StatementRowTile } from "./StatementRowTile";
import { SyncedIndicator } from "./SyncedIndicator";

export function FinancialAccountYieldStatementItem({
	currencyCode = "BRL",
	accountName,
	amount,
	date,
	deleting = false,
	isSynced = false,
	time,
	onDelete,
	onEdit,
}: {
	currencyCode?: string;
	accountName?: string;
	amount: number;
	/** Day of the yield (yyyy-mm-dd), shown in the delete confirmation. */
	date?: string;
	deleting?: boolean;
	isSynced?: boolean;
	time?: string | null;
	onDelete: () => void | Promise<void>;
	onEdit: () => void;
}) {
	const formattedTime = formatLocalTime(time);
	const amountText = (
		<p className="text-[14.5px] leading-5 font-bold whitespace-nowrap text-[#34d399] tabular-nums sm:text-base sm:leading-[22px] sm:tracking-[-0.01em]">
			{amount > 0 ? "+" : ""}
			{createCurrencyFormatter(currencyCode).format(amount)}
		</p>
	);

	return (
		<StatementRow
			actions={
				<StatementRowActions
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
					deleteTitle="Excluir rendimento"
					preview={{
						amount: amountText,
						icon: <LuTrendingUp />,
						title: "Rendimento",
						when: [date ? formatLocalDate(date) : undefined, formattedTime]
							.filter(Boolean)
							.join(" · "),
					}}
				/>
			}
			amount={amountText}
			className="transition-colors hover:bg-white/[.03]"
			icon={
				<StatementRowTile>
					<LuTrendingUp />
				</StatementRowTile>
			}
			metadata={
				formattedTime || accountName ? (
					<>
						{formattedTime ? <StatementTime>{formattedTime}</StatementTime> : null}
						{accountName ? (
							<span className={`${statementChip} text-[#c4c4d2] [&_svg]:text-[#8b8b9e]`}>
								<LuLandmark aria-hidden="true" />
								<span className="min-w-0 truncate">{accountName}</span>
							</span>
						) : null}
					</>
				) : undefined
			}
			title={
				<>
					<p className="m-0 min-w-0 truncate text-[14.5px] leading-5 font-semibold text-[#f4f4f8] sm:text-[15px]">
						Rendimento
					</p>
					{isSynced ? (
						<span className="flex [&_span]:text-[#34d399] [&_svg]:size-[13px] sm:[&_svg]:size-3.5">
							<SyncedIndicator />
						</span>
					) : null}
				</>
			}
		/>
	);
}
