import { useQuery } from "@tanstack/react-query";
import { LuCheck, LuSend, LuX } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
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
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { accountTransferPreviewKey, useRespondAccountTransfer } from "@/hooks/use-account-transfers";
import { ownershipTransfers } from "@/lib/api/account-transfers";
import { useCacheIdentity } from "@/lib/query-cache";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/stores/auth";
import { AccountTransferAccountCard } from "./AccountTransferAccountCard";
import { transferStatusLabels } from "./transfer-status";

export function AccountTransferPreview({ id, onClose }: { id: string; onClose: () => void }) {
	const identity = useCacheIdentity();
	const userId = useAuthStore(state => state.user?.id);
	const query = useQuery({
		queryFn: ({ signal }) => ownershipTransfers.preview(id, signal),
		queryKey: accountTransferPreviewKey(identity, id),
		retry: false,
	});
	const mutation = useRespondAccountTransfer();
	const answer = (action: "accept" | "decline" | "cancel") =>
		mutation
			.mutateAsync({ action, id, version: query.data?.version ?? undefined })
			.then(() => {
				toast.success("Convite atualizado.");
				onClose();
			})
			.catch(() => void query.refetch());
	const pending = query.data?.transfer.status === "PENDING";
	const recipient = query.data?.transfer.recipientId === userId;
	return (
		<Dialog
			onOpenChange={open => {
				if (!open && !mutation.isPending) onClose();
			}}
			open
			url={{ parameter: "transfer", value: id }}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Revisar transferência</DialogTitle>
					<DialogDescription>Confira contas e impacto antes de decidir.</DialogDescription>
				</DialogHeader>
				<DialogBody>
					{query.isPending ? (
						<div className="space-y-3">
							<Skeleton className="h-16 w-full" />
							<Skeleton className="h-32 w-full" />
							<Skeleton className="h-16 w-full" />
						</div>
					) : query.isError ? (
						<div role="alert">
							<p>{query.error.message}</p>
							<Button onClick={() => void query.refetch()} variant="outline">
								Atualizar prévia
							</Button>
						</div>
					) : (
						query.data && (
							<div className="space-y-4">
								<p>Enviado por {query.data.transfer.senderName}</p>
								{!pending && <p>{transferStatusLabels[query.data.transfer.status]}</p>}
								{query.data.accounts.map(account => (
									<AccountTransferAccountCard account={account} key={account.id} />
								))}
								{pending && (
									<p className="text-muted-foreground text-sm">
										{query.data.counts.transactions} transações,{" "}
										{query.data.counts.statements} faturas e {query.data.counts.purchases}{" "}
										compras serão transferidas. Dívidas e empréstimos permanecem com o
										remetente.
									</p>
								)}
							</div>
						)
					)}
					{mutation.isError && (
						<p className="text-destructive mt-3" role="alert">
							{mutation.error.message}
						</p>
					)}
				</DialogBody>
				<DialogFooter>
					{pending &&
						(recipient ? (
							<>
								<Button
									disabled={mutation.isPending || query.isFetching}
									onClick={() => void answer("decline")}
									variant="outline"
								>
									<LuX />
									Recusar
								</Button>
								<ConfirmActionButton
									confirmation="Confirmar transferência definitiva destas contas?"
									confirmChildren={
										<>
											<LuCheck />
											Confirmar transferência
										</>
									}
									disabled={mutation.isPending || query.isFetching}
									onConfirm={() => answer("accept")}
								>
									{mutation.isPending ? <CatSpinner size={20} /> : <LuSend />}
									{mutation.isPending ? "Processando..." : "Aceitar transferência"}
								</ConfirmActionButton>
							</>
						) : (
							<Button
								disabled={mutation.isPending}
								onClick={() => void answer("cancel")}
								variant="outline"
							>
								<LuX />
								Cancelar convite
							</Button>
						))}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
