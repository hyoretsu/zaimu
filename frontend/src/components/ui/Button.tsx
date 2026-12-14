import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger, useInsideTooltipTrigger } from "./Tooltip";

const buttonVariants = cva(
	"group/button focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[12px] border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-[filter,transform,background-color,border-color] duration-150 outline-none select-none focus-visible:ring-[3px] active:not-aria-[haspopup]:scale-[.98] disabled:pointer-events-none disabled:opacity-55 aria-invalid:ring-[3px] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
	{
		defaultVariants: {
			size: "default",
			variant: "default",
		},
		variants: {
			size: {
				"2xl": "h-11 gap-2 px-[18px] has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5",
				default:
					"h-9 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
				icon: "size-9",
				"icon-2xl": "size-11 rounded-[14px]",
				"icon-lg": "size-[38px]",
				"icon-md": "size-[34px] rounded-[11px]",
				"icon-sm": "size-8",
				"icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
				lg: "h-10 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
				md: "h-[34px] gap-1.5 rounded-[11px] px-3 text-[13px] has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
				sm: "h-8 gap-1 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
				xl: "h-[42px] gap-2 px-[18px] has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5",
				xs: "h-6 gap-1 px-2.5 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3",
			},
			variant: {
				accent: "text-foreground border-[oklch(0.7_0.18_285/.4)] bg-[oklch(0.55_0.2_285/.16)] hover:bg-[oklch(0.55_0.2_285/.26)]",
				default:
					"bg-primary text-primary-foreground border-white/22 shadow-[inset_0_1px_0_rgba(255,255,255,.25)] hover:brightness-110",
				destructive:
					"bg-destructive-solid focus-visible:border-destructive/40 focus-visible:ring-destructive/20 border-white/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.2)] hover:brightness-110",
				"destructive-soft":
					"border-[rgba(251,113,133,.35)] bg-[rgba(251,113,133,.1)] text-[#fecdd3] hover:bg-[rgba(251,113,133,.18)]",
				ghost: "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
				link: "text-primary underline-offset-4 hover:underline",
				outline:
					"border-border bg-input/30 text-secondary-foreground hover:bg-input/60 hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
				secondary:
					"bg-secondary text-secondary-foreground aria-expanded:bg-secondary aria-expanded:text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
			},
		},
	},
);

function Button({
	className,
	variant = "default",
	size = "default",
	asChild = false,
	...props
}: ComponentProps<"button"> &
	VariantProps<typeof buttonVariants> & {
		asChild?: boolean;
	}) {
	const Comp = asChild ? Slot.Root : "button";
	const insideTooltipTrigger = useInsideTooltipTrigger();
	const tooltipLabel = size?.startsWith("icon") && !insideTooltipTrigger ? props["aria-label"] : undefined;

	const button = (
		<Comp
			className={cn(buttonVariants({ className, size, variant }))}
			data-size={size}
			data-slot="button"
			data-variant={variant}
			{...props}
		/>
	);

	if (!tooltipLabel) return button;

	return (
		<Tooltip>
			<TooltipTrigger asChild>{button}</TooltipTrigger>
			<TooltipContent>{tooltipLabel}</TooltipContent>
		</Tooltip>
	);
}

export { Button, buttonVariants };
