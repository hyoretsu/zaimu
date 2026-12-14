import { useQuery } from "@tanstack/react-query";
import { LuPencil } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import { glassDialogBody, GlassDialogContent, GlassDialogHeader } from "@/components/ui/GlassDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import type { FinancialAccount, Transaction } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { EditTransactionForm } from "./components";

export function EditTransactionDialog(props: {
	account?: FinancialAccount;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	transaction: Transaction | null;
}) {
	const identity = useCacheIdentity();
	const detail = useQuery({
		enabled: identity !== null && props.open && props.transaction !== null,
		queryFn: () => dataService.transactions.getDetail(props.transaction!.id),
		queryKey: [...queryKeys.transactions.all(identity!), "detail", props.transaction?.id],
	});
	if (!props.open || !props.transaction) return null;
	if (!detail.isPending && !detail.isError && detail.data)
		return <EditTransactionForm {...props} transaction={detail.data} />;
	return (
		<Dialog onOpenChange={props.onOpenChange} open>
			<GlassDialogContent>
				<GlassDialogHeader icon={<LuPencil className="size-[18px]" />} title="Editar transação" />
				<DialogBody className="m-0 min-h-0 flex-1">
					<div className={glassDialogBody}>
						{detail.isPending ? (
							<div className="space-y-3.5">
								{Array.from({ length: 5 }, (_, index) => (
									<Skeleton className="h-11 w-full rounded-xl bg-white/6" key={index} />
								))}
							</div>
						) : (
							<div className="text-sm text-[#c4c4d2]" role="alert">
								<p>Falha ao carregar transação.</p>
								<ActionGroup>
									<Button
										className="mt-3"
										onClick={() => void detail.refetch()}
										size="xl"
										type="button"
										variant="outline"
									>
										Tentar novamente
									</Button>
								</ActionGroup>
							</div>
						)}
					</div>
				</DialogBody>
			</GlassDialogContent>
		</Dialog>
	);
}
