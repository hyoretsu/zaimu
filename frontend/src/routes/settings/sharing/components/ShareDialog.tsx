import { useState } from "react";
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
import { inputControlClassName } from "@/components/ui/input-styles";
import { RequiredMark } from "@/components/ui/RequiredMark";
import { useDataShareAction } from "@/hooks/use-data-shares";
import type { DataShare } from "@/lib/api/data-shares";
import { toast } from "@/lib/toast";
import { draftsFromRules, isDraftComplete, newDraft, type RuleDraft, rulesFromDrafts } from "./rule-drafts";
import { ShareRulesEditor } from "./ShareRulesEditor";

/** Invite someone (no `share`) or change the rules of an existing share. */
export function ShareDialog({
	onOpenChange,
	open,
	share,
}: {
	onOpenChange: (open: boolean) => void;
	open: boolean;
	share?: DataShare;
}) {
	const [email, setEmail] = useState("");
	const [drafts, setDrafts] = useState<RuleDraft[]>(() =>
		share ? draftsFromRules(share.rules) : [newDraft()],
	);
	const action = useDataShareAction();
	const complete = drafts.length > 0 && drafts.every(isDraftComplete);
	const close = () => {
		onOpenChange(false);
		action.reset();
	};
	return (
		<Dialog
			onOpenChange={value => {
				if (action.isPending) return;
				if (value) setDrafts(share ? draftsFromRules(share.rules) : [newDraft()]);
				onOpenChange(value);
			}}
			open={open}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						{share ? `Regras para ${share.recipientName}` : "Compartilhar com alguém"}
					</DialogTitle>
					<DialogDescription>
						{share
							? "As alterações valem imediatamente para quem já aceitou."
							: "A pessoa precisa ter uma conta Zaimu com e-mail verificado e aceitar o convite. Você pode encerrar o compartilhamento a qualquer momento."}
					</DialogDescription>
				</DialogHeader>
				<form
					className="flex min-h-0 flex-1 flex-col gap-6"
					onSubmit={event => {
						event.preventDefault();
						if (!complete) return;
						const rules = rulesFromDrafts(drafts);
						action.mutate(
							share
								? { id: share.id, kind: "replaceRules", rules }
								: { kind: "create", recipientEmail: email.trim(), rules },
							{
								onError: error =>
									toast.error(
										error instanceof Error
											? error.message
											: "Não foi possível salvar o compartilhamento.",
									),
								onSuccess: () => {
									toast.success(share ? "Regras atualizadas." : "Convite enviado.");
									setEmail("");
									close();
								},
							},
						);
					}}
				>
					<DialogBody>
						<div className="space-y-5">
							{!share && (
								<label className="grid gap-2">
									<span>
										E-mail da pessoa <RequiredMark />
									</span>
									<input
										autoComplete="email"
										className={`${inputControlClassName} placeholder:text-muted-foreground`}
										name="recipientEmail"
										onChange={event => setEmail(event.currentTarget.value)}
										placeholder="pessoa@exemplo.com"
										required
										type="email"
										value={email}
									/>
								</label>
							)}
							<ShareRulesEditor drafts={drafts} onChange={setDrafts} />
						</div>
					</DialogBody>
					<DialogFooter>
						<Button disabled={action.isPending} onClick={close} type="button" variant="outline">
							Descartar
						</Button>
						<Button disabled={!complete || action.isPending} type="submit">
							{share ? "Salvar" : "Enviar convite"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
