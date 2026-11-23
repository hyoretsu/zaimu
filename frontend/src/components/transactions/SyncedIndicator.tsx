import { LuCloudDownload } from "react-icons/lu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";

/** Icon shown to the right of a synced entry's description. */
export function SyncedIndicator() {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span aria-label="Sincronizada" className="shrink-0 text-emerald-600" role="img">
					<LuCloudDownload aria-hidden="true" className="size-4" />
				</span>
			</TooltipTrigger>
			<TooltipContent>Sincronizada</TooltipContent>
		</Tooltip>
	);
}
