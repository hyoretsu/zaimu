import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LuEye, LuX } from "react-icons/lu";
import { PushNotificationControl } from "@/components/notifications/PushNotificationControl";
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
import { Skeleton } from "@/components/ui/Skeleton";
import { useAccountTransfers } from "@/hooks/use-account-transfers";
import { ownershipTransfers } from "@/lib/api/account-transfers";
import { useCacheIdentity } from "@/lib/query-cache";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/stores/auth";
import { transferStatusLabels } from "./transfer-status";

export function AccountTransferList({
	onClose,
	onReview,
}: {
	onClose: () => void;
	onReview: (id: string) => void;
}) {
	const transfers = useAccountTransfers();
	const userId = useAuthStore(state => state.user?.id);
	const identity = useCacheIdentity();
	const queryClient = useQueryClient();
	const cancel = useMutation({
		mutationFn: (id: string) => ownershipTransfers.respond(id, "cancel"),
		onError: error => toast.error(error.message),
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ["identity", identity] });
			toast.success("Convite cancelado.");
		},
	});
	return (
		<Dialog onOpenChange={open => !open && onClose()} open>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Convites de transferência</DialogTitle>
					<DialogDescription>Revise convites enviados e recebidos.</DialogDescription>
				</DialogHeader>
				<DialogBody className="space-y-3">
					<PushNotificationControl />
					{transfers.isPending ? (
						<>
							<Skeleton className="h-20 w-full" />
							<Skeleton className="h-20 w-full" />
						</>
					) : transfers.isError ? (
						<div role="alert">
							<p>{transfers.error.message}</p>
							<Button onClick={() => void transfers.refetch()} variant="outline">
								Tentar novamente
							</Button>
						</div>
					) : !transfers.data?.length ? (
						<p className="text-muted-foreground">Nenhum convite enviado ou recebido.</p>
					) : (
						transfers.data.map(transfer => (
							<article
								className="flex items-center justify-between gap-3 rounded-xl border p-3"
								key={transfer.id}
							>
								<div className="min-w-0 space-y-0.5">
									<p className="font-semibold">
										{transfer.senderId === userId
											? `Enviado para ${transfer.recipientName}`
											: `Recebido de ${transfer.senderName}`}
									</p>
									<p className="text-muted-foreground text-sm break-words">
										{transfer.summary.accounts
											.map(account => account.name || "Conta")
											.join(", ")}
									</p>
									<p className="text-sm">{transferStatusLabels[transfer.status]}</p>
								</div>
								{transfer.senderId === userId && transfer.status === "PENDING" && (
									<Button
										aria-label="Cancelar convite"
										className="cursor-pointer"
										disabled={cancel.isPending}
										onClick={() => cancel.mutate(transfer.id)}
										size="icon"
										variant="outline"
									>
										<LuX />
									</Button>
								)}
								<Button
									aria-label="Revisar"
									className="cursor-pointer"
									onClick={() => onReview(transfer.id)}
									size="icon"
									variant="outline"
								>
									<LuEye />
								</Button>
							</article>
						))
					)}
				</DialogBody>
				<DialogFooter>
					<Button onClick={onClose} variant="outline">
						Fechar
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
