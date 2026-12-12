import { roundMoney } from "@zaimu/finance/money";
import { useState } from "react";
import { DialogBody } from "@/components/ui/Dialog";
import { glassDialogBody } from "@/components/ui/GlassDialog";
import type { MonthlyBudget, MonthlyBudgetInput } from "@/lib/monthly-budget-service";
import { cn } from "@/lib/utils";
import { budgetLabel, budgetMoney } from "./budget-display";
import { budgetMonthLabel } from "./budget-period";
import { budgetHint } from "./budget-styles";
import { BudgetAmountField } from "./BudgetAmountField";
import { BudgetFormError } from "./BudgetFormError";
import { BudgetFormFooter } from "./BudgetFormFooter";

const shortcuts = [
	{ factor: 1, label: "Padrão" },
	{ factor: 1.1, label: "+10%" },
	{ factor: 0.9, label: "−10%" },
];

/** Value of one plan in a single month. */
export function BudgetAdjustmentForm({
	item,
	adjustment,
	month,
	pending,
	onSave,
	onDiscard,
}: {
	item: MonthlyBudget;
	adjustment?: MonthlyBudget;
	month: string;
	pending: boolean;
	onSave: (input: MonthlyBudgetInput, id?: string) => Promise<unknown>;
	onDiscard: () => void;
}) {
	const [amount, setAmount] = useState(adjustment?.amount ?? item.amount);
	const [error, setError] = useState<string>();
	const change = (value: number) => {
		setError(undefined);
		setAmount(value);
	};
	return (
		<form
			className="flex min-h-0 min-w-0 flex-1 flex-col"
			noValidate
			onSubmit={async event => {
				event.preventDefault();
				if (pending) return;
				const raw = Number(new FormData(event.currentTarget).get("budget-amount-raw"));
				if (!Number.isFinite(raw) || raw <= 0) {
					setError("Informe a previsão mensal.");
					return;
				}
				try {
					await onSave(
						{
							amount: raw,
							currency: item.currency,
							endMonth: month,
							name: item.name,
							parentBudgetId: item.parentBudgetId ?? null,
							source: item.source,
							startMonth: month,
							tag: item.tag,
						},
						adjustment?.id,
					);
					onDiscard();
				} catch {
					/* Mutation presents the error; preserve draft. */
				}
			}}
		>
			<DialogBody className="m-0 min-h-0 flex-1">
				<div className={cn(glassDialogBody, "gap-4")}>
					<BudgetFormError message={error} />
					<div className="flex flex-col gap-1">
						<h3 className="m-0 text-[17px] font-bold [overflow-wrap:anywhere]">
							{budgetLabel(item)}
						</h3>
						<p className={budgetHint}>
							Padrão: {budgetMoney(item.amount, item.currency)}. Ajuste vale somente para{" "}
							{budgetMonthLabel(month)}.
						</p>
					</div>
					<BudgetAmountField
						className="h-[52px]! text-lg! font-bold! tabular-nums"
						currency={item.currency}
						disabled={pending}
						onChange={change}
						value={amount}
					/>
					{item.amount > 0 ? (
						<div className="flex flex-wrap gap-1.5">
							{shortcuts.map(shortcut => {
								const value = roundMoney(item.amount * shortcut.factor, item.currency);
								return (
									<button
										className="h-[30px] cursor-pointer rounded-full border border-white/10 bg-white/4 px-3 text-[11.5px] font-semibold whitespace-nowrap text-[#e4e4ee] tabular-nums transition-colors hover:border-white/20 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"
										disabled={pending}
										key={shortcut.label}
										onClick={() => change(value)}
										type="button"
									>
										{shortcut.label} · {budgetMoney(value, item.currency)}
									</button>
								);
							})}
						</div>
					) : null}
				</div>
			</DialogBody>
			<BudgetFormFooter onDiscard={onDiscard} pending={pending} />
		</form>
	);
}
