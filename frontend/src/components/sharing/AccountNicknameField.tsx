import { useState } from "react";
import { FormField } from "@/components/ui/FormField";
import { useAccountNicknames, useSetAccountNickname } from "@/hooks/use-account-nicknames";
import { isForeign, type Ownable } from "./ownership";

/** Draft of the user's private nickname for a shared account or card, saved together with the dialog. */
export function useAccountNicknameDraft(account?: (Ownable & { id: string }) | null) {
	const saved = useAccountNicknames().get(account?.id ?? "") ?? "";
	const save = useSetAccountNickname();
	const [edited, setEdited] = useState<null | string>(null);
	const value = edited ?? saved;
	return {
		applicable: Boolean(account && isForeign(account)),
		persist: async () => {
			if (!account || !isForeign(account) || edited === null || edited.trim() === saved) return;
			await save.mutateAsync({ financialAccountId: account.id, nickname: edited.trim() || null });
		},
		reset: () => setEdited(null),
		setValue: setEdited,
		value,
	};
}

/** Only rendered for accounts and cards other people share with the user; the owner never sees it. */
export function AccountNicknameField({
	onChange,
	value,
}: {
	onChange: (value: string) => void;
	value: string;
}) {
	return (
		<FormField
			autoComplete="off"
			description="Só você vê este apelido; o dono continua vendo o nome original."
			id="account-nickname"
			label="Apelido"
			maxLength={60}
			name="account-nickname"
			onChange={event => onChange(event.currentTarget.value)}
			placeholder="Ex: Mercado Pago do Painho"
			type="text"
			value={value}
		/>
	);
}
