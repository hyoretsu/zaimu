import { useEffect } from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useIncomingShares } from "@/hooks/use-data-shares";
import { useActiveViewScope } from "@/lib/view-scope";
import { canCreateFor, type CreatableKind, type CreateForDetail } from "./can-create-for";

/**
 * Lets a recipient with an EDIT rule create a root record in an owner's account.
 * `value` is the chosen owner id, or `""` for the signed-in user; renders nothing when no share allows it.
 */
export function CreateForField({
	detail,
	disabled,
	kind,
	onValueChange,
	value,
}: {
	detail?: CreateForDetail;
	disabled?: boolean;
	kind: CreatableKind;
	onValueChange: (ownerId: string) => void;
	value: string;
}) {
	const scope = useActiveViewScope();
	const shares = useIncomingShares().filter(share => canCreateFor(share, kind));
	// Forms pick accounts and budgets from the loaded data, so only owners included in the view are usable.
	const inView = (ownerId: string) => scope === "all" || scope === `user:${ownerId}`;
	const usable = (share: (typeof shares)[number]) =>
		inView(share.ownerId) && canCreateFor(share, kind, detail);
	const valid = shares.some(share => share.ownerId === value && usable(share));
	const hidden = shares.filter(share => !inView(share.ownerId));
	useEffect(() => {
		if (value && !valid) onValueChange("");
	}, [onValueChange, valid, value]);
	if (!shares.length) return null;
	const owner = valid ? shares.find(share => share.ownerId === value) : undefined;
	return (
		<div className="grid gap-2">
			<CustomSelect
				disabled={disabled}
				label="Criar para"
				onValueChange={onValueChange}
				options={[
					{ label: "Eu", special: true, value: "" },
					...shares.map(share => ({
						disabled: !usable(share),
						label: share.ownerName,
						value: share.ownerId,
					})),
				]}
				placeholder="Ex: Eu"
				value={owner ? value : ""}
			/>
			{owner && (
				<p className="text-muted-foreground text-xs">
					Será criado na conta de {owner.ownerName}, que verá e poderá alterar este item.
				</p>
			)}
			{!owner && hidden.length > 0 && (
				<p className="text-muted-foreground text-xs">
					Para criar para {hidden.map(share => share.ownerName).join(", ")}, inclua os dados dessa
					pessoa em "Visão dos dados".
				</p>
			)}
		</div>
	);
}
