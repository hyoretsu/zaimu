import { type InfiniteData, useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuChevronDown, LuPlus } from "react-icons/lu";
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
import { AiTagSuggestionsPanel, SelectedTags, type TagAiContext } from "./components";
import { addTagText, maxTagLength, maxTagsPerRecord, normalizeTagText } from "./tag-text";

export function TagPicker({
	aiContext,
	disabled,
	onValueChange,
	value,
}: {
	/** Description/merchant of the record; enables the opt-in "Sugerir tags com IA" action. */
	aiContext?: TagAiContext;
	disabled?: boolean;
	onValueChange: (tags: string[]) => void;
	value: string[];
}) {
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

	return (
		<div className="grid min-w-0 content-start gap-2">
			<p className="text-sm leading-none font-medium">Tags</p>
			<Popover onOpenChange={setOpen} open={open}>
				<PopoverTrigger asChild>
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
				</PopoverTrigger>
				<PopoverContent
					align="start"
					className="w-(--radix-popover-trigger-width) min-w-72 gap-3 p-3"
					portal={false}
				>
					<div className="flex gap-2">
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
						<Button
							aria-label="Adicionar tag"
							className="cursor-pointer"
							disabled={!normalizeTagText(searchInput) || value.length >= maxTagsPerRecord}
							onClick={addTyped}
							size="icon"
							type="button"
						>
							<LuPlus />
						</Button>
					</div>
					<ScrollArea className="h-52 min-h-0">
						<div className="pr-3">
							{tagsQuery.isPending ? (
								<div className="grid gap-2">
									{[1, 2, 3].map(item => (
										<Skeleton className="h-9 rounded-xl" key={item} />
									))}
								</div>
							) : tagsQuery.isError ? (
								<div className="grid gap-2 p-2">
									<p className="text-sm">Não foi possível carregar tags.</p>
									<Button
										className="cursor-pointer"
										onClick={() => tagsQuery.refetch()}
										type="button"
										variant="outline"
									>
										Tentar novamente
									</Button>
								</div>
							) : rows.length ? (
								<div className="grid gap-1">
									{rows.map(tag => (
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
									))}
									{tagsQuery.hasNextPage && (
										<Button
											className="cursor-pointer"
											disabled={tagsQuery.isFetchingNextPage}
											onClick={() => tagsQuery.fetchNextPage()}
											type="button"
											variant="outline"
										>
											{tagsQuery.isFetchingNextPage ? "Carregando..." : "Carregar mais"}
										</Button>
									)}
								</div>
							) : (
								<p className="text-muted-foreground px-2 py-6 text-center text-sm">
									Nenhuma tag encontrada. Digite e use + para criar.
								</p>
							)}
						</div>
					</ScrollArea>
				</PopoverContent>
			</Popover>
			{aiContext ? (
				<AiTagSuggestionsPanel
					context={aiContext}
					disabled={disabled}
					onValueChange={onValueChange}
					value={value}
				/>
			) : null}
		</div>
	);
}
