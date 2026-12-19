import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LuMerge } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { postFinancialInstitutionsByIdMergeProposal, type ReservedInstitution } from "@/lib/api";
import { captureCacheMutation, invalidateMutationCache, mutationCacheMeta } from "@/lib/mutation-cache";
import { showToast } from "@/stores";
import type { AdminInstitution } from "./types";

/** Folds a reserved institution into an approved one: its names become aliases unless `asAlias` is false (admin merges apply right away). */
export function ReservedInstitutionMerge({
	approvedInstitutions,
	asAlias,
	institution,
	onDone,
}: {
	approvedInstitutions: AdminInstitution[];
	/** `false` merges the records without registering the reserved names as aliases. */
	asAlias: boolean;
	institution: ReservedInstitution;
	onDone: () => void;
}) {
	const queryClient = useQueryClient();
	const [target, setTarget] = useState<string>();
	const [pending, setPending] = useState(false);
	const merge = async () => {
		if (!target) return;
		const start = captureCacheMutation();
		setPending(true);
		try {
			await postFinancialInstitutionsByIdMergeProposal({
				body: { asAlias, targetId: target },
				path: { id: institution.id },
			}).then(result => result.data);
			const name = approvedInstitutions.find(item => item.id === target)?.name;
			showToast(
				asAlias
					? name
						? `${institution.name} agora é apelido de ${name}`
						: "Instituição fundida como apelido"
					: name
						? `${institution.name} foi fundida em ${name}`
						: "Instituição fundida",
				"positive",
			);
			onDone();
			await invalidateMutationCache(queryClient, start, {
				...mutationCacheMeta("institution"),
				awaitRefetch: true,
			});
		} catch (error) {
			showToast(
				error instanceof Error ? error.message : "Não foi possível fundir a instituição",
				"negative",
			);
		} finally {
			setPending(false);
		}
	};
	return (
		<div className="grid gap-3 rounded-xl border p-3">
			<p className="text-muted-foreground text-sm">
				{asAlias
					? `O nome e os outros nomes de ${institution.name} passam a ser apelidos da instituição escolhida, que também recebe o logo e os vínculos da sincronização bancária.`
					: `${institution.name} deixa de existir como instituição própria: a instituição escolhida recebe o logo e os vínculos da sincronização bancária, sem registrar seus nomes como apelidos.`}
			</p>
			<CustomSelect
				disabled={pending}
				label="Instituição aprovada"
				onValueChange={value => setTarget(value || undefined)}
				options={approvedInstitutions.map(item => ({
					keywords: item.aliases ?? [],
					label: item.name,
					value: item.id,
				}))}
				placeholder="Ex: Banco Inter"
				required
				searchable
				value={target}
			/>
			<ActionGroup>
				<Button disabled={pending || !target} onClick={() => void merge()} type="button">
					{pending ? <CatSpinner size={20} /> : <LuMerge />}
					{pending ? "Processando..." : asAlias ? "Fundir como apelido" : "Fundir"}
				</Button>
			</ActionGroup>
		</div>
	);
}
