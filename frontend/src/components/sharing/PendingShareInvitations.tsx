import { useNavigate } from "@tanstack/react-router";
import { LuSearch, LuUsers } from "react-icons/lu";
import { ActionNotice } from "@/components/ui/ActionNotice";
import { Button } from "@/components/ui/Button";
import { useDataShares } from "@/hooks/use-data-shares";
import { useAuthStore } from "@/stores/auth";

/** Notice for sharing invitations waiting for the user's answer; review happens in the sharing settings. */
export function PendingShareInvitations() {
	const userId = useAuthStore(state => state.user?.id);
	const shares = useDataShares();
	const navigate = useNavigate();
	const pending =
		shares.data?.filter(share => share.recipientId === userId && share.status === "PENDING") ?? [];
	if (!pending.length) return null;
	return (
		<ActionNotice
			action={
				<Button
					className="cursor-pointer"
					onClick={() => void navigate({ to: "/settings/sharing" })}
					variant="outline"
				>
					<LuSearch /> Revisar
				</Button>
			}
			description={`${pending.length} ${pending.length === 1 ? "convite pendente" : "convites pendentes"}`}
			icon={<LuUsers aria-hidden="true" className="text-primary size-5" />}
			title="Convites de compartilhamento"
			tone="primary"
		/>
	);
}
