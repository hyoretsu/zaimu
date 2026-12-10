import { Search01Icon, Tick02Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useId, useRef, useState } from "react";
import { LuCheck, LuChevronDown, LuSearch } from "react-icons/lu";
import { inputControlClassName } from "@/components/ui/input-styles";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { cn } from "@/lib/utils";
import { Button } from "./Button";
import type { Option } from "./CustomSelect";
import { Input } from "./Input";
import { Popover, PopoverContent, PopoverTrigger } from "./Popover";
import { ScrollArea } from "./ScrollArea";
import { Skeleton } from "./Skeleton";

export function CustomSelectPopover({
	className,
	disabled,
	isLoading = false,
	initialScrollValue,
	error,
	onRetry,
	onOpenChange,
	hideLabel = false,
	icon,
	label,
	onValueChange,
	options,
	placeholder,
	required,
	searchable,
	value,
	values,
	variant = "default",
}: {
	className?: string;
	disabled?: boolean;
	isLoading?: boolean;
	initialScrollValue?: string;
	error?: string;
	onRetry?: () => void;
	onOpenChange?: (open: boolean) => void;
	hideLabel?: boolean;
	/** Leading icon of the glass trigger. */
	icon?: ReactNode;
	label: string;
	onValueChange: (value: string) => void;
	options: Option[];
	placeholder: string;
	required?: boolean;
	searchable: boolean;
	value?: string;
	values?: string[];
	variant?: "default" | "glass";
}) {
	const glass = variant === "glass";
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useDebouncedInput("", () => undefined);
	const searchRef = useRef<HTMLInputElement>(null);
	const typeahead = useRef({ text: "", time: 0 });
	const selectedRef = useRef<HTMLButtonElement>(null);
	const initialScrollRef = useRef<HTMLButtonElement>(null);
	const listId = useId();
	const normalizedSearch = search.trim().toLocaleLowerCase("pt-BR");
	const filteredOptions = options.filter(
		option =>
			option.special ||
			[option.label, ...(option.keywords ?? [])].some(text =>
				text.toLocaleLowerCase("pt-BR").includes(normalizedSearch),
			),
	);
	const selectedOption = options.find(option =>
		values ? values.includes(option.value) : option.value === value,
	);
	const selectedLabel = values
		? options
				.filter(option => values.includes(option.value))
				.map(option => option.label)
				.join(", ")
		: selectedOption?.label;
	const changeOpen = (nextOpen: boolean) => {
		setOpen(nextOpen);
		onOpenChange?.(nextOpen);
		if (!nextOpen) setSearch("");
		typeahead.current = { text: "", time: 0 };
	};

	return (
		<div className={cn("grid", glass ? "gap-[7px]" : "gap-2", className)}>
			<p
				className={cn(
					"text-sm leading-none font-medium",
					glass && "text-[11px] leading-none font-bold tracking-[.08em] text-[#8b8b9e] uppercase",
					hideLabel && "sr-only",
				)}
			>
				{label} {required && <span className="text-destructive">*</span>}
			</p>
			<Popover onOpenChange={changeOpen} open={open}>
				<PopoverTrigger asChild>
					<Button
						aria-controls={open ? listId : undefined}
						aria-expanded={open}
						aria-haspopup="listbox"
						aria-label={label}
						aria-required={required}
						className={
							glass
								? cn(
										"h-10 w-full min-w-0 cursor-pointer justify-between gap-2 rounded-xl border px-3 text-[13px] font-semibold text-[#e4e4ee] transition-[border-color,background] duration-250 disabled:cursor-not-allowed disabled:opacity-50",
										open
											? "border-[oklch(0.7_0.18_285/.5)] bg-[oklch(0.6_0.2_285/.12)] hover:bg-[oklch(0.6_0.2_285/.12)]"
											: "border-white/8 bg-white/[.035] hover:border-white/24 hover:bg-white/6",
									)
								: `${inputControlClassName} cursor-pointer justify-between gap-1.5 disabled:cursor-not-allowed`
						}
						disabled={disabled}
						onKeyDown={event => {
							if (event.key === "ArrowDown" || event.key === "ArrowUp") {
								event.preventDefault();
								changeOpen(true);
							}
						}}
						role="combobox"
						type="button"
						variant="outline"
					>
						{glass && icon ? (
							<span
								aria-hidden="true"
								className="flex shrink-0 text-[#8b8b9e] [&_svg]:size-3.5"
							>
								{icon}
							</span>
						) : null}
						<span
							className={cn(
								"min-w-0 flex-1 truncate text-left",
								!selectedLabel && (glass ? "text-[#8b8b9e]" : "text-muted-foreground"),
							)}
						>
							{selectedLabel || placeholder}
						</span>
						{glass ? (
							<LuChevronDown
								aria-hidden="true"
								className="size-3.5 shrink-0 text-[#8b8b9e]"
								style={{
									transform: open ? "rotate(180deg)" : "none",
									transition: "transform .35s cubic-bezier(.34,1.56,.64,1)",
								}}
							/>
						) : (
							<HugeiconsIcon
								className="text-muted-foreground size-4"
								icon={UnfoldMoreIcon}
								strokeWidth={2}
							/>
						)}
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					className={cn(
						"w-(--radix-popover-trigger-width) min-w-36 gap-0 overflow-hidden p-0",
						glass && "zc-panel min-w-44 rounded-2xl border border-white/10 p-1.5 ring-0",
						searchable ? "[--popup-max-height:16.75rem]" : "[--popup-max-height:16rem]",
					)}
					onOpenAutoFocus={event => {
						event.preventDefault();
						const selected = selectedRef.current?.disabled ? null : selectedRef.current;
						const target = searchable
							? searchRef.current
							: (selected ??
								document
									.getElementById(listId)
									?.querySelector<HTMLButtonElement>("button:not(:disabled)"));
						target?.focus({ preventScroll: true });
						// Floating positioning sets the viewport height after autofocus runs.
						requestAnimationFrame(() => {
							const scrollTarget = initialScrollRef.current ?? selected;
							const viewport = scrollTarget?.closest<HTMLElement>(
								'[data-slot="scroll-area-viewport"]',
							);
							if (scrollTarget && viewport) {
								viewport.scrollTop =
									scrollTarget.offsetTop -
									(viewport.clientHeight - scrollTarget.offsetHeight) / 2;
							}
						});
					}}
					sideOffset={glass ? 8 : undefined}
					style={
						glass
							? {
									background: "rgba(20,20,28,.96)",
									boxShadow:
										"inset 0 1px 0 rgba(255,255,255,.08), 0 30px 60px -20px rgba(0,0,0,.85)",
								}
							: undefined
					}
				>
					{searchable && (
						<div
							className={
								glass ? "mb-1 shrink-0" : "border-border/60 bg-popover shrink-0 border-b p-2"
							}
						>
							<div className="relative">
								{glass ? (
									<LuSearch
										aria-hidden="true"
										className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[#8b8b9e]"
									/>
								) : (
									<HugeiconsIcon
										aria-hidden="true"
										className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
										icon={Search01Icon}
										strokeWidth={2}
									/>
								)}
								<Input
									aria-controls={listId}
									aria-label={`Buscar ${label.toLocaleLowerCase("pt-BR")}`}
									autoComplete="off"
									className={
										glass
											? "h-9 rounded-[10px] border-white/8 bg-white/4 pr-2.5 pl-8 text-[13px] text-[#f4f4f8] placeholder:text-[#6b6b7e] focus-visible:border-[oklch(0.7_0.18_285/.6)] focus-visible:ring-0"
											: "h-9 pl-9"
									}
									name={`search-${label.toLocaleLowerCase("pt-BR")}`}
									onChange={event => setSearch(event.currentTarget.value)}
									onKeyDown={event => {
										if (event.key === "Enter") event.preventDefault();
										if (event.key === "ArrowDown") {
											event.preventDefault();
											document
												.getElementById(listId)
												?.querySelector<HTMLButtonElement>("button:not(:disabled)")
												?.focus();
										}
									}}
									placeholder={`Buscar ${label.toLocaleLowerCase("pt-BR")}`}
									ref={searchRef}
									type="text"
									value={search}
								/>
							</div>
						</div>
					)}
					<ScrollArea
						className={cn(
							"min-h-0 shrink",
							searchable
								? "[&>[data-slot=scroll-area-viewport]]:max-h-[min(13.5rem,calc(var(--popup-viewport-height,100dvh)-3.25rem))]"
								: "[&>[data-slot=scroll-area-viewport]]:max-h-[min(16rem,var(--popup-viewport-height,100dvh))]",
						)}
					>
						<div
							aria-label={label}
							aria-multiselectable={values ? true : undefined}
							className={glass ? "grid gap-0.5" : "grid gap-1 p-1"}
							id={listId}
							onKeyDown={event => {
								const buttons = Array.from(
									event.currentTarget.querySelectorAll<HTMLButtonElement>(
										"button:not(:disabled)",
									),
								);
								if (
									!searchable &&
									event.key.length === 1 &&
									!event.ctrlKey &&
									!event.metaKey &&
									!event.altKey &&
									event.key !== " "
								) {
									event.preventDefault();
									const time = Date.now();
									const text =
										(time - typeahead.current.time < 700 ? typeahead.current.text : "") +
										event.key.toLocaleLowerCase("pt-BR");
									typeahead.current = { text, time };
									buttons
										.find(button =>
											button.textContent
												?.trim()
												.toLocaleLowerCase("pt-BR")
												.startsWith(text),
										)
										?.focus({ preventScroll: true });
									return;
								}
								if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
								event.preventDefault();
								const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
								if (event.key === "ArrowUp" && index === 0) {
									searchRef.current?.focus();
									return;
								}
								const nextIndex =
									event.key === "Home"
										? 0
										: event.key === "End"
											? buttons.length - 1
											: index + (event.key === "ArrowDown" ? 1 : -1);
								buttons[nextIndex]?.focus();
							}}
							role="listbox"
						>
							{isLoading ? (
								<div aria-label="Carregando opções" className="space-y-2 p-2" role="status">
									{[0, 1, 2].map(key => (
										<Skeleton className="h-8 w-full" key={key} />
									))}
								</div>
							) : error ? (
								<div className="space-y-2 p-2">
									<p className="text-destructive text-sm" role="alert">
										{error}
									</p>
									<Button onClick={onRetry} variant="outline">
										Tentar novamente
									</Button>
								</div>
							) : (
								filteredOptions.map(option => (
									<button
										aria-selected={
											values ? values.includes(option.value) : option.value === value
										}
										className={
											glass
												? cn(
														"relative flex w-full cursor-pointer items-center rounded-[11px] py-2 pr-8 pl-2.5 text-left text-[13px] font-semibold transition-colors outline-none hover:bg-white/6 focus-visible:bg-white/8 disabled:cursor-not-allowed disabled:opacity-50",
														(
															values
																? values.includes(option.value)
																: option.value === value
														)
															? "bg-[oklch(0.55_0.21_285/.16)] text-[#f4f4f8] hover:bg-[oklch(0.55_0.21_285/.22)]"
															: option.special
																? "text-[#c4c4d2]"
																: "text-[#e4e4ee]",
													)
												: "hover:border-border hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:bg-accent focus-visible:text-accent-foreground relative flex w-full cursor-pointer items-center rounded-xl border border-transparent py-2 pr-8 pl-3 text-left text-sm outline-none disabled:cursor-not-allowed disabled:opacity-50"
										}
										disabled={option.disabled}
										key={option.value}
										onClick={() => {
											onValueChange(option.value);
											if (!values) changeOpen(false);
										}}
										ref={element => {
											if (option.value === initialScrollValue)
												initialScrollRef.current = element;
											if (
												values
													? values.includes(option.value)
													: option.value === value
											) {
												selectedRef.current = element;
											}
										}}
										role="option"
										type="button"
									>
										{option.label}
										{(values ? values.includes(option.value) : option.value === value) &&
											(glass ? (
												<LuCheck
													aria-hidden="true"
													className="absolute right-2.5 size-4 text-[oklch(0.76_0.17_285)]"
												/>
											) : (
												<HugeiconsIcon
													className="absolute right-2 size-4"
													icon={Tick02Icon}
													strokeWidth={2}
												/>
											))}
									</button>
								))
							)}
							{!isLoading && !error && filteredOptions.length === 0 && (
								<p
									className={cn(
										"px-3 py-6 text-center text-sm",
										glass ? "text-[#75758a]" : "text-muted-foreground",
									)}
								>
									Nenhum resultado encontrado.
								</p>
							)}
						</div>
					</ScrollArea>
				</PopoverContent>
			</Popover>
		</div>
	);
}
