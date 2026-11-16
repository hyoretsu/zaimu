import { LuFileSearch } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import type { TransactionImportSummary } from "@/lib/api";

const formatDate = (value: string) => value.split("-").reverse().join("/");

export function PendingTransactionImportsDialog({
	imports,
	onOpenChange,
	onReview,
	open,
}: {
	imports: TransactionImportSummary[];
	onOpenChange: (open: boolean) => void;
	onReview: (importId: string) => void;
	open: boolean;
}) {
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Selecionar conta para revisão</DialogTitle>
					<DialogDescription>
						Escolha uma conta para revisar as transações de seus extratos.
					</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div className="space-y-4">
						{imports.map(account => (
							<Button
								className="h-auto w-full max-w-full min-w-0 cursor-pointer justify-start gap-3 overflow-hidden px-4 py-3 text-left whitespace-normal"
								key={account.id}
								onClick={() => {
									onOpenChange(false);
									onReview(account.id);
								}}
								variant="outline"
							>
								<LuFileSearch className="mt-0.5 size-5 shrink-0 text-amber-700" />
								<span className="w-0 min-w-0 flex-1 space-y-1 overflow-hidden">
									<span className="block truncate font-semibold">
										{account.accountName}
									</span>
									<span className="text-muted-foreground block truncate text-xs">
										{account.pendingItemCount}{" "}
										{account.pendingItemCount === 1 ? "transação" : "transações"}
										{account.firstDate && account.lastDate
											? `, ${formatDate(account.firstDate)} a ${formatDate(account.lastDate)}`
											: ""}
									</span>
								</span>
							</Button>
						))}
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}
