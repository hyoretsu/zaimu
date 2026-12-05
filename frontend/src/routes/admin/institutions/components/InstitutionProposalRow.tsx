import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LuCheck, LuLink, LuMerge, LuX } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormField } from "@/components/ui/FormField";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import type { PostFinancialInstitutionsReviewProposalsByIdBody, ReservedInstitution } from "@/lib/api";
import { postFinancialInstitutionsReviewProposalsById } from "@/lib/api";
import { captureCacheMutation, invalidateMutationCache, mutationCacheMeta } from "@/lib/mutation-cache";
import { showToast } from "@/stores";
import type { InstitutionCatalogEntry, InstitutionProposal } from "./InstitutionReviewQueue";
import { MergeProfileResolution, type ProfileResolution } from "./MergeProfileResolution";
import { InstitutionUpdateDiff } from "./ProposalDiff";

const labels: Record<string, string> = {
	APPROVED: "Aprovada",
	ASSOCIATED: "Associada",
	CARD_RULES: "Regras de cartão",
	INSTITUTION_UPDATE: "Alteração institucional",
	MERGE: "Fusão de duplicata",
	NEW_INSTITUTION: "Nova instituição",
	PENDING: "Pendente",
	POLICY: "Política de rendimento",
	PROFILE: "Novo perfil",
	REJECTED: "Rejeitada",
};
export function InstitutionProposalRow({
	institutions,
	proposal,
	reserved,
}: {
	institutions: InstitutionCatalogEntry[] | undefined;
	proposal: InstitutionProposal;
	/** Set when the proposal targets a reserved (incomplete) institution, which ASSOCIATE folds in as an alias. */
	reserved?: ReservedInstitution;
}) {
	const queryClient = useQueryClient();
	const [reason, setReason] = useDebouncedInput("", () => undefined);
	const [target, setTarget] = useState<string>();
	const [resolution, setResolution] = useState<ProfileResolution[]>();
	const [pending, setPending] = useState(false);
	const [confirmed, setConfirmed] = useState(false);
	const current = institutions?.find(item => item.id === proposal.institutionId) ?? reserved;
	const mergeTarget = institutions?.find(item => item.id === proposal.payload.targetId)?.name;
	const stale =
		proposal.baseVersion !== null &&
		proposal.version !== null &&
		proposal.baseVersion !== proposal.version;
	const review = (action: PostFinancialInstitutionsReviewProposalsByIdBody["action"]) => {
		const start = captureCacheMutation();
		setPending(true);
		void postFinancialInstitutionsReviewProposalsById({
			body: {
				action,
				confirmedVersion: confirmed ? (proposal.version ?? undefined) : undefined,
				profileResolution: resolution,
				reason: reason.trim() || undefined,
				targetId: target,
			},
			path: { id: proposal.id },
		})
			.then(result => result.data)
			.then(() => {
				showToast("Revisão registrada", "positive");
				void invalidateMutationCache(queryClient, start, mutationCacheMeta("institution"));
			})
			.catch(error => showToast(error.message, "negative"))
			.finally(() => setPending(false));
	};
	return (
		<article className="grid min-w-0 gap-3 rounded-xl border p-4">
			<h3 className="font-semibold">
				{labels[proposal.kind] ?? proposal.kind} -{" "}
				{proposal.name ?? String(proposal.payload.name ?? "Instituição")}
			</h3>
			<p className="text-muted-foreground text-sm">
				{labels[proposal.status] ?? proposal.status} - Autor: {proposal.authorId} - Versão proposta:{" "}
				{proposal.baseVersion ?? "Nova"} - Versão atual: {proposal.version ?? "Nova"}
				{proposal.effectiveDate ? ` - Vigência: ${proposal.effectiveDate.slice(0, 10)}` : ""}
			</p>
			{proposal.kind === "INSTITUTION_UPDATE" || proposal.kind === "NEW_INSTITUTION" ? (
				<InstitutionUpdateDiff
					current={current}
					institutionId={proposal.institutionId ?? undefined}
					isNew={proposal.kind === "NEW_INSTITUTION"}
					payload={proposal.payload}
				/>
			) : (
				<dl className="grid min-w-0 gap-2 text-sm">
					{Object.entries(proposal.payload).map(([key, value]) => (
						<div className="min-w-0 break-words" key={key}>
							<dt className="font-medium">{key}</dt>
							<dd>
								Atual:{" "}
								{JSON.stringify(
									Object.entries(current ?? {}).find(
										([field]) => field === (key === "rules" ? "creditCardRules" : key),
									)?.[1],
								) ?? "Sem valor"}{" "}
								- Proposto: {JSON.stringify(value)}
							</dd>
						</div>
					))}
				</dl>
			)}
			{reserved && (
				<p className="text-muted-foreground text-sm">
					{proposal.kind === "MERGE"
						? `Instituição incompleta: ao aprovar, ${reserved.name} vira apelido de ${mergeTarget ?? "da instituição proposta"}.`
						: proposal.payload.incomplete === false
							? "Instituição incompleta: ao aprovar, ela é concluída e publicada no catálogo."
							: "Instituição incompleta: ao aprovar, as alterações valem, mas ela continua fora dos seletores."}{" "}
					Para fundi-la como apelido de outra instituição, escolha a instituição aprovada abaixo.
				</p>
			)}
			{proposal.reason && <p className="text-sm">Resultado: {proposal.reason}</p>}
			{proposal.status === "PENDING" && (
				<>
					{stale && (
						<div className="border-destructive rounded-xl border p-3 text-sm">
							Versão alterada após proposta. Confira diferenças antes da publicação.
							<Button
								className="mt-2"
								onClick={() => {
									setConfirmed(true);
									showToast("Conferência da versão atual registrada", "info");
								}}
								type="button"
								variant="outline"
							>
								Conferi versão {proposal.version}
							</Button>
						</div>
					)}
					<FormField
						id={`reason-${proposal.id}`}
						label="Motivo da revisão"
						name="review-reason"
						onChange={event => setReason(event.currentTarget.value)}
						placeholder="Ex: Instituição já cadastrada"
						type="text"
						value={reason}
					/>
					<CustomSelect
						label={reserved ? "Fundir como apelido de" : "Associar a instituição aprovada"}
						onValueChange={value => {
							setTarget(value);
							setResolution(undefined);
						}}
						options={(institutions ?? [])
							.filter(item => item.status === "APPROVED" && item.id !== proposal.institutionId)
							.map(item => ({
								label: `${item.name} - ${(item.operatingCountryCodes ?? []).join(", ")}`,
								value: item.id,
							}))}
						placeholder="Ex: Banco Inter"
						searchable
						value={target}
					/>
					{target && !reserved && (
						<MergeProfileResolution
							onChange={setResolution}
							proposalId={proposal.id}
							targetId={target}
							value={resolution}
						/>
					)}
					<ActionGroup>
						<Button
							disabled={pending || !reason.trim()}
							onClick={() => review("REJECT")}
							variant="outline"
						>
							<LuX />
							Rejeitar
						</Button>
						<Button
							disabled={pending || !target || (stale && !confirmed)}
							onClick={() => review("ASSOCIATE")}
							variant="outline"
						>
							{reserved ? <LuMerge /> : <LuLink />}
							{reserved ? "Fundir como apelido" : "Associar"}
						</Button>
						<Button disabled={pending || (stale && !confirmed)} onClick={() => review("APPROVE")}>
							<LuCheck />
							Aprovar
						</Button>
					</ActionGroup>
				</>
			)}
		</article>
	);
}
