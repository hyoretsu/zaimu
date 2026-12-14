import type { IconType } from "react-icons";
import { LuArrowDown, LuArrowUp, LuWallet } from "react-icons/lu";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";
import { accountsTileAurora } from "@/routes/accounts/components/tile-aurora";
import { budgetMoney } from "./budget-display";

type BudgetStatsLayout = "dialog" | "page";

const gridClass: Record<BudgetStatsLayout, string> = {
	dialog: "grid grid-cols-2 gap-2.5",
	page: "grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-3.5",
};
const tileClass: Record<BudgetStatsLayout, string> = {
	dialog: "gap-2.5 rounded-[18px] p-3.5",
	page: "gap-2.5 rounded-[18px] p-3.5 lg:gap-3.5 lg:rounded-[22px] lg:p-[18px]",
};
const wideClass: Record<BudgetStatsLayout, string> = {
	dialog: "col-span-2",
	page: "col-span-2 lg:col-span-1",
};
/** Two tiles share the width of a phone, so the icon goes above the amount there. */
const pairClass = "max-sm:flex-col max-sm:items-start";

function BudgetStat({
	amount,
	currency,
	hero = false,
	icon: Icon,
	label,
	layout,
}: {
	amount: number;
	currency: string;
	/** Wider tile with the aurora behind it, for the result. */
	hero?: boolean;
	icon: IconType;
	label: string;
	layout: BudgetStatsLayout;
}) {
	const page = layout === "page";
	return (
		<div
			className={cn(
				"relative isolate flex min-w-0 items-center overflow-hidden border shadow-[inset_0_1px_0_rgba(255,255,255,.1)]",
				tileClass[layout],
				hero
					? cn("border-white/14 bg-[rgba(18,18,24,.9)]", wideClass[layout])
					: cn(
							"border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))]",
							pairClass,
						),
			)}
		>
			{hero ? (
				<span
					aria-hidden="true"
					className="pointer-events-none absolute -inset-[35%] -z-10 blur-[28px]"
					style={{ background: accountsTileAurora.total }}
				/>
			) : null}
			<AuroraTile
				className={cn(page && "lg:size-[42px]! lg:rounded-[13px]!", hero && "[&>span]:hidden")}
				size={36}
			>
				<Icon className={cn("size-4", page && "lg:size-[18px]")} />
			</AuroraTile>
			<div className="flex max-w-full min-w-0 flex-col gap-[3px]">
				<dt
					className={cn(
						"text-xs font-semibold",
						page && "lg:text-[12.5px]",
						hero ? "text-white/82" : "text-[#a3a3b4]",
					)}
				>
					{label}
				</dt>
				<dd
					className={cn(
						"m-0 text-[17px] leading-tight font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere] tabular-nums",
						page && "lg:text-[22px]",
						hero && amount < 0 ? "text-[#fda4af]" : hero ? "text-white" : "text-[#f4f4f8]",
					)}
				>
					{budgetMoney(amount, currency)}
				</dd>
			</div>
		</div>
	);
}

/** Income, expenses and what is left to plan. */
export function BudgetStats({
	currency,
	expenses,
	expensesLabel,
	income,
	incomeLabel,
	layout,
	net,
}: {
	currency: string;
	expenses: number;
	expensesLabel: string;
	income: number;
	incomeLabel: string;
	layout: BudgetStatsLayout;
	net: number;
}) {
	return (
		<dl className={cn("m-0 [animation:zgRise_.35s_ease_backwards]", gridClass[layout])}>
			<BudgetStat
				amount={income}
				currency={currency}
				icon={LuArrowDown}
				label={incomeLabel}
				layout={layout}
			/>
			<BudgetStat
				amount={expenses}
				currency={currency}
				icon={LuArrowUp}
				label={expensesLabel}
				layout={layout}
			/>
			<BudgetStat
				amount={net}
				currency={currency}
				hero
				icon={LuWallet}
				label="Disponível para planejar"
				layout={layout}
			/>
		</dl>
	);
}

/** Skeleton tiles with the geometry of `BudgetStats`. */
export function BudgetStatsSkeleton({ label, layout }: { label: string; layout: BudgetStatsLayout }) {
	const page = layout === "page";
	return (
		<div aria-busy="true" aria-label={label} className={gridClass[layout]} role="status">
			{["income", "expenses", "net"].map(key => (
				<div
					className={cn(
						"flex items-center border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))]",
						tileClass[layout],
						key === "net" ? wideClass[layout] : pairClass,
					)}
					key={key}
				>
					<Skeleton
						className={cn(
							"size-9 shrink-0 rounded-[11px]",
							page && "lg:size-[42px] lg:rounded-[13px]",
						)}
					/>
					<div
						className={cn(
							"flex min-h-[42px] flex-col justify-center gap-[5px]",
							page && "lg:min-h-[51px]",
						)}
					>
						<Skeleton className="h-3.5 w-24" />
						<Skeleton className={cn("h-5 w-28", page && "lg:h-6 lg:w-32")} />
					</div>
				</div>
			))}
		</div>
	);
}
