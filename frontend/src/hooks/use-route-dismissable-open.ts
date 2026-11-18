import { useRouter } from "@tanstack/react-router";
import { useCallback, useContext, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { DialogOpenContext } from "@/components/ui/popup-layer-context";

export function useRouteDismissableOpen({
	open,
	defaultOpen = false,
	onOpenChange,
}: {
	open?: boolean;
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const router = useRouter({ warn: false });
	const [internalOpen, setInternalOpen] = useState(defaultOpen);
	const changeOpen = useCallback(
		(nextOpen: boolean) => {
			setInternalOpen(nextOpen);
			onOpenChange?.(nextOpen);
		},
		[onOpenChange],
	);
	const ownerOpen = useContext(DialogOpenContext);
	// A popup cannot stay open once the dialog that owns it has closed.
	const isOpen = (open ?? internalOpen) && ownerOpen;
	useLayoutEffect(() => {
		if (!router || !isOpen) return;
		return router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
			if (toLocation.pathname === fromLocation?.pathname) return;
			// Remove portals before Activity hides the screen and suspends its effects.
			flushSync(() => changeOpen(false));
		});
	}, [router, isOpen, changeOpen]);

	return { onOpenChange: changeOpen, open: isOpen };
}
