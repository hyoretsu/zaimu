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
import { useImportJobsStore } from "@/lib/import-jobs/import-job-store";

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
