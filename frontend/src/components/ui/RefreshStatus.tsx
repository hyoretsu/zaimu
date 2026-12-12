import { LuCircleAlert } from "react-icons/lu";
import { CatSpinner } from "./ZaimuLoader";

/** Inline refresh feedback: a spinner while refetching and a retry link when a refetch failed. */
export function RefreshStatus({
	error,
	onRetry,
	pending,
}: {
	error: boolean;
	onRetry: () => void;
	pending: boolean;
}) {
	if (pending)
		return (
			<div className="flex items-center gap-2 text-[12.5px] text-[#a3a3b4]" role="status">
				<CatSpinner size={22} />
				Atualizando…
			</div>
		);
	if (error)
		return (
			<div className="flex items-center gap-2 text-[12.5px] text-[#fecdd3]" role="alert">
				<LuCircleAlert aria-hidden="true" className="size-3.5" />
				Não foi possível atualizar.
				<button
					className="cursor-pointer border-0 bg-transparent p-0 font-bold text-[oklch(0.8_0.13_285)]"
					onClick={onRetry}
					type="button"
				>
					Tentar novamente
				</button>
			</div>
		);
	return null;
}
