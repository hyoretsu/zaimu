import { LuCheck, LuX } from "react-icons/lu";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";

interface AiSuggestionBadgeProps {
	className?: string;
	disabled?: boolean;
	/** Short noun for screen readers, e.g. "tag" or "estabelecimento". */
	label?: string;
	onAccept?: () => void;
	onReject?: () => void;
}

/** "IA" marker for suggested values, with optional accept/reject controls. Holds no domain logic. */
export function AiSuggestionBadge({
	className,
	disabled,
	label = "sugestão",
	onAccept,
	onReject,
}: AiSuggestionBadgeProps) {
	return (
		<span className={cn("inline-flex items-center gap-1", className)}>
			<Tooltip>
				<TooltipTrigger asChild>
					<Badge className="cursor-help" variant="outline">
						IA
					</Badge>
				</TooltipTrigger>
				<TooltipContent>Sugerido por IA. Revise antes de aceitar.</TooltipContent>
			</Tooltip>
			{onAccept ? (
				<Button
					aria-label={`Aceitar ${label} sugerida por IA`}
					className="cursor-pointer disabled:cursor-not-allowed"
					disabled={disabled}
					onClick={onAccept}
					size="icon-xs"
					type="button"
					variant="outline"
				>
					<LuCheck />
				</Button>
			) : null}
			{onReject ? (
				<Button
					aria-label={`Recusar ${label} sugerida por IA`}
					className="cursor-pointer disabled:cursor-not-allowed"
					disabled={disabled}
					onClick={onReject}
					size="icon-xs"
					type="button"
					variant="outline"
				>
					<LuX />
				</Button>
			) : null}
		</span>
	);
}
