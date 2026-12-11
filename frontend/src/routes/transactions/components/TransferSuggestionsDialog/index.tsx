import { useEffect, useRef, useState } from "react";
import { LuArrowLeft, LuArrowLeftRight } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import {
	GlassDialogContent,
	GlassDialogHeader,
	glassHeaderButton,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { SuggestionDecision } from "./SuggestionDecision";
import { SuggestionPairCard } from "./SuggestionPairCard";
import { SuggestionResult } from "./SuggestionResult";
import { formatPairCount, pairKey, sortPairsNewestFirst } from "./transfer-suggestion-display";
import type { TransferSuggestionOutcome, TransferSuggestionPair } from "./types";

export type { TransferSuggestionPair } from "./types";

/** How long the result screen stays before returning to the list (or closing when no pair is left). */
const RESULT_DURATION = 2300;

type Step =
	| { kind: "list" }
	| { kind: "decide"; pair: TransferSuggestionPair }
	| { kind: "result"; outcome: TransferSuggestionOutcome; pair: TransferSuggestionPair };

/**
 * Suggested transfers in one glass dialog: the list of pairs, the decision on one pair, and an animated result
 * after combining or refusing it.
 */
export function TransferSuggestionsDialog({
	error,
	isPending,
	onAccept,
	onOpenChange,
	onReject,
	onRetry,
	open,
	suggestions,
}: {
	error?: string;
	isPending: boolean;
	onAccept: (pair: TransferSuggestionPair) => Promise<unknown>;
	onOpenChange: (open: boolean) => void;
	onReject: (pair: TransferSuggestionPair) => Promise<unknown>;
	onRetry: () => void;
	open: boolean;
	suggestions: TransferSuggestionPair[];
}) {
	const [step, setStep] = useState<Step>({ kind: "list" });
	const [pending, setPending] = useState<"accept" | "reject" | null>(null);
	const remaining = useRef(suggestions.length);
	remaining.current = suggestions.length;

	useEffect(() => {
		if (!open) {
			setStep({ kind: "list" });
			setPending(null);
		}
	}, [open]);

	useEffect(() => {
		if (step.kind !== "result") return;
		const timer = setTimeout(() => {
			// The settled pair already left the refreshed list; close when nothing is left to review.
			if (remaining.current > 0) setStep({ kind: "list" });
			else onOpenChange(false);
		}, RESULT_DURATION);
		return () => clearTimeout(timer);
	}, [onOpenChange, step]);

	const settle = async (pair: TransferSuggestionPair, outcome: TransferSuggestionOutcome) => {
		setPending(outcome === "accepted" ? "accept" : "reject");
		try {
			await (outcome === "accepted" ? onAccept(pair) : onReject(pair));
			setStep({ kind: "result", outcome, pair });
		} catch {
			// The mutation already reported the failure; keep the decision open for another try.
		} finally {
			setPending(null);
		}
	};

	const listing = step.kind === "list";
	const sorted = sortPairsNewestFirst(suggestions);
	return (
		<Dialog onOpenChange={next => (pending ? undefined : onOpenChange(next))} open={open}>
			<GlassDialogContent width={576}>
				<GlassDialogHeader
					actions={
						listing ? null : (
							<button
								aria-label="Voltar às sugestões"
								className={glassHeaderButton}
								disabled={pending !== null}
								onClick={() => setStep({ kind: "list" })}
								title="Voltar às sugestões"
								type="button"
							>
								<LuArrowLeft aria-hidden="true" className="size-4" />
							</button>
						)
					}
					badge={
						listing && !isPending && !error ? (
							<span className="inline-flex h-[22px] items-center rounded-full border border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.2_285/.16)] px-[9px] text-xs font-bold text-[oklch(0.85_0.1_285)] tabular-nums">
								{formatPairCount(suggestions.length)}
							</span>
						) : null
					}
					closeDisabled={pending !== null}
					description={
						listing
							? "Confira os pares encontrados antes de confirmar uma transferência."
							: "Confira a transação e sua possível transferência."
					}
					icon={<LuArrowLeftRight className="size-[18px]" />}
					title={listing ? "Transferências sugeridas" : "Transferência sugerida"}
				/>
				{step.kind === "list" ? (
					<DialogBody className="m-0 min-h-0 flex-1 sm:max-h-[600px]">
						<div className="flex flex-col gap-2.5 px-[22px] pt-[18px] pb-[22px] max-sm:pb-8">
							{isPending ? (
								<div
									aria-label="Carregando sugestões"
									className="flex flex-col gap-2.5"
									role="status"
								>
									{[0, 1, 2].map(key => (
										<Skeleton
											className="h-[196px] w-full rounded-[18px] bg-white/6"
											key={key}
										/>
									))}
								</div>
							) : error ? (
								<div className="text-sm text-[#c4c4d2]" role="alert">
									<p className="m-0">{error}</p>
									<ActionGroup>
										<button
											className={`${glassSecondaryButton} mt-3`}
											onClick={onRetry}
											type="button"
										>
											Tentar novamente
										</button>
									</ActionGroup>
								</div>
							) : sorted.length === 0 ? (
								<p className="m-0 text-sm text-[#8b8b9e]">Nenhuma transferência sugerida.</p>
							) : (
								sorted.map((pair, index) => (
									<SuggestionPairCard
										index={index}
										key={pairKey(pair)}
										onView={() => setStep({ kind: "decide", pair })}
										pair={pair}
									/>
								))
							)}
						</div>
					</DialogBody>
				) : step.kind === "decide" ? (
					<SuggestionDecision
						key={pairKey(step.pair)}
						onAccept={() => void settle(step.pair, "accepted")}
						onCancel={() => onOpenChange(false)}
						onReject={() => void settle(step.pair, "rejected")}
						pair={step.pair}
						pending={pending}
					/>
				) : (
					<SuggestionResult key={pairKey(step.pair)} outcome={step.outcome} pair={step.pair} />
				)}
			</GlassDialogContent>
		</Dialog>
	);
}
