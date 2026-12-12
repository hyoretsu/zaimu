import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { accountsIconButton } from "./accounts-styles";

/** Numbered pages with previous/next arrows and the visible range of institutions. */
export function AccountsPagination({
	current,
	first,
	last,
	mobile,
	onChange,
	pages,
	total,
}: {
	current: number;
	first: number;
	last: number;
	mobile: boolean;
	onChange: (page: number) => void;
	pages: number;
	total: number;
}) {
	if (!total) return null;
	const arrow = cn(accountsIconButton, "size-[38px] rounded-xl [&_svg]:size-4");
	return (
		<nav
			aria-label="Paginação"
			className={cn(
				"flex flex-wrap items-center gap-3",
				mobile ? "flex-col justify-center" : "justify-between",
			)}
		>
			<p className={cn("m-0 text-[13px] text-[#8b8b9e]", mobile && "order-last text-xs")}>
				Mostrando {first}–{last} de {total} {total === 1 ? "instituição" : "instituições"}
			</p>
			<div className="flex items-center gap-1.5">
				<button
					aria-label="Página anterior"
					className={arrow}
					disabled={current <= 1}
					onClick={() => onChange(current - 1)}
					type="button"
				>
					<LuChevronLeft aria-hidden="true" />
				</button>
				{Array.from({ length: pages }, (_, index) => index + 1).map(page => (
					<button
						aria-current={page === current ? "page" : undefined}
						className={cn(
							"h-[38px] min-w-[38px] cursor-pointer rounded-xl border px-2.5 text-sm font-bold tabular-nums transition-colors",
							page === current
								? "border-[oklch(0.7_0.18_285/.5)] bg-[oklch(0.55_0.2_285/.22)] text-white"
								: "border-white/8 bg-white/3 text-[#a3a3b4] hover:border-white/18",
						)}
						key={page}
						onClick={() => onChange(page)}
						type="button"
					>
						{page}
					</button>
				))}
				<button
					aria-label="Próxima página"
					className={arrow}
					disabled={current >= pages}
					onClick={() => onChange(current + 1)}
					type="button"
				>
					<LuChevronRight aria-hidden="true" />
				</button>
			</div>
		</nav>
	);
}
