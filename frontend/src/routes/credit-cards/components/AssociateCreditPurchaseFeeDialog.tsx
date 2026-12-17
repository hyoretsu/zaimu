import { type SyntheticEvent, useState } from "react";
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
import type { CreditPurchase } from "@/lib/api";
import { createCurrencyFormatter } from "@/lib/format-currency";

export function AssociateCreditPurchaseFeeDialog({
	onOpenChange,
	onSubmit,
	open,
	pending,
	purchase,
	targets,
}: {
	onOpenChange: (open: boolean) => void;
	onSubmit: (targetPurchaseId: string) => Promise<unknown>;
	open: boolean;
	pending: boolean;
	purchase: CreditPurchase;
	/** Purchases of the same statement that can receive the fee. */
	targets: CreditPurchase[];
}) {
	const currency = createCurrencyFormatter(purchase.bookingCurrency ?? "BRL");
	const [targetId, setTargetId] = useState("");
	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!targetId || pending) return;
		try {
			await onSubmit(targetId);
			onOpenChange(false);
		} catch {
			// The mutation reports the error; keep the dialog open to pick another purchase.
		}
	};
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="max-w-lg">
				<DialogHeader>
					<DialogTitle>Associar como taxa</DialogTitle>
					<DialogDescription>
						{purchase.description} ({currency.format(purchase.installmentAmount)}) deixa de ser
						uma compra e passa a ser uma taxa da compra escolhida. O identificador do banco é
						mantido, então ela não volta na próxima sincronização.
					</DialogDescription>
				</DialogHeader>
				<form className="flex min-h-0 min-w-0 flex-1 flex-col gap-5" onSubmit={submit}>
					<DialogBody>
						<CustomSelect
							label="Compra que recebe a taxa"
							onValueChange={setTargetId}
							options={targets.map(target => ({
								keywords: [target.description ?? ""],
								label: `${target.description} · ${currency.format(target.installmentAmount)}`,
								value: target.id,
							}))}
							placeholder="Selecione a compra"
							required
							searchable
							value={targetId}
						/>
					</DialogBody>
					<DialogFooter>
						<Button onClick={() => onOpenChange(false)} type="button" variant="outline">
							Cancelar
						</Button>
						<Button disabled={!targetId || pending} type="submit">
							Associar
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
