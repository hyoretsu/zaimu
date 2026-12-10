import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
	LuCalendarCheck,
	LuEye,
	LuEyeOff,
	LuFileUp,
	LuInfo,
	LuLoaderCircle,
	LuLock,
	LuReceiptText,
	LuX,
} from "react-icons/lu";
import { FieldLabel } from "@/components/transactions/NewTransactionDialog/FieldLabel";
import { OptionPicker, type PickerOption } from "@/components/transactions/NewTransactionDialog/OptionPicker";
import { ACCENT } from "@/components/transactions/NewTransactionDialog/transaction-kinds";
import { useAccountOptions } from "@/components/transactions/NewTransactionDialog/use-account-options";
import {
	Dialog,
	DialogBody,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import type { CreditCard } from "@/lib/api";
import {
	refreshPendingCreditCardImports,
	upsertPendingCreditCardImport,
} from "@/lib/credit-card-import-cache";
import { creditCardStatementPdfPasswordPlaceholder } from "@/lib/credit-card-imports";
import { dataService } from "@/lib/dataService";
import { formatLocalDate, getLocalDateKey } from "@/lib/date";
import { institutionOption } from "@/lib/financial-institution";
import { startImportJob } from "@/lib/import-jobs/start-import-job";
import { resolveInstitutionBrand } from "@/lib/institution-brand";
import { getCurrentCacheIdentity, queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { statementLabel } from "@/lib/statement-label";
import { showToast } from "@/stores";
import {
	getCreditCardImportInstitution,
	getCreditCardImportProvider,
	getSelectableImportCards,
} from "./credit-card-import-institutions";
import { StatementPdfDropzone } from "./StatementPdfDropzone";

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
	const [creditCardId, setCreditCardId] = useState(defaultCardId ?? "");
	const [statementId, setStatementId] = useState("new");
	const statements = useQuery({
		enabled: open && !!creditCardId && identity !== null,
		queryFn: () => dataService.creditCards.getStatements(creditCardId),
		queryKey: [...queryKeys.creditCardStatements.list(identity!, creditCardId), "import-target"],
	});
	const [files, setFiles] = useState<File[]>([]);
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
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
		setShowPassword(false);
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

	const card = useAccountOptions().card;
	const loadingCards = accounts.isPending || institutions.isPending;
	const cardsLoadError = accounts.isError || institutions.isError;
	const retryCards = () => {
		void accounts.refetch();
		void institutions.refetch();
	};
	const accountsById = new Map(accountList.map(account => [account.id, account]));
	const ownedCardsByInstitution = new Map<string, number>();
	for (const item of cards) {
		const id = accountsById.get(item.financialAccountId)?.institution?.id;
		if (id) ownedCardsByInstitution.set(id, (ownedCardsByInstitution.get(id) ?? 0) + 1);
	}
	const institutionOptions: PickerOption[] = (institutions.data ?? [])
		.filter(institution => getCreditCardImportProvider(institution))
		.map(institution => {
			const brand = resolveInstitutionBrand(
				institution.canonicalName,
				institution.name,
				...(institution.aliases ?? []),
			);
			const owned = ownedCardsByInstitution.get(institution.id) ?? 0;
			return {
				avatar: {
					color: brand.color,
					initial: institution.name.charAt(0).toUpperCase(),
					logoUrl: institution.logoUrl || brand.logoUrl,
				},
				description: owned
					? `${owned} ${owned === 1 ? "cartão seu" : "cartões seus"}`
					: "Nenhum cartão seu ainda",
				keywords: institutionOption(institution).keywords,
				label: institution.name,
				value: institution.id,
			};
		});
	const cardOption = (item: CreditCard): PickerOption => {
		const option = card(item, accountsById.get(item.financialAccountId));
		return {
			...option,
			description: [
				item.lastFourDigits ? `•••• ${item.lastFourDigits}` : null,
				`Fecha dia ${item.statementDay} · vence dia ${item.dueDay}`,
			]
				.filter(Boolean)
				.join(" · "),
		};
	};
	const cardOptions = (presetCard ? [presetCard] : selectableCards).map(cardOption);
	const today = getLocalDateKey();
	const statementOptions: PickerOption[] = [
		{
			avatar: { color: "#38bdf8", icon: LuCalendarCheck },
			description: "Recomendado · cada compra vai para a fatura das suas datas",
			label: "Identificar pelas datas ou criar nova fatura",
			special: true,
			value: "new",
		},
		...(statements.data ?? [])
			.filter(item => !item.isForecast)
			.map(item => ({
				avatar: { color: "#a78bfa", icon: LuReceiptText },
				description: `Vence ${formatLocalDate(item.dueDate)} · ${
					item.isPaid ? "Paga" : item.statementDate.slice(0, 10) <= today ? "Fechada" : "Aberta"
				}`,
				label: statementLabel(item, statements.data ?? []),
				value: item.id,
			})),
	];
	const missing = [
		!provider && "instituição",
		!selectedCard && "cartão",
		!files.length && "PDF da fatura",
	].filter(Boolean);
	const ready = !missing.length && !loadingCards && !cardsLoadError;

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent
				className="dark gap-0 rounded-[28px] border border-white/9 p-0 text-[#f4f4f8] ring-0 max-sm:top-[calc(var(--visible-viewport-center,50dvh)-var(--visible-viewport-height,100dvh)/2+52px)] max-sm:h-[calc(var(--visible-viewport-height,100dvh)-52px)] max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:border-b-0 sm:max-h-[min(820px,calc(var(--visible-viewport-height,100dvh)-48px))] sm:max-w-[500px]"
				showCloseButton={false}
				style={{
					background: "rgba(20,20,26,.97)",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.06),0 40px 80px -30px rgba(0,0,0,.9)",
				}}
			>
				<div aria-hidden="true" className="flex justify-center pt-2.5 sm:hidden">
					<span className="h-1 w-10 rounded-full bg-white/18" />
				</div>
				<DialogHeader className="px-[22px] pt-[22px]">
					<div className="flex min-w-0 items-start gap-3.5">
						<span
							aria-hidden="true"
							className="flex size-[42px] shrink-0 items-center justify-center rounded-[13px] border border-[oklch(0.7_0.18_285/.38)] bg-[oklch(0.6_0.2_285/.2)] text-[oklch(0.8_0.15_285)]"
						>
							<LuFileUp className="size-[19px]" />
						</span>
						<div className="flex min-w-0 flex-1 flex-col gap-[3px]">
							<DialogTitle className="text-[19px] leading-tight font-extrabold tracking-[-0.02em]">
								Importar fatura
							</DialogTitle>
							<DialogDescription className="text-[13px] text-[#8b8b9e]">
								{cardPreset
									? "Selecione o PDF da fatura e revise as compras antes de aprovar."
									: "Selecione a instituição da fatura e revise as compras antes de aprovar."}
							</DialogDescription>
						</div>
						<DialogClose asChild>
							<button
								aria-label="Fechar"
								className="flex size-[38px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/4 text-[#c4c4d2] transition-colors hover:bg-white/10"
								type="button"
							>
								<LuX aria-hidden="true" className="size-4" />
							</button>
						</DialogClose>
					</div>
				</DialogHeader>
				<DialogBody className="m-0 min-h-0 flex-1">
					<div className="flex flex-col gap-5 px-[22px] py-5">
						{cardPreset ? (
							<OptionPicker
								id="credit-card-import-card"
								label="Cartão que receberá as compras"
								loadError={cardsLoadError}
								loading={loadingCards}
								locked="Aberto a partir deste cartão"
								onRetry={retryCards}
								onValueChange={selectCard}
								options={cardOptions}
								placeholder="Selecione o cartão"
								value={creditCardId}
							/>
						) : (
							<>
								<OptionPicker
									emptyDescription="Só aparecem as que aceitam importação"
									id="credit-card-import-institution"
									label="Instituição"
									loadError={cardsLoadError}
									loading={loadingCards}
									onRetry={retryCards}
									onValueChange={value => {
										setInstitutionId(value);
										setStatementId("new");
										const card = cards.find(card => card.id === creditCardId);
										if (
											!card ||
											getCreditCardImportInstitution(card, accountList)?.id !== value
										)
											setCreditCardId("");
									}}
									options={institutionOptions}
									placeholder="Selecione a instituição"
									required
									searchable
									value={institutionId}
								/>
								<OptionPicker
									emptyDescription={
										!institutionId
											? "Escolha a instituição para ver os cartões dela"
											: selectableCards.length
												? `${selectableCards.length} ${selectableCards.length === 1 ? "cartão" : "cartões"} desta instituição`
												: "Nenhum cartão seu desta instituição"
									}
									id="credit-card-import-card"
									label="Cartão que receberá as compras"
									loadError={cardsLoadError}
									loading={loadingCards}
									locked={institutionId ? undefined : "Escolha a instituição primeiro"}
									onRetry={retryCards}
									onValueChange={selectCard}
									options={cardOptions}
									placeholder="Selecione o cartão"
									required
									searchable
									value={creditCardId}
								/>
							</>
						)}
						<OptionPicker
							id="credit-card-import-statement"
							label="Destino do calendário"
							loadError={statements.isError}
							loading={!!creditCardId && statements.isPending}
							onRetry={() => void statements.refetch()}
							onValueChange={setStatementId}
							options={statementOptions}
							placeholder="Ex: Outubro/2024 - vence 08/10"
							searchable
							value={statementId}
						/>
						<StatementPdfDropzone
							files={files}
							inputId="credit-card-import-file"
							onFilesChange={setFiles}
						/>
						<div className="flex min-w-0 flex-col gap-2">
							<FieldLabel
								htmlFor="credit-card-import-password"
								trailing={
									<span className="text-xs text-[#75758a]">
										Só se o arquivo for protegido
									</span>
								}
							>
								Senha do PDF
							</FieldLabel>
							<div className="relative">
								<LuLock
									aria-hidden="true"
									className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#8b8b9e]"
								/>
								<input
									autoComplete="off"
									className="h-[46px] w-full rounded-[14px] border border-white/9 bg-white/4 pr-12 pl-10 text-sm text-[#f4f4f8] outline-none placeholder:text-[#6b6b7e] focus:border-[oklch(0.7_0.18_285/.6)]"
									id="credit-card-import-password"
									inputMode="numeric"
									name="credit-card-import-password"
									onChange={event => setPassword(event.currentTarget.value)}
									placeholder={creditCardStatementPdfPasswordPlaceholder}
									type={showPassword ? "text" : "password"}
									value={password}
								/>
								<button
									aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
									aria-pressed={showPassword}
									className="absolute top-1/2 right-[5px] flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] text-[#8b8b9e] transition-colors hover:bg-white/8 hover:text-white"
									onClick={() => setShowPassword(shown => !shown)}
									type="button"
								>
									{showPassword ? (
										<LuEyeOff aria-hidden="true" className="size-4" />
									) : (
										<LuEye aria-hidden="true" className="size-4" />
									)}
								</button>
							</div>
						</div>
						<p className="m-0 flex gap-2.5 rounded-[14px] border border-[rgba(56,189,248,.18)] bg-[rgba(56,189,248,.07)] px-3 py-[11px] text-xs leading-[1.45] text-[#b9e6fb]">
							<LuInfo aria-hidden="true" className="mt-px size-4 shrink-0 text-[#7dd3fc]" />O
							PDF é lido neste dispositivo: mantenha o app aberto até a importação terminar.
							Depois você revisa as compras antes de aprovar.
						</p>
					</div>
				</DialogBody>
				<DialogFooter className="flex-col items-stretch gap-3 border-t border-white/7 bg-white/2 px-[22px] pt-3.5 pb-5">
					<span
						aria-live="polite"
						className="flex items-center gap-2 text-xs font-semibold"
						style={{ color: ready ? "#22e39a" : "#a3a3b4", transition: "color .3s" }}
					>
						<span
							className="size-[7px] shrink-0 rounded-full"
							style={{
								background: ready ? "#22e39a" : "#75758a",
								boxShadow: ready ? "0 0 0 4px rgba(34,227,154,.15)" : "none",
								transition: "all .3s",
							}}
						/>
						{ready
							? "Tudo pronto para importar."
							: `Falta: ${missing.join(", ") || "carregar seus cartões"}`}
					</span>
					<div className="flex items-center gap-2">
						<button
							className="flex h-11 cursor-pointer items-center rounded-[13px] border border-white/10 bg-transparent px-3.5 text-sm font-semibold text-[#c4c4d2] transition-colors hover:bg-white/6"
							onClick={() => onOpenChange(false)}
							type="button"
						>
							Descartar
						</button>
						<button
							className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[13px] px-[18px] text-sm font-bold whitespace-nowrap transition-[background,color,transform] duration-200 active:scale-[.97] disabled:cursor-not-allowed"
							disabled={submitting || !ready}
							onClick={submit}
							style={{
								background: ready ? ACCENT : "oklch(0.55 0.21 285 / .3)",
								border: `1px solid rgba(255,255,255,${ready ? ".22" : ".08"})`,
								boxShadow: ready ? "inset 0 1px 0 rgba(255,255,255,.25)" : "none",
								color: ready ? "#fff" : "rgba(255,255,255,.55)",
							}}
							type="button"
						>
							{submitting ? (
								<LuLoaderCircle aria-hidden="true" className="size-4 animate-spin" />
							) : (
								<LuFileUp aria-hidden="true" className="size-4" />
							)}
							{files.length > 1 ? `Importar ${files.length} faturas` : "Importar fatura"}
						</button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
