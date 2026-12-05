import { ActionGroup } from "@/components/ui/ActionGroup";
import { AdminPageLayout } from "../../components/AdminPageLayout";
import { CreateInstitutionDialog } from "./CreateInstitutionDialog";
import { InstitutionCatalog } from "./InstitutionCatalog";
import { InstitutionReviewQueue } from "./InstitutionReviewQueue";
import { ReservedInstitutions } from "./ReservedInstitutions";
export function InstitutionsPage() {
	return (
		<AdminPageLayout
			description="Consulte o catálogo global e revise propostas de instituições, perfis e políticas de rendimento."
			title="Instituições"
		>
			<ActionGroup>
				<CreateInstitutionDialog />
			</ActionGroup>
			<InstitutionCatalog />
			<ReservedInstitutions />
			<InstitutionReviewQueue />
		</AdminPageLayout>
	);
}
