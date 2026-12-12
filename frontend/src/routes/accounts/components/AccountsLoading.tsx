import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { accountsGlassCard } from "./accounts-styles";

/** Cat spinner over skeletons shaped like the institution cards (desktop) or rows (phone). */
export function AccountsLoading({ mobile }: { mobile: boolean }) {
	return (
		<div aria-busy="true" className="flex flex-col items-center gap-3.5 py-6 sm:py-9" role="status">
			<CatSpinner size={mobile ? 52 : 60} />
			<p className="m-0 text-[13.5px] font-semibold text-[#a3a3b4]">Carregando contas…</p>
			{mobile ? (
				<div className={`${accountsGlassCard} flex w-full flex-col overflow-hidden rounded-[22px]`}>
					{[1, 2, 3].map(item => (
						<div
							className="flex items-center gap-3 border-white/6 px-3.5 py-[13px] not-first:border-t"
							key={item}
						>
							<Skeleton className="size-[42px] shrink-0 rounded-[13px]" />
							<div className="flex min-w-0 flex-1 flex-col gap-1.5">
								<Skeleton className="h-4 w-2/5" />
								<Skeleton className="h-4 w-16 rounded-full" />
							</div>
							<Skeleton className="h-4 w-20" />
						</div>
					))}
				</div>
			) : (
				<div className="grid w-full grid-cols-2 gap-3.5 xl:grid-cols-3">
					{[1, 2, 3].map(item => (
						<div
							className={`${accountsGlassCard} flex h-[250px] flex-col gap-4 rounded-[22px] p-5`}
							key={item}
						>
							<div className="flex items-center gap-3">
								<Skeleton className="size-[46px] rounded-[15px]" />
								<div className="flex flex-1 flex-col gap-2">
									<Skeleton className="h-4 w-1/2" />
									<Skeleton className="h-5 w-16 rounded-full" />
								</div>
							</div>
							<Skeleton className="h-7 w-2/5" />
							<Skeleton className="h-16 w-full rounded-2xl" />
							<Skeleton className="mt-auto h-10 w-full rounded-[13px]" />
						</div>
					))}
				</div>
			)}
		</div>
	);
}
