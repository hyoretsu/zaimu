import { Button } from "@/components/ui/Button";
import { GlassDialogFooter } from "@/components/ui/GlassDialog";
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
			<Button disabled={pending} onClick={onDiscard} size="xl" variant="outline">
				Descartar
			</Button>
			<Button disabled={pending || blocked} size="xl" type="submit">
				{pending ? <CatSpinner size={22} /> : null}
				{pending ? "Salvando..." : "Salvar"}
			</Button>
		</GlassDialogFooter>
	);
}
