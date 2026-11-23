import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { patchCryptoNetworksById, postCryptoNetworks } from "@/lib/api";
import { captureCacheMutation, invalidateMutationCache, mutationCacheMeta } from "@/lib/mutation-cache";
import { showToast } from "@/stores";
import type { AdminNetwork } from "./types";

function NetworkForm({ network, onClose }: { network?: AdminNetwork; onClose: () => void }) {
	const queryClient = useQueryClient();
	const [name, setName] = useDebouncedInput(network?.name ?? "", () => undefined);
	const [pending, setPending] = useState(false);
	return (
		<form
			className="contents"
			onSubmit={event => {
				event.preventDefault();
				const start = captureCacheMutation();
				const body = { name: name.trim() };
				setPending(true);
				void (
					network
						? patchCryptoNetworksById({ body, path: { id: network.id } })
						: postCryptoNetworks({ body })
				)
					.then(result => result.data)
					.then(async () => {
						await invalidateMutationCache(queryClient, start, mutationCacheMeta("network"));
						showToast(network ? "Rede renomeada" : "Rede criada", "positive");
						onClose();
					})
					.catch(error => showToast(error.message, "negative"))
					.finally(() => setPending(false));
			}}
		>
			<DialogBody>
				<FormField
					id="network-name"
					label="Nome da rede"
					maxLength={100}
					name="network-name"
					onChange={event => setName(event.currentTarget.value)}
					placeholder="Ex: Ethereum"
					required
					type="text"
					value={name}
				/>
			</DialogBody>
			<DialogFooter>
				<Button disabled={pending} onClick={onClose} type="button" variant="outline">
					Descartar
				</Button>
				<Button disabled={pending || !name.trim()} type="submit">
					Salvar
				</Button>
			</DialogFooter>
		</form>
	);
}

/** Admin dialog to create or rename a network; changes publish immediately. */
export function NetworkFormDialog({ network, trigger }: { network?: AdminNetwork; trigger: ReactNode }) {
	const [open, setOpen] = useState(false);
	return (
		<Dialog onOpenChange={setOpen} open={open}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{network ? `Renomear rede - ${network.name}` : "Criar rede"}</DialogTitle>
					<DialogDescription>
						O nome fica disponível para todos os usuários assim que for salvo.
					</DialogDescription>
				</DialogHeader>
				{open && <NetworkForm network={network} onClose={() => setOpen(false)} />}
			</DialogContent>
		</Dialog>
	);
}
