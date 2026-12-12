import { Link } from "@tanstack/react-router";
import { LuChevronRight } from "react-icons/lu";
import { AuroraTile } from "@/components/ui/GlassDialog";
import type { MoreMenuGroup } from "./more-menu";

/** Phone menu: each group is a titled glass card with one row per item. */
export function MoreList({ groups }: { groups: MoreMenuGroup[] }) {
	return groups.map(group => (
		<section aria-label={group.label} className="flex flex-col gap-2" key={group.label}>
			<h2 className="m-0 px-1.5 text-xs font-bold tracking-[.08em] text-[#a3a3b4] uppercase">
				{group.label}
			</h2>
			<div className="divide-y divide-white/6 overflow-hidden rounded-[22px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))] shadow-[inset_0_1px_0_rgba(255,255,255,.07)]">
				{group.items.map((item, index) => (
					<Link
						className="flex min-h-[72px] [animation:zgRise_.35s_ease_backwards] items-center gap-3.5 px-3.5 py-3 text-[#f4f4f8] no-underline transition-colors hover:bg-white/3 focus-visible:-outline-offset-2 active:bg-white/5"
						key={item.to}
						style={{ animationDelay: `${(group.firstIndex + index) * 0.05}s` }}
						to={item.to}
					>
						<AuroraTile className="rounded-[14px]!" size={44}>
							<item.icon className="size-[19px]" />
						</AuroraTile>
						<span className="flex min-w-0 flex-1 flex-col gap-0.5">
							<span className="text-[15px] font-bold">{item.label}</span>
							<span className="text-[13px] leading-[1.35] text-pretty text-[#8b8b9e]">
								{item.description}
							</span>
						</span>
						<LuChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-[#75758a]" />
					</Link>
				))}
			</div>
		</section>
	));
}
