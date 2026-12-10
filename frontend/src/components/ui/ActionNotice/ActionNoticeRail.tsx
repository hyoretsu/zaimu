import type { ReactNode } from "react";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { ActionNoticeLayoutContext } from "./layout-context";

/** Notice cards in a desktop grid or a horizontally scrollable mobile rail. */
export function ActionNoticeRail({ children }: { children: ReactNode }) {
	return (
		<ActionNoticeLayoutContext.Provider value="card">
			<ScrollArea
				className="-mx-4 sm:mx-0 [&:not(:has(section))]:hidden [&>[data-slot=scroll-area-viewport]]:snap-x [&>[data-slot=scroll-area-viewport]]:snap-mandatory"
				horizontalScrollbar
				verticalScrollbar={false}
			>
				<div className="flex w-max min-w-full gap-2.5 px-4 pb-3 sm:grid sm:w-full sm:grid-cols-2 sm:gap-3 sm:px-0 sm:pb-0 lg:grid-cols-3">
					{children}
				</div>
			</ScrollArea>
		</ActionNoticeLayoutContext.Provider>
	);
}
