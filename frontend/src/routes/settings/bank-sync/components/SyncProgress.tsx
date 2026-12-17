import { useState } from "react";
import { LuFileCheck2, LuRefreshCw } from "react-icons/lu";
import { CreditCardImportsReviewDialog } from "@/components/credit-card-imports/CreditCardImportsReviewDialog";
import { TransactionImportReviewDialog } from "@/components/transaction-imports/TransactionImportReviewDialog";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner, FillLoader } from "@/components/ui/ZaimuLoader";
import { useBankSyncStatus } from "@/hooks/use-bank-sync";
import { bankSyncApi } from "@/lib/api";
import { showToast } from "@/stores";
export function SyncProgress({ onChanged }: { onChanged: () => Promise<void> }) {
	const status = useBankSyncStatus(true);
	const [starting, setStarting] = useState(false);
	const [review, setReview] = useState<{ id: string; kind: string } | null>(null);
	const run = status.data?.run;
	const start = async (full: boolean) => {
		setStarting(true);
		try {
			const result = await bankSyncApi.sync(true, full);
			await status.refetch();
			if (!result.runId) showToast("Vincule pelo menos uma conta ativa para buscar.", "info");
		} catch (error) {
			showToast(error instanceof Error ? error.message : "Não foi possível iniciar busca", "negative");
		} finally {
			setStarting(false);
		}
	};
	const running = starting || ["QUEUED", "RUNNING"].includes(run?.status ?? "");
	return (
		<section aria-live="polite" className="space-y-4 rounded-xl border p-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="font-semibold">Busca e importação</h2>
				<ActionGroup className="ml-auto">
					{[
						{ full: true, label: "Reconsultar tudo", variant: "ghost" as const },
						{
							full: false,
							label: running ? "Buscando..." : "Buscar agora",
							variant: "outline" as const,
						},
					].map(({ full, label, variant }) => (
						<Button disabled={running} key={label} onClick={() => start(full)} variant={variant}>
							{running && !full ? <CatSpinner size={20} /> : <LuRefreshCw />}
							{label}
						</Button>
					))}
				</ActionGroup>
			</div>
			<p className="text-muted-foreground text-sm">
				Primeira busca consulta todo histórico disponível. Novos dados chegam automaticamente quando o
				banco atualiza; buscar agora consulta só o que mudou desde a última busca completa, e
				reconsultar tudo lê de novo todo o histórico já coletado.
			</p>
			{status.isPending ? (
				<Skeleton className="h-24" />
			) : status.isError ? (
				<p role="alert">{status.error.message}</p>
			) : (
				<>
					{run && (
						<div className="grid gap-2 text-sm sm:grid-cols-4">
							<p>{run.processed} registros consultados</p>
							<p>{run.imported} importados</p>
							<p>{run.linked} vinculados</p>
							<p>{run.pending} pendências nesta busca</p>
						</div>
					)}
					{running && (
						<div className="flex flex-col items-center gap-3 py-4">
							<FillLoader label="Sincronizando contas" />
							<p className="text-muted-foreground m-0 text-sm">
								Pode continuar usando o aplicativo.
							</p>
						</div>
					)}
					{/* Failures of a connection or account show on it, in the listing below. */}
					{run?.errors
						.filter(error => !error.connectionId)
						.map((error, i) => (
							<p className="text-destructive text-sm" key={i}>
								{error.message}
							</p>
						))}
					{!!status.data?.reviews.length && (
						<div className="flex flex-col items-stretch gap-2">
							{status.data.reviews.map(item => (
								<Button
									className="h-auto min-h-9 justify-start py-2 text-left whitespace-normal"
									key={`${item.kind}:${item.name}`}
									onClick={() => {
										const [id] = item.importIds;
										if (!id) return;
										// One review per account limited to its bank sync batches, so discarding it
										// drops them all and leaves uploaded statements alone.
										setReview({
											id:
												item.kind === "TRANSACTION"
													? `bank-sync:${item.financialAccountId}`
													: id,
											kind: item.kind,
										});
									}}
									variant="outline"
								>
									<LuFileCheck2 className="shrink-0" />
									<span className="min-w-0">
										Revisar {item.kind === "PURCHASE" ? "cartão" : "conta"} {item.name} (
										{item.count} {item.count === 1 ? "registro" : "registros"}
										{item.kind === "TRANSACTION" && item.importIds.length > 1
											? `, ${item.importIds.length} importações`
											: ""}
										)
									</span>
								</Button>
							))}
						</div>
					)}
				</>
			)}
			<TransactionImportReviewDialog
				importId={review?.kind === "TRANSACTION" ? review.id : null}
				onOpenChange={open => {
					if (!open) {
						setReview(null);
						void status.refetch();
						void onChanged();
					}
				}}
				open={review?.kind === "TRANSACTION"}
			/>
			<CreditCardImportsReviewDialog
				bankSyncOnly
				importId={review?.kind === "PURCHASE" ? review.id : null}
				onOpenChange={open => {
					if (!open) {
						setReview(null);
						void status.refetch();
						void onChanged();
					}
				}}
				open={review?.kind === "PURCHASE"}
			/>
		</section>
	);
}
