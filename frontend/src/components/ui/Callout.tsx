import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const calloutVariants = cva(
	"m-0 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[18px] border px-4 py-3.5 text-[13.5px] [&_svg]:size-4 [&_svg]:shrink-0",
	{
		defaultVariants: { tone: "danger" },
		variants: {
			tone: {
				danger: "border-[rgba(251,113,133,.3)] bg-[rgba(251,113,133,.07)] text-[#fecdd3]",
				info: "border-white/10 bg-white/4 text-[#e4e4ee]",
				warning: "border-[rgba(251,191,36,.3)] bg-[rgba(251,191,36,.07)] text-[#fcd34d]",
			},
		},
	},
);

/** Inline message box (errors, warnings, notes) with an optional icon and action. */
function Callout({
	className,
	tone,
	...props
}: ComponentProps<"div"> & VariantProps<typeof calloutVariants>) {
	return <div className={cn(calloutVariants({ tone }), className)} data-slot="callout" {...props} />;
}

export { Callout, calloutVariants };
