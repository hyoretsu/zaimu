import { useState } from "react";
import { LuTag } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { useAccountNicknames, useSetAccountNickname } from "@/hooks/use-account-nicknames";
import { toast } from "@/lib/toast";

/** Lets the recipient give a shared account or card a private nickname the owner never sees. */
export function AccountNicknameButton({
	financialAccountId,
	name,
}: {
	financialAccountId: string;
	name: string;
}) {
	const nickname = useAccountNicknames().get(financialAccountId) ?? "";
	const save = useSetAccountNickname();
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState(nickname);
	const submit = (value: string) =>
		save.mutate(
			{ financialAccountId, nickname: value.trim() || null },
			{
				onError: error =>
					toast.error(
						error instanceof Error ? error.message : "Não foi possível salvar o apelido.",
					),
				onSuccess: () => {
					toast.success("Apelido salvo.");
					setOpen(false);
				},
			},
		);
	return (
		<>
			<Tooltip>
				<TooltipTrigger asChild>
					<Button
						aria-label="Definir apelido"
						className="cursor-pointer"
						onClick={() => {
							setDraft(nickname);
							setOpen(true);
						}}
						size="icon"
						type="button"
						variant="ghost"
					>
						<LuTag className="size-4" />
					</Button>
				</TooltipTrigger>
				<TooltipContent>Definir apelido</TooltipContent>
			</Tooltip>
			<Dialog onOpenChange={setOpen} open={open}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Apelido de {name}</DialogTitle>
						<DialogDescription>
							Só você vê este apelido; o dono continua vendo o nome original.
						</DialogDescription>
					</DialogHeader>
					<form
						className="flex min-h-0 flex-1 flex-col gap-6"
						onSubmit={event => {
							event.preventDefault();
							submit(draft);
						}}
					>
						<DialogBody>
							<Input
								maxLength={60}
								onChange={event => setDraft(event.currentTarget.value)}
								placeholder="Ex: Mercado Pago do Painho"
								value={draft}
							/>
						</DialogBody>
						<DialogFooter>
							<Button onClick={() => setOpen(false)} type="button" variant="outline">
								Descartar
							</Button>
							<Button disabled={save.isPending} type="submit">
								Salvar
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</>
	);
}
