import { LuFileClock } from "react-icons/lu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";

/** Icon shown on a statement that has an import awaiting review. */
export function PendingImportIndicator() {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span aria-label="Importação pendente" className="shrink-0 text-amber-700" role="img">
					<LuFileClock aria-hidden="true" className="size-4" />
				</span>
			</TooltipTrigger>
			<TooltipContent>Importação pendente</TooltipContent>
		</Tooltip>
	);
}
