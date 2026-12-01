import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"animate-[dash-shimmer_1.6s_ease-in-out_infinite] rounded-xl bg-[linear-gradient(100deg,var(--muted)_30%,color-mix(in_srgb,var(--muted)_55%,var(--foreground)_14%)_50%,var(--muted)_70%)] bg-[length:250%_100%]",
				className,
			)}
			data-slot="skeleton"
			{...props}
		/>
	);
}

export { Skeleton };
