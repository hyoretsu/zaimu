import { LuTags } from "react-icons/lu";
import { AppBadge } from "@/components/ui/AppBadge";

export function SelectedTags({ tags }: { tags: string[] }) {
	if (!tags.length)
		return (
			<span className="text-muted-foreground flex items-center gap-2">
				<LuTags /> Selecione ou crie tags
			</span>
		);
	const selected = tags.toSorted((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
	return (
		<>
			{selected.map(tag => (
				<AppBadge className="max-w-40" key={tag} variant="secondary">
					<span className="truncate">{tag}</span>
				</AppBadge>
			))}
		</>
	);
}
