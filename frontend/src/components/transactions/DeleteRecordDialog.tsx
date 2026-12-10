import type { ReactNode } from "react";
import { LuTrash2 } from "react-icons/lu";
import { Dialog, DialogBody, DialogClose } from "@/components/ui/Dialog";
import {
	glassDangerButton,
	GlassDialogContent,
	GlassDialogFooter,
	GlassDialogHeader,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import { showToast } from "@/stores";
import { StatementRowTile } from "./StatementRowTile";

export interface DeleteRecordPreview {
	amount: ReactNode;
	icon: ReactNode;
	title: ReactNode;
	/** Date and time of the record, e.g. "10/12/2026 · 18:42". */
	when?: string;
}

/** Confirms deleting a statement record, previewing the row that will be removed. */
export function DeleteRecordDialog({
	description,
	onConfirm,
	onOpenChange,
	open,
	preview,
	title,
}: {
	description: string;
	onConfirm: () => void | Promise<void>;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	preview: DeleteRecordPreview;
	title: string;
}) {
	const confirm = () => {
		try {
			const result = onConfirm();
			onOpenChange(false);
			if (result)
				void result.catch(() => showToast("Não foi possível excluir o registro.", "negative"));
		} catch {
			showToast("Não foi possível excluir o registro.", "negative");
		}
	};
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<GlassDialogContent>
				<GlassDialogHeader
					description={description}
					icon={<LuTrash2 className="size-[18px]" />}
					title={title}
				/>
				<DialogBody className="m-0 min-h-0 flex-1">
					<div className="[animation:zgRise_.4s_.08s_cubic-bezier(.22,.8,.3,1)_both] px-[22px] pt-[18px] pb-[22px]">
						<div className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-white/8 bg-white/[.035] p-3.5">
							<StatementRowTile>{preview.icon}</StatementRowTile>
							<div className="min-w-0">
								<p className="m-0 truncate text-[15px] font-semibold text-[#f4f4f8]">
									{preview.title}
								</p>
								{preview.when ? (
									<p className="m-0 mt-0.5 text-[12.5px] text-[#8b8b9e] tabular-nums">
										{preview.when}
									</p>
								) : null}
							</div>
							<div className="text-right text-[15px] font-bold whitespace-nowrap tabular-nums">
								{preview.amount}
							</div>
						</div>
					</div>
				</DialogBody>
				<GlassDialogFooter>
					<DialogClose asChild>
						<button className={glassSecondaryButton} type="button">
							Cancelar
						</button>
					</DialogClose>
					<button className={glassDangerButton} onClick={confirm} type="button">
						<LuTrash2 aria-hidden="true" className="size-4" />
						Excluir
					</button>
				</GlassDialogFooter>
			</GlassDialogContent>
		</Dialog>
	);
}
