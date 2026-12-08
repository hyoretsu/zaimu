import { LuFileClock, LuFileSearch } from "react-icons/lu";
import { usePendingStatementImports } from "@/components/credit-card-imports/use-pending-statement-imports";
import { ActionNotice } from "@/components/ui/ActionNotice";
import { Button } from "@/components/ui/Button";

export function StatementImportsNotice({
	cardId,
	onReview,
	dueDate,
	statementDate,
}: {
	cardId: string;
	onReview: (importId: string) => void;
	dueDate: string;
	statementDate: string;
}) {
	const matching = usePendingStatementImports()({
		creditCardId: cardId,
		dueDate,
		statementDate,
	});
	if (!matching.length) return null;
	return (
		<ActionNotice
			action={
				matching.length === 1 ? (
					<Button
						className="cursor-pointer"
						onClick={() => onReview(matching[0]!.id)}
						variant="outline"
					>
						<LuFileSearch /> Ver importação
					</Button>
				) : undefined
			}
			description={
				matching.length === 1
					? `${matching[0]!.fileName} · ${matching[0]!.pendingItemCount} ${
							matching[0]!.pendingItemCount === 1
								? "compra aguardando revisão"
								: "compras aguardando revisão"
						}`
					: `${matching.length} importações aguardando revisão`
			}
			icon={<LuFileClock aria-hidden="true" className="size-5 text-amber-700" />}
			title="Importação desta fatura"
			tone="warning"
		>
			{matching.length > 1
				? matching.map(item => (
						<Button
							className="h-auto w-full min-w-0 cursor-pointer justify-start gap-3 px-4 py-3 text-left whitespace-normal"
							key={item.id}
							onClick={() => onReview(item.id)}
							variant="outline"
						>
							<LuFileSearch className="size-5 shrink-0 text-amber-700" />
							<span className="min-w-0 flex-1 truncate">
								{item.fileName} · {item.pendingItemCount}{" "}
								{item.pendingItemCount === 1 ? "compra restante" : "compras restantes"}
							</span>
						</Button>
					))
				: null}
		</ActionNotice>
	);
}
