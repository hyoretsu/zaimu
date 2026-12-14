import type { ReactNode } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { GlassDialogContent, GlassDialogHeader } from "@/components/ui/GlassDialog";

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
	/** Disables the close button while the dialog must stay open (e.g. saving). */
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
			<GlassDialogContent onOpenAutoFocus={onOpenAutoFocus}>
				<GlassDialogHeader
					actions={actions}
					closeDisabled={closeDisabled}
					description={description}
					title={title}
				/>
				{children}
			</GlassDialogContent>
		</Dialog>
	);
}
