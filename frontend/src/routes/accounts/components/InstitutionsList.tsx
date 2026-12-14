import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";

/** Institutions of the page: a divided glass list on phones, a card grid on desktop. */
export function InstitutionsList({ children, mobile }: { children: ReactNode; mobile: boolean }) {
	if (mobile)
		return (
			<Card
				aria-label="Instituições"
				className="gap-0 divide-y divide-white/6 rounded-[22px] py-0"
				role="region"
				variant="glass"
			>
				{children}
			</Card>
		);
	return (
		<section aria-label="Instituições" className="grid grid-cols-2 items-stretch gap-4 xl:grid-cols-3">
			{children}
		</section>
	);
}
