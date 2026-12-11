import { Link } from "@tanstack/react-router";
import { LuImage, LuMic, LuSparkles, LuX } from "react-icons/lu";
import { AiSuggestionBadge } from "@/components/ui/AiSuggestionBadge";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import {
	type AiEntryCandidate,
	aiEntryFieldLabels,
	type AiEntryKind,
	aiEntryKindLabels,
	type AiEntrySlot,
	type AiEntryValues,
} from "@/lib/ai-entry";
import { AiEntryFlowPanel } from "./AiEntryFlowPanel";
import { aiEntrySlotLabels, useAiEntry } from "./use-ai-entry";

/**
 * "Descrever com IA": turns a sentence, receipt photo or dictation into a draft that PRE-FILLS the
 * host form via `onApply`. Nothing is saved here. Hosts apply kind-specific fields only for `accepts`.
 */
export function AiEntryField({
	accepts,
	appearance = "default",
	onApply,
	onPick,
}: {
	accepts: AiEntryKind[];
	/** `flow` matches the dark step dialogs (new purchase and new transaction). */
	appearance?: "default" | "flow";
	onApply: (values: AiEntryValues) => void;
	/** The user chose one of the candidates of an ambiguous (or typed over an unresolved) target. */
	onPick: (slot: AiEntrySlot, candidate: AiEntryCandidate) => void;
}) {
	const entry = useAiEntry(onApply);
	const { dictation, image, pending, result } = entry;

	if (appearance === "flow") return <AiEntryFlowPanel accepts={accepts} entry={entry} onPick={onPick} />;

	if (entry.status === "loading")
		return (
			<div className="grid gap-2">
				<Skeleton className="h-5 w-40" />
				<Skeleton className="h-9 w-full" />
			</div>
		);
	if (entry.status === "off")
		return (
			<p className="text-muted-foreground flex items-center gap-2 text-xs">
				<LuSparkles className="size-3.5 shrink-0" />
				<span>
					{entry.offReason === "signedOut" ? (
						"Entre na sua conta para descrever lançamentos com IA."
					) : entry.offReason === "unavailable" ? (
						"A assistência por IA não está disponível neste servidor."
					) : (
						<>
							Ative a assistência por IA em{" "}
							<Link className="underline" to="/settings">
								Configurações
							</Link>{" "}
							para descrever lançamentos.
						</>
					)}
				</span>
			</p>
		);

	return (
		<section aria-label="Descrever com IA" className="grid min-w-0 gap-2 rounded-2xl border p-3">
			<div className="flex items-center gap-2 text-sm font-medium">
				<LuSparkles className="size-4" />
				<span>Descrever com IA</span>
				<AiSuggestionBadge />
			</div>
			<div className="flex min-w-0 items-end gap-2">
				<div className="min-w-0 flex-1">
					<FormField
						autoComplete="off"
						id="ai-entry-text"
						label="Descreva o lançamento"
						maxLength={2000}
						name="ai-entry-text"
						onChange={event => entry.setText(event.currentTarget.value)}
						onKeyDown={event => {
							if (event.key !== "Enter") return;
							event.preventDefault();
							if (!entry.isParsing) entry.submit();
						}}
						placeholder="Ex: almoço 35 reais no Nubank ontem"
						type="text"
						value={entry.text}
					/>
				</div>
				{dictation.supported ? (
					<Button
						aria-label={dictation.listening ? "Parar ditado" : "Ditar por voz"}
						aria-pressed={dictation.listening}
						className="cursor-pointer"
						onClick={dictation.listening ? dictation.stop : dictation.start}
						size="icon"
						type="button"
						variant={dictation.listening ? "default" : "outline"}
					>
						<LuMic />
					</Button>
				) : null}
				<label
					aria-label="Anexar foto do recibo"
					className="border-input hover:bg-input/50 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-4xl border"
				>
					<LuImage className="size-4" />
					<input
						accept="image/png,image/jpeg,image/webp"
						className="sr-only"
						onChange={event => {
							const file = event.currentTarget.files?.[0];
							event.currentTarget.value = "";
							if (file) entry.attachImage(file);
						}}
						type="file"
					/>
				</label>
				<Button
					className="cursor-pointer disabled:cursor-not-allowed"
					disabled={!entry.canSubmit}
					onClick={entry.submit}
					type="button"
				>
					{entry.isParsing ? <CatSpinner size={20} /> : <LuSparkles />}
					Preencher
				</Button>
			</div>
			{image ? (
				<div className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
					<span className="min-w-0 flex-1 truncate">Recibo: {image.name}</span>
					<Button
						aria-label="Remover imagem"
						className="cursor-pointer"
						onClick={entry.removeImage}
						size="icon-xs"
						type="button"
						variant="ghost"
					>
						<LuX />
					</Button>
				</div>
			) : null}
			{result ? (
				<div className="grid gap-2 text-xs" role="status">
					{!accepts.includes(result.kind) ? (
						<p className="text-muted-foreground">
							A IA entendeu como {aiEntryKindLabels[result.kind]}; os dados em comum foram
							preenchidos, revise o restante.
						</p>
					) : null}
					{result.filled.length > 0 ? (
						<p className="text-muted-foreground flex flex-wrap items-center gap-1.5">
							<AiSuggestionBadge />
							<span>
								Preenchido: {result.filled.map(field => aiEntryFieldLabels[field]).join(", ")}
								.
							</span>
						</p>
					) : null}
					{pending.map(item => (
						<div className="grid gap-1.5" key={item.slot}>
							<p>
								<strong>{aiEntrySlotLabels(item.slot)}</strong>:{" "}
								{item.status === "AMBIGUOUS"
									? `"${item.text}" corresponde a mais de uma opção. Escolha:`
									: `não encontrei "${item.text}". Selecione manualmente.`}
							</p>
							{item.candidates.length > 0 ? (
								<div className="flex flex-wrap gap-1.5">
									{item.candidates.map(candidate => (
										<Button
											className="cursor-pointer"
											key={candidate.id}
											onClick={() => {
												onPick(item.slot, candidate);
												entry.resolvePending(item.slot);
											}}
											size="xs"
											type="button"
											variant="outline"
										>
											{candidate.name}
										</Button>
									))}
								</div>
							) : null}
						</div>
					))}
					<p className="text-muted-foreground">Revise os campos antes de salvar. Nada foi salvo.</p>
				</div>
			) : null}
		</section>
	);
}
