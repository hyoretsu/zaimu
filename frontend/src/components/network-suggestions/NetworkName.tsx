import { useNetworks } from "./useNetworks";

/** Resolves a network id against the cached catalog; renders nothing until the name is known. */
export function NetworkName({ networkId }: { networkId?: string | null }) {
	const networks = useNetworks();
	if (!networkId) return null;
	return <>{networks.data?.find(network => network.id === networkId)?.name ?? null}</>;
}
