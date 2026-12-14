import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./Button";
import { PopoverContent } from "./Popover";

/** Dark glass dropdown panel for lists of actions; put `MenuItem`s inside. */
function MenuPanel({ className, ...props }: ComponentProps<typeof PopoverContent>) {
	return (
		<PopoverContent
			className={cn(
				"zc-panel flex w-[232px] flex-col gap-0.5 rounded-2xl p-1.5 text-[#e4e4ee]",
				className,
			)}
			data-slot="menu-panel"
			{...props}
		/>
	);
}

/** Row classes of a `MenuItem`, for wrappers such as `ConfirmActionButton` that render their own `Button`. */
function menuItemClassName(danger = false, className?: string) {
	return cn(
		"h-[38px] w-full justify-start gap-2.5 rounded-[10px] border-0 px-2.5 text-left text-[13.5px] text-[#e4e4ee] hover:bg-white/7",
		danger && "bg-[rgba(251,113,133,.08)] text-[#fecdd3] hover:bg-[rgba(251,113,133,.22)]",
		className,
	);
}

/** One action row of a `MenuPanel`; `danger` tints it red. */
function MenuItem({
	className,
	danger = false,
	...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size"> & { danger?: boolean }) {
	return (
		<Button
			className={menuItemClassName(danger, className)}
			data-slot="menu-item"
			variant="ghost"
			{...props}
		/>
	);
}

export { MenuItem, menuItemClassName, MenuPanel };
