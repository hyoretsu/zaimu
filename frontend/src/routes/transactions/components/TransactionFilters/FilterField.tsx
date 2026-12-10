import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function FilterField({
	children,
	className,
	label,
}: {
	children: ReactNode;
	className?: string;
	label: string;
}) {
	return (
		<div className={cn("grid min-w-0 gap-[7px]", className)}>
			<p className="m-0 text-[11px] leading-none font-bold tracking-[.08em] text-[#8b8b9e] uppercase">
				{label}
			</p>
			{children}
		</div>
	);
}
