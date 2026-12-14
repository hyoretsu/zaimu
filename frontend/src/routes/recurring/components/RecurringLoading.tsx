import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";

/** Cat spinner over skeleton rows shaped like the grouped recurrence list. */
export function RecurringLoading() {
	return (
		<div aria-busy="true" className="flex flex-col gap-3.5" role="status">
			<div className="flex items-center gap-3 text-[13.5px] font-semibold text-[#a3a3b4]">
				<CatSpinner size={40} />
				Carregando recorrências…
			</div>
			{[3, 2].map(rows => (
				<div className="flex flex-col gap-2" key={rows}>
					<Skeleton className="mx-1 h-3.5 w-32" />
					<Card className="gap-0 rounded-[22px] py-0" variant="glass">
						{Array.from({ length: rows }, (_, index) => (
							<div
								className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-white/6 px-3.5 py-4 not-first:border-t lg:grid-cols-[44px_minmax(0,1fr)_auto] lg:gap-4 lg:px-[18px]"
								key={index}
							>
								<Skeleton className="size-10 rounded-[12px] lg:size-11 lg:rounded-[13px]" />
								<div className="flex min-w-0 flex-col gap-2">
									<Skeleton className="h-4 w-2/5" />
									<Skeleton className="h-3.5 w-3/5" />
								</div>
								<div className="flex flex-col items-end gap-2">
									<Skeleton className="h-4 w-20" />
									<Skeleton className="h-5 w-16 rounded-full" />
								</div>
							</div>
						))}
					</Card>
				</div>
			))}
		</div>
	);
}
