import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LuSend } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { postCryptoNetworks } from "@/lib/api";
import { captureCacheMutation, invalidateMutationCache, mutationCacheMeta } from "@/lib/mutation-cache";
import { showToast } from "@/stores";

/** Inline form that proposes a new network; the pending network is selectable right away. */
export function NetworkSuggestionForm({
	onCancel,
	onSuggested,
}: {
	onCancel: () => void;
	onSuggested: (networkId: string) => void;
}) {
	const queryClient = useQueryClient();
	const [name, setName] = useDebouncedInput("", () => undefined);
	const [pending, setPending] = useState(false);
	const submit = () => {
		const start = captureCacheMutation();
		setPending(true);
		void postCryptoNetworks({ body: { name: name.trim() } })
			.then(result => result.data)
			.then(async result => {
				await invalidateMutationCache(queryClient, start, mutationCacheMeta("network"));
				showToast("Rede sugerida. Um admin revisará antes de valer para todos.", "positive");
				onSuggested(result.networkId);
			})
			.catch(error => showToast(error.message, "negative"))
			.finally(() => setPending(false));
	};
	return (
		<div className="grid gap-3 rounded-xl border p-3">
			<FormField
				id="network-suggestion-name"
				label="Nome da nova rede"
				maxLength={100}
				name="network-name"
				onChange={event => setName(event.currentTarget.value)}
				placeholder="Ex: Sui"
				type="text"
				value={name}
			/>
			<ActionGroup>
				<Button disabled={pending} onClick={onCancel} type="button" variant="outline">
					Cancelar
				</Button>
				<Button disabled={pending || !name.trim()} onClick={submit} type="button">
					<LuSend />
					Sugerir nova rede
				</Button>
			</ActionGroup>
		</div>
	);
}
