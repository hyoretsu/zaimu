import { useMutation, useQuery } from "@tanstack/react-query";
import {
	isCoarserRecurrenceUnit,
	type RecurrenceAssociationTarget,
	type RecurrenceUnit,
	validateRecurrenceAssociation,
} from "@zaimu/finance/recurrence";
import { useId, useState } from "react";
import {
	LuCalendar,
	LuCalendarDays,
	LuCalendarRange,
	LuCalendarSearch,
	LuInfo,
	LuLink,
	LuLoaderCircle,
	LuRepeat,
} from "react-icons/lu";
import { sameOwnerRows, useOwnerLabel, writableRows } from "@/components/sharing";
import {
	flowPrimaryButton,
	flowPrimaryButtonStyle,
	flowSecondaryButton,
} from "@/components/transactions/NewTransactionDialog/flow-styles";
import { FlowDialogShell } from "@/components/transactions/NewTransactionDialog/FlowDialogShell";
import { OptionPicker } from "@/components/transactions/NewTransactionDialog/OptionPicker";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { dataService } from "@/lib/dataService";
import { getCurrentCacheIdentity, queryKeys } from "@/lib/query-cache";
import { showToast } from "@/stores";
import type { PendingImportRecurrence } from "./AssociateImportedRecurrenceDialog";
import { recurrenceCadence } from "./recurrence-cadence";
import { RecurrencePeriodField } from "./RecurrencePeriodField";

const periodUnitOptions: { label: string; value: RecurrenceUnit }[] = [
	{ label: "Dia", value: "DAY" },
	{ label: "Semana", value: "WEEK" },
	{ label: "Mês", value: "MONTH" },
	{ label: "Ano", value: "YEAR" },
];

const periodUnitIcons = {
	DAY: LuCalendarDays,
	MONTH: LuCalendar,
	WEEK: LuCalendarRange,
	YEAR: LuCalendarSearch,
} as const;

export default function AssociateRecurrenceDialog({
	allowCover = false,
	appearance = "default",
	target,
	onAssociate,
	onAssociated,
	initialDate,
	initialRecurrenceId,
	deferredNote = "O vínculo será gravado quando o item for aprovado. ",
	deferredToast = "Recorrência definida. Aprove o item para salvar o vínculo.",
	onOpenChange,
}: {
	/** Deferred links (modals) can reference a period coarser than the schedule; imports cannot. */
	allowCover?: boolean;
	/** `flow` matches the dark step dialogs (new purchase and new transaction). */
	appearance?: "default" | "flow";
	deferredNote?: string;
	deferredToast?: string;
	initialRecurrenceId?: string;
	onAssociated?: () => Promise<unknown>;
	onAssociate?: (selection: PendingImportRecurrence) => unknown;
	target: RecurrenceAssociationTarget;
	initialDate: string;
	onOpenChange: (open: boolean) => void;
}) {
	const flow = appearance === "flow";
	const fieldId = useId();
	const [recurrenceId, setRecurrenceId] = useState(initialRecurrenceId ?? "");
	const [date, setDate] = useState(initialDate.slice(0, 10));
	const [periodUnit, setPeriodUnit] = useState<RecurrenceUnit | "">("");
	const [error, setError] = useState("");
	const identity = getCurrentCacheIdentity();
	const query = useQuery({
		enabled: Boolean(identity),
		queryFn: () => dataService.recurrences.getAll(),
		queryKey: queryKeys.recurring.all(identity!),
	});
	const ownerLabel = useOwnerLabel();
	const recurrences = query.data ?? [];
	// A record can only be linked to a recurrence of its own owner that the user may edit.
	const recurrenceOptions = sameOwnerRows(writableRows(recurrences), target);
	const selected = recurrences.find(item => item.id === recurrenceId);
	const unit = (periodUnit || selected?.unit) as RecurrenceUnit | undefined;
	// A reference coarser than the schedule (a month for a weekly recurrence) settles every occurrence inside it.
	const coverUnit =
		(!onAssociate || allowCover) && unit && selected && isCoarserRecurrenceUnit(unit, selected.unit)
			? (unit as "WEEK" | "MONTH" | "YEAR")
			: undefined;
	const mutation = useMutation({
		meta: { cacheOperations: onAssociate ? [] : ["recurring"] },
		mutationFn: async () => {
			if (!selected || !date) throw new Error("Selecione uma recorrência e o período da ocorrência.");
			if (onAssociate)
				return onAssociate({
					coverUnit,
					date,
					name: selected.name,
					preview: {
						debtSplit: selected.debtSplit,
						storeName: selected.storeName,
						tags: selected.tags,
					},
					recurrenceId: selected.id,
				});
			return dataService.recurrences.associate(selected.id, {
				coverUnit,
				date,
				kind: target.kind,
				recordId: target.id,
			});
		},
		onError: error => {
			setError(error.message);
			showToast(error.message, "negative");
		},
		onSuccess: async () => {
			if (onAssociated) {
				try {
					await onAssociated();
				} catch {
					showToast("Vínculo salvo. Atualize a revisão para consultar os dados atuais.", "info");
				}
			}
			showToast(onAssociate ? deferredToast : "Lançamento associado à recorrência.", "positive");
			onOpenChange(false);
		},
	});
	const onDialogOpenChange = (open: boolean) => {
		if (!mutation.isPending) onOpenChange(open);
	};
	const submit = () => {
		if (mutation.isPending) return;
		try {
			if (!selected || !date) throw new Error("Selecione uma recorrência e o período da ocorrência.");
			validateRecurrenceAssociation(selected, target, date);
		} catch (error) {
			const message = error instanceof Error ? error.message : "Não foi possível validar o período.";
			setError(message);
			showToast(message, "negative");
			return;
		}
		setError("");
		mutation.mutate();
	};
	const canSave =
		!mutation.isPending && !query.isPending && !query.isError && Boolean(selected) && Boolean(date);
	const description = (
		<>
			{onAssociate && deferredNote}
			Escolha o período representado por este lançamento. A regeneração do histórico preservará esse
			vínculo sem duplicá-lo.
		</>
	);

	if (flow)
		return (
			<FlowDialogShell
				closeDisabled={mutation.isPending}
				description={description}
				onOpenChange={onDialogOpenChange}
				open
				title="Associar a recorrência"
			>
				<form
					className="flex min-h-0 min-w-0 flex-1 flex-col"
					noValidate
					onSubmit={event => {
						event.preventDefault();
						// Rendered in a portal inside the record's own form: React would bubble this submit to it.
						event.stopPropagation();
						submit();
					}}
				>
					<DialogBody className="m-0 min-h-0 flex-1">
						<fieldset
							className="m-0 flex min-w-0 flex-col gap-5 border-0 px-[22px] py-5"
							disabled={mutation.isPending}
						>
							<OptionPicker
								emptyDescription={
									query.isSuccess && !recurrenceOptions.length
										? "Nenhuma recorrência cadastrada"
										: undefined
								}
								id={`${fieldId}-recurrence`}
								label="Recorrência"
								loadError={query.isError}
								loading={query.isPending}
								onRetry={() => void query.refetch()}
								onValueChange={value => {
									setRecurrenceId(value);
									setPeriodUnit("");
								}}
								options={recurrenceOptions.map(item => ({
									avatar: { color: "#a78bfa", icon: LuRepeat },
									description: recurrenceCadence(item),
									label: ownerLabel(item.name, item),
									value: item.id,
								}))}
								placeholder="Selecione uma recorrência"
								required
								searchable
								value={recurrenceId}
							/>
							<OptionPicker
								id={`${fieldId}-unit`}
								label="Tipo de referência"
								locked={selected ? undefined : "Escolha a recorrência primeiro"}
								onValueChange={value => setPeriodUnit(value as RecurrenceUnit)}
								options={periodUnitOptions.map(option => ({
									avatar: { color: "#60a5fa", icon: periodUnitIcons[option.value] },
									description:
										selected && option.value === selected.unit
											? "Mesmo período da recorrência"
											: selected && isCoarserRecurrenceUnit(option.value, selected.unit)
												? "Quita as ocorrências do período"
												: undefined,
									label: option.label,
									value: option.value,
								}))}
								placeholder="Selecione o tipo de referência"
								value={unit ?? ""}
							/>
							<RecurrencePeriodField
								appearance="flow"
								disabled={mutation.isPending}
								id={fieldId}
								onChange={setDate}
								unit={unit}
								value={date}
							/>
							{coverUnit ? (
								<p className="m-0 flex gap-2.5 rounded-[14px] border border-[rgba(56,189,248,.18)] bg-[rgba(56,189,248,.07)] px-3 py-[11px] text-xs leading-[1.45] text-[#b9e6fb]">
									<LuInfo
										aria-hidden="true"
										className="mt-px size-4 shrink-0 text-[#7dd3fc]"
									/>
									Este lançamento quitará todas as ocorrências em aberto deste período.
								</p>
							) : null}
							{error ? (
								<p
									className="m-0 rounded-[14px] border border-[rgba(255,77,109,.25)] bg-[rgba(255,77,109,.08)] px-3 py-[11px] text-xs font-semibold text-[#ff8a96]"
									role="alert"
								>
									{error}
								</p>
							) : null}
						</fieldset>
					</DialogBody>
					<DialogFooter className="flex-row items-center gap-2 border-t border-white/7 bg-white/2 px-[22px] pt-3.5 pb-5">
						<button
							className={flowSecondaryButton}
							disabled={mutation.isPending}
							onClick={() => onOpenChange(false)}
							type="button"
						>
							Descartar
						</button>
						<button
							className={`${flowPrimaryButton} flex-1`}
							disabled={!canSave}
							style={flowPrimaryButtonStyle(canSave)}
							type="submit"
						>
							{mutation.isPending ? (
								<LuLoaderCircle aria-hidden="true" className="size-4 animate-spin" />
							) : (
								<LuLink aria-hidden="true" className="size-4" />
							)}
							{mutation.isPending ? "Associando…" : "Salvar"}
						</button>
					</DialogFooter>
				</form>
			</FlowDialogShell>
		);

	return (
		<Dialog onOpenChange={onDialogOpenChange} open>
			<DialogContent showCloseButton={!mutation.isPending}>
				<form
					className="flex min-h-0 min-w-0 flex-1 flex-col gap-5"
					onSubmit={event => {
						event.preventDefault();
						// Rendered in a portal inside the record's own form: React would bubble this submit to it.
						event.stopPropagation();
						submit();
					}}
				>
					<DialogHeader>
						<DialogTitle>Associar a recorrência</DialogTitle>
						<DialogDescription>{description}</DialogDescription>
					</DialogHeader>
					<DialogBody>
						<div className="space-y-5">
							{query.isPending ? (
								<div className="space-y-5">
									<Skeleton className="h-16 w-full" />
									<Skeleton className="h-16 w-full" />
								</div>
							) : query.isError ? (
								<div role="alert">
									<p>Não foi possível carregar recorrências.</p>
									<Button
										onClick={() => void query.refetch()}
										type="button"
										variant="outline"
									>
										Tentar novamente
									</Button>
								</div>
							) : (
								<>
									<div className="space-y-2">
										<CustomSelect
											disabled={mutation.isPending}
											label="Recorrência"
											onValueChange={value => {
												setRecurrenceId(value);
												setPeriodUnit("");
											}}
											options={recurrenceOptions.map(item => ({
												label: ownerLabel(item.name, item),
												value: item.id,
											}))}
											placeholder="Selecione uma recorrência"
											required
											searchable
											value={recurrenceId}
										/>
									</div>
									{!recurrenceOptions.length && (
										<p className="text-muted-foreground text-sm">
											Nenhuma recorrência cadastrada.
										</p>
									)}
									<CustomSelect
										disabled={mutation.isPending || !selected}
										label="Tipo de referência"
										onValueChange={value => setPeriodUnit(value as RecurrenceUnit)}
										options={periodUnitOptions}
										placeholder="Selecione o tipo de referência"
										value={unit ?? ""}
									/>
									<RecurrencePeriodField
										disabled={mutation.isPending}
										id={fieldId}
										onChange={setDate}
										unit={unit}
										value={date}
									/>
									{coverUnit && (
										<p className="text-muted-foreground text-sm">
											Este lançamento quitará todas as ocorrências em aberto deste
											período.
										</p>
									)}
								</>
							)}
							{error && (
								<p className="text-destructive text-sm" role="alert">
									{error}
								</p>
							)}
							{mutation.isPending && (
								<p className="text-muted-foreground text-sm" role="status">
									Associando lançamento...
								</p>
							)}
						</div>
					</DialogBody>
					<DialogFooter>
						<Button
							disabled={mutation.isPending}
							onClick={() => onOpenChange(false)}
							type="button"
							variant="outline"
						>
							Descartar
						</Button>
						<Button disabled={!canSave} type="submit">
							<LuLink />
							Salvar
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
