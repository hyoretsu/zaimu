import { NetworkName } from "@/components/network-suggestions";
import type { Transaction } from "@/lib/api";

/** Networks a crypto transaction moved through, shown beside the amount; a bridge shows origin → destination. */
export function TransactionNetworks({
	transaction,
}: {
	transaction: Pick<Transaction, "destinationNetworkId" | "originNetworkId">;
}) {
	const { destinationNetworkId, originNetworkId } = transaction;
	if (!originNetworkId && !destinationNetworkId) return null;
	return (
		<p className="text-muted-foreground text-right text-xs">
			Rede:{" "}
			{originNetworkId && destinationNetworkId && originNetworkId !== destinationNetworkId ? (
				<>
					<NetworkName networkId={originNetworkId} /> →{" "}
					<NetworkName networkId={destinationNetworkId} />
				</>
			) : (
				<NetworkName networkId={originNetworkId ?? destinationNetworkId} />
			)}
		</p>
	);
}
