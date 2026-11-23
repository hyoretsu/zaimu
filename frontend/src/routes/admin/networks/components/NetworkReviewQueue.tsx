import { useQuery } from "@tanstack/react-query";
import { CollapsibleListingSection } from "@/components/ui/CollapsibleListingSection";
import { Skeleton } from "@/components/ui/Skeleton";
import { getCryptoNetworksReviewCatalog, getCryptoNetworksReviewProposals } from "@/lib/api";
import { useAuthStore } from "@/stores/auth";
import { NetworkProposalRow } from "./NetworkProposalRow";
import type { NetworkProposal } from "./types";

// Reviewed proposals disappear on their own: approved/associated ones and the ones already outdated
// by a newer network version.
function isResolvedNoise(item: NetworkProposal) {
	if (item.status === "PENDING") return false;
	if (item.status === "APPROVED" || item.status === "ASSOCIATED") return true;
	return item.baseVersion !== null && item.version !== null && item.baseVersion < item.version;
}

export function NetworkReviewQueue() {
	const userId = useAuthStore(state => state.user?.id);
	const query = useQuery({
		queryFn: () => getCryptoNetworksReviewProposals({}).then(result => result.data),
		queryKey: ["network-review", userId],
	});
	const hasPending = query.data?.some(item => item.status === "PENDING") ?? false;
	const catalog = useQuery({
		enabled: hasPending,
		queryFn: () => getCryptoNetworksReviewCatalog({}).then(result => result.data),
		queryKey: ["network-review", userId, "catalog"],
	});
	const proposals = query.data?.filter(item => !isResolvedNoise(item));
	const total = proposals?.length ?? 0;
	const pending = proposals?.filter(item => item.status === "PENDING").length ?? 0;
	return (
		<CollapsibleListingSection
			description="Revise propostas de novas redes, renomeações e mesclagens."
			summary={
				query.isPending
					? "Carregando quantidade..."
					: query.isError
						? "Quantidade indisponível"
						: `${total} ${total === 1 ? "proposta" : "propostas"} - ${pending} ${pending === 1 ? "pendente" : "pendentes"}`
			}
			title="Revisão de redes"
		>
			{query.isPending ? (
				<div className="space-y-3">
					<Skeleton className="h-28 w-full" />
					<Skeleton className="h-28 w-full" />
				</div>
			) : query.isError ? (
				<p role="alert">{query.error.message}</p>
			) : proposals?.length ? (
				proposals.map(proposal => (
					<NetworkProposalRow key={proposal.id} networks={catalog.data} proposal={proposal} />
				))
			) : (
				<p>Nenhuma proposta registrada.</p>
			)}
		</CollapsibleListingSection>
	);
}
