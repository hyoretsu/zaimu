import { useState } from "react";
import { LuBell, LuCheckCheck } from "react-icons/lu";
import { AccountTransferPreview } from "@/components/account-transfers/AccountTransferPreview";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { useMarkAllNotificationsRead, useNotifications } from "@/hooks/use-notifications";
import { toast } from "@/lib/toast";
import { NotificationList } from "./NotificationList";

/** Bell with the unread counter; opens the notification feed. Hidden for guests. */
export function NotificationCenter({ className }: { className?: string }) {
	const { guest, unread } = useNotifications();
	const markAllRead = useMarkAllNotificationsRead();
	const [open, setOpen] = useState(false);
	const [transferId, setTransferId] = useState<string | null>(null);
	const [previousUnread, setPreviousUnread] = useState(unread);
	// Close the feed when the last unread notification is read or removed while it is open.
	if (previousUnread !== unread) {
		setPreviousUnread(unread);
		if (open && previousUnread > 0 && unread === 0) setOpen(false);
	}
	if (guest) return null;
	return (
		<>
			<Button
				aria-label={unread ? `Notificações, ${unread} não lidas` : "Notificações"}
				className={`relative ${className ?? ""}`}
				onClick={() => setOpen(true)}
				size="icon"
				variant="outline"
			>
				<LuBell />
				{unread > 0 && (
					<span className="bg-primary text-primary-foreground absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full px-1 text-[10px] leading-5 font-semibold">
						{unread > 99 ? "99+" : unread}
					</span>
				)}
			</Button>
			{open && !transferId && (
				<Dialog onOpenChange={next => !next && setOpen(false)} open>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>Notificações</DialogTitle>
							<DialogDescription>
								{unread ? `${unread} não lidas` : "Tudo em dia"}
							</DialogDescription>
						</DialogHeader>
						<DialogBody>
							<NotificationList
								onNavigate={() => setOpen(false)}
								onReviewTransfer={setTransferId}
							/>
						</DialogBody>
						<DialogFooter>
							<Button
								disabled={!unread || markAllRead.isPending}
								onClick={() =>
									markAllRead.mutate(undefined, {
										onError: error => toast.error(error.message),
										onSuccess: () => {
											setOpen(false);
											toast.info("Notificações marcadas como lidas");
										},
									})
								}
								variant="outline"
							>
								<LuCheckCheck />
								Ler todas
							</Button>
							<Button onClick={() => setOpen(false)} variant="outline">
								Fechar
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
			{transferId && <AccountTransferPreview id={transferId} onClose={() => setTransferId(null)} />}
		</>
	);
}
