import type { ReactNode } from "react";
import { AppBadge } from "@/components/ui/AppBadge";
import { cn } from "@/lib/utils";
import { statementChip } from "../statement-styles";

/** One badge: the outlined app badge, or the statement's glass chip. */
export function TransactionChip({ children, glass }: { children: ReactNode; glass: boolean }) {
	return glass ? (
		<span
			className={cn(statementChip, "[&_.text-muted-foreground]:text-[#8b8b9e] [&_svg]:text-[#8b8b9e]")}
		>
			{children}
		</span>
	) : (
		<AppBadge variant="outline">{children}</AppBadge>
	);
}
