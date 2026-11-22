import { useEffect } from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useIncomingShares } from "@/hooks/use-data-shares";
import { useAuthStore } from "@/stores/auth";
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
	const userName = useAuthStore(state => state.user?.name);
	const shares = useIncomingShares().filter(share => canCreateFor(share, kind));
	const usable = (share: (typeof shares)[number]) => canCreateFor(share, kind, detail);
	const valid = shares.some(share => share.ownerId === value && usable(share));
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
					{ label: userName || "Eu", special: true, value: "" },
					...[...shares]
						.sort((a, b) => a.ownerName.localeCompare(b.ownerName))
						.map(share => ({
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
		</div>
	);
}
