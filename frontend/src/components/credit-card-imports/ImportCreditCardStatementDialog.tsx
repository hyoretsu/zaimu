import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LuFileUp, LuLoaderCircle } from "react-icons/lu";
import { useOwnerLabel } from "@/components/sharing";
import { StatementFilePicker } from "@/components/transaction-imports";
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
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import type { CreditCard } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import {
	refreshPendingCreditCardImports,
	upsertPendingCreditCardImport,
} from "@/lib/credit-card-import-cache";
import { creditCardStatementPdfPasswordPlaceholder } from "@/lib/credit-card-imports";
import { dataService } from "@/lib/dataService";
import { institutionOption } from "@/lib/financial-institution";
import { startImportJob } from "@/lib/import-jobs/start-import-job";
import { getCurrentCacheIdentity, queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { statementLabel } from "@/lib/statement-label";
import { showToast } from "@/stores";
import {
	getCreditCardImportInstitution,
	getCreditCardImportProvider,
	getSelectableImportCards,
} from "./credit-card-import-institutions";

export function ImportCreditCardStatementDialog({
	cards,
	defaultCardId,
	onImported,
	onOpenChange,
	open,
}: {
	cards: CreditCard[];
	/** Fixes the destination card; its institution is derived from it and neither is asked for. */
	defaultCardId?: string;
	onImported: (importId: string) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const ownerLabel = useOwnerLabel();
	const [creditCardId, setCreditCardId] = useState(defaultCardId ?? "");
	const [statementId, setStatementId] = useState("new");
	const statements = useQuery({
		enabled: open && !!creditCardId && identity !== null,
		queryFn: () => dataService.creditCards.getStatements(creditCardId),
		queryKey: [...queryKeys.creditCardStatements.list(identity!, creditCardId), "import-target"],
	});
	const [files, setFiles] = useState<File[]>([]);
	const [password, setPassword] = useState("");
	const [pickedInstitutionId, setInstitutionId] = useState("");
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
	const accountList = accounts.data ?? [];
	const cardPreset = !!defaultCardId && cards.some(card => card.id === defaultCardId);
	const presetCard = cardPreset ? cards.find(card => card.id === defaultCardId) : undefined;
	const institutionId = presetCard
		? (getCreditCardImportInstitution(presetCard, accountList)?.id ?? "")
		: pickedInstitutionId;
	const selectableCards = getSelectableImportCards(cards, accountList, institutionId);
	const selectedInstitution = institutions.data?.find(institution => institution.id === institutionId);
	const provider = getCreditCardImportProvider(selectedInstitution) ?? "";
	const selectedCard = selectableCards.find(card => card.id === creditCardId);
	const selectCard = (id: string) => {
		setCreditCardId(id);
		setStatementId("new");
		const card = cards.find(card => card.id === id);
		if (card) setInstitutionId(getCreditCardImportInstitution(card, accountList)?.id ?? "");
	};
	useEffect(() => {
		if (!open) return;
		setSubmitting(false);
		setCreditCardId(defaultCardId ?? "");
		setStatementId("new");
		setFiles([]);
		setPassword("");
		setInstitutionId("");
	}, [defaultCardId, open]);
	const [submitting, setSubmitting] = useState(false);
	const submit = () => {
		try {
			if (!provider) throw new Error("Selecione a instituição da fatura.");
			if (!creditCardId) throw new Error("Selecione o cartão que receberá as compras.");
			if (
				!selectedCard ||
				getCreditCardImportProvider(getCreditCardImportInstitution(selectedCard, accountList)) !==
					provider
			) {
				throw new Error("Selecione um cartão da instituição da fatura.");
			}
			if (!files.length) throw new Error("Selecione uma fatura em PDF.");
		} catch (error) {
			showToast(error instanceof Error ? error.message : "Não foi possível importar.", "negative");
			return;
		}
		setSubmitting(true);
		const importFiles = files;
		const importPassword = password || undefined;
		const importStatementId = statementId === "new" ? undefined : statementId;
		const importIdentity = identity;
		const { started } = startImportJob({
			// Each file's pending import is put in the cache as the server reports it; the rest is only marked stale.
			appliesResults: importIdentity !== null,
			cacheOperations: ["statement"],
			dedupeKey: `credit-card:${creditCardId}:${importFiles.map(file => `${file.name}:${file.size}:${file.lastModified}`).join("|")}`,
			fileCount: importFiles.length,
			kind: "credit-card",
			label: "Importação de faturas",
			// PDFs are read on this device, so the app must stay open until the job ends.
			needsDevice: true,
			onReview: onImported,
			queryClient,
			run: ({ onProgress }) =>
				dataService.creditCardImports.createBatch({
					creditCardId,
					files: importFiles,
					onImported: summary => {
						if (importIdentity && getCurrentCacheIdentity() === importIdentity)
							upsertPendingCreditCardImport(queryClient, importIdentity, summary);
					},
					onProgress,
					onUnconfirmed: () => {
						if (importIdentity && getCurrentCacheIdentity() === importIdentity)
							void refreshPendingCreditCardImports(queryClient, importIdentity).catch(
								() => undefined,
							);
					},
					password: importPassword,
					provider,
					statementId: importStatementId,
				}),
			scopeId: creditCardId,
		});
		// The import keeps running in the background; progress and errors are reported by toast.
		if (started) onOpenChange(false);
		else setSubmitting(false);
	};

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Importar fatura</DialogTitle>
					<DialogDescription>
						{cardPreset
							? "Selecione o PDF da fatura e revise as compras antes de aprovar."
							: "Selecione a instituição da fatura e revise as compras antes de aprovar."}
					</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div className="grid gap-4">
						{!cardPreset && (
							<>
								<CustomSelect
									isLoading={institutions.isPending || accounts.isPending}
									label="Instituição"
									onValueChange={value => {
										setInstitutionId(value);
										const card = cards.find(card => card.id === creditCardId);
										if (
											!card ||
											getCreditCardImportInstitution(card, accountList)?.id !== value
										)
											setCreditCardId("");
									}}
									options={(institutions.data ?? [])
										.filter(institution => getCreditCardImportProvider(institution))
										.map(institutionOption)}
									placeholder="Selecione a instituição"
									required
									searchable
									sortOptions={false}
									value={institutionId}
								/>
								<CustomSelect
									isLoading={accounts.isPending || institutions.isPending}
									label="Cartão que receberá as compras"
									onValueChange={selectCard}
									options={selectableCards.map(card => ({
										label: ownerLabel(getCreditCardDisplayName(card), card),
										value: card.id,
									}))}
									placeholder="Selecione o cartão"
									required
									searchable
									value={creditCardId}
								/>
							</>
						)}
						<CustomSelect
							isLoading={!!creditCardId && statements.isPending}
							label="Destino do calendário"
							onValueChange={setStatementId}
							options={[
								{
									label: "Identificar pelas datas ou criar nova fatura",
									special: true,
									value: "new",
								},
								...(statements.data ?? [])
									.filter(item => !item.isForecast)
									.map(item => ({
										label: statementLabel(item, statements.data ?? []),
										value: item.id,
									})),
							]}
							placeholder="Ex: Outubro/2024 - vence 08/10"
							searchable
							value={statementId}
						/>
						<StatementFilePicker
							files={files}
							inputId="credit-card-import-file"
							label="Fatura em PDF"
							onFilesChange={value => {
								setFiles(value);
							}}
						/>
						<div className="grid gap-2">
							<Label htmlFor="credit-card-import-password">Senha do PDF</Label>
							<Input
								autoComplete="off"
								id="credit-card-import-password"
								inputMode="numeric"
								name="credit-card-import-password"
								onChange={event => setPassword(event.currentTarget.value)}
								placeholder={creditCardStatementPdfPasswordPlaceholder}
								type="password"
								value={password}
							/>
						</div>
					</div>
				</DialogBody>
				<DialogFooter>
					<Button className="cursor-pointer" onClick={() => onOpenChange(false)} variant="outline">
						Descartar
					</Button>
					<Button
						className="cursor-pointer disabled:cursor-not-allowed"
						disabled={
							submitting ||
							!provider ||
							!selectedCard ||
							!files.length ||
							accounts.isPending ||
							institutions.isPending
						}
						onClick={submit}
					>
						{submitting ? <LuLoaderCircle className="animate-spin" /> : <LuFileUp />} Importar
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
