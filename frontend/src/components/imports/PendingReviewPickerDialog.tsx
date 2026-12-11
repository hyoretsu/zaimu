import { type ReactNode, useDeferredValue, useMemo, useState } from "react";
import { LuChevronRight, LuSearch } from "react-icons/lu";
import { FlowDialogShell } from "@/components/transactions/NewTransactionDialog/FlowDialogShell";
import { ScrollArea } from "@/components/ui/ScrollArea";

export interface PendingReviewItem {
	/** How much is still waiting for review, shown as the row's badge, e.g. "3 compras". */
	badge: string;
	detail: string;
	id: string;
	title: string;
}

/** Lists of this size or longer get a search field. */
const searchThreshold = 7;

/** Compact, searchable list of pending imports; picking one closes the dialog and opens its review. */
export function PendingReviewPickerDialog({
	description,
	emptySearchText,
	icon,
	items,
	onOpenChange,
	onReview,
	open,
	searchPlaceholder,
	title,
}: {
	description: ReactNode;
	emptySearchText: string;
	icon: ReactNode;
	items: PendingReviewItem[];
	onOpenChange: (open: boolean) => void;
	onReview: (id: string) => void;
	open: boolean;
	searchPlaceholder: string;
	title: ReactNode;
}) {
	const [search, setSearch] = useState("");
	const deferredSearch = useDeferredValue(search);
	const visible = useMemo(() => {
		const term = deferredSearch.trim().toLocaleLowerCase("pt-BR");
		if (!term) return items;
		return items.filter(
			item =>
				item.title.toLocaleLowerCase("pt-BR").includes(term) ||
				item.detail.toLocaleLowerCase("pt-BR").includes(term),
		);
	}, [deferredSearch, items]);
	const changeOpen = (next: boolean) => {
		if (!next) setSearch("");
		onOpenChange(next);
	};
	return (
		<FlowDialogShell
			description={description}
			onOpenAutoFocus={event => {
				// Focusing the search on touch screens would cover the list with the keyboard.
				if (window.matchMedia("(pointer: coarse)").matches) event.preventDefault();
			}}
			onOpenChange={changeOpen}
			open={open}
			title={title}
		>
			{items.length >= searchThreshold ? (
				<div className="relative mx-[22px] mt-4">
					<LuSearch
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#6b6b7e]"
					/>
					<input
						aria-label={searchPlaceholder}
						className="h-10 w-full rounded-xl border border-white/8 bg-white/4 pr-3 pl-9 text-[13px] text-[#f4f4f8] outline-none placeholder:text-[#6b6b7e] focus:border-[oklch(0.7_0.18_285/.6)] [&::-webkit-search-cancel-button]:appearance-none"
						onChange={event => setSearch(event.target.value)}
						placeholder={searchPlaceholder}
						type="search"
						value={search}
					/>
				</div>
			) : null}
			<ScrollArea className="mt-3 min-h-0 [&>[data-slot=scroll-area-viewport]]:max-h-[min(420px,calc(100dvh-240px))] [&>[data-slot=scroll-area-viewport]]:overscroll-contain [&>[data-slot=scroll-area-viewport]]:px-3 [&>[data-slot=scroll-area-viewport]]:pb-3 [&>[data-slot=scroll-area-viewport]>div]:!block">
				{visible.length ? (
					<ul className="flex flex-col gap-0.5">
						{visible.map(item => (
							<li key={item.id}>
								<button
									className="group flex w-full cursor-pointer items-center gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors hover:bg-white/6 focus-visible:bg-white/6 focus-visible:outline-none"
									onClick={() => {
										changeOpen(false);
										onReview(item.id);
									}}
									type="button"
								>
									<span className="flex size-[34px] shrink-0 items-center justify-center rounded-[11px] bg-amber-500/14 text-amber-400 ring-1 ring-amber-500/25 ring-inset [&_svg]:size-4">
										{icon}
									</span>
									<span className="min-w-0 flex-1">
										<span className="block truncate text-sm font-semibold text-[#f4f4f8]">
											{item.title}
										</span>
										<span className="block truncate text-xs text-[#8b8b9e]">
											{item.detail}
										</span>
									</span>
									<span className="shrink-0 rounded-full bg-amber-500/14 px-2 py-0.5 text-xs font-bold whitespace-nowrap text-amber-300 tabular-nums">
										{item.badge}
									</span>
									<LuChevronRight
										aria-hidden="true"
										className="size-4 shrink-0 text-[#6b6b7e] transition-transform group-hover:translate-x-0.5"
									/>
								</button>
							</li>
						))}
					</ul>
				) : (
					<p className="px-2.5 py-6 text-center text-[13px] text-[#75758a]">{emptySearchText}</p>
				)}
			</ScrollArea>
		</FlowDialogShell>
	);
}
