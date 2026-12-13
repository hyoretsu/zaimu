import { LuChevronRight } from "react-icons/lu";
import { AuroraTile } from "@/components/ui/GlassDialog";
import type { MoreMenuGroup } from "./more-menu";
import { MoreMenuLink } from "./MoreMenuLink";

/** Desktop menu: each group is a titled grid of glass cards. */
export function MoreCards({ groups }: { groups: MoreMenuGroup[] }) {
	return groups.map(group => (
		<section aria-label={group.label} className="flex flex-col gap-3" key={group.label}>
			<div className="flex items-center gap-2.5 px-1">
				<h2 className="m-0 text-[12.5px] font-bold tracking-[.08em] text-[#a3a3b4] uppercase">
					{group.label}
				</h2>
				<span aria-hidden="true" className="h-px flex-1 bg-white/6" />
			</div>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3">
				{group.items.map((item, index) => (
					<MoreMenuLink
						className="flex [animation:zgRise_.35s_ease_backwards] items-center gap-4 rounded-[22px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))] p-[18px] text-[#f4f4f8] no-underline shadow-[inset_0_1px_0_rgba(255,255,255,.07)] transition-[translate,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-white/16 hover:bg-white/3"
						item={item}
						key={item.label}
						style={{ animationDelay: `${(group.firstIndex + index) * 0.05}s` }}
					>
						<AuroraTile className="rounded-[15px]!" size={48}>
							<item.icon className="size-[21px]" />
						</AuroraTile>
						<span className="flex min-w-0 flex-1 flex-col gap-[3px]">
							<span className="text-base font-bold">{item.label}</span>
							<span className="text-[13.5px] leading-[1.4] text-pretty text-[#8b8b9e]">
								{item.description}
							</span>
						</span>
						<span
							aria-hidden="true"
							className="flex size-8 shrink-0 items-center justify-center rounded-[10px] border border-white/8 bg-white/3 text-[#c4c4d2]"
						>
							<LuChevronRight className="size-4" />
						</span>
					</MoreMenuLink>
				))}
			</div>
		</section>
	));
}
