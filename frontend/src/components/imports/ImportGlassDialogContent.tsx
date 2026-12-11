import { type ComponentProps, useContext } from "react";
import { GlassDialogContent } from "@/components/ui/GlassDialog";
import { ImportDialogContext } from "./import-dialog-context";

/** Glass variant of `ImportDialogContent`: outside clicks are ignored while a secondary dialog is open. */
export function ImportGlassDialogContent({
	onInteractOutside,
	...props
}: ComponentProps<typeof GlassDialogContent>) {
	const childDialogOpen = useContext(ImportDialogContext);

	return (
		<GlassDialogContent
			{...props}
			onInteractOutside={event => {
				if (childDialogOpen) event.preventDefault();
				onInteractOutside?.(event);
			}}
		/>
	);
}
