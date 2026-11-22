import { AppBadge } from "@/components/ui/AppBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";
import { ownerInitials } from "./owner-colors";
import { useOwnerAccent } from "./use-owner-accent";
import { useOwnerName } from "./use-owner-name";

export type DataAccess = "EDIT" | "OWNER" | "VIEW";

interface OwnerBadgeProps {
	access: DataAccess;
	className?: string;
	ownerId: string;
}

/** Marks a record that belongs to another Zaimu user; renders nothing for the viewer's own data. */
export function OwnerBadge({ access, className, ownerId }: OwnerBadgeProps) {
	const name = useOwnerName(ownerId);
	const accent = useOwnerAccent();
	if (access === "OWNER") return null;
	const label = access === "EDIT" ? "pode editar" : "somente leitura";
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<AppBadge className={cn(accent(ownerId).badge, className)} variant="outline">
					<span aria-hidden className="text-[10px] font-semibold">
						{ownerInitials(name)}
					</span>
					<span className="truncate">{name}</span>
					<span className="sr-only">{label}</span>
				</AppBadge>
			</TooltipTrigger>
			<TooltipContent>
				Compartilhado por {name} · {label}
			</TooltipContent>
		</Tooltip>
	);
}
