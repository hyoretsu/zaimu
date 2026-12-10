import { type InfiniteData, useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuChevronDown, LuPlus, LuTags } from "react-icons/lu";
import { FieldLabel } from "@/components/transactions/NewTransactionDialog/FieldLabel";
import {
	flowFieldTrigger,
	flowPanel,
	flowPanelInput,
	flowPanelNote,
	flowPanelStyle,
	flowPrimaryButtonStyle,
	flowSecondaryButton,
} from "@/components/transactions/NewTransactionDialog/flow-styles";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { Input } from "@/components/ui/Input";
import { inputControlClassName } from "@/components/ui/input-styles";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { Skeleton } from "@/components/ui/Skeleton";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import type { TagPage } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { cn } from "@/lib/utils";
import { AiTagSuggestionsPanel, FlowTagRow, SelectedTags, type TagAiContext } from "./components";
import { addTagText, maxTagLength, maxTagsPerRecord, normalizeTagText } from "./tag-text";

export function TagPicker({
	aiContext,
	appearance = "default",
	disabled,
	onValueChange,
	value,
}: {
	/** Description/merchant of the record; enables the opt-in "Sugerir tags com IA" action. */
	aiContext?: TagAiContext;
	/** `flow` matches the dark step dialogs (new purchase and new transaction). */
	appearance?: "default" | "flow";
	disabled?: boolean;
	onValueChange: (tags: string[]) => void;
	value: string[];
}) {
	const flow = appearance === "flow";
	const identity = useCacheIdentity();
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const [searchInput, setSearchInput] = useDebouncedInput(search, setSearch);
	const tagsQuery = useInfiniteQuery<
		TagPage,
		Error,
		InfiniteData<TagPage>,
		readonly unknown[],
		string | undefined
	>({
		enabled: open && identity !== null,
		getNextPageParam: page => (page.hasMore ? (page.nextCursor ?? undefined) : undefined),
		initialPageParam: undefined as string | undefined,
		queryFn: ({ pageParam }) => dataService.tags.getPage({ cursor: pageParam, limit: 50, search }),
		queryKey: [...queryKeys.tags.list(identity!), { search }],
	});
	const selectedKeys = new Set(value.map(tag => tag.toLocaleLowerCase("pt-BR")));
	const suggestions = [
		...new Set((tagsQuery.data?.pages.flatMap(page => page.items) ?? []).map(tag => tag.name)),
	].filter(name => !selectedKeys.has(name.toLocaleLowerCase("pt-BR")));
	const normalizedSearch = searchInput.toLocaleLowerCase("pt-BR").trim();
	const visibleSelected = value.filter(tag => tag.toLocaleLowerCase("pt-BR").includes(normalizedSearch));
	const rows = [...visibleSelected, ...suggestions];

	const toggleTag = (tag: string) => {
		onValueChange(
			value.includes(tag) ? value.filter(current => current !== tag) : addTagText(value, tag),
		);
	};

	const addTyped = () => {
		if (!normalizeTagText(searchInput)) return;
		onValueChange(addTagText(value, searchInput));
		setSearchInput("");
		setSearch("");
	};
	const canAdd = Boolean(normalizeTagText(searchInput)) && value.length < maxTagsPerRecord;
	const sortedTags = value.toSorted((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));

	return (
		<div className="grid min-w-0 content-start gap-2">
			{flow ? (
				<FieldLabel id="tag-picker-label">Tags</FieldLabel>
			) : (
				<p className="text-sm leading-none font-medium">Tags</p>
			)}
			<Popover onOpenChange={setOpen} open={open}>
				<PopoverTrigger asChild>
					{flow ? (
						<button
							aria-label="Selecionar tags"
							className={flowFieldTrigger}
							disabled={disabled}
							type="button"
						>
							<LuTags aria-hidden="true" className="size-4 shrink-0 text-[#8b8b9e]" />
							<span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
								{sortedTags.length ? (
									sortedTags.map(tag => (
										<span
											className="max-w-40 shrink-0 truncate rounded-lg border border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.21_285/.16)] px-2 py-0.5 text-xs font-semibold text-[#e9e4ff]"
											key={tag}
										>
											{tag}
										</span>
									))
								) : (
									<span className="truncate text-[#a3a3b4]">Selecione ou crie tags</span>
								)}
							</span>
							<LuChevronDown aria-hidden="true" className="size-4 shrink-0 text-[#8b8b9e]" />
						</button>
					) : (
						<Button
							aria-label="Selecionar tags"
							className={`${inputControlClassName} cursor-pointer justify-between gap-1.5 disabled:cursor-not-allowed`}
							disabled={disabled}
							type="button"
							variant="outline"
						>
							<span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-left">
								<SelectedTags tags={value} />
							</span>
							<LuChevronDown className="text-muted-foreground shrink-0" />
						</Button>
					)}
				</PopoverTrigger>
				<PopoverContent
					align="start"
					className={
						flow
							? cn(flowPanel, "w-(--radix-popover-trigger-width) min-w-72 gap-1.5")
							: "w-(--radix-popover-trigger-width) min-w-72 gap-3 p-3"
					}
					portal={false}
					style={flow ? flowPanelStyle : undefined}
				>
					<div className={flow ? "flex gap-1.5" : "flex gap-2"}>
						{flow ? (
							<input
								aria-label="Buscar ou criar tag"
								autoComplete="off"
								className={flowPanelInput}
								maxLength={maxTagLength}
								name="tag-search"
								onChange={event => setSearchInput(event.currentTarget.value)}
								onKeyDown={event => {
									if (event.key !== "Enter") return;
									event.preventDefault();
									addTyped();
								}}
								placeholder="Ex: Alimentação"
								type="text"
								value={searchInput}
							/>
						) : (
							<Input
								autoComplete="off"
								maxLength={maxTagLength}
								name="tag-search"
								onChange={event => setSearchInput(event.currentTarget.value)}
								onKeyDown={event => {
									if (event.key !== "Enter") return;
									event.preventDefault();
									addTyped();
								}}
								placeholder="Ex: Alimentação"
								type="text"
								value={searchInput}
							/>
						)}
						{flow ? (
							<button
								aria-label="Adicionar tag"
								className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] transition-transform duration-150 active:scale-90 disabled:cursor-not-allowed"
								disabled={!canAdd}
								onClick={addTyped}
								style={flowPrimaryButtonStyle(canAdd)}
								type="button"
							>
								<LuPlus aria-hidden="true" className="size-4" />
							</button>
						) : (
							<Button
								aria-label="Adicionar tag"
								className="cursor-pointer"
								disabled={!canAdd}
								onClick={addTyped}
								size="icon"
								type="button"
							>
								<LuPlus />
							</Button>
						)}
					</div>
					<ScrollArea
						className={
							flow
								? "min-h-0 shrink [&>[data-slot=scroll-area-viewport]]:max-h-52"
								: "h-52 min-h-0"
						}
					>
						<div className={flow ? "pr-2" : "pr-3"}>
							{tagsQuery.isPending ? (
								<div className={flow ? "grid gap-1" : "grid gap-2"}>
									{[1, 2, 3].map(item =>
										flow ? (
											<span
												className="h-[34px] rounded-[11px] bg-white/5"
												key={item}
												style={{ animation: "zShim 1.4s ease-in-out infinite" }}
											/>
										) : (
											<Skeleton className="h-9 rounded-xl" key={item} />
										),
									)}
								</div>
							) : tagsQuery.isError ? (
								<div className="grid gap-2 p-2">
									<p className={flow ? "m-0 text-[13px] text-[#c4c4d2]" : "text-sm"}>
										Não foi possível carregar tags.
									</p>
									{flow ? (
										<button
											className={cn(flowSecondaryButton, "h-9 justify-center")}
											onClick={() => tagsQuery.refetch()}
											type="button"
										>
											Tentar novamente
										</button>
									) : (
										<Button
											className="cursor-pointer"
											onClick={() => tagsQuery.refetch()}
											type="button"
											variant="outline"
										>
											Tentar novamente
										</Button>
									)}
								</div>
							) : rows.length ? (
								<div className={flow ? "grid gap-0.5" : "grid gap-1"}>
									{rows.map(tag =>
										flow ? (
											<FlowTagRow
												checked={value.includes(tag)}
												key={tag}
												onToggle={() => toggleTag(tag)}
												tag={tag}
											/>
										) : (
											<CheckboxField
												checkboxProps={{
													checked: value.includes(tag),
													id: `tag-${tag}`,
													onCheckedChange: () => toggleTag(tag),
												}}
												className="w-full py-2"
												key={tag}
											>
												<span className="flex min-w-0 items-center gap-3">
													<span className="truncate">{tag}</span>
												</span>
											</CheckboxField>
										),
									)}
									{tagsQuery.hasNextPage &&
										(flow ? (
											<button
												className={cn(flowSecondaryButton, "mt-1 h-9 justify-center")}
												disabled={tagsQuery.isFetchingNextPage}
												onClick={() => tagsQuery.fetchNextPage()}
												type="button"
											>
												{tagsQuery.isFetchingNextPage
													? "Carregando..."
													: "Carregar mais"}
											</button>
										) : (
											<Button
												className="cursor-pointer"
												disabled={tagsQuery.isFetchingNextPage}
												onClick={() => tagsQuery.fetchNextPage()}
												type="button"
												variant="outline"
											>
												{tagsQuery.isFetchingNextPage
													? "Carregando..."
													: "Carregar mais"}
											</Button>
										))}
								</div>
							) : (
								<p
									className={
										flow
											? cn(flowPanelNote, "m-0 py-6 text-center")
											: "text-muted-foreground px-2 py-6 text-center text-sm"
									}
								>
									Nenhuma tag encontrada. Digite e use + para criar.
								</p>
							)}
						</div>
					</ScrollArea>
				</PopoverContent>
			</Popover>
			{aiContext ? (
				<AiTagSuggestionsPanel
					appearance={appearance}
					context={aiContext}
					disabled={disabled}
					onValueChange={onValueChange}
					value={value}
				/>
			) : null}
		</div>
	);
}
