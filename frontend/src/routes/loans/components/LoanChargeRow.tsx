import type { LoanCharge } from "@zaimu/finance/loan-contract";
import { LuTrash2 } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Input } from "@/components/ui/Input";
import { MoneyField } from "@/components/ui/MoneyField";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
export function LoanChargeRow({
	value,
	index,
	currency,
	onChange,
	onRemove,
	idPrefix = "",
}: {
	value: LoanCharge;
	index: number;
	currency: string;
	onChange: (value: LoanCharge) => void;
	onRemove: () => void;
	idPrefix?: string;
}) {
	const [name, setName] = useDebouncedInput(value.name, name => onChange({ ...value, name }));
	return (
		<div className="space-y-2 rounded-xl border p-3">
			<label className="grid gap-2" htmlFor={`${idPrefix}charge-name-${index}`}>
				Nome do encargo
				<Input
					id={`${idPrefix}charge-name-${index}`}
					name={`${idPrefix}charge-name-${index}`}
					onChange={e => setName(e.currentTarget.value)}
					placeholder="Ex: Seguro mensal"
					type="text"
					value={name}
				/>
			</label>
			<MoneyField
				currencyCode={currency}
				id={`${idPrefix}charge-amount-${index}`}
				label="Valor"
				onValueChange={v => onChange({ ...value, amount: Number(v) })}
				value={String(value.amount)}
			/>
			<CustomSelect
				label="Cobrança"
				onValueChange={mode =>
					onChange({ ...value, financed: mode === "financed", recurring: mode === "recurring" })
				}
				options={[
					{ label: "Pago na contratação", value: "upfront" },
					{ label: "Financiado no principal", value: "financed" },
					{ label: "Cobrado em cada parcela", value: "recurring" },
				]}
				placeholder="Escolha a cobrança"
				sortOptions={false}
				value={value.financed ? "financed" : value.recurring ? "recurring" : "upfront"}
			/>
			<Button onClick={onRemove} type="button" variant="outline">
				<LuTrash2 />
				Remover encargo
			</Button>
		</div>
	);
}
