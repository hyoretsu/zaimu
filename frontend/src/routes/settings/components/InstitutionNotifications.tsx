import { useState } from "react";
import { AccountTransferPreview } from "@/components/account-transfers/AccountTransferPreview";
import { NotificationList } from "@/components/notifications/NotificationList";
import { useNotifications } from "@/hooks/use-notifications";

export function InstitutionNotifications() {
	const { guest, query, unread } = useNotifications();
	const [transferId, setTransferId] = useState<string | null>(null);
	if (guest) return null;
	return (
		<section className="card grid gap-3 p-4">
			<h2 className="font-semibold">Notificações {query.data ? `(${unread} não lidas)` : ""}</h2>
			<NotificationList onReviewTransfer={setTransferId} />
			{transferId && <AccountTransferPreview id={transferId} onClose={() => setTransferId(null)} />}
		</section>
	);
}
