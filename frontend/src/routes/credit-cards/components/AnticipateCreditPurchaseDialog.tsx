import { type SyntheticEvent, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { MoneyField } from "@/components/ui/MoneyField";
import type { CreditPurchase } from "@/lib/api";
import { getLocalDateKey } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";

export function AnticipateCreditPurchaseDialog({
	initialValues,
	onOpenChange,
	onSubmit,
	open,
	pending,
	purchase,
}: {
	initialValues?: { anticipationDate?: string; discount?: number; installmentNumbers?: number[] };
	onOpenChange: (open: boolean) => void;
	onSubmit: (data: {
		anticipationDate: string;
		discount?: number;
		installmentNumbers: number[];
	}) => Promise<void>;
	open: boolean;
	pending: boolean;
	purchase: CreditPurchase;
}) {
	const currencyCode = purchase.bookingCurrency ?? "BRL";
	const currency = createCurrencyFormatter(currencyCode);
	const remaining = Array.from(
		{ length: Math.max(0, purchase.installments - purchase.currentInstallment) },
		(_, index) => purchase.currentInstallment + index + 1,
	);
	// Prepaying always consumes the end of the plan, so only a quantity is chosen.
	const [count, setCount] = useState(initialValues?.installmentNumbers?.length ?? 0);
	const selected = count > 0 ? remaining.slice(-count) : [];
	const [anticipationDate, setAnticipationDate] = useState(
		initialValues?.anticipationDate ?? getLocalDateKey(),
	);
	const [discount, setDiscount] = useState(initialValues?.discount ? String(initialValues.discount) : "");
	const discountValue = discount ? Number(discount) : undefined;
	const estimated = selected.length * purchase.installmentAmount;
	const valid =
		selected.length > 0 &&
		Boolean(anticipationDate) &&
		(discountValue === undefined ||
			(Number.isFinite(discountValue) && discountValue > 0 && discountValue < estimated));
	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!valid || pending) return;
		try {
			await onSubmit({ anticipationDate, discount: discountValue, installmentNumbers: selected });
			onOpenChange(false);
		} catch {
			// Mutation reports the error; keep the form open for correction.
		}
	};
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="max-w-lg">
				<DialogHeader>
					<DialogTitle>Antecipar parcelas</DialogTitle>
					<DialogDescription>
						As parcelas antecipadas são retiradas do final do parcelamento e passam para a fatura
						da data da antecipação. O desconto, se houver, é lançado como crédito nessa mesma
						data.
					</DialogDescription>
				</DialogHeader>
				<form className="flex min-h-0 min-w-0 flex-1 flex-col gap-5" onSubmit={submit}>
					<DialogBody>
						<CustomSelect
							label="Quantidade de parcelas a antecipar"
							onValueChange={value => setCount(Number(value))}
							options={remaining.map((_, index) => ({
								label: String(index + 1),
								value: String(index + 1),
							}))}
							placeholder="Selecione"
							sortOptions={false}
							value={count > 0 ? String(count) : undefined}
						/>
						<DateField
							autoComplete="off"
							id="anticipate-credit-purchase-date"
							label="Data da antecipação"
							name="anticipate-credit-purchase-date"
							onValueChange={setAnticipationDate}
							required
							value={anticipationDate}
						/>
						<MoneyField
							currencyCode={currencyCode}
							id="anticipate-credit-purchase-discount"
							label="Desconto obtido (opcional)"
							onValueChange={setDiscount}
							value={discount}
						/>
						{selected.length ? (
							<div className="border-primary/15 bg-primary/5 rounded-xl border p-3 text-sm">
								<strong>
									{selected.length} {selected.length === 1 ? "parcela" : "parcelas"},
									aproximadamente {currency.format(estimated)}
								</strong>
								{discountValue && discountValue < estimated ? (
									<p className="text-muted-foreground mt-1">
										Após o desconto: {currency.format(estimated - discountValue)}
									</p>
								) : null}
							</div>
						) : null}
					</DialogBody>
					<DialogFooter>
						<Button
							className="cursor-pointer"
							disabled={pending}
							onClick={() => onOpenChange(false)}
							type="button"
							variant="outline"
						>
							Descartar
						</Button>
						<Button className="cursor-pointer" disabled={pending || !valid} type="submit">
							{pending ? "Antecipando..." : "Antecipar"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
