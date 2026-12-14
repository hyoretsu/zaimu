import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { DialogFooter } from "@/components/ui/Dialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { cn } from "@/lib/utils";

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
					<Button onClick={onBack} size="2xl" type="button" variant="outline">
						<LuChevronLeft aria-hidden="true" className="size-4" />
						Voltar
					</Button>
				) : (
					<Button disabled={pending} onClick={onDiscard} size="2xl" type="button" variant="outline">
						Descartar
					</Button>
				)}
				<span className="flex-1" />
				{onNext && nextLabel ? (
					<Button onClick={onNext} size="2xl" type="button" variant="outline">
						{nextLabel}
						<LuChevronRight aria-hidden="true" className="size-4" />
					</Button>
				) : null}
				<Button
					className={cn("basis-full sm:basis-auto", !canSave && "opacity-60")}
					data-submit-primary
					disabled={pending}
					size="2xl"
					type="submit"
				>
					{pending ? <CatSpinner /> : null}
					{pending ? "Salvando…" : saveLabel}
				</Button>
			</div>
		</DialogFooter>
	);
}
