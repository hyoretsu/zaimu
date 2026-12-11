import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { DialogFooter } from "@/components/ui/Dialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import {
	flowPrimaryButton,
	flowPrimaryButtonStyle,
	flowSecondaryButton as secondaryButton,
} from "./flow-styles";

/** Requirement hint and the step navigation; saving is offered on every step. */
export function FlowFooter({
	canSave,
	hint,
	nextLabel,
	onBack,
	onDiscard,
	onNext,
	pending,
	saveLabel,
}: {
	canSave: boolean;
	hint: string;
	nextLabel?: string;
	onBack?: () => void;
	onDiscard: () => void;
	onNext?: () => void;
	pending: boolean;
	saveLabel: string;
}) {
	return (
		<DialogFooter className="flex-col items-stretch gap-3 border-t border-white/7 bg-white/2 px-[22px] pt-3.5 pb-5">
			<span
				aria-live="polite"
				className="flex items-center gap-2 text-xs font-semibold"
				style={{ color: canSave ? "#22e39a" : "#a3a3b4", transition: "color .3s" }}
			>
				<span
					className="size-[7px] shrink-0 rounded-full"
					style={{
						background: canSave ? "#22e39a" : "#75758a",
						boxShadow: canSave ? "0 0 0 4px rgba(34,227,154,.15)" : "none",
						transition: "all .3s",
					}}
				/>
				{hint}
			</span>
			<div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
				{onBack ? (
					<button className={secondaryButton} onClick={onBack} type="button">
						<LuChevronLeft aria-hidden="true" className="size-4" />
						Voltar
					</button>
				) : (
					<button className={secondaryButton} disabled={pending} onClick={onDiscard} type="button">
						Descartar
					</button>
				)}
				<span className="flex-1" />
				{onNext && nextLabel ? (
					<button
						className="flex h-11 cursor-pointer items-center gap-1.5 rounded-[13px] border border-white/12 bg-white/6 px-3.5 text-sm font-semibold whitespace-nowrap text-[#f4f4f8] transition-colors hover:bg-white/10"
						onClick={onNext}
						type="button"
					>
						{nextLabel}
						<LuChevronRight aria-hidden="true" className="size-4" />
					</button>
				) : null}
				<button
					className={`${flowPrimaryButton} basis-full sm:basis-auto`}
					data-submit-primary
					disabled={pending}
					style={flowPrimaryButtonStyle(canSave)}
					type="submit"
				>
					{pending ? <CatSpinner /> : null}
					{pending ? "Salvando…" : saveLabel}
				</button>
			</div>
		</DialogFooter>
	);
}
