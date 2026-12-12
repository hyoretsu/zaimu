import { useState } from "react";
import { LuRefreshCw } from "react-icons/lu";
import { glassPrimaryButton } from "@/components/ui/GlassDialog";
import { SleepingCat } from "@/components/ui/ZaimuLoader";
import { cn } from "@/lib/utils";

/** Keeps the attempt visible when the request fails at once, e.g. with the server down. */
const MINIMUM_ATTEMPT_MS = 900;

export function SessionUnavailable({ onRetry, pending }: { onRetry: () => Promise<void>; pending: boolean }) {
	const [retrying, setRetrying] = useState(false);
	const busy = pending || retrying;
	const retry = async () => {
		setRetrying(true);
		try {
			await Promise.all([
				onRetry(),
				new Promise(resolve => window.setTimeout(resolve, MINIMUM_ATTEMPT_MS)),
			]);
		} finally {
			setRetrying(false);
		}
	};
	return (
		<main className="flex min-h-dvh w-full flex-col items-center justify-center gap-9 overflow-hidden bg-[#08080b] p-6 text-center font-sans text-[#f4f4f8]">
			<SleepingCat awake={busy} />
			<div className="relative flex max-w-[440px] [animation:zgRise_.4s_cubic-bezier(.22,.8,.3,1)_both] flex-col items-center gap-2.5">
				<h1 className="m-0 text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-balance sm:text-[32px]">
					Não foi possível validar sua sessão
				</h1>
				<p className="m-0 text-sm text-pretty text-[#a3a3b4] sm:text-[15px]" role="alert">
					Servidor indisponível. Aguarde um instante e tente novamente.
				</p>
				<button
					className={cn(glassPrimaryButton, "mt-4 min-w-[210px] justify-center")}
					disabled={busy}
					onClick={() => void retry()}
					type="button"
				>
					<LuRefreshCw aria-hidden="true" className={cn("size-4", busy && "animate-spin")} />
					{busy ? "Tentando novamente..." : "Tentar novamente"}
				</button>
			</div>
		</main>
	);
}
