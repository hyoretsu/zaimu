import { useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useState } from "react";
import { LuTrash2 } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";
import { PasswordField } from "@/components/ui/PasswordField";
import { authClient, getAuthErrorMessage } from "@/lib/auth-client";
import { dataService } from "@/lib/dataService";
import { showToast, useAuthStore } from "@/stores";
import { AccountSection } from "./AccountSection";

export function DeleteAccountSection() {
	const navigate = useNavigate();
	const [open, setOpen] = useState(false);
	const [password, setPassword] = useState("");
	const [deleting, setDeleting] = useState(false);

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setDeleting(true);
		try {
			const { error } = await authClient.deleteUser({ password });
			if (error) {
				showToast(getAuthErrorMessage(error), "negative");
				return;
			}
			await useAuthStore.getState().logout();
			if (useAuthStore.getState().isAuthenticated)
				useAuthStore.setState({ isAuthenticated: false, user: null });
			await dataService.sync.clearLocalData();
			setOpen(false);
			showToast("Conta excluída", "info");
			void navigate({ to: "/auth" });
		} catch {
			showToast("Servidor indisponível. Tente novamente em instantes.", "negative");
		} finally {
			setDeleting(false);
		}
	};

	return (
		<AccountSection
			description="Remove sua conta e os dados financeiros registrados. A ação é permanente."
			title="Excluir conta"
		>
			<Dialog
				onOpenChange={next => {
					setOpen(next);
					if (!next) setPassword("");
				}}
				open={open}
			>
				<ActionGroup className="ml-auto">
					<DialogTrigger asChild>
						<Button variant="destructive">
							<LuTrash2 />
							Excluir minha conta
						</Button>
					</DialogTrigger>
				</ActionGroup>
				<DialogContent>
					<form onSubmit={submit}>
						<DialogHeader>
							<DialogTitle>Excluir sua conta?</DialogTitle>
							<DialogDescription>
								Todos os seus dados serão removidos e não poderão ser restaurados. Confirme
								com sua senha.
							</DialogDescription>
						</DialogHeader>
						<DialogBody>
							<PasswordField
								autoComplete="current-password"
								id="delete-account-password"
								label="Senha"
								onChange={setPassword}
								placeholder="Sua senha"
								value={password}
							/>
						</DialogBody>
						<DialogFooter>
							<DialogClose asChild>
								<Button type="button" variant="outline">
									Cancelar
								</Button>
							</DialogClose>
							<Button disabled={deleting || !password} type="submit" variant="destructive">
								Excluir definitivamente
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</AccountSection>
	);
}
