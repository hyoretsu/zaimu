import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LuFileUp, LuLoaderCircle } from "react-icons/lu";
import { useAccountOptionLabel } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import { dataService } from "@/lib/dataService";
import { compareFinancialAccountsByOptionLabel } from "@/lib/financial-account";
import { institutionOption } from "@/lib/financial-institution";
import { startImportJob } from "@/lib/import-jobs/start-import-job";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { showToast } from "@/stores";
import { StatementFilePicker } from "./StatementFilePicker";
import {
	getSelectableImportAccounts,
	getTransactionImportProvider,
	type TransactionImportProvider,
} from "./transaction-import-institutions";

const isPdfFile = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

export function ImportTransactionsDialog({
	defaultFinancialAccountId,
	defaultInstitutionId,
	onImported,
	onOpenChange,
	open,
}: {
	defaultFinancialAccountId?: string;
	defaultInstitutionId?: string;
	onImported: (importId: string) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const accountLabel = useAccountOptionLabel();
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [files, setFiles] = useState<File[]>([]);
	const [financialAccountId, setFinancialAccountId] = useState(defaultFinancialAccountId ?? "");
	const [institutionId, setInstitutionId] = useState(defaultInstitutionId ?? "");
	const accounts = useQuery({
		enabled: identity !== null && open,
		queryFn: dataService.accounts.getAll,
		queryKey: queryKeys.accounts.list(identity!),
	});
	const institutions = useQuery({
		enabled: identity !== null && open,
		queryFn: () => dataService.financialInstitutions.getAll(),
		queryKey: ["institutions", identity],
	});
	useEffect(() => {
		if (!open) return;
		setSubmitting(false);
		setFiles([]);
		setFinancialAccountId(defaultFinancialAccountId ?? "");
		setInstitutionId(defaultInstitutionId ?? "");
	}, [defaultFinancialAccountId, defaultInstitutionId, open]);
	useDialogCloseReset(open, () => {
		setFiles([]);
		setFinancialAccountId("");
		setInstitutionId("");
	});
	useEffect(() => {
		if (!open || !financialAccountId || !accounts.data || !institutions.data) return;
		const account = accounts.data.find(account => account.id === financialAccountId);
		if (!account) {
			setFinancialAccountId("");
		} else if (getSelectableImportAccounts([account], institutions.data, "").length) {
			setInstitutionId(account.institution!.id);
		}
		// A preset account stays selected even when its institution has no import provider; the user then picks the statement's institution.
	}, [accounts.data, financialAccountId, institutions.data, open]);
	const selectedInstitution = institutions.data?.find(institution => institution.id === institutionId);
	const provider = getTransactionImportProvider(selectedInstitution) ?? "";
	const handleOpenChange = onOpenChange;
	const [submitting, setSubmitting] = useState(false);
	const submit = () => {
		try {
			if (!files.length) return;
			if (!financialAccountId) throw new Error("Selecione a conta que receberá as transações.");
			if (!provider) throw new Error("Selecione a instituição do extrato.");
			const account = accounts.data?.find(account => account.id === financialAccountId);
			if (
				!account ||
				(financialAccountId !== defaultFinancialAccountId &&
					!getSelectableImportAccounts([account], institutions.data ?? [], institutionId).length)
			) {
				throw new Error("Selecione uma conta da instituição do extrato.");
			}
		} catch (error) {
			showToast(error instanceof Error ? error.message : "Não foi possível importar.", "negative");
			return;
		}
		setSubmitting(true);
		const importFiles = files;
		const { started } = startImportJob({
			cacheOperations: ["transactionImport"],
			dedupeKey: `transaction:${financialAccountId}:${importFiles.map(file => `${file.name}:${file.size}:${file.lastModified}`).join("|")}`,
			fileCount: importFiles.length,
			kind: "transaction",
			label: "Importação de extratos",
			needsDevice: false,
			onReview: onImported,
			queryClient,
			run: async ({ accepted, onProgress }) => {
				const outcome = await dataService.transactionImports.createBatch({
					files: importFiles,
					financialAccountId,
					onAccepted: accepted,
					onProgress,
					provider: provider as TransactionImportProvider,
				});
				// A PDF the deterministic reader could not read may be offered to the opt-in AI reader.
				return {
					results: outcome.results.map(result => {
						const file = importFiles[result.index];
						return result.success || !file || !isPdfFile(file)
							? result
							: { ...result, aiRetry: { file, financialAccountId, onReview: onImported } };
					}),
				};
			},
			scopeId: financialAccountId,
		});
		// The import keeps running in the background; progress and errors are reported by toast.
		if (started) onOpenChange(false);
		else setSubmitting(false);
	};
	// A preset account is fixed; its institution is filled in too, and only asked for when it has no import provider.
	const accountPreset = !!defaultFinancialAccountId;
	// A preset institution is fixed as well, so it is not asked for again.
	const institutionPreset = !!defaultInstitutionId;
	const institutionResolved = accounts.isPending || institutions.isPending || !!provider;
	const selectableAccounts = getSelectableImportAccounts(
		accounts.data ?? [],
		institutions.data ?? [],
		institutionId,
	);
	const presetAccount = accounts.data?.find(account => account.id === defaultFinancialAccountId);
	if (presetAccount && !selectableAccounts.includes(presetAccount)) selectableAccounts.push(presetAccount);
	selectableAccounts.sort(compareFinancialAccountsByOptionLabel);

	return (
		<Dialog onOpenChange={handleOpenChange} open={open}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Importar extrato</DialogTitle>
					<DialogDescription>
						{accountPreset
							? "Selecione os arquivos do extrato desta conta."
							: institutionPreset
								? "Selecione a conta e os arquivos do extrato."
								: "Selecione a conta ou a instituição do extrato."}
					</DialogDescription>
				</DialogHeader>
				<form
					className="flex min-h-0 min-w-0 flex-1 flex-col gap-5"
					onSubmit={event => {
						event.preventDefault();
						if (!files.length) return;
						submit();
					}}
				>
					<DialogBody>
						{((!accountPreset && !institutionPreset) || !institutionResolved) && (
							<CustomSelect
								isLoading={accounts.isPending || institutions.isPending}
								label="Instituição"
								onValueChange={value => {
									setInstitutionId(value);
									if (
										!accountPreset &&
										accounts.data?.find(account => account.id === financialAccountId)
											?.institution?.id !== value
									) {
										setFinancialAccountId("");
									}
								}}
								options={(institutions.data ?? [])
									.filter(institution => getTransactionImportProvider(institution))
									.map(institutionOption)}
								placeholder="Selecione a instituição"
								required
								searchable
								value={institutionId}
							/>
						)}
						{!accountPreset && (
							<CustomSelect
								isLoading={accounts.isPending || institutions.isPending}
								label="Conta que receberá as transações"
								onValueChange={value => {
									setFinancialAccountId(value);
									const account = accounts.data?.find(account => account.id === value);
									if (account?.institution) setInstitutionId(account.institution.id);
								}}
								options={selectableAccounts.map(account => ({
									label: accountLabel(account),
									value: account.id,
								}))}
								placeholder="Selecione a conta"
								required
								searchable
								value={financialAccountId}
							/>
						)}
						<StatementFilePicker
							files={files}
							onFilesChange={value => {
								setFiles(value);
							}}
						/>
					</DialogBody>
					<DialogFooter>
						<Button
							className="cursor-pointer"
							onClick={() => handleOpenChange(false)}
							type="button"
							variant="outline"
						>
							Descartar
						</Button>
						<Button
							className="cursor-pointer disabled:cursor-not-allowed"
							disabled={
								submitting ||
								!files.length ||
								!financialAccountId ||
								!provider ||
								accounts.isPending ||
								institutions.isPending
							}
							type="submit"
						>
							{submitting ? <LuLoaderCircle className="animate-spin" /> : <LuFileUp />} Importar
							extrato
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
