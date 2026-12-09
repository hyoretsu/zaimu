import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { DialogFooter } from "@/components/ui/Dialog";
import { ACCENT } from "./transaction-kinds";

const secondaryButton =
	"flex h-11 cursor-pointer items-center gap-1.5 rounded-[13px] border border-white/10 bg-transparent px-3.5 text-sm font-semibold text-[#c4c4d2] transition-colors hover:bg-white/6 disabled:cursor-not-allowed disabled:opacity-50";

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
			<div className="flex items-center gap-2">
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
						aria-label={nextLabel}
						className="flex h-11 cursor-pointer items-center gap-1.5 rounded-[13px] border border-white/12 bg-white/6 px-3.5 text-sm font-semibold whitespace-nowrap text-[#f4f4f8] transition-colors hover:bg-white/10"
						onClick={onNext}
						type="button"
					>
						<span className="hidden sm:inline">{nextLabel}</span>
						<LuChevronRight aria-hidden="true" className="size-4" />
					</button>
				) : null}
				<button
					className="h-11 cursor-pointer rounded-[13px] px-[18px] text-sm font-bold whitespace-nowrap transition-[background,color,transform] duration-200 active:scale-[.97] disabled:cursor-not-allowed"
					data-submit-primary
					disabled={pending}
					style={{
						background: canSave ? ACCENT : "oklch(0.55 0.21 285 / .3)",
						border: `1px solid rgba(255,255,255,${canSave ? ".22" : ".08"})`,
						boxShadow: canSave ? "inset 0 1px 0 rgba(255,255,255,.25)" : "none",
						color: canSave ? "#fff" : "rgba(255,255,255,.55)",
					}}
					type="submit"
				>
					{pending ? "Salvando…" : saveLabel}
				</button>
			</div>
		</DialogFooter>
	);
}
