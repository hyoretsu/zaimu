import { LuEye, LuPencil } from "react-icons/lu";
import { AppBadge } from "@/components/ui/AppBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";
import { ownerAccent, ownerInitials } from "./owner-colors";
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
	if (access === "OWNER") return null;
	const Icon = access === "EDIT" ? LuPencil : LuEye;
	const label = access === "EDIT" ? "pode editar" : "somente leitura";
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<AppBadge className={cn(ownerAccent(ownerId).badge, className)} variant="outline">
					<span aria-hidden className="text-[10px] font-semibold">
						{ownerInitials(name)}
					</span>
					<span className="truncate">{name}</span>
					<Icon aria-hidden className="size-3 shrink-0" />
					<span className="sr-only">{label}</span>
				</AppBadge>
			</TooltipTrigger>
			<TooltipContent>
				Compartilhado por {name} · {label}
			</TooltipContent>
		</Tooltip>
	);
}
