import type { ComponentProps } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

interface MoneyValueProps extends ComponentProps<"p"> {
	/** Replaces the amount with a skeleton while the value is still being fetched. */
	loading?: boolean;
}

export function MoneyValue({ className, loading = false, children, ...props }: MoneyValueProps) {
	if (loading)
		return <Skeleton aria-hidden="true" className={cn("h-7 w-36 max-w-full sm:h-8", className)} />;
	return (
		<p
			className={cn(
				"z-money min-w-0 text-xl font-bold tracking-tight whitespace-nowrap tabular-nums sm:text-2xl",
				className,
			)}
			{...props}
		>
			{children}
		</p>
	);
}
