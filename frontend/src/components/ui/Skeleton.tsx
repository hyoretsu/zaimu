import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"animate-[zlShim_1.4s_linear_infinite] rounded-xl bg-[linear-gradient(90deg,color-mix(in_srgb,var(--foreground)_4%,transparent),color-mix(in_srgb,var(--foreground)_10%,transparent),color-mix(in_srgb,var(--foreground)_4%,transparent))] bg-[length:200%_100%]",
				className,
			)}
			data-slot="skeleton"
			{...props}
		/>
	);
}

export { Skeleton };
