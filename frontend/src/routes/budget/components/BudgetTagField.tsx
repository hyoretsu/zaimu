import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { LuCircleAlert, LuTag } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { RequiredMark } from "@/components/ui/RequiredMark";
import { Skeleton } from "@/components/ui/Skeleton";
import { dataService } from "@/lib/dataService";
import { useCacheIdentity } from "@/lib/query-cache";
import { BudgetChipPicker } from "./BudgetChipPicker";

/** Tag whose expenses count against the plan; tags that already have one in the period are left out. */
export function BudgetTagField({
	disabled,
	isTaken,
	onValueChange,
	value,
}: {
	disabled: boolean;
	isTaken: (tag: string) => boolean;
	onValueChange: (tag: string) => void;
	value: string | null;
}) {
	const identity = useCacheIdentity();
	const tags = useQuery({
		enabled: identity !== null,
		queryFn: async () => {
			const items: string[] = [];
			let cursor: string | undefined;
			do {
				const page = await dataService.tags.getPage({ cursor, limit: 100 });
				items.push(...page.items.map(tag => tag.name));
				cursor = page.hasMore ? (page.nextCursor ?? undefined) : undefined;
			} while (cursor);
			return items;
		},
		queryKey: ["budget-tag-options", identity],
	});
	const options = [...new Set([...(tags.data ?? []), ...(value ? [value] : [])])]
		.filter(tag => tag === value || !isTaken(tag))
		.toSorted((left, right) => left.localeCompare(right, "pt-BR", { sensitivity: "base" }));
	const onlyOption = tags.isSuccess && options.length === 1 ? options[0] : undefined;
	useEffect(() => {
		if (onlyOption && !value && !disabled) onValueChange(onlyOption);
	}, [disabled, onlyOption, onValueChange, value]);
	if (tags.data)
		return (
			<BudgetChipPicker
				disabled={disabled}
				emptyMessage="Nenhuma etiqueta disponível."
				label="Etiqueta"
				onValueChange={onValueChange}
				options={options.map(tag => ({ icon: LuTag, label: tag, value: tag }))}
				required
				search
				searchPlaceholder="Ex: Contas"
				value={value ?? ""}
			/>
		);
	return (
		<div className="grid gap-[7px]">
			<p className="m-0" data-slot="field-label">
				Etiqueta <RequiredMark />
			</p>
			{tags.isPending ? (
				<div aria-busy="true" aria-label="Carregando etiquetas" className="grid gap-2" role="status">
					<Skeleton className="h-11 rounded-[12px]" />
					<div className="flex gap-1.5">
						<Skeleton className="h-9 w-[90px] rounded-[11px]" />
						<Skeleton className="h-9 w-[110px] rounded-[11px]" />
						<Skeleton className="h-9 w-20 rounded-[11px]" />
					</div>
				</div>
			) : (
				<div
					className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#fecdd3]"
					role="alert"
				>
					<LuCircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
					Falha ao carregar etiquetas.
					<Button
						className="h-auto p-0 font-bold text-[oklch(0.8_0.13_285)]"
						onClick={() => void tags.refetch()}
						variant="link"
					>
						Tentar novamente
					</Button>
				</div>
			)}
		</div>
	);
}
