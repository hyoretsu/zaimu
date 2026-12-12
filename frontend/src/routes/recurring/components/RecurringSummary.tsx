import { LuArrowDown, LuArrowLeftRight, LuArrowUp, LuScale } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";
import { RecurrenceSummaryCard } from "./RecurrenceSummaryCard";

interface SummaryValue {
	amount: number;
	count?: number;
	currency: string;
	direction: string;
}

/** Signed balance of incomes minus expenses; the color follows the sign when every value shares a currency. */
function ForecastBalance({ values }: { values: SummaryValue[] }) {
	const signed = values
		.filter(value => value.direction !== "TRANSFER")
		.map(value => ({
			amount: value.direction === "EXPENSE" ? -value.amount : value.amount,
			currency: value.currency,
		}));
	const singleCurrency = new Set(signed.map(value => value.currency)).size <= 1;
	const total = signed.reduce((sum, value) => sum + value.amount, 0);
	const tone = !singleCurrency
		? "border-white/10 bg-white/4 text-[#e4e4ee]"
		: total >= 0
			? "border-[rgba(52,211,153,.3)] bg-[rgba(52,211,153,.08)] text-[#6ee7b7]"
			: "border-[rgba(251,113,133,.3)] bg-[rgba(251,113,133,.08)] text-[#fda4af]";
	return (
		<span
			className={cn(
				"inline-flex h-7 items-center gap-[5px] rounded-full border px-[11px] text-[12.5px] font-semibold whitespace-nowrap tabular-nums",
				tone,
			)}
		>
			<LuScale aria-hidden="true" className="size-[13px]" />
			<span>
				Saldo previsto {singleCurrency ? (total >= 0 ? "+" : "−") : null}
				<PreferredMoneyAmount
					debt={singleCurrency ? "absolute" : undefined}
					values={signed.length ? signed : [{ amount: 0, currency: "BRL" }]}
				/>
			</span>
		</span>
	);
}

export function RecurringSummary({
	currencyCode,
	expenses,
	incomes,
	pending = false,
	transfers = 0,
	period,
	values,
}: {
	currencyCode: string;
	expenses: number;
	incomes: number;
	/** Shows the tiles with skeleton amounts while the recurrences load. */
	pending?: boolean;
	transfers?: number;
	period?: string;
	values?: SummaryValue[];
}) {
	const hasTransfers = values?.some(value => value.direction === "TRANSFER") || transfers > 0;
	const countOf = (direction: string) =>
		values
			? values.filter(value => value.direction === direction && (value.count ?? 1) > 0).length
			: undefined;
	const tile = (direction: string) => values?.filter(value => value.direction === direction);
	return (
		<section className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="m-0 text-sm font-semibold text-[#c4c4d2]">Previsão de hoje até o fim do mês</p>
				{pending || !values ? null : <ForecastBalance values={values} />}
			</div>
			<div className={cn("grid gap-3.5", hasTransfers ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
				{pending ? (
					[1, 2].map(key => (
						<div
							className="flex items-center gap-3.5 rounded-[22px] border border-white/12 bg-[rgba(18,18,24,.9)] p-[18px]"
							key={key}
						>
							<Skeleton className="size-[42px] rounded-[13px]" />
							<div className="flex flex-col gap-2">
								<Skeleton className="h-3.5 w-36" />
								<Skeleton className="h-6 w-28" />
							</div>
						</div>
					))
				) : (
					<>
						<RecurrenceSummaryCard
							amount={incomes}
							count={countOf("INCOME")}
							currencyCode={currencyCode}
							icon={LuArrowDown}
							label="Entradas agendadas"
							period={period}
							values={tile("INCOME")}
						/>
						<RecurrenceSummaryCard
							amount={expenses}
							count={countOf("EXPENSE")}
							currencyCode={currencyCode}
							flip
							icon={LuArrowUp}
							label="Saídas agendadas"
							period={period}
							values={tile("EXPENSE")}
						/>
						{hasTransfers ? (
							<RecurrenceSummaryCard
								amount={transfers}
								count={countOf("TRANSFER")}
								currencyCode={currencyCode}
								icon={LuArrowLeftRight}
								label="Transferências próprias"
								period={period}
								values={tile("TRANSFER")}
							/>
						) : null}
					</>
				)}
			</div>
		</section>
	);
}
