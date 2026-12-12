/** Segmented control that changes the kind of the open flow without going back to the picker. */
export function KindSwitch<T extends string>({
	label,
	onValueChange,
	options,
	value,
}: {
	label: string;
	onValueChange: (value: T) => void;
	options: { id: T; label: string }[];
	value: T;
}) {
	return (
		<div className="shrink-0 px-[22px] pt-4">
			<div
				aria-label={label}
				className="grid gap-1 rounded-[14px] border border-white/8 bg-white/3 p-1"
				role="tablist"
				style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
			>
				{options.map(option => {
					const active = option.id === value;
					return (
						<button
							aria-selected={active}
							className={`min-w-0 cursor-pointer truncate rounded-[10px] px-2 py-2 text-[13px] font-bold transition-colors ${active ? "bg-[oklch(0.55_0.21_285/.28)] text-[#f4f4f8]" : "text-[#a3a3b4] hover:bg-white/5"}`}
							key={option.id}
							onClick={() => onValueChange(option.id)}
							role="tab"
							type="button"
						>
							{option.label}
						</button>
					);
				})}
			</div>
		</div>
	);
}
