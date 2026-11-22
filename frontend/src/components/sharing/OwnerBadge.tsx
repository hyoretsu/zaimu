import { AppBadge } from "@/components/ui/AppBadge";
import { cn } from "@/lib/utils";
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
		<AppBadge className={cn(accent(ownerId).badge, className)} variant="outline">
			<span className="truncate">{name}</span>
			<span className="sr-only">{label}</span>
		</AppBadge>
	);
}
