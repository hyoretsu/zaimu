import { Badge } from "@/components/ui/Badge";

/** Marks a batch read by AI: every item must be checked and approved one by one. */
export function AiExtractedNotice() {
	return (
		<div className="border-border bg-muted/45 mb-4 flex flex-wrap items-center gap-2 rounded-2xl border p-3 text-sm">
			<Badge variant="outline">Lido por IA, conferir</Badge>
			<span className="text-muted-foreground">
				Estas transações foram lidas por IA e podem conter erros. A aprovação em lote não está
				disponível: confira e aprove item a item.
			</span>
		</div>
	);
}
