import { useState } from "react";
import { LuSearch } from "react-icons/lu";
import { ChoiceGroup, type ChoiceGroupOption } from "@/components/ui/ChoiceGroup";
import { Input } from "@/components/ui/Input";
import { budgetHint } from "./budget-styles";

/** Most chips shown at once; the search reaches the others. */
const CHIP_LIMIT = 24;
const searchable = (value: string) =>
	value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();

/** Choice shown as chips, with a search field when asked or when there are too many to scan. */
export function BudgetChipPicker({
	disabled,
	emptyMessage,
	label,
	onValueChange,
	options,
	required,
	search = false,
	searchPlaceholder,
	value,
}: {
	disabled?: boolean;
	emptyMessage: string;
	label: string;
	onValueChange: (value: string) => void;
	options: ChoiceGroupOption<string>[];
	required?: boolean;
	/** Always shows the search field. */
	search?: boolean;
	searchPlaceholder: string;
	value: string;
}) {
	const [term, setTerm] = useState("");
	const query = searchable(term);
	const matches = query ? options.filter(option => searchable(option.label).includes(query)) : options;
	// The current choice stays visible even when it falls beyond the limit.
	const selected = matches.findIndex(option => option.value === value);
	const visible =
		selected >= CHIP_LIMIT
			? [matches[selected]!, ...matches.slice(0, CHIP_LIMIT - 1)]
			: matches.slice(0, CHIP_LIMIT);
	return (
		<div className="grid min-w-0 gap-2">
			<ChoiceGroup
				before={
					search || options.length > CHIP_LIMIT ? (
						<div className="relative mb-2">
							<LuSearch
								aria-hidden="true"
								className="pointer-events-none absolute top-1/2 left-[13px] size-[15px] -translate-y-1/2 text-[#f4f4f8]"
							/>
							<Input
								aria-label={`Pesquisar ${label.toLocaleLowerCase("pt-BR")}`}
								autoComplete="off"
								className="pl-[38px]"
								disabled={disabled}
								onChange={event => setTerm(event.currentTarget.value)}
								onKeyDown={event => {
									// Enter in the search must not submit the form around it.
									if (event.key === "Enter" && !event.ctrlKey && !event.metaKey)
										event.preventDefault();
								}}
								placeholder={searchPlaceholder}
								type="text"
								value={term}
							/>
						</div>
					) : undefined
				}
				disabled={disabled}
				label={label}
				layout="chips"
				onValueChange={onValueChange}
				options={visible}
				required={required}
				value={value}
			/>
			{matches.length === 0 ? (
				<p className={budgetHint}>{query ? "Nenhum resultado para a pesquisa." : emptyMessage}</p>
			) : matches.length > visible.length ? (
				<p className={budgetHint}>
					Mostrando {visible.length} de {matches.length}. Pesquise para encontrar as outras opções.
				</p>
			) : null}
		</div>
	);
}
