import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const chipVariants = cva(
	"inline-flex h-6 min-w-0 items-center gap-[5px] rounded-full border px-[9px] text-[11.5px] font-semibold whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0",
	{
		defaultVariants: { tone: "neutral" },
		variants: {
			tone: {
				accent: "border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.2_285/.14)] text-[oklch(0.85_0.1_285)]",
				danger: "border-[rgba(251,113,133,.4)] bg-[rgba(251,113,133,.12)] text-[#fecdd3]",
				muted: "border-white/8 bg-white/[.035] text-[#c4c4d2]",
				neutral: "border-white/10 bg-white/5 text-[#e4e4ee]",
				positive: "border-[rgba(52,211,153,.4)] bg-[rgba(52,211,153,.1)] text-[#6ee7b7]",
				warning: "border-[rgba(251,191,36,.4)] bg-[rgba(251,191,36,.1)] text-[#fcd34d]",
			},
		},
	},
);

/** Small rounded status pill (counts, types, alerts, sharing). */
function Chip({
	asChild = false,
	className,
	tone,
	...props
}: ComponentProps<"span"> & VariantProps<typeof chipVariants> & { asChild?: boolean }) {
	const Comp = asChild ? Slot.Root : "span";
	return <Comp className={cn(chipVariants({ tone }), className)} data-slot="chip" {...props} />;
}

export { Chip, chipVariants };
