import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuLink, LuMerge } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import type { FinancialInstitution } from "@/lib/api";
import { postFinancialInstitutionsByIdMergeProposal } from "@/lib/api";
import { runBackgroundModalAction, useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { useCacheIdentity } from "@/lib/query-cache";

/** Institutions that can be folded into an approved one: the user's legacy records and reserved (incomplete) ones. */
const MERGEABLE = ["LEGACY_PRIVATE", "RESERVED"];

export function InstitutionMergeProposal({
	institution,
	initialTarget,
	onClose,
}: {
	institution: Pick<FinancialInstitution, "id" | "name"> & { status?: string };
	initialTarget?: string;
	onClose: () => void;
}) {
	const identity = useCacheIdentity();
	const [target, setTarget] = useState<string | undefined>(initialTarget);
	const pending = useModalRecoveryStore(
		state => !!state.pending[`${identity}:institution-merge:${institution.id}`],
	);
	const mergeable = MERGEABLE.includes(institution.status ?? "");
	// A reserved institution's names become aliases of the target instead of keeping a private record.
	const reserved = institution.status === "RESERVED";
	const catalog = useQuery({
		enabled: mergeable,
		queryFn: () => dataService.financialInstitutions.getAll(),
		queryKey: ["merge-institution-catalog", identity],
	});
	if (!mergeable) return null;
	return (
		<section className="grid gap-3 rounded-xl border p-3">
			<h3 className="font-semibold">
				{reserved ? "Fundir como apelido" : "Associar instituição legada"}
			</h3>
			<p className="text-muted-foreground text-sm">
				{reserved
					? `${institution.name} e seus outros nomes passam a ser apelidos da instituição aprovada, que também recebe o logo e os vínculos da sincronização bancária. Um admin revisa antes.`
					: "Admin revisará identidade e conflitos de perfis. Regras particulares serão preservadas."}
			</p>
			<CustomSelect
				error={catalog.isError ? "Não foi possível carregar as instituições." : undefined}
				isLoading={catalog.isPending}
				label="Instituição aprovada"
				onRetry={() => void catalog.refetch()}
				onValueChange={setTarget}
				options={(catalog.data ?? [])
					.filter(item => item.status === "APPROVED" && item.id !== institution.id)
					.map(item => ({ label: item.name, value: item.id }))}
				placeholder="Ex: Banco Inter"
				searchable
				value={target}
			/>
			<ActionGroup>
				<Button
					disabled={!target || pending}
					onClick={() => {
						if (!target) return;
						const draft = { target };
						runBackgroundModalAction({
							close: onClose,
							conflictKey: `institution-merge:${institution.id}`,
							failureMessage: reserved
								? "Não foi possível solicitar a fusão."
								: "Não foi possível solicitar associação.",
							loadingMessage: reserved ? "Enviando fusão..." : "Enviando associação...",
							recovery: {
								entityId: institution.id,
								kind: `institution-profile:${institution.id}`,
								payload: draft,
							},
							run: () =>
								postFinancialInstitutionsByIdMergeProposal({
									body: { targetId: draft.target },
									path: { id: institution.id },
								}).then(result => result.data),
							successMessage: reserved
								? "Fusão enviada para revisão."
								: "Associação enviada para revisão.",
						});
					}}
					type="button"
					variant="outline"
				>
					{reserved ? <LuMerge /> : <LuLink />}
					{reserved ? "Solicitar fusão" : "Solicitar associação"}
				</Button>
			</ActionGroup>
		</section>
	);
}
