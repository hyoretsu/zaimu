import { useState } from "react";
import { LuLandmark, LuMerge, LuPencil } from "react-icons/lu";
import { InstitutionLogo } from "@/components/institution-logo";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { ReservedInstitution } from "@/lib/api";
import { InstitutionFormDialog } from "./InstitutionFormDialog";
import { ReservedInstitutionMerge } from "./ReservedInstitutionMerge";
import type { AdminInstitution } from "./types";

export function ReservedInstitutionRow({
	approvedInstitutions,
	institution,
}: {
	approvedInstitutions: AdminInstitution[];
	institution: ReservedInstitution;
}) {
	const [merging, setMerging] = useState<"alias" | "plain">();
	const providerNames = institution.providerNames.filter(name => name !== institution.name);
	return (
		<article className="grid min-w-0 gap-3 rounded-xl border p-4">
			<div className="flex min-w-0 flex-wrap items-center gap-3">
				<span className="bg-muted flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
					<InstitutionLogo
						className="text-muted-foreground size-5"
						fallback={LuLandmark}
						logoClassName="size-full rounded-none"
						logoUrl={institution.logoUrl}
					/>
				</span>
				<div className="min-w-0 flex-1 space-y-1">
					<div className="flex min-w-0 flex-wrap items-center gap-2">
						<h3 className="font-semibold break-words">{institution.name}</h3>
						<Badge variant="outline">Incompleta</Badge>
					</div>
					{!!institution.aliases.length && (
						<p className="text-muted-foreground text-sm break-words">
							Também conhecida como {institution.aliases.join(", ")}
						</p>
					)}
					<p className="text-muted-foreground text-sm break-words">
						{providerNames.length
							? `Nos provedores: ${providerNames.join(", ")}`
							: "Encontrada pela sincronização bancária"}
					</p>
				</div>
				<ActionGroup>
					<Button
						aria-expanded={merging === "plain"}
						onClick={() => setMerging(value => (value === "plain" ? undefined : "plain"))}
						size="sm"
						type="button"
						variant="outline"
					>
						<LuMerge />
						Fundir
					</Button>
					<Button
						aria-expanded={merging === "alias"}
						onClick={() => setMerging(value => (value === "alias" ? undefined : "alias"))}
						size="sm"
						type="button"
						variant="outline"
					>
						<LuMerge />
						Fundir como apelido
					</Button>
					<InstitutionFormDialog
						institution={institution}
						trigger={
							<Button size="sm" type="button">
								<LuPencil />
								Completar
							</Button>
						}
					/>
				</ActionGroup>
			</div>
			{merging && (
				<ReservedInstitutionMerge
					approvedInstitutions={approvedInstitutions}
					asAlias={merging === "alias"}
					institution={institution}
					onDone={() => setMerging(undefined)}
				/>
			)}
		</article>
	);
}
