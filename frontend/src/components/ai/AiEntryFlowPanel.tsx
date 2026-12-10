import { Link } from "@tanstack/react-router";
import { LuCheck, LuImage, LuLoaderCircle, LuMic, LuSparkles, LuTriangleAlert, LuX } from "react-icons/lu";
import {
	flowPrimaryButton,
	flowPrimaryButtonStyle,
} from "@/components/transactions/NewTransactionDialog/flow-styles";
import {
	type AiEntryCandidate,
	aiEntryFieldLabels,
	type AiEntryKind,
	aiEntryKindLabels,
	type AiEntrySlot,
} from "@/lib/ai-entry";
import { cn } from "@/lib/utils";
import { aiEntrySlotLabels, type useAiEntry } from "./use-ai-entry";

const VIOLET = "oklch(0.76 0.17 285)";

const iconButton =
	"flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-[#a3a3b4] transition-colors hover:bg-white/8 hover:text-[#f4f4f8]";

function SparkTile({ size = 30 }: { size?: number }) {
	return (
		<span
			aria-hidden="true"
			className="flex shrink-0 items-center justify-center rounded-[10px]"
			style={{
				background: "oklch(0.55 0.21 285 / .22)",
				border: "1px solid oklch(0.7 0.18 285 / .3)",
				color: VIOLET,
				height: size,
				width: size,
			}}
		>
			<LuSparkles className="size-3.5" />
		</span>
	);
}

/** "Descrever com IA" in the dark glass of the step dialogs; behavior lives in `useAiEntry`. */
export function AiEntryFlowPanel({
	accepts,
	entry,
	onPick,
}: {
	accepts: AiEntryKind[];
	entry: ReturnType<typeof useAiEntry>;
	onPick: (slot: AiEntrySlot, candidate: AiEntryCandidate) => void;
}) {
	const { dictation, image, pending, result } = entry;

	if (entry.status === "loading")
		return (
			<div
				aria-label="Carregando assistência por IA"
				className="h-[108px] animate-pulse rounded-[18px] border border-white/7 bg-white/3"
				role="status"
			/>
		);

	if (entry.status === "off")
		return (
			<div className="flex min-w-0 items-center gap-3 rounded-[16px] border border-white/8 bg-white/3 px-3 py-2.5">
				<SparkTile size={28} />
				<p className="m-0 min-w-0 text-[13px] leading-snug text-[#a3a3b4]">
					{entry.offReason === "signedOut" ? (
						"Entre na sua conta para descrever lançamentos com IA."
					) : entry.offReason === "unavailable" ? (
						"A assistência por IA não está disponível neste servidor."
					) : (
						<>
							Ative a assistência por IA em{" "}
							<Link
								className="font-semibold underline decoration-[oklch(0.76_0.17_285/.5)] underline-offset-2"
								style={{ color: VIOLET }}
								to="/settings"
							>
								Configurações
							</Link>{" "}
							para descrever lançamentos.
						</>
					)}
				</p>
			</div>
		);

	return (
		<section
			aria-label="Descrever com IA"
			className="relative flex min-w-0 flex-col gap-3 overflow-hidden rounded-[18px] border p-3.5"
			style={{
				background:
					"radial-gradient(120% 140% at 0% 0%, oklch(0.55 0.21 285 / .2), transparent 55%), linear-gradient(180deg,rgba(255,255,255,.04),rgba(255,255,255,.015))",
				borderColor: "oklch(0.7 0.18 285 / .24)",
				boxShadow: "inset 0 1px 0 rgba(255,255,255,.07)",
			}}
		>
			<div className="flex min-w-0 items-center gap-2.5">
				<SparkTile />
				<div className="flex min-w-0 flex-1 flex-col">
					<span className="text-[13px] font-bold text-[#f4f4f8]">Descrever com IA</span>
					<span className="text-xs leading-snug text-[#8b8b9e]">
						Escreva, dite ou anexe o recibo. Nada é salvo sem você.
					</span>
				</div>
			</div>
			<div className="flex min-w-0 items-center gap-2">
				<div className="relative min-w-0 flex-1">
					<input
						aria-label="Descreva o lançamento"
						autoComplete="off"
						className="h-11 w-full min-w-0 rounded-[14px] border border-white/10 bg-black/25 pl-3.5 text-sm text-[#f4f4f8] transition-colors outline-none placeholder:text-[#6b6b7e] focus:border-[oklch(0.7_0.18_285/.6)]"
						id="ai-entry-text"
						maxLength={2000}
						name="ai-entry-text"
						onChange={event => entry.setText(event.currentTarget.value)}
						onKeyDown={event => {
							if (event.key !== "Enter") return;
							event.preventDefault();
							if (!entry.isParsing) entry.submit();
						}}
						placeholder="Ex: almoço 35 reais no Nubank ontem"
						style={{ paddingRight: dictation.supported ? 76 : 44 }}
						type="text"
						value={entry.text}
					/>
					<span className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-0.5">
						{dictation.supported ? (
							<button
								aria-label={dictation.listening ? "Parar ditado" : "Ditar por voz"}
								aria-pressed={dictation.listening}
								className={cn(
									iconButton,
									dictation.listening &&
										"animate-pulse bg-[oklch(0.55_0.21_285/.3)] text-[#f4f4f8] hover:bg-[oklch(0.55_0.21_285/.4)]",
								)}
								onClick={dictation.listening ? dictation.stop : dictation.start}
								type="button"
							>
								<LuMic className="size-4" />
							</button>
						) : null}
						<label aria-label="Anexar foto do recibo" className={iconButton}>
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
					</span>
				</div>
				<button
					aria-label="Preencher com IA"
					className={cn(flowPrimaryButton, "w-11 shrink-0 px-0 sm:w-auto sm:px-3.5")}
					disabled={!entry.canSubmit}
					onClick={entry.submit}
					style={flowPrimaryButtonStyle(entry.canSubmit)}
					type="button"
				>
					{entry.isParsing ? (
						<LuLoaderCircle aria-hidden="true" className="size-4 animate-spin" />
					) : (
						<LuSparkles aria-hidden="true" className="size-4" />
					)}
					<span className="max-sm:sr-only">Preencher</span>
				</button>
			</div>
			{image ? (
				<span className="flex max-w-full min-w-0 items-center gap-2 self-start rounded-full border border-white/10 bg-white/5 py-1 pr-1 pl-2.5 text-xs text-[#c4c4d2]">
					<LuImage aria-hidden="true" className="size-3.5 shrink-0" style={{ color: VIOLET }} />
					<span className="min-w-0 truncate">Recibo: {image.name}</span>
					<button
						aria-label="Remover imagem"
						className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8b9e] transition-colors hover:bg-white/10 hover:text-[#f4f4f8]"
						onClick={entry.removeImage}
						type="button"
					>
						<LuX className="size-3.5" />
					</button>
				</span>
			) : null}
			{result ? (
				<div
					className="flex flex-col gap-2 border-t border-white/7 pt-3 text-xs"
					role="status"
					style={{ animation: "zcFade .3s ease" }}
				>
					{!accepts.includes(result.kind) ? (
						<p className="m-0 flex items-start gap-2 text-[#fbbf24]">
							<LuTriangleAlert aria-hidden="true" className="mt-px size-3.5 shrink-0" />
							<span>
								A IA entendeu como {aiEntryKindLabels[result.kind]}; os dados em comum foram
								preenchidos, revise o restante.
							</span>
						</p>
					) : null}
					{result.filled.length > 0 ? (
						<div className="flex flex-wrap items-center gap-1.5">
							<LuCheck
								aria-hidden="true"
								className="size-3.5 shrink-0"
								style={{ color: VIOLET }}
							/>
							<span className="text-[#a3a3b4]">Preenchido:</span>
							{result.filled.map(field => (
								<span
									className="rounded-full px-2 py-0.5 font-semibold text-[#e4e4ee]"
									key={field}
									style={{
										background: "oklch(0.55 0.21 285 / .16)",
										border: "1px solid oklch(0.7 0.18 285 / .25)",
									}}
								>
									{aiEntryFieldLabels[field]}
								</span>
							))}
						</div>
					) : null}
					{pending.map(item => (
						<div
							className="flex flex-col gap-2 rounded-[12px] border border-white/8 bg-white/3 p-2.5"
							key={item.slot}
						>
							<p className="m-0 text-[#c4c4d2]">
								<strong className="text-[#f4f4f8]">{aiEntrySlotLabels(item.slot)}</strong>:{" "}
								{item.status === "AMBIGUOUS"
									? `"${item.text}" corresponde a mais de uma opção. Escolha:`
									: `não encontrei "${item.text}". Selecione manualmente.`}
							</p>
							{item.candidates.length > 0 ? (
								<div className="flex flex-wrap gap-1.5">
									{item.candidates.map(candidate => (
										<button
											className="h-8 cursor-pointer rounded-full border border-white/12 bg-white/5 px-3 text-xs font-semibold text-[#e4e4ee] transition-colors hover:border-[oklch(0.7_0.18_285/.5)] hover:bg-[oklch(0.55_0.21_285/.16)]"
											key={candidate.id}
											onClick={() => {
												onPick(item.slot, candidate);
												entry.resolvePending(item.slot);
											}}
											type="button"
										>
											{candidate.name}
										</button>
									))}
								</div>
							) : null}
						</div>
					))}
					<p className="m-0 text-[#75758a]">Revise os campos antes de salvar. Nada foi salvo.</p>
				</div>
			) : null}
		</section>
	);
}
