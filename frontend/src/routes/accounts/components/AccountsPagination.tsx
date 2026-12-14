import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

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
				<Button
					aria-label="Página anterior"
					className="rounded-xl"
					disabled={current <= 1}
					onClick={() => onChange(current - 1)}
					size="icon-lg"
					variant="outline"
				>
					<LuChevronLeft aria-hidden="true" />
				</Button>
				{Array.from({ length: pages }, (_, index) => index + 1).map(page => (
					<Button
						aria-current={page === current ? "page" : undefined}
						className={cn(
							"h-[38px] min-w-[38px] rounded-xl px-2.5 font-bold tabular-nums",
							page === current &&
								"border-[oklch(0.7_0.18_285/.5)] bg-[oklch(0.55_0.2_285/.22)] text-white hover:bg-[oklch(0.55_0.2_285/.3)]",
						)}
						key={page}
						onClick={() => onChange(page)}
						variant="outline"
					>
						{page}
					</Button>
				))}
				<Button
					aria-label="Próxima página"
					className="rounded-xl"
					disabled={current >= pages}
					onClick={() => onChange(current + 1)}
					size="icon-lg"
					variant="outline"
				>
					<LuChevronRight aria-hidden="true" />
				</Button>
			</div>
		</nav>
	);
}
