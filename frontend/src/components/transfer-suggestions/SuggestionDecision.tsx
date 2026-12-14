import { useState } from "react";
import { LuArrowLeftRight, LuCircleAlert, LuX } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { DialogBody } from "@/components/ui/Dialog";
import { AuroraTile, GlassDialogFooter } from "@/components/ui/GlassDialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { SuggestionSideCard } from "./SuggestionSideCard";
import { TimeGapBadge } from "./TimeGapBadge";
import { timeGap } from "./transfer-suggestion-display";
import type { TransferSuggestionPair } from "./types";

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
				<Callout
					className="mx-[22px] mb-3.5 shrink-0 [animation:zgRise_.25s_ease_both] rounded-[12px] px-3 py-2.5 font-semibold"
					role="alert"
				>
					<LuCircleAlert aria-hidden="true" />
					Nunca sugerir este par novamente?
				</Callout>
			) : null}
			<GlassDialogFooter className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.2fr]">
				<Button
					className="w-full"
					disabled={busy}
					onClick={rejecting ? () => setRejecting(false) : onCancel}
					size="xl"
					type="button"
					variant="outline"
				>
					{rejecting ? "Voltar" : "Cancelar"}
				</Button>
				{rejecting ? (
					<Button
						className="w-full"
						disabled={busy}
						onClick={onReject}
						size="xl"
						type="button"
						variant="destructive"
					>
						{pending === "reject" ? (
							<CatSpinner />
						) : (
							<LuX aria-hidden="true" className="size-4" />
						)}
						{pending === "reject" ? "Recusando…" : "Confirmar"}
					</Button>
				) : (
					<Button
						className="w-full hover:border-[rgba(251,113,133,.35)] hover:bg-[rgba(251,113,133,.14)]"
						disabled={busy}
						onClick={() => setRejecting(true)}
						size="xl"
						type="button"
						variant="outline"
					>
						<LuX aria-hidden="true" className="size-4" />
						Recusar
					</Button>
				)}
				<Button className="w-full" disabled={busy} onClick={onAccept} size="xl" type="button">
					{pending === "accept" ? (
						<CatSpinner />
					) : (
						<LuArrowLeftRight aria-hidden="true" className="size-4" />
					)}
					{pending === "accept" ? "Combinando…" : "Combinar"}
				</Button>
			</GlassDialogFooter>
		</>
	);
}
