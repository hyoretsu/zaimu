import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";
import { budgetGlassCard } from "./budget-styles";

/** Skeleton cards with the geometry of the general plan rows. */
export function BudgetListSkeleton() {
	return (
		<div
			aria-busy="true"
			aria-label="Carregando plano geral"
			className="flex flex-col gap-3"
			role="status"
		>
			{["w-32", "w-44", "w-28"].map(width => (
				<div
					className={cn(
						budgetGlassCard,
						"grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 rounded-[20px] p-3.5 sm:grid-cols-[44px_minmax(0,1fr)_auto_auto] sm:gap-x-3.5 sm:px-[18px] sm:py-4 lg:rounded-[22px]",
					)}
					key={width}
				>
					<Skeleton className="size-10 rounded-[13px] sm:size-11" />
					<div className="flex min-w-0 flex-col gap-2">
						<Skeleton className={cn("h-4 max-w-full", width)} />
						<Skeleton className="h-6 w-24 rounded-full" />
					</div>
					<div className="flex flex-col items-end gap-2">
						<Skeleton className="h-[18px] w-24" />
						<Skeleton className="h-3 w-12" />
					</div>
					<div className="col-span-full flex justify-end gap-1.5 border-t border-dashed border-white/7 pt-2.5 sm:col-span-1 sm:border-0 sm:pt-0">
						<Skeleton className="size-[34px] rounded-[11px]" />
						<Skeleton className="size-[34px] rounded-[11px]" />
					</div>
				</div>
			))}
		</div>
	);
}
