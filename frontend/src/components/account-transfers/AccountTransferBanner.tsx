import { Link } from "@tanstack/react-router";
import { LuArrowRightLeft, LuSearch } from "react-icons/lu";
import { ActionNotice } from "@/components/ui/ActionNotice";
import { Button } from "@/components/ui/Button";
import { useAccountTransfers } from "@/hooks/use-account-transfers";
import { useAuthStore } from "@/stores/auth";

export function AccountTransferBanner() {
	const userId = useAuthStore(state => state.user?.id);
	const transfers = useAccountTransfers();
	const pending =
		transfers.data?.filter(row => row.recipientId === userId && row.status === "PENDING") ?? [];
	if (!pending.length) return null;
	return (
		<div className="p-3">
			<ActionNotice
				action={
					<Button asChild className="cursor-pointer" variant="outline">
						<Link to="/account-transfers">
							<LuSearch /> Revisar
						</Link>
					</Button>
				}
				description={`${pending.length} ${pending.length === 1 ? "convite pendente" : "convites pendentes"}`}
				icon={<LuArrowRightLeft aria-hidden="true" className="text-primary size-5" />}
				title="Convites de transferência"
				tone="primary"
			/>
		</div>
	);
}
