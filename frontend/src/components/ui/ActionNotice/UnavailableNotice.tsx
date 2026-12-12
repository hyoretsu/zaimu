import { LuRefreshCw } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { ZaimuCat } from "@/components/ui/ZaimuLoader";
import { useRetryAttempt } from "@/hooks/use-retry-attempt";
import { cn } from "@/lib/utils";
import { ActionNotice } from "./ActionNotice";

/** Keeps the place of a notice whose data failed to load: the Zaimu cat, what is missing and a retry. */
export function UnavailableNotice({
	description,
	onRetry,
	pending,
	title,
}: {
	description: string;
	onRetry: () => unknown;
	pending: boolean;
	title: string;
}) {
	const { busy, retry } = useRetryAttempt(onRetry, pending);
	return (
		<ActionNotice
			action={
				<Button disabled={busy} onClick={() => void retry()} variant="outline">
					<LuRefreshCw aria-hidden="true" className={cn(busy && "animate-spin")} />
					{busy ? "Tentando novamente..." : "Tentar novamente"}
				</Button>
			}
			description={description}
			icon={<ZaimuCat asleep={!busy} blink="2.4s" width={25} />}
			title={title}
			tone="brand"
		/>
	);
}
