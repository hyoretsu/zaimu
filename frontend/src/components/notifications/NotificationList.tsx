import { useNavigate } from "@tanstack/react-router";
import { LuCheck, LuEye } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useMarkNotificationRead, useNotifications } from "@/hooks/use-notifications";
import { toast } from "@/lib/toast";
import { type NotificationPayload, notificationText } from "./notification-text";

/** Notification feed with mark-as-read and a shortcut to the screen that handles the invite. */
export function NotificationList({
	onNavigate,
	onReviewTransfer,
}: {
	onNavigate?: () => void;
	onReviewTransfer?: (id: string) => void;
}) {
	const { query } = useNotifications();
	const markRead = useMarkNotificationRead();
	const navigate = useNavigate();
	if (query.isPending) return <Skeleton className="h-20 w-full" />;
	if (query.isError) return <p role="alert">{query.error.message}</p>;
	if (!query.data?.length)
		return <p className="text-muted-foreground text-sm">Nenhuma notificação registrada.</p>;
	return (
		<div className="grid gap-3">
			{query.data.map(item => {
				const payload = item.payload as NotificationPayload;
				const review =
					item.type === "ACCOUNT_TRANSFER" && payload.status === "PENDING" && payload.transferId
						? () => onReviewTransfer?.(payload.transferId as string)
						: item.type === "DEBT_CONNECTION" && payload.status === "PENDING"
							? () => {
									onNavigate?.();
									void navigate({ to: "/debts" });
								}
							: item.type === "DATA_SHARE" && payload.event === "PENDING"
								? () => {
										onNavigate?.();
										void navigate({ to: "/settings/sharing" });
									}
								: null;
				return (
					<article className="grid gap-2 rounded-xl border p-3" key={item.id}>
						<p className={item.readAt ? "text-sm" : "text-sm font-semibold"}>
							{notificationText(item.type, payload)}
						</p>
						{payload.reason && <p className="text-muted-foreground text-sm">{payload.reason}</p>}
						<p className="text-muted-foreground text-xs">
							{item.createdAt.toString().slice(0, 10)}
							{payload.proposalId ? ` - ${payload.proposalId}` : ""}
						</p>
						{(review || !item.readAt) && (
							<ActionGroup>
								{review && (
									<Button onClick={review} size="sm" variant="outline">
										<LuEye />
										Revisar
									</Button>
								)}
								{!item.readAt && (
									<Button
										disabled={markRead.isPending && markRead.variables === item.id}
										onClick={() =>
											markRead.mutate(item.id, {
												onError: error => toast.error(error.message),
												onSuccess: () => toast.info("Notificação marcada como lida"),
											})
										}
										size="sm"
										variant="outline"
									>
										<LuCheck />
										Marcar como lida
									</Button>
								)}
							</ActionGroup>
						)}
					</article>
				);
			})}
		</div>
	);
}
