import { LuCircleAlert, LuPencil } from "react-icons/lu";
import { ActionNotice } from "@/components/ui/ActionNotice";
import { Button } from "@/components/ui/Button";
import type { ExistingInstitutionMatch } from "./reserved-options";

/** Points a new suggestion to the institution that already holds the typed name instead of duplicating it. */
export function ExistingInstitutionNotice({
	match,
	onSelect,
}: {
	match: ExistingInstitutionMatch;
	onSelect: (id: string) => void;
}) {
	const reserved = match.kind === "reserved";
	return (
		<ActionNotice
			action={
				<Button onClick={() => onSelect(match.institution.id)} type="button" variant="outline">
					<LuPencil />
					{reserved ? "Completar" : "Sugerir alteração"}
				</Button>
			}
			description={
				reserved
					? "Ela foi encontrada pela sincronização bancária e ainda está incompleta. Complete as informações dela em vez de criar uma duplicata."
					: "Ela já está no catálogo. Sugira alterações nela em vez de criar uma duplicata."
			}
			icon={<LuCircleAlert className="size-5 shrink-0" />}
			title={`${match.institution.name} já existe`}
			tone="warning"
		/>
	);
}
