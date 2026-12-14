import { LuFileText, LuTrash2 } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { GlassDialogFooter } from "@/components/ui/GlassDialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";

/** Discard confirmation: the statement about to be deleted, Fechar modal and Excluir extrato. */
export function ImportReviewDiscard({
	fileName,
	onClose,
	onConfirm,
	pending,
	remainingLabel,
}: {
	fileName: string;
	onClose: () => void;
	onConfirm: () => void;
	pending: boolean;
	remainingLabel: string;
}) {
	return (
		<>
			<div className="[animation:zgRise_.3s_ease_both] px-[22px] pt-4 pb-5">
				<div className="flex items-center gap-3 rounded-[14px] border border-white/8 bg-white/[.035] px-3.5 py-3">
					<LuFileText aria-hidden="true" className="size-[17px] shrink-0" />
					<span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#f4f4f8]">
						{fileName}
					</span>
					<span className="shrink-0 text-[12.5px] text-[#8b8b9e]">{remainingLabel}</span>
				</div>
			</div>
			<GlassDialogFooter>
				<Button disabled={pending} onClick={onClose} size="xl" type="button" variant="outline">
					Fechar modal
				</Button>
				<Button disabled={pending} onClick={onConfirm} size="xl" type="button" variant="destructive">
					{pending ? <CatSpinner size={20} /> : <LuTrash2 aria-hidden="true" className="size-4" />}
					{pending ? "Excluindo extrato…" : "Excluir extrato"}
				</Button>
			</GlassDialogFooter>
		</>
	);
}
