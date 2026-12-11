import { useQuery } from "@tanstack/react-query";
import { isMonthlyAdjustment, sameBudgetPlan, validateBudgetHierarchy } from "@zaimu/finance/monthly-budget";
import { useState } from "react";
import { CurrencySelect } from "@/components/currency/CurrencySelect";
import {
	CreateForField,
	rowsOwnedBy,
	sameOwnerRows,
	useOwnerLabel,
	writableRows,
} from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { dataService } from "@/lib/dataService";
import type { MonthlyBudget, MonthlyBudgetInput } from "@/lib/monthly-budget-service";
import { useCacheIdentity } from "@/lib/query-cache";
import { useCurrencyStore } from "@/stores/currency";
import { budgetSourceLabel } from "./budget-display";
import { BudgetAmountField } from "./BudgetAmountField";

type BudgetInput = MonthlyBudgetInput;

export function BudgetDialog({
	item,
	budgets = [],
	adjustment = false,
	month,
	pending,
	onClose,
	onSave,
}: {
	item?: MonthlyBudget;
	budgets?: MonthlyBudget[];
	adjustment?: boolean;
	month: string;
	pending: boolean;
	onClose: () => void;
	onSave: (value: BudgetInput) => void;
}) {
	const ownerLabel = useOwnerLabel();
	const creating = !item && !adjustment;
	const [ownerId, setOwnerId] = useState("");
	const currency = useCurrencyStore(state => state.currency);
	const identity = useCacheIdentity();
	const [draft, setDraft] = useState<BudgetInput>(() =>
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
	const [name, setName] = useDebouncedInput(draft.name, value =>
		setDraft(current => ({ ...current, name: value })),
	);
	const tags = useQuery({
		enabled: identity !== null && draft.source === "TAG",
		queryFn: async () => {
			const items: string[] = [];
			let cursor: string | undefined;
			do {
				const page = await dataService.tags.getPage({ cursor, limit: 100 });
				items.push(...page.items.map(tag => tag.name));
				cursor = page.hasMore ? (page.nextCursor ?? undefined) : undefined;
			} while (cursor);
			return items;
		},
		queryKey: ["budget-tag-options", identity],
	});
	const isUnavailable = (candidate: BudgetInput) =>
		candidate.source !== "CUSTOM" &&
		budgets.some(
			budget =>
				budget.id !== item?.id &&
				sameBudgetPlan(budget, candidate) &&
				isMonthlyAdjustment(budget) === isMonthlyAdjustment(candidate) &&
				budget.startMonth <= (candidate.endMonth ?? "9999-12") &&
				candidate.startMonth <= (budget.endMonth ?? "9999-12"),
		);
	const unavailable = isUnavailable(draft);
	// Items of different owners cannot be combined, so new budgets only nest under the chosen owner's plans.
	const parentOptions = (
		item ? sameOwnerRows(writableRows(budgets), item) : rowsOwnedBy(budgets, ownerId)
	).filter(candidate => {
		if (isMonthlyAdjustment(candidate)) return false;
		try {
			validateBudgetHierarchy(
				budgets,
				{ ...draft, amount: draft.amount ?? 0, parentBudgetId: candidate.id },
				item?.id,
			);
			return true;
		} catch {
			return false;
		}
	});
	return (
		<Dialog
			onOpenChange={open => {
				if (!open && !pending) onClose();
			}}
			open
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						{adjustment
							? `Ajustar orçamento - ${month}`
							: item
								? "Editar orçamento padrão"
								: "Novo orçamento padrão"}
					</DialogTitle>
				</DialogHeader>
				<form
					className="flex min-h-0 flex-1 flex-col gap-6"
					onSubmit={event => {
						event.preventDefault();
						const amount = Number(new FormData(event.currentTarget).get("budget-amount-raw"));
						if (
							!unavailable &&
							(amount > 0 || (draft.source === "UNCATEGORIZED" && amount === 0)) &&
							draft.startMonth &&
							(draft.source !== "TAG" || draft.tag)
						)
							onSave({
								...draft,
								amount,
								name: name.trim(),
								...(creating && ownerId ? { ownerId } : {}),
							});
					}}
				>
					<DialogBody>
						<div className="space-y-4">
							{creating && (
								<CreateForField
									disabled={pending}
									kind="BUDGET"
									onValueChange={value => {
										setOwnerId(value);
										setDraft(current => ({
											...current,
											parentBudgetId: null,
											tag: null,
										}));
									}}
									value={ownerId}
								/>
							)}
							{!adjustment && (
								<>
									{" "}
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
									<CustomSelect
										disabled={pending}
										label="Categoria de planejamento"
										onValueChange={value =>
											setDraft(current => ({
												...current,
												source: value as MonthlyBudget["source"],
												tag: null,
											}))
										}
										options={[
											...(!isUnavailable({
												...draft,
												source: "STATEMENTS",
												tag: null,
											})
												? [{ label: "Faturas", value: "STATEMENTS" }]
												: []),
											{ label: "Etiqueta", value: "TAG" },
											{ label: "Título", value: "CUSTOM" },
											{ label: "Reserva", value: "RESERVE" },
											{ label: "Sem categoria", value: "UNCATEGORIZED" },
										]}
										placeholder="Ex: Faturas de cartão"
										required
										value={
											draft.source === "STATEMENTS" && unavailable ? "" : draft.source
										}
									/>
									{draft.source === "UNCATEGORIZED" && (
										<p className="text-muted-foreground text-sm">
											Apenas para organização, sem conciliação automática de despesas.
										</p>
									)}
									{draft.source === "CUSTOM" && (
										<p className="text-muted-foreground text-sm">
											Despesas e transferências com descrição igual ao nome abatem este
											orçamento.
										</p>
									)}
									{draft.source === "TAG" && (
										<CustomSelect
											disabled={pending}
											error={tags.isError ? "Falha ao carregar etiquetas." : undefined}
											isLoading={tags.isPending}
											label="Etiqueta"
											onRetry={() => void tags.refetch()}
											onValueChange={tag => setDraft(current => ({ ...current, tag }))}
											options={[
												...new Set([
													...(tags.data ?? []),
													...(draft.tag ? [draft.tag] : []),
												]),
											]
												.filter(
													tag =>
														!isUnavailable({ ...draft, tag }) ||
														tag === draft.tag,
												)
												.map(tag => ({ label: tag, value: tag }))}
											placeholder="Ex: Contas"
											required
											searchable
											value={unavailable ? "" : (draft.tag ?? "")}
										/>
									)}
								</>
							)}
							{!adjustment && (
								<div className="space-y-2">
									<CustomSelect
										disabled={pending}
										label="Dentro de outro orçamento"
										onValueChange={value =>
											setDraft(current => ({
												...current,
												parentBudgetId: value === "none" ? null : value,
											}))
										}
										options={[
											{ label: "Independente", special: true, value: "none" },
											...parentOptions.map(parent => ({
												label: ownerLabel(
													parent.name || budgetSourceLabel(parent),
													parent,
												),
												value: parent.id,
											})),
										]}
										placeholder="Ex: Faturas"
										searchable
										value={draft.parentBudgetId ?? "none"}
									/>
									<p className="text-muted-foreground text-xs">
										Valor incluído no orçamento principal. Somente excedentes aumentam o
										total.
									</p>
								</div>
							)}
							{adjustment && (
								<p className="text-muted-foreground text-sm">
									{item?.name || "Planejamento"}: ajuste somente para {month}. Outros meses
									mantêm orçamento padrão.
								</p>
							)}
							<FormFieldRow>
								<CurrencySelect
									disabled={pending || adjustment}
									onValueChange={currency =>
										setDraft(current => ({ ...current, currency }))
									}
									value={draft.currency}
								/>
								<BudgetAmountField
									currency={draft.currency}
									disabled={pending}
									onChange={amount => setDraft(current => ({ ...current, amount }))}
									required={draft.source !== "UNCATEGORIZED"}
									value={draft.amount}
								/>
							</FormFieldRow>
							{!adjustment && (
								<FormFieldRow>
									<DateField
										description="Vale para o mês da data escolhida."
										disabled={pending}
										id="budget-start"
										label="Início"
										name="budget-start"
										onValueChange={value =>
											setDraft(current => ({
												...current,
												startMonth: value.slice(0, 7),
											}))
										}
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
											setDraft(current => ({
												...current,
												endMonth: value ? value.slice(0, 7) : null,
											}))
										}
										value={draft.endMonth ? `${draft.endMonth}-01` : ""}
									/>
								</FormFieldRow>
							)}
						</div>
					</DialogBody>
					<DialogFooter>
						<Button disabled={pending} onClick={onClose} type="button" variant="outline">
							Descartar
						</Button>
						<Button
							disabled={
								pending ||
								unavailable ||
								!draft.startMonth ||
								(draft.source === "TAG" && !draft.tag)
							}
							type="submit"
						>
							{pending ? <CatSpinner size={20} /> : null}
							{pending ? "Salvando..." : "Salvar"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
