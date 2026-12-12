import { GlassDialogFooter, glassPrimaryButton, glassSecondaryButton } from "@/components/ui/GlassDialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";

/** Discard and save actions of the budget forms. */
export function BudgetFormFooter({
	blocked = false,
	onDiscard,
	pending,
}: {
	/** The form cannot be saved as it is. */
	blocked?: boolean;
	onDiscard: () => void;
	pending: boolean;
}) {
	return (
		<GlassDialogFooter>
			<button className={glassSecondaryButton} disabled={pending} onClick={onDiscard} type="button">
				Descartar
			</button>
			<button className={glassPrimaryButton} disabled={pending || blocked} type="submit">
				{pending ? <CatSpinner size={22} /> : null}
				{pending ? "Salvando..." : "Salvar"}
			</button>
		</GlassDialogFooter>
	);
}
