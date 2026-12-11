import { useState } from "react";
import { LuArrowLeftRight, LuCircleAlert, LuX } from "react-icons/lu";
import { DialogBody } from "@/components/ui/Dialog";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { cn } from "@/lib/utils";
import { SuggestionSideCard } from "./SuggestionSideCard";
import { TimeGapBadge } from "./TimeGapBadge";
import { timeGap } from "./transfer-suggestion-display";
import type { TransferSuggestionPair } from "./types";

const footerButton =
	"flex h-[42px] w-full cursor-pointer items-center justify-center gap-[7px] rounded-[12px] px-3.5 text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,filter] disabled:cursor-not-allowed disabled:opacity-55";
const outlineButton = "border border-white/10 bg-white/4";

/** Both sides of the pair with Cancelar, Recusar (confirmed inline) and Combinar. */
export function SuggestionDecision({
	onAccept,
	onCancel,
	onReject,
	pair,
	pending,
}: {
	onAccept: () => void;
	onCancel: () => void;
	onReject: () => void;
	pair: TransferSuggestionPair;
	pending: "accept" | "reject" | null;
}) {
	const [rejecting, setRejecting] = useState(false);
	const gap = timeGap(pair.transaction.time, pair.counterpart.time);
	const busy = pending !== null;
	return (
		<>
			<DialogBody className="m-0 min-h-0 flex-1">
				<div className="flex [animation:zgRise_.4s_.06s_cubic-bezier(.22,.8,.3,1)_both] flex-col gap-2 px-[22px] pt-[18px] pb-5">
					<SuggestionSideCard transaction={pair.transaction} />
					<div className="flex items-center gap-2.5 px-1.5">
						<span className="h-px flex-1 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,.14))]" />
						<span aria-label="Possível transferência" className="contents" role="img">
							<AuroraTile className="!rounded-full" size={32}>
								<LuArrowLeftRight className="size-[15px]" />
							</AuroraTile>
						</span>
						<TimeGapBadge {...gap} />
						<span className="h-px flex-1 bg-[linear-gradient(90deg,rgba(255,255,255,.14),transparent)]" />
					</div>
					<SuggestionSideCard transaction={pair.counterpart} />
				</div>
			</DialogBody>
			{rejecting ? (
				<div
					className="mx-[22px] mb-3.5 flex shrink-0 [animation:zgRise_.25s_ease_both] items-center gap-2.5 rounded-[12px] border border-[rgba(251,113,133,.3)] bg-[rgba(251,113,133,.08)] px-3 py-2.5 text-[13px] font-semibold text-[#fecdd3]"
					role="alert"
				>
					<LuCircleAlert aria-hidden="true" className="size-4 shrink-0" />
					Nunca sugerir este par novamente?
				</div>
			) : null}
			<div
				className="grid shrink-0 grid-cols-1 gap-2 border-t border-white/7 bg-white/2 px-[22px] py-3.5 max-sm:pb-6 sm:grid-cols-[1fr_1fr_1.2fr]"
				data-slot="dialog-footer"
			>
				<button
					className={cn(footerButton, outlineButton, "text-[#e4e4ee] hover:bg-white/10")}
					disabled={busy}
					onClick={rejecting ? () => setRejecting(false) : onCancel}
					type="button"
				>
					{rejecting ? "Voltar" : "Cancelar"}
				</button>
				{rejecting ? (
					<button
						className={cn(
							footerButton,
							"border border-white/20 bg-[oklch(0.58_0.2_15)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.2)] hover:brightness-110",
						)}
						disabled={busy}
						onClick={onReject}
						type="button"
					>
						{pending === "reject" ? (
							<CatSpinner />
						) : (
							<LuX aria-hidden="true" className="size-4" />
						)}
						{pending === "reject" ? "Recusando…" : "Confirmar"}
					</button>
				) : (
					<button
						className={cn(
							footerButton,
							outlineButton,
							"text-[#f4f4f8] hover:border-[rgba(251,113,133,.35)] hover:bg-[rgba(251,113,133,.14)]",
						)}
						disabled={busy}
						onClick={() => setRejecting(true)}
						type="button"
					>
						<LuX aria-hidden="true" className="size-4" />
						Recusar
					</button>
				)}
				<button
					className={cn(
						footerButton,
						"border border-white/22 bg-[oklch(0.55_0.21_285)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25)] hover:brightness-110",
					)}
					disabled={busy}
					onClick={onAccept}
					type="button"
				>
					{pending === "accept" ? (
						<CatSpinner />
					) : (
						<LuArrowLeftRight aria-hidden="true" className="size-4" />
					)}
					{pending === "accept" ? "Combinando…" : "Combinar"}
				</button>
			</div>
		</>
	);
}
