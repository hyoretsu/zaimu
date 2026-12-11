import { useQueryClient } from "@tanstack/react-query";
import { LuSparkles } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { aiErrorMessage } from "@/lib/ai-errors";
import { useAiSettings, useExtractAiStatement } from "@/lib/api";
import { type ImportJobFailure, useImportJobsStore } from "@/lib/import-jobs/import-job-store";
import { invalidateQueryKeys, queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { showToast, useAuthStore } from "@/stores";

/** Explicit, per-file fallback: the PDF only goes to the AI when the user asks for it. */
function AiRetryButton({ failure, onDone }: { failure: ImportJobFailure; onDone: () => void }) {
	const retry = failure.aiRetry;
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const isAuthenticated = useAuthStore(state => state.isAuthenticated);
	const settings = useAiSettings({ enabled: isAuthenticated });
	const extract = useExtractAiStatement();
	if (!retry || !settings.data?.available || !settings.data.enabled) return null;
	return (
		<div className="grid gap-1">
			<Button
				className="cursor-pointer justify-self-start disabled:cursor-not-allowed"
				disabled={extract.isPending}
				onClick={() =>
					extract.mutate(
						{ file: retry.file, financialAccountId: retry.financialAccountId },
						{
							onError: error => showToast(aiErrorMessage(error), "negative"),
							onSuccess: async data => {
								await invalidateQueryKeys(queryClient, [
									queryKeys.transactionImports.pending(identity!),
								]);
								if (!data.importId) {
									showToast("A IA leu o documento, mas não há lançamentos novos.", "info");
									return;
								}
								onDone();
								showToast(
									"Extrato lido por IA. Confira cada transação antes de aprovar.",
									"positive",
								);
								retry.onReview?.(data.importId);
							},
						},
					)
				}
				size="sm"
				type="button"
				variant="outline"
			>
				{extract.isPending ? <CatSpinner size={20} /> : <LuSparkles aria-hidden="true" />}{" "}
				{extract.isPending ? "Lendo com IA…" : "Tentar leitura por IA"}
			</Button>
			<span className="text-muted-foreground text-xs">
				O PDF será enviado ao provedor de IA. Os lançamentos lidos exigem conferência e não entram em
				aprovação em lote.
			</span>
		</div>
	);
}

export function ImportJobErrorsDialog() {
	const job = useImportJobsStore(state => state.jobs.find(item => item.id === state.errorsJobId));
	const showErrors = useImportJobsStore(state => state.showErrors);
	return (
		<Dialog onOpenChange={open => !open && showErrors(null)} open={!!job}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Erros na importação</DialogTitle>
					<DialogDescription>
						{job?.label}: selecione novamente apenas os arquivos abaixo para tentar de novo.
					</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<ul className="grid gap-3">
						{job?.failures.map(failure => (
							<li className="grid gap-1 text-sm" key={`${failure.fileName}:${failure.error}`}>
								<span className="font-medium break-all">{failure.fileName}</span>
								<span className="text-muted-foreground">{failure.error}</span>
								<AiRetryButton failure={failure} onDone={() => showErrors(null)} />
							</li>
						))}
					</ul>
				</DialogBody>
				<DialogFooter>
					<Button className="cursor-pointer" onClick={() => showErrors(null)} variant="outline">
						Fechar
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
