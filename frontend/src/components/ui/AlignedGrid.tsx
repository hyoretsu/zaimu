import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Grid of repeated cards whose sections line up across siblings. Each {@link AlignedGridItem} shares the grid's row
 * tracks through subgrid, so a section (slot) is as tall as the tallest one in its grid row: when one card has a due
 * date or a sharing tag, every card in that row reserves the same space; when none has, the slot collapses to zero.
 */
export function AlignedGrid({ className, ...props }: ComponentProps<"div">) {
	return <div className={cn("grid gap-x-4 gap-y-4", className)} {...props} />;
}

/**
 * One card of an {@link AlignedGrid}. `slots` is the fixed number of {@link AlignedSlot} children, always rendered
 * in the same order (empty when the card lacks that section). Without `Item` spacing between sections: slots own it.
 */
export function AlignedGridItem({
	className,
	slots,
	style,
	...props
}: ComponentProps<"article"> & { slots: number }) {
	return (
		<article
			className={cn("row-span-(--slots) grid min-w-0 grid-rows-subgrid gap-y-0", className)}
			style={{ ...style, "--slots": slots } as ComponentProps<"article">["style"]}
			{...props}
		/>
	);
}

/**
 * A section of an {@link AlignedGridItem}. Always render it, even when `children` is empty: an empty slot has no
 * padding, so it takes the height of the sibling's content only. `gap` is the space above a filled slot.
 */
export function AlignedSlot({
	children,
	className,
	gap = true,
	...props
}: ComponentProps<"div"> & { gap?: boolean }) {
	const filled = children !== null && children !== undefined && children !== false;
	return (
		<div className={cn("min-w-0", filled && gap && "pt-3", className)} {...props}>
			{children}
		</div>
	);
}
