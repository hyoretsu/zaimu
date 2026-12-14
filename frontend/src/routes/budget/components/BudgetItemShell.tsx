import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";

/** Glass card around a top-level plan; a nested plan renders straight inside the card of its parent. */
export function BudgetItemShell({ children, nested }: { children: ReactNode; nested: boolean }) {
	if (nested) return children;
	return (
		<Card className="gap-0 rounded-[20px] py-0 lg:rounded-[22px]" variant="glass">
			{children}
		</Card>
	);
}
