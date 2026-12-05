import { LuCheck } from "react-icons/lu";
import { ownerColorKeys, ownerColorLabels, ownerPalette, useOwnerAccent } from "@/components/sharing";
import { ColorField } from "@/components/ui/ColorField";
import { useDataShareAction } from "@/hooks/use-data-shares";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import type { DataShare, DataShareColor } from "@/lib/api/data-shares";
import { isHexColor } from "@/lib/color";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Lets the recipient choose the colour that marks this person's records across the app. */
export function ShareColorPicker({ share }: { share: DataShare }) {
	const action = useDataShareAction();
	const current = share.recipientColor ?? null;
	const accentOf = useOwnerAccent();
	const automatic = accentOf(share.ownerId).swatch;
	const choose = (color: DataShareColor | null) =>
		action.mutate(
			{ color, id: share.id, kind: "color" },
			{
				onError: error =>
					toast.error(error instanceof Error ? error.message : "Não foi possível salvar a cor."),
			},
		);
	const customCurrent = current && isHexColor(current) ? current : "";
	// The picker emits on every pointer move; only the settled value is saved.
	const [custom, setCustom] = useDebouncedInput(customCurrent, value => choose(value));
	return (
		<fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0">
			<legend className="sr-only">Cor de {share.ownerName}</legend>
			<span aria-hidden className="text-muted-foreground text-xs">
				Cor
			</span>
			<button
				aria-label="Cor automática"
				aria-pressed={current === null}
				className={cn(
					"flex size-6 cursor-pointer items-center justify-center rounded-full border border-dashed disabled:cursor-not-allowed",
					automatic,
					current === null && "ring-foreground ring-2 ring-offset-2",
				)}
				disabled={action.isPending}
				onClick={() => choose(null)}
				title="Automática"
				type="button"
			/>
			{ownerColorKeys.map(color => (
				<button
					aria-label={ownerColorLabels[color]}
					aria-pressed={current === color}
					className={cn(
						"flex size-6 cursor-pointer items-center justify-center rounded-full text-white disabled:cursor-not-allowed",
						ownerPalette[color].swatch,
						current === color && "ring-foreground ring-2 ring-offset-2",
					)}
					disabled={action.isPending}
					key={color}
					onClick={() => choose(color)}
					title={ownerColorLabels[color]}
					type="button"
				>
					{current === color && <LuCheck aria-hidden className="size-3.5" />}
				</button>
			))}
			<ColorField
				disabled={action.isPending}
				onChange={setCustom}
				selected={customCurrent !== ""}
				value={custom || null}
			/>
		</fieldset>
	);
}
