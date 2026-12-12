import { useQuery } from "@tanstack/react-query";
import { LuPencil, LuRefreshCw } from "react-icons/lu";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import {
	glassDialogBody,
	GlassDialogContent,
	GlassDialogHeader,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { CreateRecurringDialog } from "./CreateRecurringDialog";
import type { RecurringListItemData } from "./types";

export function EditRecurringDialog({
	item,
	onOpenChange,
}: {
	item: RecurringListItemData;
	onOpenChange: (open: boolean) => void;
}) {
	const identity = useCacheIdentity();
	const detail = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.recurrences.get(item.id),
		queryKey: [...queryKeys.recurring.all(identity!), "detail", item.id],
		refetchOnMount: "always",
	});
	// Never initialize the edit draft from a previous opening's cached detail.
	const loading = detail.isPending || (!detail.isFetchedAfterMount && !detail.isError);
	if (loading || detail.isError)
		return (
			<Dialog onOpenChange={onOpenChange} open>
				<GlassDialogContent width={680}>
					<GlassDialogHeader
						icon={<LuPencil className="size-[18px]" />}
						title="Editar recorrência"
					/>
					<DialogBody className="m-0 min-h-0 flex-1">
						<div className={glassDialogBody}>
							{loading ? (
								<div aria-busy="true" className="flex flex-col gap-3.5" role="status">
									<div className="flex items-center gap-3 text-[13.5px] font-semibold text-[#a3a3b4]">
										<CatSpinner size={36} />
										Carregando recorrência…
									</div>
									<Skeleton className="h-11 w-full rounded-[12px]" />
									<Skeleton className="h-[42px] w-full rounded-[13px]" />
									<Skeleton className="h-28 w-full rounded-2xl" />
									<Skeleton className="h-11 w-full rounded-[12px]" />
								</div>
							) : (
								<div className="flex flex-col items-start gap-3">
									<p className="m-0 text-sm text-[#fecdd3]" role="alert">
										Não foi possível carregar recorrência.
									</p>
									<button
										className={glassSecondaryButton}
										onClick={() => detail.refetch()}
										type="button"
									>
										<LuRefreshCw aria-hidden="true" className="size-4" />
										Tentar novamente
									</button>
								</div>
							)}
						</div>
					</DialogBody>
				</GlassDialogContent>
			</Dialog>
		);
	return (
		<CreateRecurringDialog item={{ ...item, recurrence: detail.data }} onOpenChange={onOpenChange} open />
	);
}
