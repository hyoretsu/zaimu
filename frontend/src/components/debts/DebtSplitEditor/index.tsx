import { useRef } from "react";
import { LuPlus } from "react-icons/lu";
import { useOwnerName } from "@/components/sharing/use-owner-name";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { NumericField } from "@/components/ui/NumericField";
import type { DebtSplitInput } from "@/lib/api";
import {
	addDebtSplitParticipant,
	calculateDebtSplit,
	compareDebtPersonNames,
	createEqualDebtSplit,
	debtSplitError,
	remainingDebtSplitAmount,
	selectDebtSplitRemainder,
} from "@/lib/debt-split";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { useDebtPeople } from "../use-debt-people";
import { DebtSplitParticipantRow } from "./DebtSplitParticipantRow";
import type { DebtSplitEditorProps } from "./types";

export function DebtSplitEditor({
	amount,
	currencyCode = "BRL",
	disabled,
	ownerId,
	onChange,
	showParticipantDescriptions = true,
	value,
}: DebtSplitEditorProps) {
	const currency = createCurrencyFormatter(currencyCode);
	const customized = useRef(false);
	const { people } = useDebtPeople(ownerId);
	const ownerName = useOwnerName(ownerId ?? "");
	const names = new Map(people.map(person => [person.id, person.name]));
	const sortedParticipants = value.participants
		.map((participant, index) => ({ index, participant }))
		.toSorted((left, right) => {
			const leftName = names.get(left.participant.debtPersonId);
			const rightName = names.get(right.participant.debtPersonId);
			if (!leftName) return rightName ? 1 : left.index - right.index;
			if (!rightName) return -1;
			return compareDebtPersonNames(leftName, rightName) || left.index - right.index;
		});
	const previewRemainderDebtPersonId =
		value.mode !== "SHARES" && value.remainderDebtPersonId
			? `preview-${value.participants.findIndex(
					participant => participant.debtPersonId === value.remainderDebtPersonId,
				)}`
			: undefined;
	const previewValue = {
		...value,
		...(previewRemainderDebtPersonId ? { remainderDebtPersonId: previewRemainderDebtPersonId } : {}),
		participants: value.participants.map((participant, index) => ({
			...participant,
			debtPersonId: `preview-${index}`,
		})),
	} as DebtSplitInput;
	const preview = calculateDebtSplit(amount, previewValue, currencyCode);
	const error = debtSplitError(amount, value, currencyCode);
	const ownerIncluded = value.mode === "SHARES" ? value.ownerShares !== null : value.ownerIncluded;
	const distributed =
		preview?.participants.reduce((sum, participant) => sum + participant.amount, 0) ??
		(value.mode === "FIXED"
			? value.participants.reduce((sum, participant) => sum + participant.fixedAmount, 0)
			: value.mode === "PERCENTAGE"
				? (amount *
						value.participants.reduce((sum, participant) => sum + participant.percentage, 0)) /
					100
				: 0);
	const remaining = remainingDebtSplitAmount(amount, distributed, preview?.ownerAmount ?? 0, currencyCode);
	const updateOwner = (included: boolean) => {
		if (value.mode === "SHARES") onChange({ ...value, ownerShares: included ? 1 : null });
		else onChange({ ...value, ownerIncluded: included });
	};
	const updateParticipant = (
		index: number,
		field: "debtPersonId" | "description" | "value",
		next: string | number,
	) => {
		if (field === "value") {
			if (
				value.mode !== "SHARES" &&
				value.participants[index].debtPersonId === value.remainderDebtPersonId
			)
				return;
			customized.current = true;
		}
		const participants = value.participants.map((participant, participantIndex) => {
			if (participantIndex !== index) return participant;
			if (field === "debtPersonId") return { ...participant, debtPersonId: String(next) };
			if (field === "description") return { ...participant, description: String(next) };
			if (value.mode === "SHARES") return { ...participant, shares: Number(next) };
			if (value.mode === "PERCENTAGE") return { ...participant, percentage: Number(next) };
			return { ...participant, fixedAmount: Number(next) };
		});
		const clearsRemainderRecipient =
			value.mode !== "SHARES" &&
			field === "debtPersonId" &&
			value.remainderDebtPersonId === value.participants[index].debtPersonId;
		onChange({
			...value,
			...(clearsRemainderRecipient ? { remainderDebtPersonId: undefined } : {}),
			participants,
		} as DebtSplitInput);
	};
	return (
		<div className="grid max-w-full min-w-0 gap-4 rounded-2xl border p-3 [&>*]:min-w-0">
			{ownerId ? (
				<p className="text-muted-foreground text-xs">
					Conta de {ownerName}: a dívida fica registrada com o rateio e as pessoas dela.
				</p>
			) : null}
			<CustomSelect
				label="Forma de divisão"
				onValueChange={mode => {
					customized.current = false;
					onChange(
						createEqualDebtSplit(
							mode as DebtSplitInput["mode"],
							value.participants,
							ownerIncluded,
							amount,
							value.mode === "SHARES" ? undefined : value.remainderDebtPersonId,
							currencyCode,
						),
					);
				}}
				options={[
					{ label: "Por cotas", value: "SHARES" },
					{ label: "Por porcentagem", value: "PERCENTAGE" },
					{ label: "Por valor", value: "FIXED" },
				]}
				placeholder="Selecione"
				value={value.mode}
			/>
			<p className="text-muted-foreground text-xs">
				Trocar a forma redistribui os valores igualmente.
				{value.mode === "PERCENTAGE" || value.mode === "FIXED"
					? value.remainderDebtPersonId
						? " Valores não distribuídos ficam com a pessoa selecionada."
						: " Valores não distribuídos ficam com você."
					: null}
			</p>
			<CheckboxField
				checkboxProps={{
					checked: ownerIncluded,
					disabled,
					onCheckedChange: checked => updateOwner(checked === true),
				}}
			>
				Incluir minha parte
			</CheckboxField>
			{value.mode === "SHARES" && value.ownerShares !== null ? (
				<NumericField
					decimalScale={0}
					id="debt-split-owner-shares"
					label="Minhas cotas"
					onValueChange={next => {
						customized.current = true;
						onChange({ ...value, ownerShares: Number(next) });
					}}
					placeholder="1"
					value={String(value.ownerShares)}
				/>
			) : null}
			{sortedParticipants.map(({ participant, index }) => (
				<DebtSplitParticipantRow
					amount={preview?.participants[index]?.amount}
					currencyCode={currencyCode}
					disabled={disabled}
					excludedPersonIds={value.participants
						.filter((_, participantIndex) => participantIndex !== index)
						.map(item => item.debtPersonId)
						.filter(Boolean)}
					index={index}
					isRemainderRecipient={
						value.mode !== "SHARES" && value.remainderDebtPersonId === participant.debtPersonId
					}
					key={`${index}-${participant.debtPersonId}`}
					mode={value.mode}
					onDescriptionChange={description => updateParticipant(index, "description", description)}
					onPersonChange={id => updateParticipant(index, "debtPersonId", id)}
					onRemainderRecipientChange={selected => {
						if (value.mode === "SHARES") return;
						customized.current = true;
						onChange(
							selectDebtSplitRemainder(value, selected ? participant.debtPersonId : undefined),
						);
					}}
					onRemove={() => {
						const participants = value.participants.filter((_, itemIndex) => itemIndex !== index);
						const remainingRemainderDebtPersonId =
							value.mode !== "SHARES" &&
							value.remainderDebtPersonId === participant.debtPersonId
								? undefined
								: value.mode === "SHARES"
									? undefined
									: value.remainderDebtPersonId;
						onChange(
							value.mode === "SHARES" || customized.current
								? ({
										...value,
										...(remainingRemainderDebtPersonId
											? { remainderDebtPersonId: remainingRemainderDebtPersonId }
											: { remainderDebtPersonId: undefined }),
										participants: value.participants.filter(
											(_, itemIndex) => itemIndex !== index,
										),
									} as DebtSplitInput)
								: createEqualDebtSplit(
										value.mode,
										participants,
										ownerIncluded,
										amount,
										remainingRemainderDebtPersonId,
										currencyCode,
									),
						);
					}}
					onValueChange={next => updateParticipant(index, "value", next)}
					ownerId={ownerId}
					participant={participant}
					personName={names.get(participant.debtPersonId)}
					showDescription={showParticipantDescriptions}
					totalAmount={amount}
				/>
			))}
			<ActionGroup>
				<Button
					className="cursor-pointer"
					disabled={disabled}
					onClick={() => {
						onChange(addDebtSplitParticipant(value));
					}}
					type="button"
					variant="outline"
				>
					<LuPlus /> Adicionar pessoa
				</Button>
			</ActionGroup>
			<div className="bg-muted/50 flex min-w-0 flex-wrap gap-x-4 gap-y-2 rounded-xl p-3 text-xs">
				<span className="min-w-0 flex-[1_1_5rem]">
					Distribuído
					<strong className="block text-sm break-words">{currency.format(distributed)}</strong>
				</span>
				<span className="min-w-0 flex-[1_1_5rem]">
					Sua parte
					<strong className="block text-sm break-words">
						{currency.format(preview?.ownerAmount ?? 0)}
					</strong>
				</span>
				<span className="min-w-0 flex-[1_1_5rem]">
					Restante
					<strong className="block text-sm break-words">{currency.format(remaining)}</strong>
				</span>
			</div>
			{error ? <p className="text-destructive text-xs">{error}</p> : null}
		</div>
	);
}
