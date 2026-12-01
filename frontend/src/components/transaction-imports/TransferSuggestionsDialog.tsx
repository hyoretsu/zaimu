import { LuEye } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Transaction } from "@/lib/api";
import { formatLocalDate, formatLocalTime } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";

interface TransferSuggestion {
	counterpart: Transaction;
	transaction: Transaction;
}

export function TransferSuggestionsDialog({
	error,
	isPending = false,
	onRetry,
	onOpenChange,
	onSelect,
	open,
	suggestions,
}: {
	error?: string;
	isPending?: boolean;
	onRetry?: () => void;
	onOpenChange: (open: boolean) => void;
	onSelect: (suggestion: TransferSuggestion) => void;
	open: boolean;
	suggestions: TransferSuggestion[];
}) {
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Transferências sugeridas</DialogTitle>
					<DialogDescription>
						Confira os pares encontrados antes de confirmar uma transferência.
					</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div>
						<div className="min-w-0 space-y-2">
							{isPending ? (
								<div aria-label="Carregando sugestões" className="space-y-2" role="status">
									{[0, 1, 2].map(key => (
										<Skeleton className="h-20 w-full rounded-xl" key={key} />
									))}
								</div>
							) : error ? (
								<div className="space-y-3">
									<p className="text-destructive" role="alert">
										{error}
									</p>
									<ActionGroup>
										<Button onClick={onRetry} variant="outline">
											Tentar novamente
										</Button>
									</ActionGroup>
								</div>
							) : suggestions.length === 0 ? (
								<p className="text-muted-foreground">Nenhuma transferência sugerida.</p>
							) : (
								suggestions.map(({ counterpart, transaction }) => (
									<div
										className="bg-card flex min-w-0 flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between"
										key={`${transaction.id}-${counterpart.id}`}
									>
										<div className="min-w-0 space-y-1">
											<p className="font-medium break-words">
												{transaction.description || "Saída"} ↔{" "}
												{counterpart.description || "Entrada"}
											</p>
											<p className="text-muted-foreground text-xs">
												{formatLocalDate(transaction.date)} ·{" "}
												{createCurrencyFormatter(
													transaction.bookingCurrency ?? "BRL",
													undefined,
													{ exact: true },
												).format(Number(transaction.amount))}{" "}
												· {formatLocalTime(transaction.time) ?? "Sem horário"}
												{counterpart.time
													? ` ↔ ${formatLocalTime(counterpart.time)}`
													: ""}
											</p>
										</div>
										<Button
											className="ml-auto shrink-0 cursor-pointer disabled:cursor-not-allowed"
											onClick={() => onSelect({ counterpart, transaction })}
											size="sm"
											variant="outline"
										>
											<LuEye aria-hidden="true" /> Ver 2 transações
										</Button>
									</div>
								))
							)}
						</div>
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}
