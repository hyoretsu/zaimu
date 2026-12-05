import { useState } from "react";
import { LuArrowLeft } from "react-icons/lu";
import { InstitutionForm, type InstitutionFormDraft } from "@/components/institution-form";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DialogBody } from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { useReservedInstitutions } from "@/lib/api";
import { institutionOption } from "@/lib/financial-institution";
import { ExistingInstitutionNotice } from "./ExistingInstitutionNotice";
import { findExistingInstitution, reservedInstitutionOption } from "./reserved-options";
import { useSuggestionInstitutions } from "./useSuggestionInstitutions";

const NEW_INSTITUTION = "__new__";

/**
 * Picks a new, existing or reserved (incomplete) institution, then shows the single complete form in suggestion
 * mode. Reserved ones are listed so users complete them instead of creating a duplicate.
 */
export function InstitutionSuggestionFlow({
	onBack,
	onClose,
	recovered,
}: {
	onBack: () => void;
	onClose: () => void;
	recovered?: InstitutionFormDraft;
}) {
	const institutions = useSuggestionInstitutions();
	const reservedQuery = useReservedInstitutions();
	const [choice, setChoice] = useState<string | undefined>(
		recovered ? (recovered.institution?.id ?? NEW_INSTITUTION) : undefined,
	);
	const approved = (institutions.data ?? []).filter(item => item.status === "APPROVED");
	const reserved = reservedQuery.data ?? [];
	const institution =
		choice && choice !== NEW_INSTITUTION
			? (approved.find(item => item.id === choice) ??
				reserved.find(item => item.id === choice) ??
				recovered?.institution)
			: undefined;
	const header = (
		<div className="grid gap-4">
			<Button
				className="w-fit justify-self-start"
				onClick={onBack}
				size="sm"
				type="button"
				variant="ghost"
			>
				<LuArrowLeft />
				Voltar
			</Button>
			{institutions.isPending || reservedQuery.isPending ? (
				<Skeleton className="h-16" />
			) : institutions.isError || reservedQuery.isError ? (
				<div className="grid gap-3">
					<p role="alert">Não foi possível carregar as instituições.</p>
					<Button
						className="w-fit"
						onClick={() => {
							if (institutions.isError) void institutions.refetch();
							if (reservedQuery.isError) void reservedQuery.refetch();
						}}
						type="button"
						variant="outline"
					>
						Tentar novamente
					</Button>
				</div>
			) : (
				<CustomSelect
					label="Instituição"
					onValueChange={value => setChoice(value || undefined)}
					options={[
						{ label: "Nova instituição", special: true, value: NEW_INSTITUTION },
						...approved.map(institutionOption),
						...reserved.map(reservedInstitutionOption),
					]}
					placeholder="Ex: Banco Inter"
					required
					searchable
					value={choice}
				/>
			)}
		</div>
	);
	if (!choice || (choice !== NEW_INSTITUTION && !institution)) return <DialogBody>{header}</DialogBody>;
	return (
		<InstitutionForm
			header={header}
			institution={institution}
			key={choice}
			mode="suggest"
			nameHint={
				choice === NEW_INSTITUTION
					? name => {
							const match = findExistingInstitution(name, approved, reserved);
							return match && <ExistingInstitutionNotice match={match} onSelect={setChoice} />;
						}
					: undefined
			}
			onClose={onClose}
			recovered={
				recovered && (recovered.institution?.id ?? NEW_INSTITUTION) === choice ? recovered : undefined
			}
		/>
	);
}
