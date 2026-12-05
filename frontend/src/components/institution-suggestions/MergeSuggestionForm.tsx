import { useState } from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Skeleton } from "@/components/ui/Skeleton";
import { useReservedInstitutions } from "@/lib/api";
import { institutionOption } from "@/lib/financial-institution";
import { InstitutionMergeProposal } from "@/routes/accounts/components/InstitutionMergeProposal";
import { reservedInstitutionOption } from "./reserved-options";
import { useSuggestionInstitutions } from "./useSuggestionInstitutions";

/** Merges an institution the user created, or a reserved (incomplete) one, into an approved institution. */
export function MergeSuggestionForm({ onClose }: { onClose: () => void }) {
	const institutions = useSuggestionInstitutions();
	const reservedQuery = useReservedInstitutions();
	const [sourceId, setSourceId] = useState<string>();
	if (institutions.isPending || reservedQuery.isPending) return <Skeleton className="h-16" />;
	if (institutions.isError || reservedQuery.isError)
		return <p role="alert">Não foi possível carregar as instituições.</p>;
	const own = (institutions.data ?? []).filter(item => item.status === "LEGACY_PRIVATE");
	const reserved = reservedQuery.data ?? [];
	const source = own.find(item => item.id === sourceId) ?? reserved.find(item => item.id === sourceId);
	return (
		<div className="grid gap-3">
			<CustomSelect
				label="Instituição duplicada"
				onValueChange={id => setSourceId(id || undefined)}
				options={[...own.map(institutionOption), ...reserved.map(reservedInstitutionOption)]}
				placeholder="Ex: Banco Inter"
				required
				searchable
				value={sourceId}
			/>
			<p className="text-muted-foreground text-sm">
				Escolha uma instituição criada por você ou uma instituição incompleta encontrada pela
				sincronização bancária.
			</p>
			{source && <InstitutionMergeProposal institution={source} key={source.id} onClose={onClose} />}
		</div>
	);
}
