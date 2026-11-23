import { useQuery } from "@tanstack/react-query";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CollapsibleListingSection } from "@/components/ui/CollapsibleListingSection";
import { FormField } from "@/components/ui/FormField";
import { Skeleton } from "@/components/ui/Skeleton";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { getCryptoNetworksReviewCatalog } from "@/lib/api";
import { viewString } from "@/lib/view-state";
import { useAuthStore } from "@/stores/auth";
import { NetworkCatalogRow } from "./NetworkCatalogRow";

export function NetworkCatalog() {
	const userId = useAuthStore(state => state.user?.id);
	const [search, setSearch] = useUrlViewState("search", "", viewString);
	const [input, setInput] = useDebouncedInput(search, setSearch);
	const query = useQuery({
		queryFn: () => getCryptoNetworksReviewCatalog({}).then(result => result.data),
		queryKey: ["admin-network-catalog", userId],
	});
	const catalog = query.data?.filter(item => item.status === "APPROVED");
	const networks = catalog?.filter(item =>
		item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
	);
	return (
		<CollapsibleListingSection
			description="Redes aprovadas disponíveis para todos. Renomear uma rede preserva o histórico das contas."
			summary={
				query.isPending
					? "Carregando quantidade..."
					: query.isError
						? "Quantidade indisponível"
						: `${catalog?.length ?? 0} ${(catalog?.length ?? 0) === 1 ? "rede" : "redes"}`
			}
			title="Catálogo global"
			toolbar={
				<FormField
					id="network-search"
					label="Buscar rede"
					name="network-search"
					onChange={event => setInput(event.currentTarget.value)}
					placeholder="Ex: Solana"
					type="text"
					value={input}
				/>
			}
		>
			{query.isPending ? (
				<div className="space-y-3">
					{[0, 1, 2].map(id => (
						<Skeleton className="h-20 w-full rounded-xl" key={id} />
					))}
				</div>
			) : query.isError ? (
				<div className="space-y-3">
					<p role="alert">{query.error.message}</p>
					<ActionGroup>
						<Button onClick={() => void query.refetch()} variant="outline">
							Tentar novamente
						</Button>
					</ActionGroup>
				</div>
			) : networks?.length ? (
				networks.map(network => <NetworkCatalogRow key={network.id} network={network} />)
			) : (
				<p className="text-muted-foreground text-sm">
					{search ? "Nenhuma rede encontrada." : "Nenhuma rede cadastrada."}
				</p>
			)}
		</CollapsibleListingSection>
	);
}
