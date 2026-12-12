import type { ReactNode } from "react";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { cn } from "@/lib/utils";
import { accountsGlassCard } from "./accounts-styles";

/** Centered glass message for the error, empty and no-match states of the accounts listing. */
export function AccountsStateCard({
	action,
	compact = false,
	description,
	icon,
	title,
}: {
	action?: ReactNode;
	compact?: boolean;
	description: string;
	icon: ReactNode;
	title: string;
}) {
	return (
		<div
			className={cn(
				accountsGlassCard,
				"flex flex-col items-center gap-2 rounded-[24px] px-4 text-center",
				compact ? "gap-1.5 py-10" : "py-12",
			)}
		>
			<AuroraTile className="[&_svg]:size-[22px]" size={compact ? 48 : 52}>
				{icon}
			</AuroraTile>
			<h2 className={cn("m-0 mt-2 font-bold", compact ? "text-[15px]" : "text-base")}>{title}</h2>
			<p className={cn("m-0 max-w-sm text-[#8b8b9e]", compact ? "text-[13px]" : "text-[13.5px]")}>
				{description}
			</p>
			{action ? <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div> : null}
		</div>
	);
}
