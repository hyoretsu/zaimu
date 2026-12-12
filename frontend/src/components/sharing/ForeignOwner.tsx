import { LuUsers } from "react-icons/lu";
import { cn } from "@/lib/utils";
import type { DataAccess } from "./OwnerBadge";
import { useOwnerAccent } from "./use-owner-accent";
import { useOwnerName } from "./use-owner-name";

/** Owner chip and colored edge of a glass row shared by someone else; the row must be `relative`. */
export function ForeignOwner({ access, ownerId }: { access: DataAccess; ownerId: string }) {
	const name = useOwnerName(ownerId);
	const accent = useOwnerAccent();
	return (
		<>
			<span
				aria-hidden="true"
				className={cn("absolute inset-y-0 left-0 border-l-4", accent(ownerId).stripe)}
			/>
			<span className="inline-flex min-h-6 max-w-full min-w-0 flex-wrap items-center gap-x-[5px] rounded-[12px] border border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.2_285/.14)] px-[9px] text-[11.5px] font-semibold whitespace-nowrap text-[oklch(0.85_0.1_285)]">
				<LuUsers aria-hidden="true" className="size-[11px] shrink-0" />
				<span className="truncate">{name}</span>
				<span>· {access === "EDIT" ? "pode editar" : "somente leitura"}</span>
			</span>
		</>
	);
}
