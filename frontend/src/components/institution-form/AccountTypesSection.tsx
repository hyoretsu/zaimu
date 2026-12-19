import { CheckboxField } from "@/components/ui/CheckboxField";
import { FormSection } from "@/components/ui/FormSection";
import { INSTITUTION_ACCOUNT_TYPE_OPTIONS } from "@/lib/account-types";
import type { InstitutionFormState } from "./types";

export function AccountTypesSection({
	disabled,
	onChange,
	state,
}: {
	disabled: boolean;
	onChange: (patch: Partial<InstitutionFormState>) => void;
	state: InstitutionFormState;
}) {
	const selected = state.accountTypes;
	const summary =
		selected.length === 0
			? "Nenhum tipo informado"
			: selected.length === INSTITUTION_ACCOUNT_TYPE_OPTIONS.length
				? "Todos os tipos"
				: INSTITUTION_ACCOUNT_TYPE_OPTIONS.filter(option => selected.includes(option.value))
						.map(option => option.label)
						.join("; ");
	return (
		<FormSection summary={summary} title="Tipos de conta">
			<p className="text-muted-foreground text-sm">
				{selected.length
					? "Desmarque os tipos que a instituição não oferece. Pelo menos um tipo é necessário para salvar."
					: "Marque os tipos de conta que a instituição oferece. Pelo menos um tipo é necessário para salvar."}
			</p>
			<div className="grid gap-1 sm:grid-cols-2">
				{INSTITUTION_ACCOUNT_TYPE_OPTIONS.map(option => {
					const checked = selected.includes(option.value);
					return (
						<CheckboxField
							checkboxProps={{
								checked,
								disabled,
								onCheckedChange: value =>
									onChange({
										accountTypes: value
											? [...selected, option.value]
											: selected.filter(type => type !== option.value),
									}),
							}}
							key={option.value}
						>
							{option.label}
						</CheckboxField>
					);
				})}
			</div>
		</FormSection>
	);
}
