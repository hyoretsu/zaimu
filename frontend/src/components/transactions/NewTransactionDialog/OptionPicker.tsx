import { useEffect, useRef, useState } from "react";
import { LuCheck, LuChevronDown, LuSearch } from "react-icons/lu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { cn } from "@/lib/utils";
import { FieldLabel } from "./FieldLabel";
import { type AvatarSpec, OptionAvatar } from "./OptionAvatar";

export interface PickerOption {
	avatar: AvatarSpec;
	description?: string;
	disabled?: boolean;
	keywords?: string[];
	label: string;
	/** Actions such as "none" or "automatic": listed first and never hidden by the search. */
	special?: boolean;
	value: string;
}

const normalize = (value: string) =>
	value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();

/**
 * Select of user records (accounts, cards, statements, loans) showing each record's logo and details. A required
 * picker with a single enabled option selects it.
 */
export function OptionPicker({
	emptyDescription,
	error,
	id,
	label,
	loading = false,
	loadError = false,
	locked,
	onRetry,
	onValueChange,
	options,
	placeholder,
	required = false,
	searchable = false,
	value,
}: {
	emptyDescription?: string;
	/** Validation message shown after a save attempt. */
	error?: string | null;
	id: string;
	label: string;
	loading?: boolean;
	loadError?: boolean;
	/** Reason the selection cannot change (e.g. opened from this account). */
	locked?: string;
	onRetry?: () => void;
	onValueChange: (value: string) => void;
	options: PickerOption[];
	placeholder: string;
	required?: boolean;
	searchable?: boolean;
	value: string;
}) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const selected = options.find(option => option.value === value);
	const enabled = options.filter(option => !option.disabled);
	const singleValue = enabled.length === 1 ? enabled[0]!.value : undefined;
	const onChange = useRef(onValueChange);
	onChange.current = onValueChange;
	useEffect(() => {
		if (!required || loading || loadError || locked || selected || singleValue === undefined) return;
		onChange.current(singleValue);
	}, [required, loading, loadError, locked, selected, singleValue]);

	const term = normalize(query.trim());
	const visible = [
		...options.filter(option => option.special),
		...options.filter(
			option =>
				!option.special &&
				(!term ||
					normalize(
						[option.label, option.description ?? "", ...(option.keywords ?? [])].join(" "),
					).includes(term)),
		),
	];
	const interactive = !loading && !loadError && !locked;
	const now = loading
		? { avatar: { dashed: true }, description: "Aguarde", label: "Carregando…" }
		: loadError
			? {
					avatar: { color: "#ff6b81", initial: "!" },
					description: "Tentar novamente",
					label: "Não foi possível carregar",
				}
			: selected
				? { ...selected, description: locked ?? selected.description }
				: {
						avatar: { dashed: true, initial: "+" },
						description: emptyDescription ?? (required ? "Toque para escolher" : "Opcional"),
						label: placeholder,
					};
	const trigger = (
		<button
			aria-describedby={error ? `${id}-error` : undefined}
			aria-expanded={interactive ? open : undefined}
			aria-haspopup={interactive ? "listbox" : undefined}
			aria-invalid={Boolean(error)}
			aria-labelledby={`${id}-label`}
			className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl py-[9px] pr-3 pl-[9px] text-left transition-[border-color,background] duration-250 hover:border-white/22 disabled:cursor-default"
			disabled={!interactive && !loadError}
			id={id}
			onClick={loadError ? onRetry : undefined}
			style={{
				background: open
					? "oklch(0.55 0.21 285 / .1)"
					: interactive
						? "rgba(255,255,255,.03)"
						: "rgba(255,255,255,.02)",
				border: `1px solid ${open ? "oklch(0.7 0.18 285 / .6)" : error ? "rgba(255,77,109,.55)" : selected ? "oklch(0.7 0.18 285 / .3)" : "rgba(255,255,255,.08)"}`,
			}}
			type="button"
		>
			<OptionAvatar avatar={now.avatar} size={38} />
			<span className="flex min-w-0 flex-1 flex-col gap-px">
				<span
					className="truncate text-sm"
					style={{ color: selected ? "#f4f4f8" : "#a3a3b4", fontWeight: selected ? 700 : 500 }}
				>
					{now.label}
				</span>
				{now.description ? (
					<span className="truncate text-xs text-[#8b8b9e]">{now.description}</span>
				) : null}
			</span>
			{interactive ? (
				<LuChevronDown
					aria-hidden="true"
					className="size-4 shrink-0 text-[#8b8b9e]"
					style={{
						transform: open ? "rotate(180deg)" : "none",
						transition: "transform .35s cubic-bezier(.34,1.56,.64,1)",
					}}
				/>
			) : null}
		</button>
	);

	return (
		<div className="flex min-w-0 flex-col gap-2">
			<FieldLabel error={error} id={`${id}-label`} required={required}>
				{label}
			</FieldLabel>
			{interactive ? (
				<Popover
					onOpenChange={next => {
						setOpen(next);
						if (!next) setQuery("");
					}}
					open={open}
				>
					<PopoverTrigger asChild>{trigger}</PopoverTrigger>
					<PopoverContent
						align="start"
						className="zc-panel w-(--radix-popover-trigger-width) gap-1 overflow-hidden rounded-2xl border border-white/10 p-1.5 ring-0"
						onOpenAutoFocus={event => {
							if (!searchable) event.preventDefault();
						}}
						style={{ background: "rgba(24,24,32,.98)" }}
					>
						{searchable ? (
							<span className="relative mb-1 block shrink-0">
								<LuSearch
									aria-hidden="true"
									className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[#8b8b9e]"
								/>
								<input
									aria-label={`Buscar ${label.toLowerCase()}`}
									autoComplete="off"
									className="h-9 w-full rounded-[10px] border border-white/8 bg-white/4 pr-2.5 pl-8 text-[13px] text-[#f4f4f8] outline-none placeholder:text-[#6b6b7e] focus:border-[oklch(0.7_0.18_285/.6)]"
									onChange={event => setQuery(event.currentTarget.value)}
									placeholder="Buscar"
									type="text"
									value={query}
								/>
							</span>
						) : null}
						<ScrollArea
							className={cn(
								"min-h-0 shrink",
								searchable
									? "[&>[data-slot=scroll-area-viewport]]:max-h-[min(236px,calc(var(--popup-viewport-height,100dvh)-4rem),calc(var(--radix-popover-content-available-height,100dvh)-4rem))]"
									: "[&>[data-slot=scroll-area-viewport]]:max-h-[min(236px,calc(var(--popup-viewport-height,100dvh)-1rem),calc(var(--radix-popover-content-available-height,100dvh)-1rem))]",
							)}
						>
							<div
								aria-labelledby={`${id}-label`}
								className="flex flex-col gap-0.5 pr-2"
								role="listbox"
							>
								{visible.map((option, index) => {
									const on = option.value === value;
									return (
										<button
											aria-selected={on}
											className="flex w-full cursor-pointer items-center gap-2.5 rounded-[11px] px-2 py-[7px] text-left transition-colors hover:bg-white/6 disabled:cursor-not-allowed disabled:opacity-50"
											disabled={option.disabled}
											key={option.value || `special-${index}`}
											onClick={() => {
												onValueChange(option.value);
												setOpen(false);
												setQuery("");
											}}
											role="option"
											style={{
												animation: `zcFade .3s ${index * 0.04}s both`,
												background: on ? "oklch(0.55 0.21 285 / .16)" : undefined,
											}}
											type="button"
										>
											<OptionAvatar avatar={option.avatar} size={32} />
											<span className="flex min-w-0 flex-1 flex-col gap-px">
												<span className="truncate text-[13px] font-bold text-[#f4f4f8]">
													{option.label}
												</span>
												{option.description ? (
													<span className="truncate text-[11px] text-[#8b8b9e]">
														{option.description}
													</span>
												) : null}
											</span>
											<LuCheck
												aria-hidden="true"
												className="size-4 shrink-0"
												style={{
													color: "oklch(0.78 0.15 285)",
													opacity: on ? 1 : 0,
													transform: on ? "scale(1)" : "scale(.5)",
													transition: "all .25s cubic-bezier(.34,1.56,.64,1)",
												}}
											/>
										</button>
									);
								})}
								{!visible.some(option => !option.special) ? (
									<span className="p-2.5 text-[13px] text-[#75758a]">Nenhum resultado</span>
								) : null}
							</div>
						</ScrollArea>
					</PopoverContent>
				</Popover>
			) : (
				trigger
			)}
			{error ? (
				<span className="sr-only" id={`${id}-error`}>
					{error}
				</span>
			) : null}
		</div>
	);
}
