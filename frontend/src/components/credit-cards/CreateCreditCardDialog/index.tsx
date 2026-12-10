import { useState } from "react";
import { LuCheck, LuX } from "react-icons/lu";
import { ACCENT } from "@/components/transactions/NewTransactionDialog/transaction-kinds";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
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
			<DialogContent
				className="dark gap-0 rounded-[28px] border border-white/9 p-0 text-[#f4f4f8] ring-0 max-sm:top-[52px] max-sm:bottom-0 max-sm:max-h-none max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:border-b-0 sm:h-[min(820px,calc(var(--visible-viewport-height,100dvh)-48px))] sm:max-w-[500px]"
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
						<div className="flex min-w-0 flex-1 flex-col gap-[3px]">
							<DialogTitle className="text-[19px] leading-tight font-extrabold tracking-[-0.02em]">
								Cadastrar cartão
							</DialogTitle>
							<DialogDescription className="text-[13px] text-[#8b8b9e]">
								{saved ? "Tudo certo." : "Configure os dados do cartão de crédito."}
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
							<button
								className="h-11 cursor-pointer rounded-[13px] border border-white/12 bg-white/6 px-4 text-sm font-semibold text-[#f4f4f8] transition-colors hover:bg-white/10"
								onClick={restart}
								type="button"
							>
								Cadastrar outro
							</button>
							<button
								className="h-11 cursor-pointer rounded-[13px] border border-white/22 px-[18px] text-sm font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25)]"
								onClick={close}
								style={{ background: ACCENT }}
								type="button"
							>
								Concluir
							</button>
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
			</DialogContent>
		</Dialog>
	);
}
