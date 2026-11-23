import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LuCheck, LuLink, LuX } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormField } from "@/components/ui/FormField";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import type { PostCryptoNetworksReviewProposalsByIdBody } from "@/lib/api";
import { postCryptoNetworksReviewProposalsById } from "@/lib/api";
import { captureCacheMutation, invalidateMutationCache, mutationCacheMeta } from "@/lib/mutation-cache";
import { showToast } from "@/stores";
import type { AdminNetwork, NetworkProposal } from "./types";

const labels: Record<string, string> = {
	APPROVED: "Aprovada",
	ASSOCIATED: "Associada",
	MERGE: "Mesclagem",
	NEW: "Nova rede",
	PENDING: "Pendente",
	REJECTED: "Rejeitada",
	SUPERSEDED: "Substituída",
	UPDATE: "Renomeação",
};

export function NetworkProposalRow({
	networks,
	proposal,
}: {
	networks: AdminNetwork[] | undefined;
	proposal: NetworkProposal;
}) {
	const queryClient = useQueryClient();
	const [reason, setReason] = useDebouncedInput("", () => undefined);
	const [target, setTarget] = useState<string>();
	const [pending, setPending] = useState(false);
	const [confirmed, setConfirmed] = useState(false);
	const stale =
		proposal.baseVersion !== null &&
		proposal.version !== null &&
		proposal.baseVersion !== proposal.version;
	const mergeTarget =
		proposal.kind === "MERGE" ? networks?.find(item => item.id === proposal.payload.targetId) : undefined;
	const canAssociate = proposal.kind !== "UPDATE";
	const review = (action: PostCryptoNetworksReviewProposalsByIdBody["action"]) => {
		const start = captureCacheMutation();
		setPending(true);
		void postCryptoNetworksReviewProposalsById({
			body: {
				action,
				confirmedVersion: confirmed ? (proposal.version ?? undefined) : undefined,
				reason: reason.trim() || undefined,
				targetId: target ?? proposal.payload.targetId,
			},
			path: { id: proposal.id },
		})
			.then(result => result.data)
			.then(() => {
				showToast("Revisão registrada", "positive");
				void invalidateMutationCache(queryClient, start, mutationCacheMeta("network"));
			})
			.catch(error => showToast(error.message, "negative"))
			.finally(() => setPending(false));
	};
	return (
		<article className="grid min-w-0 gap-3 rounded-xl border p-4">
			<h3 className="font-semibold break-words">
				{labels[proposal.kind] ?? proposal.kind} - {proposal.payload.name ?? proposal.name ?? "Rede"}
			</h3>
			<p className="text-muted-foreground text-sm break-words">
				{labels[proposal.status] ?? proposal.status} - Autor: {proposal.authorId} - Versão proposta:{" "}
				{proposal.baseVersion ?? "Nova"} - Versão atual: {proposal.version ?? "Nova"}
			</p>
			{proposal.kind === "UPDATE" && proposal.name && proposal.payload.name && (
				<p className="text-sm break-words">
					Atual: {proposal.name} - Proposto: {proposal.payload.name}
				</p>
			)}
			{proposal.kind === "MERGE" && (
				<p className="text-sm break-words">
					Mesclar {proposal.name ?? "rede"} em {mergeTarget?.name ?? proposal.payload.targetId}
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
						placeholder="Ex: Rede já cadastrada"
						type="text"
						value={reason}
					/>
					{canAssociate && (
						<CustomSelect
							label="Associar a rede aprovada"
							onValueChange={setTarget}
							options={(networks ?? [])
								.filter(item => item.status === "APPROVED" && item.id !== proposal.networkId)
								.map(item => ({ label: item.name, value: item.id }))}
							placeholder="Ex: Ethereum"
							searchable
							value={target}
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
						{canAssociate && (
							<Button
								disabled={
									pending || !(target ?? proposal.payload.targetId) || (stale && !confirmed)
								}
								onClick={() => review("ASSOCIATE")}
								variant="outline"
							>
								<LuLink />
								Associar
							</Button>
						)}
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
