import { type ReactNode, useId, useState } from "react";
import { LuChevronDown, LuChevronUp, LuTrash2 } from "react-icons/lu";
import { Button } from "@/components/ui/Button";

/** Collapsible card for one sharing rule: title and summary stay visible, fields expand below. */
export function ShareRuleCard({
	children,
	invalid,
	onRemove,
	summary,
	title,
}: {
	children: ReactNode;
	invalid: boolean;
	onRemove?: () => void;
	summary: string;
	title: string;
}) {
	const [expanded, setExpanded] = useState(true);
	const contentId = useId();
	return (
		<section className="border-border rounded-xl border">
			<div className="flex items-center gap-2 p-3">
				<div className="min-w-0 flex-1">
					<h3 className="text-sm font-semibold">{title}</h3>
					<p
						className={`truncate text-xs ${invalid ? "text-destructive" : "text-muted-foreground"}`}
					>
						{summary}
					</p>
				</div>
				{onRemove && (
					<Button
						aria-label={`Remover ${title.toLowerCase()}`}
						onClick={onRemove}
						size="icon"
						type="button"
						variant="destructive"
					>
						<LuTrash2 />
					</Button>
				)}
				<Button
					aria-controls={contentId}
					aria-expanded={expanded}
					aria-label={expanded ? "Minimizar" : "Expandir"}
					onClick={() => setExpanded(value => !value)}
					size="icon"
					type="button"
					variant="outline"
				>
					{expanded ? <LuChevronUp /> : <LuChevronDown />}
				</Button>
			</div>
			<div className="grid gap-3 px-3 pb-3" hidden={!expanded} id={contentId}>
				{children}
			</div>
		</section>
	);
}
