import { format, parseISO } from "date-fns";
import { useState } from "react";
import { LuCalendarDays, LuChevronDown, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { makeDate, MONTHS } from "@/components/ui/DateRangePicker/range-calendar";
import { RangeMonthGrid } from "@/components/ui/DateRangePicker/RangeMonthGrid";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { useMediaQuery } from "@/hooks/use-media-query";

const SHORT_MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const navButton =
	"zc-nav flex size-9 cursor-pointer items-center justify-center rounded-[11px] border border-white/8 bg-white/3 text-[#c4c4d2]";
const quickButton =
	"zc-footer-btn h-9 flex-1 cursor-pointer rounded-[11px] border border-white/10 text-[13px] font-semibold text-[#c4c4d2]";

const today = () => {
	const now = new Date();
	return makeDate(now.getFullYear(), now.getMonth(), now.getDate());
};

/** Relative name and full date of a `yyyy-MM-dd` value. */
function describeDate(value: string) {
	const date = parseISO(value);
	const diff = Math.round((today().getTime() - date.getTime()) / 864e5);
	const main =
		diff === 0 ? "Hoje" : diff === 1 ? "Ontem" : diff === -1 ? "Amanhã" : WEEKDAYS[date.getDay()];
	return { main, sub: `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()}` };
}

/** Date tile of the first step; opens the shared calendar and applies the picked day at once. */
export function DateTile({
	id,
	label,
	onValueChange,
	value,
}: {
	id: string;
	label: string;
	onValueChange: (value: string) => void;
	value: string;
}) {
	const mobile = useMediaQuery("(max-width: 640px)");
	const [open, setOpen] = useState(false);
	const selected = value ? parseISO(value) : today();
	const [view, setView] = useState({ month: selected.getMonth(), year: selected.getFullYear() });
	const [slide, setSlide] = useState({ count: 0, direction: "Next" as "Next" | "Prev" });
	const [hover, setHover] = useState<Date | null>(null);
	const described = value ? describeDate(value) : { main: "Escolher", sub: "Sem data" };
	const go = (delta: number) => {
		setView(current => {
			const next = makeDate(current.year, current.month + delta, 1);
			return { month: next.getMonth(), year: next.getFullYear() };
		});
		setSlide(current => ({ count: current.count + 1, direction: delta > 0 ? "Next" : "Prev" }));
	};
	const pick = (date: Date) => {
		onValueChange(format(date, "yyyy-MM-dd"));
		setOpen(false);
	};
	const animation = slide.count
		? `zc${slide.direction}${slide.count % 2 ? "A" : "B"} .32s cubic-bezier(.22,.8,.3,1)`
		: undefined;

	return (
		<Popover
			onOpenChange={next => {
				if (next) {
					setView({ month: selected.getMonth(), year: selected.getFullYear() });
					setSlide({ count: 0, direction: "Next" });
				}
				setHover(null);
				setOpen(next);
			}}
			open={open}
		>
			<PopoverTrigger asChild>
				<button
					aria-label={`${label}: ${described.main}, ${described.sub}`}
					className="flex min-w-0 cursor-pointer flex-col gap-2 rounded-[18px] px-3 pt-3 pb-2.5 text-left transition-[border-color,background] duration-250 hover:border-white/20"
					id={id}
					style={{
						background: open ? "oklch(0.55 0.21 285 / .12)" : "rgba(255,255,255,.03)",
						border: `1px solid ${open ? "oklch(0.7 0.18 285 / .6)" : "rgba(255,255,255,.08)"}`,
					}}
					type="button"
				>
					<span className="flex items-center gap-[7px] text-xs font-semibold text-[#a3a3b4]">
						<LuCalendarDays aria-hidden="true" className="size-3.5" />
						{label} <span className="-ml-1 text-[#ff8a96]">*</span>
					</span>
					<span className="flex min-h-[34px] items-center justify-between gap-1.5">
						<span className="text-xl font-extrabold tracking-[-0.02em] text-white">
							{described.main}
						</span>
						<LuChevronDown
							aria-hidden="true"
							className="size-4 shrink-0 text-[#8b8b9e]"
							style={{
								transform: open ? "rotate(180deg)" : "none",
								transition: "transform .35s cubic-bezier(.34,1.56,.64,1)",
							}}
						/>
					</span>
					<span className="text-[11px] font-semibold text-[#8b8b9e]">{described.sub}</span>
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				aria-label={label}
				className="zc-panel w-auto gap-3 rounded-3xl border border-white/10 p-4 ring-0"
				onOpenAutoFocus={event => event.preventDefault()}
				sideOffset={10}
				style={{
					background: "rgba(16,16,22,.92)",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.08), 0 30px 60px -20px rgba(0,0,0,.85)",
					width: mobile ? "calc(100vw - 2rem)" : 340,
				}}
			>
				<div className="flex items-center justify-between gap-2">
					<button
						aria-label="Mês anterior"
						className={navButton}
						onClick={() => go(-1)}
						type="button"
					>
						<LuChevronLeft aria-hidden="true" className="size-4" strokeWidth={2.2} />
					</button>
					<p
						className="m-0 text-[15px] font-bold tracking-[-0.01em] text-[#f4f4f8]"
						key={`${view.year}-${view.month}`}
						style={{ animation }}
					>
						{MONTHS[view.month]} {view.year}
					</p>
					<button
						aria-label="Próximo mês"
						className={navButton}
						onClick={() => go(1)}
						type="button"
					>
						<LuChevronRight aria-hidden="true" className="size-4" strokeWidth={2.2} />
					</button>
				</div>
				<RangeMonthGrid
					animation={animation}
					hover={hover}
					loading={false}
					mobile={mobile}
					month={view.month}
					onHover={setHover}
					onPick={pick}
					pop={null}
					popCount={0}
					range={{ end: value ? selected : null, start: value ? selected : null }}
					today={today()}
					year={view.year}
				/>
				<div className="flex gap-2">
					<button className={quickButton} onClick={() => pick(today())} type="button">
						Hoje
					</button>
					<button
						className={quickButton}
						onClick={() => {
							const now = today();
							pick(makeDate(now.getFullYear(), now.getMonth(), now.getDate() - 1));
						}}
						type="button"
					>
						Ontem
					</button>
				</div>
			</PopoverContent>
		</Popover>
	);
}
