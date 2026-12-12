import { isMonthlyAdjustment } from "@zaimu/finance/monthly-budget";
import { useState } from "react";
import { LuLayers, LuPencil, LuTriangleAlert, LuWallet } from "react-icons/lu";
import {
	CreateForField,
	ownerKey,
	rowsOwnedBy,
	sameOwnerRows,
	useOwnerLabel,
	writableRows,
} from "@/components/sharing";
import { ChoiceGroup } from "@/components/ui/ChoiceGroup";
import { DateField } from "@/components/ui/DateField";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import { glassDialogBody, GlassDialogContent, GlassDialogHeader } from "@/components/ui/GlassDialog";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import type { MonthlyBudget, MonthlyBudgetInput } from "@/lib/monthly-budget-service";
import { cn } from "@/lib/utils";
import { useCurrencyStore } from "@/stores/currency";
import { budgetLabel, budgetSourceOrder, budgetSources } from "./budget-display";
import { budgetDraftError, budgetHierarchyError, isBudgetTaken } from "./budget-plan";
import { budgetHint } from "./budget-styles";
import { BudgetAmountField } from "./BudgetAmountField";
import { BudgetChipPicker } from "./BudgetChipPicker";
import { BudgetCurrencyField } from "./BudgetCurrencyField";
import { BudgetFormError } from "./BudgetFormError";
import { BudgetFormFooter } from "./BudgetFormFooter";
import { BudgetTagField } from "./BudgetTagField";

const INDEPENDENT = "none";
const sourceHints: Partial<Record<MonthlyBudget["source"], string>> = {
	CUSTOM: "Despesas e transferências com descrição igual ao nome abatem este orçamento.",
	UNCATEGORIZED: "Apenas para organização, sem conciliação automática de despesas.",
};

/** Creates or edits a plan of the general budget. */
export function BudgetDialog({
	budgets = [],
	item,
	month,
	onClose,
	onSave,
	pending,
}: {
	budgets?: MonthlyBudget[];
	item?: MonthlyBudget;
	month: string;
	onClose: () => void;
	onSave: (value: MonthlyBudgetInput) => void;
	pending: boolean;
}) {
	const ownerLabel = useOwnerLabel();
	const creating = !item;
	const [ownerId, setOwnerId] = useState("");
	const [error, setError] = useState<string>();
	const currency = useCurrencyStore(state => state.currency);
	const [draft, setDraft] = useState<MonthlyBudgetInput>(() =>
		item
			? {
					amount: item.amount,
					currency: item.currency,
					endMonth: item.endMonth,
					name: item.name,
					parentBudgetId: item.parentBudgetId ?? null,
					source: item.source,
					startMonth: item.startMonth,
					tag: item.tag,
				}
			: {
					amount: 0,
					currency,
					endMonth: null,
					name: "",
					parentBudgetId: null,
					source: "UNCATEGORIZED",
					startMonth: month,
					tag: null,
				},
	);
	const change = (patch: Partial<MonthlyBudgetInput>) => {
		setError(undefined);
		setDraft(current => ({ ...current, ...patch }));
	};
	const [name, setName] = useDebouncedInput(draft.name, value => change({ name: value }));
	const planOwner = item ? ownerKey(item) : ownerId;
	const isTaken = (candidate: MonthlyBudgetInput) => isBudgetTaken(budgets, candidate, planOwner, item?.id);
	// A tag plan without a tag yet has nothing to collide with.
	const unavailable = (draft.source !== "TAG" || draft.tag !== null) && isTaken(draft);
	const sources = budgetSourceOrder.filter(
		source =>
			source !== "STATEMENTS" ||
			draft.source === "STATEMENTS" ||
			!isTaken({ ...draft, source: "STATEMENTS", tag: null }),
	);
	// Items of different owners cannot be combined, so new budgets only nest under the chosen owner's plans.
	const parentOptions = (
		item ? sameOwnerRows(writableRows(budgets), item) : rowsOwnedBy(budgets, ownerId)
	).filter(
		candidate =>
			!isMonthlyAdjustment(candidate) &&
			!budgetHierarchyError(budgets, { ...draft, parentBudgetId: candidate.id }, item?.id),
	);
	return (
		<Dialog
			onOpenChange={open => {
				if (!open && !pending) onClose();
			}}
			open
		>
			<GlassDialogContent width={600}>
				<GlassDialogHeader
					closeDisabled={pending}
					icon={
						creating ? <LuWallet className="size-[18px]" /> : <LuPencil className="size-[18px]" />
					}
					title={creating ? "Novo orçamento padrão" : "Editar orçamento padrão"}
				/>
				<form
					className="flex min-h-0 min-w-0 flex-1 flex-col"
					noValidate
					onSubmit={event => {
						event.preventDefault();
						if (pending) return;
						const value = {
							...draft,
							amount: Number(new FormData(event.currentTarget).get("budget-amount-raw")),
							name: name.trim(),
						};
						const problem =
							budgetDraftError(value) ??
							(isTaken(value)
								? "Já existe um planejamento desta categoria no período."
								: budgetHierarchyError(budgets, value, item?.id));
						setError(problem);
						if (!problem) onSave({ ...value, ...(creating && ownerId ? { ownerId } : {}) });
					}}
				>
					<DialogBody className="m-0 min-h-0 flex-1">
						<div className={cn(glassDialogBody, "gap-4")}>
							<BudgetFormError message={error} />
							{creating && (
								<CreateForField
									appearance="segmented"
									disabled={pending}
									kind="BUDGET"
									onValueChange={value => {
										setOwnerId(value);
										change({ parentBudgetId: null, tag: null });
									}}
									value={ownerId}
								/>
							)}
							<div className="grid gap-2">
								<Label htmlFor="budget-name">Nome</Label>
								<Input
									disabled={pending}
									id="budget-name"
									maxLength={100}
									name="budget-name"
									onChange={event => setName(event.currentTarget.value)}
									placeholder="Ex: Contas da casa"
									type="text"
									value={name}
								/>
							</div>
							<ChoiceGroup
								disabled={pending}
								label="Categoria de planejamento"
								layout="chips"
								onValueChange={source => change({ source, tag: null })}
								options={sources.map(source => ({ ...budgetSources[source], value: source }))}
								required
								value={draft.source}
							/>
							{sourceHints[draft.source] ? (
								<p className={cn(budgetHint, "-mt-1.5")}>{sourceHints[draft.source]}</p>
							) : null}
							{draft.source === "TAG" && (
								<BudgetTagField
									disabled={pending}
									isTaken={tag => isTaken({ ...draft, tag })}
									onValueChange={tag => change({ tag })}
									value={draft.tag}
								/>
							)}
							<BudgetChipPicker
								disabled={pending}
								emptyMessage="Nenhum orçamento disponível."
								label="Dentro de outro orçamento"
								onValueChange={value =>
									change({ parentBudgetId: value === INDEPENDENT ? null : value })
								}
								options={[
									{ icon: LuLayers, label: "Independente", value: INDEPENDENT },
									...parentOptions
										.map(parent => ({
											label: ownerLabel(budgetLabel(parent), parent),
											value: parent.id,
										}))
										.toSorted((left, right) =>
											left.label.localeCompare(right.label, "pt-BR", {
												sensitivity: "base",
											}),
										),
								]}
								searchPlaceholder="Ex: Faturas"
								value={draft.parentBudgetId ?? INDEPENDENT}
							/>
							<p className={cn(budgetHint, "-mt-1.5")}>
								Valor incluído no orçamento principal. Somente excedentes aumentam o total.
							</p>
							<div className="grid items-start gap-x-3 gap-y-4 sm:grid-cols-2">
								<BudgetCurrencyField
									disabled={pending}
									onValueChange={value => change({ currency: value })}
									value={draft.currency}
								/>
								<BudgetAmountField
									currency={draft.currency}
									disabled={pending}
									onChange={amount => change({ amount })}
									required={draft.source !== "UNCATEGORIZED"}
									value={draft.amount}
								/>
							</div>
							<div className="grid items-start gap-x-3 gap-y-4 sm:grid-cols-2">
								<DateField
									description="Vale para o mês da data escolhida."
									disabled={pending}
									id="budget-start"
									label="Início"
									name="budget-start"
									onValueChange={value => change({ startMonth: value.slice(0, 7) })}
									required
									value={draft.startMonth ? `${draft.startMonth}-01` : ""}
								/>
								<DateField
									description="Sem data final, repete a cada mês."
									disabled={pending}
									id="budget-end"
									label="Fim"
									min={draft.startMonth ? `${draft.startMonth}-01` : undefined}
									name="budget-end"
									onValueChange={value =>
										change({ endMonth: value ? value.slice(0, 7) : null })
									}
									value={draft.endMonth ? `${draft.endMonth}-01` : ""}
								/>
							</div>
							{unavailable ? (
								<p
									className="m-0 flex items-center gap-2 text-[13px] text-[#fcd34d]"
									role="alert"
								>
									<LuTriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
									Já existe um planejamento desta categoria no período.
								</p>
							) : null}
						</div>
					</DialogBody>
					<BudgetFormFooter
						blocked={unavailable || !draft.startMonth || (draft.source === "TAG" && !draft.tag)}
						onDiscard={onClose}
						pending={pending}
					/>
				</form>
			</GlassDialogContent>
		</Dialog>
	);
}
