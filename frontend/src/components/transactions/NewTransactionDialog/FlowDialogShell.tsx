import type { ReactNode } from "react";
import { LuX } from "react-icons/lu";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";

export const flowHeaderButton =
	"flex h-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/4 text-[13px] font-semibold text-[#c4c4d2] transition-colors hover:bg-white/10";

/** Dark rounded dialog of the registration flows: title, description, header actions and the close button. */
export function FlowDialogShell({
	actions,
	children,
	closeDisabled = false,
	description,
	onOpenAutoFocus,
	onOpenChange,
	open,
	title,
}: {
	/** Buttons shown before the close button. */
	actions?: ReactNode;
	children: ReactNode;
	/** Hides the close button while the dialog must stay open (e.g. saving). */
	closeDisabled?: boolean;
	description: ReactNode;
	/** Runs when the dialog would focus its first field; call `preventDefault` to keep focus off it. */
	onOpenAutoFocus?: (event: Event) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	title: ReactNode;
}) {
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent
				className="dark gap-0 rounded-[28px] border border-white/9 p-0 text-[#f4f4f8] ring-0 sm:max-w-[500px]"
				onOpenAutoFocus={onOpenAutoFocus}
				showCloseButton={false}
				style={{
					background: "rgba(20,20,26,.96)",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.06),0 40px 80px -30px rgba(0,0,0,.9)",
				}}
			>
				<DialogHeader className="px-[22px] pt-[22px]">
					<div className="flex min-w-0 items-start gap-3.5">
						<div className="flex min-w-0 flex-1 flex-col gap-[3px]">
							<DialogTitle className="text-[19px] leading-tight font-extrabold tracking-[-0.02em]">
								{title}
							</DialogTitle>
							<DialogDescription className="text-[13px] text-[#8b8b9e]">
								{description}
							</DialogDescription>
						</div>
						{actions}
						{closeDisabled ? null : (
							<DialogClose asChild>
								<button
									aria-label="Fechar"
									className={`${flowHeaderButton} w-[38px]`}
									type="button"
								>
									<LuX aria-hidden="true" className="size-4" />
								</button>
							</DialogClose>
						)}
					</div>
				</DialogHeader>
				{children}
			</DialogContent>
		</Dialog>
	);
}
