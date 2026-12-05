import { type ReactNode, useState } from "react";
import {
	InstitutionForm,
	type InstitutionFormSource,
	isReservedInstitution,
} from "@/components/institution-form";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";

/** Admin dialog around the shared institution form; edits publish immediately (a reserved one is completed). */
export function InstitutionFormDialog({
	institution,
	trigger,
}: {
	institution?: InstitutionFormSource;
	trigger: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const reserved = isReservedInstitution(institution);
	return (
		<Dialog onOpenChange={setOpen} open={open}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent className="sm:max-w-3xl">
				<DialogHeader>
					<DialogTitle>
						{institution
							? `${reserved ? "Completar" : "Configurar"} instituição - ${institution.name}`
							: "Criar instituição"}
					</DialogTitle>
					<DialogDescription>
						{reserved
							? "Informe países, tipos de conta e regras de fatura. Ao concluir, a instituição é publicada e passa a aparecer nos seletores."
							: "Nome, países, fechamento de fatura, regras de cartão, perfis e políticas de rendimento em uma única edição, publicada ao salvar."}
					</DialogDescription>
				</DialogHeader>
				{open && (
					<InstitutionForm institution={institution} mode="admin" onClose={() => setOpen(false)} />
				)}
			</DialogContent>
		</Dialog>
	);
}
