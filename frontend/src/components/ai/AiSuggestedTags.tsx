import { AiSuggestionBadge } from "@/components/ui/AiSuggestionBadge";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

/** Suggested tag chips. A new tag (not yet in the user's vocabulary) is flagged; nothing is applied without a click. */
export function AiSuggestedTags({
	className,
	disabled,
	onAccept,
	onReject,
	tags,
}: {
	className?: string;
	disabled?: boolean;
	onAccept: (text: string) => void;
	onReject: (text: string) => void;
	tags: { isNew: boolean; text: string }[];
}) {
	if (!tags.length) return null;
	return (
		<div className={cn("flex flex-wrap items-center gap-2", className)}>
			{tags.map(tag => (
				<span
					className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-dashed py-0.5 pr-1 pl-2 text-xs"
					key={tag.text}
				>
					<span className="truncate">{tag.text}</span>
					{tag.isNew ? (
						<Badge className="h-4 shrink-0 px-1.5 text-[10px]" variant="secondary">
							nova
						</Badge>
					) : null}
					<AiSuggestionBadge
						disabled={disabled}
						label={tag.isNew ? "tag nova" : "tag"}
						onAccept={() => onAccept(tag.text)}
						onReject={() => onReject(tag.text)}
					/>
				</span>
			))}
		</div>
	);
}
