import type { ReactNode } from "react";
import { AppBadge } from "@/components/ui/AppBadge";
import { cn } from "@/lib/utils";
import { statementChip } from "../statement-styles";

/** One badge: the outlined app badge, or the statement's glass chip. */
export function TransactionChip({
	children,
	className,
	glass,
}: {
	children: ReactNode;
	className?: string;
	glass: boolean;
}) {
	return glass ? (
		<span
			className={cn(
				statementChip,
				"[&_.text-muted-foreground]:text-[#8b8b9e] [&_svg]:text-[#8b8b9e]",
				className,
			)}
		>
			{children}
		</span>
	) : (
		<AppBadge className={className} variant="outline">
			{children}
		</AppBadge>
	);
}
