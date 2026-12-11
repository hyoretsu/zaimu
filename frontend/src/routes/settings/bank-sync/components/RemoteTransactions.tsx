import { Skeleton } from "@/components/ui/Skeleton";
import { useRemoteAccountTransactions } from "@/hooks/use-bank-sync";
import { createCurrencyFormatter } from "@/lib/format-currency";

/** Latest entries the bank reports for a remote account, so the user can recognise it before binding. */
export function RemoteTransactions({ accountId, connectionId }: { accountId: string; connectionId: string }) {
	const transactions = useRemoteAccountTransactions(connectionId, accountId, true);
	if (transactions.isPending)
		return (
			<div className="space-y-2">
				<Skeleton className="h-5" />
				<Skeleton className="h-5" />
				<Skeleton className="h-5" />
			</div>
		);
	if (transactions.isError)
		return (
			<p className="text-destructive text-xs" role="alert">
				Não foi possível carregar as transações: {transactions.error.message}
			</p>
		);
	if (!transactions.data.length)
		return <p className="text-muted-foreground text-xs">Nenhuma transação nos últimos 60 dias.</p>;
	return (
		<ul className="divide-y text-sm">
			{transactions.data.map(transaction => (
				<li className="flex items-center justify-between gap-3 py-2" key={transaction.id}>
					<div className="min-w-0">
						<p className="truncate">{transaction.description}</p>
						<p className="text-muted-foreground text-xs">
							{new Date(transaction.date).toLocaleDateString("pt-BR")}
							{transaction.pending ? " - Pendente" : ""}
						</p>
					</div>
					<span className="shrink-0 tabular-nums">
						{createCurrencyFormatter(transaction.currencyCode).format(transaction.amount)}
					</span>
				</li>
			))}
		</ul>
	);
}
