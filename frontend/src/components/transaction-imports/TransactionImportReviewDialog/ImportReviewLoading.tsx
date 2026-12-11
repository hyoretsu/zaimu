import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";

/** "Lendo o extrato" card over three skeleton rows shaped like the review items. */
export function ImportReviewLoading() {
	return (
		<div
			aria-label="Carregando extrato"
			className="flex flex-col gap-3 px-[22px] pt-[18px] pb-[22px]"
			role="status"
		>
			<div className="flex items-center gap-3 rounded-2xl border border-white/7 bg-white/[.03] p-3.5">
				<CatSpinner size={52} />
				<div className="flex flex-col gap-[3px]">
					<p className="m-0 text-sm font-bold text-[#f4f4f8]">Lendo o extrato</p>
					<p className="m-0 text-[12.5px] text-[#8b8b9e]">Carregando transações do extrato…</p>
				</div>
			</div>
			{[0, 1, 2].map(key => (
				<div
					className="grid grid-cols-[40px_minmax(0,1fr)_80px] items-center gap-3 rounded-[18px] border border-white/6 bg-white/2 p-4"
					key={key}
				>
					<Skeleton className="size-10 rounded-[12px]" />
					<span className="flex flex-col gap-2">
						<Skeleton className="h-3 w-[62%] rounded-md" />
						<Skeleton className="h-2.5 w-[38%] rounded-md" />
					</span>
					<Skeleton className="h-3 w-full rounded-md" />
				</div>
			))}
		</div>
	);
}
