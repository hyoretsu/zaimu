import { useState } from "react";
import { LuCheck } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { GlassDialogContent, GlassDialogHeader } from "@/components/ui/GlassDialog";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import { CardFormFlow } from "./CardFormFlow";

/**
 * Registers a credit card in three steps (card, identity, payment) with a live preview of the card face. A modal on
 * larger screens and a bottom sheet on phones.
 */
export function CreateCreditCardDialog({
	onCreated,
	onOpenChange,
	open,
}: {
	/** Receives the financial account of each registered card. */
	onCreated?: (accountId: string) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [session, setSession] = useState(0);
	const [saved, setSaved] = useState<string | null>(null);
	const restart = () => {
		setSaved(null);
		setSession(current => current + 1);
	};
	useDialogCloseReset(open, restart);
	const close = () => onOpenChange(false);

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<GlassDialogContent className="max-sm:h-[calc(var(--visible-viewport-height,100dvh)-52px)] max-sm:max-h-none sm:h-[min(820px,calc(var(--visible-viewport-height,100dvh)-48px))]">
				<GlassDialogHeader
					description={saved ? "Tudo certo." : "Configure os dados do cartão de crédito."}
					title="Cadastrar cartão"
				/>
				{saved ? (
					<div className="flex flex-1 flex-col items-center justify-center gap-[18px] px-[22px] py-7 text-center">
						<span
							className="flex size-16 items-center justify-center rounded-full bg-[rgba(34,227,154,.14)] text-[#22e39a]"
							style={{
								animation: "zPop .6s cubic-bezier(.34,1.56,.64,1)",
								boxShadow: "0 0 0 8px rgba(34,227,154,.06)",
							}}
						>
							<LuCheck aria-hidden="true" className="size-7" strokeWidth={3} />
						</span>
						<div className="flex flex-col gap-1.5" style={{ animation: "zcFade .4s .15s both" }}>
							<h3 className="m-0 text-lg font-extrabold tracking-[-0.02em]">
								Cartão cadastrado
							</h3>
							<p className="m-0 text-[13px] text-[#a3a3b4]">{saved}</p>
						</div>
						<div className="flex gap-2" style={{ animation: "zcFade .4s .25s both" }}>
							<Button onClick={restart} size="2xl" type="button" variant="outline">
								Cadastrar outro
							</Button>
							<Button onClick={close} size="2xl" type="button">
								Concluir
							</Button>
						</div>
					</div>
				) : (
					<CardFormFlow
						key={session}
						onDiscard={close}
						onSaved={(summary, accountId) => {
							setSaved(summary);
							onCreated?.(accountId);
						}}
					/>
				)}
			</GlassDialogContent>
		</Dialog>
	);
}
