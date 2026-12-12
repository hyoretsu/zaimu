import type { ReactNode } from "react";
import { useOwnerName } from "@/components/sharing/use-owner-name";

/** `● Name value` line under a headline tile, one per person sharing data with the user. */
export function AccountsOwnerTotal({
	children,
	color,
	ownerId,
}: {
	children: ReactNode;
	color: string;
	ownerId: string;
}) {
	const name = useOwnerName(ownerId);
	return (
		<p className="m-0 flex flex-wrap items-center gap-1.5 text-xs text-white/80 sm:text-[13px]">
			<span
				aria-hidden="true"
				className="size-[7px] shrink-0 rounded-full"
				style={{ background: color }}
			/>
			{name}
			<strong className="font-bold text-white tabular-nums">{children}</strong>
		</p>
	);
}
