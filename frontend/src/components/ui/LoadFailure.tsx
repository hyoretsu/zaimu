import { LuRefreshCw } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { glassPrimaryButton } from "./GlassDialog";
import { SleepingCat } from "./ZaimuLoader";

/** Glass card shown in place of content that failed to load: the sleeping cat, what failed and a retry. */
export function LoadFailure({
	description,
	onRetry,
	title,
}: {
	description: string;
	onRetry?: () => unknown;
	title: string;
}) {
	return (
		<div className="flex flex-col items-center gap-6 overflow-hidden rounded-[22px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))] px-5 py-10 text-center text-[#f4f4f8] shadow-[inset_0_1px_0_rgba(255,255,255,.07),0_20px_44px_-30px_rgba(0,0,0,.95)] sm:py-12">
			<SleepingCat />
			<div className="relative flex flex-col items-center gap-1.5">
				<h2 className="m-0 text-lg leading-tight font-bold tracking-[-0.02em] text-balance sm:text-xl">
					{title}
				</h2>
				<p className="m-0 max-w-sm text-sm text-pretty text-[#a3a3b4]" role="alert">
					{description}
				</p>
				{onRetry ? (
					<button
						className={cn(glassPrimaryButton, "mt-4 min-w-[210px] justify-center")}
						onClick={() => void onRetry()}
						type="button"
					>
						<LuRefreshCw aria-hidden="true" className="size-4" />
						Tentar novamente
					</button>
				) : null}
			</div>
		</div>
	);
}
