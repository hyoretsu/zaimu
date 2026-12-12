import { LuChevronRight, LuRepeat2, LuTrash2 } from "react-icons/lu";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import {
	AuroraTile,
	glassDialogBody,
	GlassDialogContent,
	GlassDialogHeader,
} from "@/components/ui/GlassDialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { cn } from "@/lib/utils";
import { RecurringItemPreview } from "./RecurringItemPreview";
import type { RecurringListItemData } from "./types";

const optionButton =
	"flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55";

export function DeleteRecurringDialog({
	deleting,
	initialDeleteTransactions,
	item,
	onDelete,
	onOpenChange,
}: {
	deleting: boolean;
	initialDeleteTransactions?: boolean;
	item: RecurringListItemData;
	onDelete: (deleteTransactions: boolean) => void;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog onOpenChange={onOpenChange} open>
			<GlassDialogContent width={480}>
				<GlassDialogHeader
					closeDisabled={deleting}
					description={
						<>
							Esta recorrência pode já ter gerado transações. Deseja excluí-las também?
							{initialDeleteTransactions !== undefined && (
								<span className="mt-2 block">
									Escolha anterior:{" "}
									{initialDeleteTransactions
										? "excluir recorrência e transações"
										: "excluir somente recorrência"}
									.
								</span>
							)}
						</>
					}
					icon={<LuTrash2 className="size-[18px]" />}
					title={`Excluir ${item.title}?`}
				/>
				<DialogBody className="m-0 min-h-0 flex-1">
					<div className={cn(glassDialogBody, "gap-2.5")}>
						<RecurringItemPreview item={item} />
						<button
							className={cn(
								optionButton,
								"mt-1 border-white/10 bg-white/[.035] text-[#f4f4f8] hover:border-white/20 hover:bg-white/10",
							)}
							disabled={deleting}
							onClick={() => onDelete(false)}
							type="button"
						>
							<AuroraTile size={36}>
								<LuRepeat2 className="size-4" />
							</AuroraTile>
							<span className="min-w-0 flex-1">
								<span className="block text-[14.5px] font-bold">
									Excluir somente recorrência
								</span>
								<span className="block text-[12.5px] text-[#8b8b9e]">
									As transações já lançadas continuam no histórico.
								</span>
							</span>
							<LuChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#8b8b9e]" />
						</button>
						<button
							className={cn(
								optionButton,
								"border-[rgba(251,113,133,.4)] bg-[rgba(251,113,133,.1)] text-[#fecdd3] hover:bg-[rgba(251,113,133,.18)]",
							)}
							disabled={deleting}
							onClick={() => onDelete(true)}
							type="button"
						>
							<span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] border border-[rgba(251,113,133,.4)] bg-[rgba(251,113,133,.15)] text-[#f4f4f8]">
								{deleting ? (
									<CatSpinner size={26} />
								) : (
									<LuTrash2 aria-hidden="true" className="size-4" />
								)}
							</span>
							<span className="min-w-0 flex-1">
								<span className="block text-[14.5px] font-bold">
									{deleting ? "Excluindo…" : "Excluir recorrência e transações"}
								</span>
								<span className="block text-[12.5px] text-[#fda4af]/80">
									Remove também as transações geradas por ela.
								</span>
							</span>
							<LuChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#fda4af]" />
						</button>
					</div>
				</DialogBody>
			</GlassDialogContent>
		</Dialog>
	);
}
