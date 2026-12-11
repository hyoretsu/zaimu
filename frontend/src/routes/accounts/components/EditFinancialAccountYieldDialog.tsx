import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LuCheck, LuTrash2, LuTrendingUp } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { DateField } from "@/components/ui/DateField";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import {
	glassDangerButton,
	glassDialogBody,
	GlassDialogContent,
	GlassDialogFooter,
	GlassDialogHeader,
	glassPrimaryButton,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import { MoneyField } from "@/components/ui/MoneyField";
import { TimeField } from "@/components/ui/TimeField";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import { runBackgroundModalAction, useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import type { FinancialAccountYieldEntry } from "@/lib/financial-account";
import { useCacheIdentity } from "@/lib/query-cache";

export function EditFinancialAccountYieldDialog({
	entry: suppliedEntry,
	onOpenChange,
	open,
}: {
	entry: FinancialAccountYieldEntry | null;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [recovered, setRecovered] = useState<{
		entry: FinancialAccountYieldEntry;
		amount: string;
		date: string;
		time: string;
		isHidden: boolean;
	} | null>(null);
	const entry = recovered?.entry ?? suppliedEntry;
	useBackgroundModalRecovery<NonNullable<typeof recovered>>("yield-edit", recovery => {
		setRecovered(recovery.payload);
		setAmount(recovery.payload.amount);
		setDate(recovery.payload.date);
		setTime(recovery.payload.time);
		setIsHidden(recovery.payload.isHidden);
	});
	const changeOpen = (next: boolean) => {
		if (!next) setRecovered(null);
		onOpenChange(next);
	};
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
	const [date, setDate] = useState(entry?.date ?? "");
	const [time, setTime] = useState(entry?.time ?? "");
	const [isHidden, setIsHidden] = useState(entry?.isHidden ?? false);
	useEffect(() => {
		if (!entry || recovered) return;
		setAmount(String(entry.amount));
		setDate(entry.date);
		setTime(entry.time ?? "");
		setIsHidden(entry.isHidden ?? false);
	}, [entry, recovered]);
	const pending = useModalRecoveryStore(state => !!state.pending[`${identity}:yield:${entry?.id}`]);
	const saveAutomatic = async (draft: {
		amount: string;
		date: string;
		entry: FinancialAccountYieldEntry;
		time: string;
	}) => {
		const { entry: original } = draft;
		await dataService.accountYields.upsertAutomatic({
			amount: Number(draft.amount),
			date: draft.date,
			financialAccountId: original.financialAccountId,
			time: draft.time || null,
		});
		if (draft.date !== original.date.slice(0, 10))
			await dataService.accountYields.upsertAutomatic({
				date: original.date.slice(0, 10),
				financialAccountId: original.financialAccountId,
				isExcluded: true,
			});
	};
	const submit = (deleting: boolean) => {
		if (!entry) return;
		const draft = { amount, date, entry, isHidden, time };
		runBackgroundModalAction<unknown>({
			cache: { client: queryClient, operations: ["yield"] },
			close: () => changeOpen(false),
			conflictKey: `yield:${entry.id}`,
			failureMessage: "Não foi possível atualizar rendimento.",
			loadingMessage: deleting ? "Excluindo rendimento..." : "Salvando rendimento...",
			recovery: { entityId: entry.id, kind: "yield-edit", payload: draft },
			run: () =>
				deleting
					? draft.entry.kind === "AUTOMATIC"
						? dataService.accountYields.upsertAutomatic({
								date: draft.entry.date,
								financialAccountId: draft.entry.financialAccountId,
								isExcluded: true,
							})
						: dataService.accountYields.delete(draft.entry.id)
					: draft.entry.kind === "AUTOMATIC"
						? saveAutomatic(draft)
						: dataService.accountYields.update(draft.entry.id, {
								amount: Number(draft.amount),
								date: draft.date,
								isHidden: draft.isHidden,
								time: draft.time || null,
							}),
			successMessage: deleting ? "Rendimento excluído." : "Rendimento atualizado.",
		});
	};

	return (
		<Dialog onOpenChange={changeOpen} open={open || recovered !== null}>
			<GlassDialogContent>
				<GlassDialogHeader
					description="Atualize os dados do rendimento."
					icon={<LuTrendingUp className="size-[18px]" />}
					title="Editar rendimento"
				/>
				<DialogBody className="m-0 min-h-0 flex-1">
					<div className={glassDialogBody}>
						<div className="grid grid-cols-2 gap-3">
							<DateField
								id="financial-account-yield-date"
								label="Data"
								name="date"
								onValueChange={setDate}
								required
								value={date}
							/>
							<TimeField
								id="financial-account-yield-time"
								label="Horário"
								name="time"
								onValueChange={setTime}
								value={time}
							/>
						</div>
						<MoneyField
							currencyCode={entry?.currency ?? "BRL"}
							id="financial-account-yield-amount"
							label="Valor"
							onValueChange={setAmount}
							required
							value={amount}
						/>
						{entry?.kind === "MANUAL" ? (
							<CheckboxField
								checkboxProps={{
									checked: isHidden,
									id: "financial-account-yield-hidden",
									onCheckedChange: checked => setIsHidden(checked === true),
								}}
							>
								<span>Ocultar na lista do dia</span>
							</CheckboxField>
						) : null}
					</div>
				</DialogBody>
				<GlassDialogFooter>
					<ConfirmActionButton
						aria-label="Excluir rendimento"
						className={glassDangerButton}
						confirmation="Excluir rendimento?"
						disabled={pending}
						onConfirm={() => submit(true)}
						variant="outline"
					>
						<LuTrash2 /> Excluir
					</ConfirmActionButton>
					<ActionGroup>
						<button
							className={glassSecondaryButton}
							onClick={() => changeOpen(false)}
							type="button"
						>
							Descartar
						</button>
						<button
							className={glassPrimaryButton}
							disabled={!amount || !date || pending}
							onClick={() => submit(false)}
							type="button"
						>
							{pending ? <CatSpinner /> : <LuCheck aria-hidden="true" className="size-4" />}
							{pending ? "Salvando…" : "Salvar"}
						</button>
					</ActionGroup>
				</GlassDialogFooter>
			</GlassDialogContent>
		</Dialog>
	);
}
