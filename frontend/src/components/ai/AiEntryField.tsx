import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LuImage, LuLoaderCircle, LuMic, LuSparkles, LuX } from "react-icons/lu";
import { AiSuggestionBadge } from "@/components/ui/AiSuggestionBadge";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Skeleton } from "@/components/ui/Skeleton";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useSpeechDictation } from "@/hooks/use-speech-dictation";
import {
	type AiEntryCandidate,
	aiEntryFieldLabels,
	type AiEntryKind,
	aiEntryKindLabels,
	type AiEntrySlot,
	type AiEntryValues,
	type AiPendingTarget,
	mapAiEntryDraft,
	translateAiError,
} from "@/lib/ai-entry";
import { useAiSettings, usePostAiParseEntry } from "@/lib/api";
import { getLocalDateKey } from "@/lib/date";
import { showToast, useAuthStore } from "@/stores";

const maxImageBytes = 6_000_000;

const slotLabels = (slot: AiEntrySlot) =>
	slot === "account"
		? "Conta"
		: slot === "destinationAccount"
			? "Conta de destino"
			: slot === "card"
				? "Cartão"
				: "Pessoa da dívida";

function readImage(file: File) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

/**
 * "Descrever com IA": turns a sentence, receipt photo or dictation into a draft that PRE-FILLS the
 * host form via `onApply`. Nothing is saved here. Hosts apply kind-specific fields only for `accepts`.
 */
export function AiEntryField({
	accepts,
	onApply,
	onPick,
}: {
	accepts: AiEntryKind[];
	onApply: (values: AiEntryValues) => void;
	/** The user chose one of the candidates of an ambiguous (or typed over an unresolved) target. */
	onPick: (slot: AiEntrySlot, candidate: AiEntryCandidate) => void;
}) {
	const isAuthenticated = useAuthStore(state => state.isAuthenticated);
	const settings = useAiSettings({ enabled: isAuthenticated });
	const parse = usePostAiParseEntry();
	const [text, setText] = useDebouncedInput("", () => undefined);
	const [image, setImage] = useState<{ dataUrl: string; name: string } | null>(null);
	const [result, setResult] = useState<AiEntryValues | null>(null);
	const [pending, setPending] = useState<AiPendingTarget[]>([]);
	const dictation = useSpeechDictation(transcript =>
		setText(current => (current ? `${current} ${transcript}` : transcript)),
	);

	if (isAuthenticated && settings.isPending)
		return (
			<div className="grid gap-2">
				<Skeleton className="h-5 w-40" />
				<Skeleton className="h-9 w-full" />
			</div>
		);
	if (!isAuthenticated || !settings.data?.available || !settings.data.enabled)
		return (
			<p className="text-muted-foreground flex items-center gap-2 text-xs">
				<LuSparkles className="size-3.5 shrink-0" />
				<span>
					{!isAuthenticated ? (
						"Entre na sua conta para descrever lançamentos com IA."
					) : settings.data?.available === false ? (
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

	const submit = () => {
		const sentence = text.trim();
		if (!sentence && !image) return;
		parse.mutate(
			{
				body: {
					image: image?.dataUrl,
					text: sentence || "Recibo em anexo",
					timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
					today: getLocalDateKey(),
				},
			},
			{
				onError: error => showToast(translateAiError(error), "negative"),
				onSuccess: draft => {
					const values = mapAiEntryDraft(draft);
					setResult(values);
					setPending(values.pending);
					onApply(values);
				},
			},
		);
	};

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
						onChange={event => setText(event.currentTarget.value)}
						onKeyDown={event => {
							if (event.key !== "Enter") return;
							event.preventDefault();
							if (!parse.isPending) submit();
						}}
						placeholder="Ex: almoço 35 reais no Nubank ontem"
						type="text"
						value={text}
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
							if (!file) return;
							if (file.size > maxImageBytes) {
								showToast("A imagem é grande demais. Use uma de até 6 MB.", "negative");
								return;
							}
							readImage(file).then(
								dataUrl => setImage({ dataUrl, name: file.name }),
								() => showToast("Não foi possível ler a imagem.", "negative"),
							);
						}}
						type="file"
					/>
				</label>
				<Button
					className="cursor-pointer disabled:cursor-not-allowed"
					disabled={parse.isPending || (!text.trim() && !image)}
					onClick={submit}
					type="button"
				>
					{parse.isPending ? <LuLoaderCircle className="animate-spin" /> : <LuSparkles />}
					Preencher
				</Button>
			</div>
			{image ? (
				<div className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
					<span className="min-w-0 flex-1 truncate">Recibo: {image.name}</span>
					<Button
						aria-label="Remover imagem"
						className="cursor-pointer"
						onClick={() => setImage(null)}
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
								<strong>{slotLabels(item.slot)}</strong>:{" "}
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
												setPending(current =>
													current.filter(other => other.slot !== item.slot),
												);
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
